# OSS Contribution Workbench — Security Architecture

> **Purpose:** The central security reference for understanding the application's current security boundaries, locating their implementation, and preserving important requirements when changing the codebase.

**Last updated:** 15 December 2026  
**Baseline:** Day 24, Session 2  
**Implementation commit:** `a1fdf23 security: harden authentication and production readiness`

---

## 1. Architecture overview

The Workbench has a Next.js frontend and an Express API backend. The backend owns user sessions, authentication and authorization checks, provider integrations, password-reset processing, webhook processing, and background synchronization.

The main security boundaries are:

1. Browser-to-API requests: trusted frontend origin, CORS, CSRF, and session cookies.
2. User-to-resource access: authenticated session plus user-scoped authorization.
3. Backend-to-OAuth-provider requests: provider credentials, redirect configuration, token validation, nonce checks, encrypted token storage, and outbound timeouts.
4. Provider-to-webhook requests: provider-specific verification before event processing.
5. Backend-to-infrastructure connections: validated configuration, PostgreSQL, Redis, SMTP, and controlled startup/shutdown.
6. Background jobs: user/resource context, retry/failure handling, and sanitized error information.

```text
Browser
  | HTTPS in production; session cookie; trusted Origin
  v
Next.js frontend
  | API requests with credentials
  v
Express API
  +-- CORS: configured frontend origin
  +-- CSRF: validate browser request origin
  +-- Session middleware: load server-side session
  +-- Authentication middleware: require signed-in user
  +-- Controllers: enforce resource ownership
  +-- PostgreSQL: sessions and application data
  +-- Redis: shared password-reset rate-limit counters
  +-- OAuth providers: GitHub / GitLab / Google
  +-- SMTP: password-reset email
  +-- Webhook routes: verify provider-originated requests
  +-- Background synchronization and webhook processing
```

This is a conceptual map, not a claim that every request passes through every branch.

---

## 2. Authentication and sessions

### 2.1 Session-based authentication

The backend uses server-side sessions. The browser holds a session cookie; the server uses the associated session to identify the signed-in user.

Implementation:

```text
backend/src/middleware/session.ts
```

Current cookie/session settings include:

- PostgreSQL-backed session storage.
- `httpOnly: true`, so ordinary browser JavaScript cannot read the cookie.
- `secure: true` in production, so the browser sends it over HTTPS.
- `sameSite: 'lax'`.
- Seven-day maximum session age.
- `resave: false`.
- `saveUninitialized: false`.

The session secret and database URL are required. Production startup validation checks these settings before dependency initialization.

**Remember:** cookie flags are defense-in-depth. They do not replace CSRF protection, authentication middleware, or resource authorization.

### 2.2 Authentication middleware

Implementation:

```text
backend/src/middleware/authenticate.ts
```

This middleware checks whether the request has an authenticated session.

API route configuration:

```text
backend/src/routes/api.ts
```

Authentication and health-check routes are public route groups. Authentication is applied before the protected resource route groups.

### 2.3 Authentication versus authorization

Authentication answers: **Who is making this request?**

Authorization answers: **May this user access this particular resource?**

A valid session must not grant access to every repository, issue, pull request, or contribution. Controllers must scope reads and mutations to the authenticated user's ownership/access relationship. Never trust a client-supplied resource ID as proof of ownership.

When adding an endpoint:

1. Decide whether it is public or protected.
2. Apply authentication middleware to protected routes.
3. Check resource ownership/access in the controller or service.
4. Do not rely on request-body or URL IDs as authorization.
5. Add tests for unauthenticated and cross-user access.

---

## 3. Browser protections: trusted origin, CORS, and CSRF

### 3.1 Central trusted frontend origin

Implementation:

```text
backend/src/config/frontend-origin.ts
```

`FRONTEND_URL` is validated centrally. CORS, CSRF, and GitHub/GitLab OAuth redirect handling use the shared configuration.

Production requirements:

- The URL must be valid and absolute.
- It must use HTTPS.
- It must be an origin only, without path, query, or fragment.

### 3.2 CORS

Implementation:

```text
backend/src/app.ts
```

CORS allows the configured frontend origin and credentialed requests.

CORS is a browser-enforced cross-origin response policy. It is not authentication and does not replace CSRF validation.

