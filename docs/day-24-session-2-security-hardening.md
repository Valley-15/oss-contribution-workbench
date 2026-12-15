# Day 24 — Session 2: Security Hardening and Production Readiness

> A learning-oriented record of what changed in this session, what the application did before, why the changes matter, where the code lives, and how the work was verified.

## 1. Overview

Day 24, Session 2 strengthened the existing security model and prepared the backend for production configuration. It did not replace session authentication or redesign the application.

The session covered:

1. One shared frontend-origin configuration for CORS, CSRF, and OAuth redirects.
2. Persistent Redis-backed rate limiting for password recovery.
3. Five-minute expiry and single-use protection for Google OAuth nonces.
4. Ten-second timeouts for outbound GitLab OAuth requests.
5. Centralized production environment validation before dependency initialization.
6. Sanitized exception logging and generic persisted error messages.
7. Deliberate Redis/database startup and shutdown ordering.
8. Defensive frontend parsing of `Retry-After`.
9. Regression tests for the new behavior.

The final backend test run completed with **185 passed, 0 failed, 0 skipped**. `npx tsc --noEmit` also passed. The implementation was committed as:

```text
a1fdf23 security: harden authentication and production readiness
```

This document is a separate documentation follow-up to that implementation commit.

---

## 2. Centralized frontend origin

### Before

Several backend security features needed to know which frontend origin was trusted. If CORS, CSRF validation, and OAuth redirect construction each interpret configuration independently, they can drift apart. That makes the application's browser trust boundary harder to understand and audit.

### What changed

A shared configuration module was added:

```text
backend/src/config/frontend-origin.ts
```

It is now used by:

- CORS configuration in `backend/src/app.ts`.
- CSRF origin validation in `backend/src/middleware/csrf-protection.ts`.
- GitHub and GitLab OAuth redirect handling in the authentication controller.

The helper validates the frontend URL. Production requires HTTPS and an origin-only URL: no path, query, or fragment.

### Why it matters

CORS and CSRF are not interchangeable:

- **CORS** controls which browser origins may read credentialed API responses.
- **CSRF protection** checks the origin of browser-originated state-changing requests.

They should use the same trusted frontend origin. Centralizing it prevents separate parts of the backend from accidentally trusting different origins.

### Files

- `backend/src/config/frontend-origin.ts`
- `backend/src/config/__tests__/frontend-origin.test.ts`
- `backend/src/app.ts`
- `backend/src/middleware/csrf-protection.ts`
- Authentication controller OAuth redirect logic.

---

## 3. Persistent Redis-backed password-reset rate limiting

### Before

The password-reset endpoints already had limits, but used the default in-memory rate-limit store. In-memory counters belong to one process. They disappear when that process restarts and are not shared by multiple backend instances.

Existing limits:

| Operation           | Limit |     Window |
| ------------------- | ----: | ---------: |
| Request reset email |     3 | 15 minutes |
| Verify reset code   |    10 | 15 minutes |
| Submit new password |     5 | 15 minutes |

### What changed

Redis and `rate-limit-redis` were added. The three limiters now use the shared Redis client and separate key prefixes.

Main files:

```text
backend/src/lib/redis.ts
backend/src/middleware/password-reset-rate-limit.ts
```

The local Workbench Redis endpoint is configured as:

```env
REDIS_URL=redis://127.0.0.1:6380
```

The Workbench Redis container is `oss-workbench-redis`, mapped to host port `6380`, with persistent volume `oss-workbench-redis-data`. Port 6380 was selected to avoid a collision with another Redis service on the development machine. The separate Dify Redis service was not changed.

### Why it matters

A shared Redis store allows backend instances to use the same counters and allows counters to survive backend process restarts, provided Redis itself is persistent and shared. Production must not silently fall back to per-process memory counters.

### Retry information and frontend behavior

The API returns standard rate-limit headers, including `Retry-After`. The frontend API client now:

- Parses the header as a number.
- Accepts it only when `Number.isFinite()` is true.
- Rounds valid values up and clamps them to zero or greater.
- Uses `null` when the header is absent or invalid.

The password-reset page already uses retry durations to show countdown/wait feedback and disable the relevant action while the cooldown is active.

### Verification

- Confirmed the Node client and intended Workbench Redis container referred to the same Redis server.
- Confirmed limiter keys were written to the Workbench Redis instance.
- Sent requests to reset-code verification: the first 10 reached normal validation; the next was rejected with HTTP 429.
- Verified `Retry-After` and standard rate-limit response headers.
- Verified production startup rejects a missing `REDIS_URL`.

### Files

- `backend/src/lib/redis.ts`
- `backend/src/middleware/password-reset-rate-limit.ts`
- `backend/src/server.ts`
- `backend/.env.example`
- `frontend/src/lib/api.ts`
- The forgot-password page under `frontend/src/app/`.

---

## 4. Google OAuth nonce expiry and single-use protection

