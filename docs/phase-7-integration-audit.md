# Phase 7 — GitHub and GitLab Integration Audit

**Project:** OSS Contribution Workbench  
**Phase:** 7 — GitHub and GitLab Integrations  
**Session:** 1 of 11 — Existing Integration Audit  
**Status:** Audit prepared; architecture decisions pending final approval

---

## 1. Objective

Review the existing GitHub and GitLab implementation before extending the integrations.

The audit covers:

- Existing backend architecture and provider services.
- Repository, issue, pull-request and merge-request operations.
- OAuth authentication and token management.
- Frontend integration and user experience.
- Existing database models and relationships.
- Missing synchronization, background processing and webhook capabilities.
- Architectural decisions for the remaining Phase 7 sessions.

The objective is to improve the existing implementation without unnecessarily rebuilding working functionality.

## 2. Existing Architecture

### Backend

**Controllers**

- `backend/src/controllers/repositories.controller.ts`
- `backend/src/controllers/issues.controller.ts`
- `backend/src/controllers/pull-requests.controller.ts`
- `backend/src/controllers/gitlab-oauth.controller.ts`
- `backend/src/controllers/auth.controller.ts`

**Provider services**

- `backend/src/services/pull-requests/github.provider.ts`
- `backend/src/services/pull-requests/gitlab.provider.ts`
- `backend/src/services/pull-requests/index.ts`
- `backend/src/services/pull-requests/types.ts`

**OAuth and token management**

- `backend/src/services/gitlab-oauth.service.ts`
- `backend/src/services/gitlab-token.service.ts`
- `backend/src/services/oauth-token-encryption.ts`

**Middleware and routing**

- `backend/src/middleware/authenticate.ts`
- `backend/src/middleware/session.ts`
- `backend/src/routes/api.ts`
- `backend/src/routes/auth.routes.ts`

### Frontend

- `frontend/src/components/repositories/add-repository-dialog.tsx`
- `frontend/src/components/issues/track-issue-dialog.tsx`
- `frontend/src/components/pull-requests/track-pull-request-dialog.tsx`
- `frontend/src/app/(workspace)/settings/page.tsx`
- `frontend/src/lib/api.ts`

### Database

The existing Prisma schema contains:

- `Repository`
- `Issue`
- `PullRequest`
- `GitLabConnection`
- `Activity`
- `User`

Provider information and personal workflow information are stored separately.

## 3. Existing GitHub Implementation

### Repository integration

The repository dialog:

- Accepts GitHub and GitLab repository URLs.
- Validates repository URL structure.
- Retrieves repository metadata directly from the provider API.
- Displays a repository preview.
- Sends the retrieved metadata to the backend for storage.

GitHub repository preview currently uses an unauthenticated request from the frontend.

### Issue integration

The issue controller:

- Supports GitHub issue URLs.
- Retrieves issue information from the GitHub API.
- Rejects pull requests submitted as issues.
- Stores provider status separately from the user's personal status.
- Records issue-tracking activities.

Current limitation: GitHub issue fetching does not use an authenticated GitHub account.

### Pull-request integration

The GitHub provider already:

- Retrieves pull-request details.
- Retrieves review history separately.
- Supports review pagination of 100 reviews per page.
- Processes up to 20 review pages.
- Calculates the latest review status for each reviewer.
- Determines whether a pull request is open, closed or merged.
- Extracts author, branch, draft and timestamp information.

Current limitation: GitHub provider requests are unauthenticated.

## 4. Existing GitLab Implementation

### OAuth authentication

The existing implementation includes:

- OAuth 2.0 authorization-code flow.
- Random OAuth state.
- Timing-safe state comparison.
- PKCE using S256.
- Ten-minute OAuth session validity.
- Explicit session saving before redirecting to GitLab.
- Single-use OAuth state.
- Encrypted access and refresh token storage.

### Requested permissions

Currently requested:

- `read_api`
- `read_user`

These are read-oriented scopes, but `read_api` provides access to API data across the projects and groups the user can access. The exact required permissions must be reviewed before finalizing the public-only access policy.

### Token management

The token service:

- Checks token expiration.
- Refreshes access tokens one minute before expiry.
- Encrypts newly issued tokens.
- Saves rotated refresh tokens.
- Prevents simultaneous refresh attempts for one user within the same backend process.

Production consideration: concurrent refresh protection is currently process-local. A multi-instance deployment will require a more robust shared coordination mechanism.

### Merge-request integration

The GitLab provider:

- Uses the connected user's access token.
- Retrieves merge-request details.
- Retrieves approval information and discussions.
- Calculates review status.
- Handles authentication, access-denied and provider rate-limit errors.
- Supports nested GitLab project paths.

### Current authentication inconsistency

GitLab OAuth is used for merge-request fetching, but not consistently for all provider operations.

| Operation              | Current behaviour |
| ---------------------- | ----------------- |
| Repository preview     | Unauthenticated   |
| Issue fetching         | Unauthenticated   |
| Merge-request fetching | Authenticated     |
| Merge-request refresh  | Authenticated     |

This needs to be unified.

## 5. Frontend and OAuth Callback Findings

The Settings page already provides:

- GitLab connection status.
- Connected username.
- Granted permission display.
- Connect and disconnect actions.
- Connection error and success messages.

The current GitLab callback returns JSON after successful authorization instead of redirecting to the frontend Settings page.

Required improvement:

- Redirect to the Workbench after successful OAuth.
- Display a success or failure message.
- Refresh the connection status.
- Never expose tokens in redirect URLs.
- Preserve pending repository-tracking actions across the authorization flow.

## 6. Routing and Security

The API router applies authenticated middleware to the resource routes.

The GitLab OAuth callback is registered in the authentication router and is not individually protected by the Workbench authentication middleware, because the callback must complete using the existing OAuth session.

The server currently uses:

- Express sessions.
- PostgreSQL-backed session storage.
- HTTP-only cookies.
- `SameSite=Lax`.
- Secure cookies in production.
- CSRF protection for the `/api/v1` route prefix.

The OAuth callback's JSON response and session behaviour require further improvement and verification.

## 7. Confirmed Gaps

1. GitHub API requests are currently unauthenticated.
2. GitLab repository and issue operations do not consistently use OAuth.
3. GitLab OAuth callback returns JSON instead of redirecting to the Workbench.
4. No complete provider-specific authentication gate exists in the tracking flows.
5. No unified provider synchronization architecture has been established.
6. No dedicated background synchronization system has been established.
7. No webhook implementation has been identified in the inspected routes and schema.
8. No persistent webhook event-deduplication architecture has been identified in the inspected schema.
9. Provider rate-limit handling and request coordination need a consistent design.
10. Multi-instance token refresh coordination needs further consideration.

These are audit findings based on the inspected code, not claims that no related functionality exists anywhere else in the repository.

## 8. Final Architecture Decisions

The following architecture decisions have been agreed for Phase 7.

### 8.1 Provider-specific authentication

Authentication is required when a user first attempts to use a particular provider.

- GitHub operations require a connected GitHub account.
- GitLab operations require a connected GitLab account.
- Users do not need to connect either provider during Workbench registration.
- Users can connect GitHub and GitLab independently.
- Users who use both providers must connect both accounts.
- Authentication must be checked before starting provider-specific tracking operations.

### 8.2 Just-in-time authentication experience

The application will use a provider-aware authorization flow.

1. The user enters a repository, issue or pull-request URL.
2. Workbench identifies the provider.
3. Workbench checks whether the corresponding provider account is connected.
4. If disconnected, the application explains why authorization is required.
5. The user authorizes the provider.
6. The backend validates the OAuth callback and securely stores the tokens.
7. The user returns to Workbench.
8. The application automatically resumes the pending tracking operation.

The user should not have to enter the original URL again after authorization.

### 8.3 GitHub OAuth

Use a GitHub OAuth App for user authorization.

- Use authenticated GitHub API requests for all provider operations.
- Support public repositories only.
- Do not request the broad `repo` permission.
- Evaluate the minimum identity permission needed for account linking, such as `read:user`.
- Encrypt stored access tokens.
- Handle authorization errors, revoked access and disconnection.
- Use the authenticated user's applicable API rate limit.