### 3.3 CSRF protection

Implementation:

```text
backend/src/middleware/csrf-protection.ts
```

The CSRF middleware validates the origin of relevant browser-originated state-changing API requests against the trusted frontend origin. It is mounted for the versioned API in the Express application.

Preserve the current middleware ordering in `app.ts`. When adding a new browser-facing state-changing endpoint, confirm it remains covered by the existing API-level CSRF middleware. Do not introduce a second, independent origin allowlist.

Tests:

- `backend/src/config/__tests__/frontend-origin.test.ts`
- `backend/src/middleware/__tests__/csrf-protection.test.ts`

---

## 4. Password reset and rate limiting

### 4.1 Password-reset flow

The password-reset process includes requesting a reset, verifying a reset code, and submitting a new password. Reset email delivery uses SMTP.

Relevant code:

```text
backend/src/services/password-reset.service.ts
backend/src/services/email.service.ts
backend/src/middleware/password-reset-rate-limit.ts
frontend/src/lib/api.ts
```

Locate the forgot-password page under `frontend/src/app/` if the route is moved.

### 4.2 Current rate limits

| Operation           | Limit |     Window |
| ------------------- | ----: | ---------: |
| Request reset email |     3 | 15 minutes |
| Verify reset code   |    10 | 15 minutes |
| Reset password      |     5 | 15 minutes |

Each operation has an independent limiter. Preserve these limits unless a deliberate security review and tests justify a change.

### 4.3 Redis storage

Implementation:

```text
backend/src/lib/redis.ts
backend/src/middleware/password-reset-rate-limit.ts
```

The limiters use `rate-limit-redis` and distinct Redis key prefixes.

Production requires `REDIS_URL`. If it is missing, startup fails rather than silently using per-process memory counters.

Local development currently uses:

```env
REDIS_URL=redis://127.0.0.1:6380
```

Local Workbench Redis details:

- Container: `oss-workbench-redis`
- Host binding: `127.0.0.1:6380`
- Container port: `6379`
- Persistent volume: `oss-workbench-redis-data`

Port 6380 avoids a collision with another Redis service on the development machine. The separate Dify Redis service was not changed.

**Production requirement:** all backend instances must connect to the same persistent Redis service. The local container name and host port are development details, not a production hosting design.

### 4.4 Retry-After

The backend returns standard rate-limit headers, including `Retry-After`. The frontend API client accepts only a finite numeric value, rounds it up, and clamps it to zero or greater. Missing or invalid values become `null`.

The password-reset page uses retry timing to provide wait/countdown feedback and disable the affected action during cooldown.

---

## 5. OAuth integrations

The application supports GitHub, GitLab, and Google authentication/integration flows. Provider credentials are supplied through environment configuration.

### 5.1 Token encryption

Implementation:

```text
backend/src/services/oauth-token-encryption.ts
```

Stored OAuth tokens use the application's token-encryption service. Production requires `OAUTH_ENCRYPTION_KEY`, validated as canonical Base64 encoding of 32 bytes.

Treat this key as a secret. Never commit it, log it, or paste its real value into documentation or issue reports.

### 5.2 GitHub

Configuration:

```env
GITHUB_CLIENT_ID=
GITHUB_CLIENT_SECRET=
GITHUB_REDIRECT_URI=
```

The production validator treats GitHub as optional globally. If any GitHub OAuth setting is supplied, the provider configuration must be complete.

### 5.3 GitLab

Configuration:

```env
GITLAB_CLIENT_ID=
GITLAB_CLIENT_SECRET=
GITLAB_REDIRECT_URI=
```

The production validator applies the same optional-but-complete rule.

Outbound token exchange, refresh-token exchange, and profile requests use a 10-second `AbortSignal.timeout(...)`.

Implementation and tests:

```text
backend/src/services/gitlab-oauth.service.ts
backend/src/services/__tests__/gitlab-oauth.service.test.ts
```

A timeout bounds the application's wait; it does not guarantee provider availability.

### 5.4 Google sign-in and account linking

Configuration:

```env
GOOGLE_CLIENT_ID=
GOOGLE_REDIRECT_URI=
```

Google identity-token validation checks the configured audience, verified email, and nonce.