### What is a nonce?

A nonce is a random value associated with an authentication attempt. The application stores the expected value in the user's session and compares it with the nonce returned in the Google identity-token flow. This binds the identity response to the attempt that initiated it.

A nonce should expire and should not be accepted more than once.

### Before

Google sign-in and account linking stored a nonce in the session and compared it with the token nonce. However, the session did not track an explicit expiry timestamp for that nonce.

### What changed

The session type now includes:

```text
googleAuthNonce
googleAuthNonceExpiresAt
googleLinkNonce
googleLinkNonceExpiresAt
```

Both sign-in and account-linking nonces expire after five minutes.

When a callback arrives:

1. The backend checks that the expected nonce exists.
2. It checks that the nonce has not expired.
3. Missing or expired state is cleared, the session is saved, and the callback is rejected.
4. A valid nonce and its expiry timestamp are consumed and removed before token verification completes.

The same protection applies to Google sign-in and Google account linking.

### Why it matters

Expiry limits the lifetime of an abandoned authentication attempt. Single-use handling prevents the same session nonce from being reused in a later callback. Consuming the nonce before token verification also means an invalid token does not leave the nonce available for another attempt.

### Files

- `backend/src/controllers/auth.controller.ts`
- `backend/src/types/express-session.d.ts`
- `backend/src/test/integration/oauth.integration.test.ts`

The integration test covers missing, expired, valid-but-invalid-token, and reused nonce cases for both flows.

---

## 5. GitLab OAuth request timeouts

### Before

The GitLab OAuth service made outbound requests for token exchange, refresh-token exchange, and profile retrieval without an explicit timeout.

### What changed

A shared 10-second timeout constant was added in:

```text
backend/src/services/gitlab-oauth.service.ts
```

`AbortSignal.timeout(...)` is passed to the token and profile fetch calls. The token helper is used by both initial exchange and refresh.

### Why it matters

The backend now has a defined maximum wait for these outbound GitLab OAuth operations. This does not guarantee GitLab availability; it prevents these requests from waiting indefinitely.

### Files and tests

- `backend/src/services/gitlab-oauth.service.ts`
- `backend/src/services/__tests__/gitlab-oauth.service.test.ts`

Tests verify the 10-second timeout is applied to token exchange, refresh, and profile requests.

---

## 6. Production environment validation

### Before

Configuration checks were distributed across modules and could run only when a feature was first used. Some modules validate configuration during import. That made it difficult to get one complete production configuration check before the server initialized its dependencies.

### What changed

A central validator was added:

```text
backend/src/config/environment.ts
```

`validateEnvironment()` runs before the server dynamically imports and initializes the application dependencies.

Required production variables:

| Variable                | Purpose                           |
| ----------------------- | --------------------------------- |
| `DATABASE_URL`          | PostgreSQL connection             |
| `SESSION_SECRET`        | Session security                  |
| `REDIS_URL`             | Shared rate-limit storage         |
| `FRONTEND_URL`          | Trusted frontend origin           |
| `OAUTH_ENCRYPTION_KEY`  | Encryption of stored OAuth tokens |
| `PASSWORD_RESET_SECRET` | Password-reset security           |
| `SMTP_HOST`             | SMTP server                       |
| `SMTP_PORT`             | SMTP port                         |
| `SMTP_USER`             | SMTP username                     |
| `SMTP_PASSWORD`         | SMTP password                     |
| `SMTP_FROM`             | Sender identity                   |

The validator checks relevant formats:

- Database URL must be PostgreSQL.
- Redis URL must be valid.
- Production frontend URL must be HTTPS and origin-only.
- SMTP port must be an integer in the valid port range.
- OAuth encryption key must be canonical Base64 encoding of 32 bytes.

GitHub and GitLab are optional provider integrations at the global configuration level, but partial provider configuration is rejected. Google is optional and needs `GOOGLE_CLIENT_ID` when enabled.

Production-only validation is skipped outside production so development and test environments can use their own configuration.

### Why it matters

The server should fail early with a clear list of missing or malformed production settings instead of starting partially and failing later when a user reaches a particular feature.

### Files

- `backend/src/config/environment.ts`
- `backend/src/config/__tests__/environment.test.ts`
- `backend/src/server.ts`
- `backend/.env.example`

---

## 7. Sanitized exception logging and persisted errors

### Before

Some production request and background-processing paths logged raw exception objects. Exception messages and stacks can contain provider response details, URLs, database information, or other sensitive context.

Some background paths also stored raw exception messages in database error fields. Such text can remain in the database after the failure and may later be surfaced through diagnostics.

### What changed

A shared logger was added:

```text
backend/src/lib/safe-error-logger.ts
```

`logSanitizedError(context, error)` logs the caller's context and the error type only. It does not log the exception message or stack.

It was applied to production error paths including:

- API error handling.
- Server startup and shutdown.
- Issue synchronization.
- Synchronization scheduler and worker.
- GitHub and GitLab webhook processors.
- Issue-provider fetch handling.

Persisted error fields now use generic operational descriptions instead of raw exception text. This includes synchronization failures, webhook delivery failures, and stale-job recovery.

The change preserves the application's failure/retry state handling; it changes what diagnostic information is logged or persisted.

### Why it matters

It reduces accidental disclosure through logs and database fields. The database can still communicate that a job or delivery failed without retaining raw provider, SQL, or exception details.

The current helper deliberately omits stack traces. Do not reintroduce `console.error(error)` or persist `error.message` as a shortcut for debugging. Any richer diagnostics should use a deliberate redaction and access-control design.

### Files

- `backend/src/lib/safe-error-logger.ts`
- `backend/src/lib/__tests__/safe-error-logger.test.ts`
- `backend/src/middleware/error-handler.ts`
- `backend/src/services/synchronization/`
- `backend/src/services/webhooks/`
- `backend/src/controllers/issues.controller.ts`
- `backend/src/services/webhooks/webhook-delivery.service.ts`
- `backend/src/services/synchronization/sync-job.service.ts`

---

## 8. Server startup and shutdown ordering

### Before

The server statically imported modules that depend on configuration and external resources. Static imports are evaluated before the startup function body, so calling a validator inside that function would be too late to guarantee validation happens before those imports initialize.

The Redis-backed rate-limit store also needs Redis connected before the Express application begins accepting requests.

### What changed

`backend/src/server.ts` now follows this order:

1. Load environment configuration.
2. Run production environment validation.
3. Dynamically import Prisma, Redis, and the synchronization scheduler.
4. Connect Redis.
5. Dynamically import the Express app after Redis is connected.
6. Start the HTTP listener and synchronization scheduler.

Shutdown closes initialized resources. Startup failure handling attempts to clean up dependencies that were initialized before the failure.

### Why it matters

This ordering makes production validation happen before dependency initialization and ensures Redis is ready before the application and its Redis-backed rate-limit stores are initialized.

### Files

- `backend/src/server.ts`
- `backend/src/lib/redis.ts`

---

## 9. Tests and verification

| Area                                | Test file                                                             |
| ----------------------------------- | --------------------------------------------------------------------- |
| Production environment validation   | `backend/src/config/__tests__/environment.test.ts`                    |
| Frontend origin validation          | `backend/src/config/__tests__/frontend-origin.test.ts`                |
| CSRF protection                     | `backend/src/middleware/__tests__/csrf-protection.test.ts`            |
| Sanitized error logger              | `backend/src/lib/__tests__/safe-error-logger.test.ts`                 |
| Google OAuth nonce handling         | `backend/src/test/integration/oauth.integration.test.ts`              |
| GitLab OAuth timeouts               | `backend/src/services/__tests__/gitlab-oauth.service.test.ts`         |
| Webhook delivery error persistence  | `backend/src/test/integration/webhook-delivery.integration.test.ts`   |
| Webhook processor error persistence | `backend/src/test/integration/webhook-processors.integration.test.ts` |
| Sync worker error persistence       | `backend/src/test/integration/sync-worker.integration.test.ts`        |

Final verification recorded:

- Backend suite: **185 passed, 0 failed, 0 skipped**.
- `npx tsc --noEmit`: passed.
- Targeted environment, frontend-origin, CSRF, OAuth, GitLab timeout, safe-logger, webhook, and sync-worker tests passed.
- Production startup rejected missing required configuration.
- Redis-backed rate limiting and `Retry-After` behavior were manually verified.

## 10. What Session 2 did not include

This session did not replace session authentication, change the existing password-reset limits, complete Docker deployment configuration, finalize the production reverse proxy or port mapping, implement active-session management/sign-out-all-devices, or implement the deferred contribution portfolio/blog feature.

**Reverse-proxy and port decisions are carried into Day 24, Session 3 and must be resolved together with Docker configuration.**

## 11. Suggested reading order

For understanding the implementation, read:

1. `backend/src/server.ts` — startup and shutdown.
2. `backend/src/config/environment.ts` — production requirements.
3. `backend/src/config/frontend-origin.ts` and `backend/src/app.ts` — trusted origin and CORS.
4. `backend/src/middleware/csrf-protection.ts` — browser request origin validation.
5. `backend/src/middleware/session.ts` and `backend/src/middleware/authenticate.ts` — session authentication.
6. `backend/src/middleware/password-reset-rate-limit.ts` and `backend/src/lib/redis.ts` — persistent rate limiting.
7. `backend/src/controllers/auth.controller.ts` and `backend/src/services/gitlab-oauth.service.ts` — OAuth hardening.
8. `backend/src/lib/safe-error-logger.ts` and synchronization/webhook services — safe error handling.

For the current security reference, read `docs/security-architecture.md`.