GitHub App installation-based authentication may be evaluated later if product requirements justify it.

### 8.4 GitLab OAuth

Retain the existing GitLab OAuth implementation as the foundation.

- Continue using OAuth 2.0 authorization-code flow with PKCE.
- Retain secure state validation.
- Continue encrypting access and refresh tokens.
- Preserve refresh-token rotation handling.
- Use authenticated API requests for repository, issue and merge-request operations.
- Improve the callback to redirect users back to Workbench.
- Review the existing `read_api` and `read_user` scopes during Session 3.

The product will support public repositories only. Since `read_api` is not limited to public projects, public-only access must also be enforced by application-level validation.

### 8.5 Provider disconnection

- Disconnecting a provider removes its stored credentials.
- Existing locally stored repository, issue and pull-request records are not automatically deleted.
- New provider API operations require reconnection.
- The application must provide a clear reconnection experience.

### 8.6 API request management

Authentication does not remove provider rate limits.

Both integrations must implement:

- Appropriate API error handling.
- Rate-limit response handling.
- Retry and backoff behaviour.
- Response caching where appropriate.
- Controlled request concurrency.
- Efficient synchronization to avoid unnecessary provider requests.

### 8.7 Synchronization and event processing

The application will use a structured synchronization architecture.

- Provider API calls should be separated from business logic.
- Synchronization should avoid unnecessary repeated requests.
- Background jobs will handle work that should not block user-facing requests.
- Webhooks will be evaluated for timely provider updates.
- Incoming events must be validated and deduplicated.
- Provider state and personal workflow state must remain separate.

## 9. Deferred Improvements

- GitHub App evaluation.
- Private repository access.
- Advanced multi-instance token refresh coordination.
- Shared persistent rate-limit coordination.
- More advanced provider synchronization strategies.

These should only be introduced when justified by product requirements.

## 10. Phase 7 — Eleven-Session Plan

| Session | Scope                            | Planned commit                                               |
| ------- | -------------------------------- | ------------------------------------------------------------ |
| 1       | Existing integration audit       | `docs: document GitHub and GitLab integration audit`         |
| 2       | GitHub REST API and OAuth        | `feat: improve GitHub API integration`                       |
| 3       | GitLab OAuth and API             | `fix: complete GitLab OAuth and API integration`             |
| 4       | Repository integration           | `feat: improve repository synchronization`                   |
| 5       | Issue integration                | `feat: synchronize provider issues`                          |
| 6       | Pull requests and merge requests | `feat: improve pull request integration`                     |
| 7       | Synchronization architecture     | `refactor: establish provider synchronization architecture`  |
| 8       | Background jobs                  | `feat: add background provider synchronization`              |
| 9       | Webhooks                         | `feat: add GitHub and GitLab webhook handling`               |
| 10      | Event processing                 | `feat: process provider events and update application state` |
| 11      | End-to-end verification          | `test: verify GitHub and GitLab integrations end to end`     |

Commit messages may be adjusted to reflect the actual completed work.

## 11. Session 1 Completion Criteria

- [x] Inspect existing project structure.
- [x] Inspect backend routing and session configuration.
- [x] Inspect repository, issue and pull-request implementations.
- [x] Inspect GitHub and GitLab provider services.
- [x] Inspect GitLab OAuth and token management.
- [x] Inspect frontend repository and Settings integration.
- [x] Record existing architecture and confirmed gaps.
- [x] Finalize provider authentication strategy.
- [x] Establish public-repository-only product policy.
- [x] Record GitHub and GitLab OAuth permission decisions.
- [x] Define just-in-time provider authentication experience.
- [x] Document callback and pending-operation improvements.
- [ ] Add and review the final audit document.
- [ ] Commit the Session 1 documentation.

**Session 1 outcome:** Existing integrations have been audited, confirmed gaps have been documented, and the preferred provider authentication architecture has been established.

**Next session:** GitHub REST API and OAuth implementation.

---

**Audit principle:** Extend the existing implementation wherever possible. Preserve working functionality, use minimal permissions, prioritize security, and make provider integrations reliable as the Workbench scales.