Both Google sign-in and account linking use:

- A nonce stored in the session.
- A five-minute expiry.
- Missing/expired nonce rejection.
- Removal of the nonce and expiry timestamp when consumed.
- Single-use behavior, including when subsequent token verification fails.

Implementation:

```text
backend/src/controllers/auth.controller.ts
backend/src/types/express-session.d.ts
backend/src/test/integration/oauth.integration.test.ts
```

Google is optional at the global configuration level; `GOOGLE_CLIENT_ID` is required when Google sign-in is used.

---

## 6. Webhook security

GitHub and GitLab webhook endpoints are called by provider servers, not by a signed-in browser user. They therefore cannot rely on normal user-session authentication. They must verify provider-specific webhook authentication before processing an event.

The Express app mounts raw-body handling before the webhook router. Preserve this order because signature verification may depend on the original request bytes.

Relevant code:

```text
backend/src/app.ts
backend/src/services/webhooks/github-webhook-processor.ts
backend/src/services/webhooks/gitlab-webhook-processor.ts
backend/src/services/webhooks/webhook-delivery.service.ts
```

Configuration:

```env
GITHUB_WEBHOOK_SECRET=
GITLAB_WEBHOOK_SECRET=
```

Keep these secrets out of source control and logs.

Webhook errors are sanitized before logging or persistence. Delivery error fields use generic operational descriptions, not raw exception messages.

When changing webhook handling:

1. Preserve raw-body middleware ordering.
2. Preserve provider-specific signature/token verification.
3. Reject invalid requests before event processing.
4. Preserve delivery/retry state behavior.
5. Do not store raw provider exception text in `lastError`.

The current global production environment validator does not make webhook secrets mandatory for every deployment. Configure them when the corresponding webhook integration is enabled and ensure the endpoint rejects requests that cannot be verified.

---

## 7. Background synchronization and job handling

Background synchronization uses persisted jobs, worker/scheduler processing, retries, heartbeats, and stale-worker recovery.

Relevant code:

```text
backend/src/services/synchronization/issue-sync.service.ts
backend/src/services/synchronization/pull-request-sync.service.ts
backend/src/services/synchronization/sync-job.service.ts
backend/src/services/synchronization/sync-scheduler.ts
backend/src/services/synchronization/sync-worker.ts
```

Preserve these security and reliability expectations:

- Jobs retain the correct user and repository context.
- Retry and failure-state transitions remain intact.
- Heartbeat and stale-worker recovery do not preserve raw exception text.
- Logs use the sanitized logger rather than printing arbitrary exception objects.

The worker/scheduler uses:

```text
backend/src/lib/safe-error-logger.ts
```

Persisted error descriptions are generic operational messages, not diagnostic stack traces.

---

## 8. Error logging and persisted error data

### 8.1 Sanitized logger

Implementation:

```text
backend/src/lib/safe-error-logger.ts
```

The helper logs a context label and the error type (or `UnknownError`). It deliberately excludes:

- `error.message`
- `error.stack`
- The full exception object
- Arbitrary contents of non-Error thrown values

It is used in production error paths including API error handling, server startup/shutdown, issue synchronization, sync scheduler/worker, and GitHub/GitLab webhook processing.

### 8.2 Database error fields

Persisted `lastError` values should contain generic operational status descriptions. Never write raw provider responses, SQL errors, exception messages, tokens, secrets, or stack traces into these fields.

### 8.3 Debugging

Because raw messages and stacks are intentionally omitted, diagnosis may require reproducing an issue in a controlled environment. Do not restore raw exception logging as a shortcut. Any richer diagnostic system should be designed around redaction and access control.

Test:

```text
backend/src/lib/__tests__/safe-error-logger.test.ts
```

---

## 9. Production environment configuration

The authoritative validator is:

```text
backend/src/config/environment.ts
```

It runs before dependency initialization in:

```text
backend/src/server.ts
```

### 9.1 Required production variables

| Variable                | Purpose / validation                 |
| ----------------------- | ------------------------------------ |
| `DATABASE_URL`          | PostgreSQL connection URL            |
| `SESSION_SECRET`        | Session security secret              |
| `REDIS_URL`             | Shared rate-limit storage            |
| `FRONTEND_URL`          | Valid HTTPS origin                   |
| `OAUTH_ENCRYPTION_KEY`  | Canonical Base64-encoded 32-byte key |
| `PASSWORD_RESET_SECRET` | Password-reset security              |
| `SMTP_HOST`             | SMTP server                          |
| `SMTP_PORT`             | Integer port in valid TCP port range |
| `SMTP_USER`             | SMTP username                        |
| `SMTP_PASSWORD`         | SMTP password                        |
| `SMTP_FROM`             | Sender identity                      |

### 9.2 Optional provider configuration

| Provider | Variables                                                         | Rule                                            |
| -------- | ----------------------------------------------------------------- | ----------------------------------------------- |
| GitHub   | `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `GITHUB_REDIRECT_URI` | Optional, but partial configuration is rejected |
| GitLab   | `GITLAB_CLIENT_ID`, `GITLAB_CLIENT_SECRET`, `GITLAB_REDIRECT_URI` | Optional, but partial configuration is rejected |
| Google   | `GOOGLE_CLIENT_ID` (plus documented redirect setting)             | Optional; client ID needed when enabled         |

Webhook secrets are configured separately:

```env
GITHUB_WEBHOOK_SECRET=
GITLAB_WEBHOOK_SECRET=
```

They are not part of the validator's globally required production-variable list. Enable webhook integrations only with the relevant secret configured and verification enforced.

### 9.3 Environment templates and secret handling

Templates:

```text
backend/.env.example
frontend/.env.example
```

Templates must contain placeholders or safe example values only. Never commit real:

- `.env` credentials.
- OAuth client secrets.
- Session secrets.
- SMTP passwords.
- Webhook secrets.
- OAuth encryption keys.
- Production database or Redis credentials.

---

## 10. Startup, shutdown, and infrastructure dependencies

The backend lifecycle in `backend/src/server.ts` is deliberately ordered:

1. Load environment configuration.
2. Validate production configuration.
3. Dynamically import Prisma, Redis, and the synchronization scheduler.
4. Connect Redis.
5. Dynamically import the Express app after Redis connects.
6. Start the HTTP listener and synchronization scheduler.

Shutdown closes initialized resources. Startup failure handling attempts to clean up resources initialized before the failure.

This ordering matters because production configuration must be checked before dependency initialization, and the Redis-backed rate-limit store must not initialize before Redis is connected.

### Deployment work not yet finalized

The Session 2 security commit did **not** finalize:

- Docker images/build configuration.
- Docker Compose topology.
- Production reverse-proxy configuration.
- Public and internal port mapping.
- TLS termination and proxy-to-API forwarding.
- Production PostgreSQL and Redis hosting choices/secrets injection.

These are Day 24, Session 3 work. Resolve reverse-proxy and port decisions together with Docker configuration.

---

## 11. Checklist for future changes

### New API endpoint

- [ ] Is it intentionally public or protected?
- [ ] If protected, is authentication middleware applied?
- [ ] Does the controller/service enforce resource ownership?
- [ ] Is a browser-originated state-changing request covered by CSRF?
- [ ] Is input validated?
- [ ] Are abuse-prone operations rate-limited?
- [ ] Do responses avoid internal exception details?
- [ ] Are unauthenticated and cross-user access tests included?

### New OAuth/provider integration

- [ ] Are environment variables documented in `.env.example`?
- [ ] Are secrets kept out of source control and logs?
- [ ] Are redirect URLs validated and consistent with the configured frontend origin?
- [ ] Are identity tokens checked for expected audience and relevant claims?
- [ ] Are nonce/state values session-bound, time-limited, and single-use where applicable?
- [ ] Do outbound HTTP calls have explicit timeouts?
- [ ] Are stored tokens encrypted with the existing encryption service?
- [ ] Is partial provider configuration rejected?

### New webhook integration

- [ ] Is raw-body handling preserved where signature verification needs it?
- [ ] Is provider authentication verified before event processing?
- [ ] Is the secret configured outside source control?
- [ ] Are delivery/retry semantics preserved?
- [ ] Are logs and persisted error fields sanitized?

### New background job

- [ ] Is the job associated with the correct user and resource?
- [ ] Are retry limits and failure transitions explicit?
- [ ] Are heartbeat and stale-worker behaviors preserved?
- [ ] Are raw exceptions excluded from persistent error fields?
- [ ] Are logs sanitized?
- [ ] Are failure/recovery integration tests included?

### New production setting

- [ ] Is the variable documented in the correct `.env.example`?
- [ ] Is it validated in `backend/src/config/environment.ts` if production requires it?
- [ ] Does startup fail clearly if it is missing or malformed?
- [ ] Is a secret supplied through deployment secrets rather than committed?
- [ ] Does Docker/deployment configuration pass it to the correct service securely?

---

## 12. Security test reference

| Concern                             | Test                                                                  |
| ----------------------------------- | --------------------------------------------------------------------- |
| Production environment validation   | `backend/src/config/__tests__/environment.test.ts`                    |
| Frontend origin validation          | `backend/src/config/__tests__/frontend-origin.test.ts`                |
| CSRF                                | `backend/src/middleware/__tests__/csrf-protection.test.ts`            |
| Sanitized logger                    | `backend/src/lib/__tests__/safe-error-logger.test.ts`                 |
| Google nonce expiry/reuse           | `backend/src/test/integration/oauth.integration.test.ts`              |
| GitLab request timeout              | `backend/src/services/__tests__/gitlab-oauth.service.test.ts`         |
| Webhook delivery error persistence  | `backend/src/test/integration/webhook-delivery.integration.test.ts`   |
| Webhook processor error persistence | `backend/src/test/integration/webhook-processors.integration.test.ts` |
| Sync worker error persistence       | `backend/src/test/integration/sync-worker.integration.test.ts`        |

From the backend directory:

```powershell
npm test
npx tsc --noEmit
```

Session 2's recorded baseline is 185 passing backend tests and a successful TypeScript check.

---

## 13. Quick implementation map

| Concern                 | Main file/location                                    |
| ----------------------- | ----------------------------------------------------- |
| Startup/shutdown        | `backend/src/server.ts`                               |
| Production validation   | `backend/src/config/environment.ts`                   |
| Trusted frontend origin | `backend/src/config/frontend-origin.ts`               |
| CORS and app middleware | `backend/src/app.ts`                                  |
| CSRF                    | `backend/src/middleware/csrf-protection.ts`           |
| Session store/cookie    | `backend/src/middleware/session.ts`                   |
| Authentication gate     | `backend/src/middleware/authenticate.ts`              |
| Protected route setup   | `backend/src/routes/api.ts`                           |
| Password-reset limits   | `backend/src/middleware/password-reset-rate-limit.ts` |
| Redis client            | `backend/src/lib/redis.ts`                            |
| Password-reset logic    | `backend/src/services/password-reset.service.ts`      |
| SMTP/email              | `backend/src/services/email.service.ts`               |
| OAuth token encryption  | `backend/src/services/oauth-token-encryption.ts`      |
| Google nonce handling   | `backend/src/controllers/auth.controller.ts`          |
| GitLab OAuth timeout    | `backend/src/services/gitlab-oauth.service.ts`        |
| Sanitized logger        | `backend/src/lib/safe-error-logger.ts`                |
| Webhooks                | `backend/src/services/webhooks/`                      |
| Synchronization         | `backend/src/services/synchronization/`               |
| Frontend retry handling | `frontend/src/lib/api.ts`                             |
| Environment templates   | `backend/.env.example`, `frontend/.env.example`       |

---

## 14. Limitations and future review points

This document describes the implementation through Day 24, Session 2. It does not claim that the application has undergone an external penetration test or formal security certification.

Keep these points in view:

- Deployment hardening remains: Docker, reverse proxy, ports, TLS termination, and production infrastructure configuration are Session 3 work.
- Production must use a shared persistent Redis service; the local development container is not a production deployment plan.
- Secret rotation needs a planned procedure and may affect sessions or stored tokens.
- OAuth callback URLs must match the final deployment domains.
- Public webhook routes must continue to enforce provider verification.
- Every new resource endpoint still needs its own authorization/ownership checks.
- Do not reintroduce raw exception logging or persist raw exception messages for convenience.

For the detailed explanation of the changes introduced in Session 2, read `docs/day-24-session-2-security-hardening.md`.
