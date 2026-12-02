# Phase 7 — Synchronization Architecture

**Project:** OSS Contribution Workbench  
**Phase:** 7 — GitHub and GitLab Integrations  
**Session:** 7 of 11  
**Status:** Architecture audit completed; documentation pending commit  
**Scope:** Repository, issue, pull-request and merge-request synchronization

---

## 1. Objective

Establish and document a consistent synchronization architecture for GitHub and GitLab integrations.

Sessions 4, 5 and 6 implemented individual synchronization functionality for repositories, issues and pull requests. Session 7 reviews these implementations and defines how synchronization should behave as the application evolves.

The objectives are to:

- Understand the existing synchronization implementation.
- Establish clear ownership of provider data and Workbench data.
- Ensure synchronization preserves user-managed information.
- Prevent duplicate tracking records.
- Define conflict-resolution and failure-handling rules.
- Identify limitations in the current synchronization approach.
- Prepare the architecture for background synchronization and webhooks.

**Important:** Session 7 is an architecture and documentation session. It does not implement webhooks, background workers or a new synchronization engine. Those belong to later sessions.

## 2. Existing Synchronization Architecture

The application currently uses an API-based, individual-resource synchronization model.

When a user requests synchronization, the backend:

1. Authenticates the Workbench user.
2. Finds the requested resource and verifies ownership.
3. Identifies the connected provider.
4. Fetches the latest information from GitHub or GitLab.
5. Normalizes the provider response.
6. Updates the corresponding database record.
7. Records the latest synchronization timestamp.
8. Returns the updated resource.

The existing synchronization endpoints are:

| Resource     | Endpoint                  | Method |
| ------------ | ------------------------- | ------ |
| Repository   | `/repositories/:id/sync`  | POST   |
| Issue        | `/issues/:id/sync`        | POST   |
| Pull request | `/pull-requests/:id/sync` | POST   |

These routes are registered in `backend/src/routes/api.ts`.

The implementation uses separate controllers and provider adapters rather than placing GitHub and GitLab API logic directly inside frontend components.

### 2.1 Repository synchronization

Implementation:

- `backend/src/controllers/repositories.controller.ts`
- `backend/src/services/repositories/github.provider.ts`
- `backend/src/services/repositories/gitlab.provider.ts`
- `backend/src/services/repositories/types.ts`

The repository synchronization flow:

1. Finds the repository belonging to the authenticated user.
2. Parses the repository's stored identity.
3. Fetches the latest repository metadata from the appropriate provider.
4. Verifies that the returned external repository ID matches the stored identity.
5. Updates repository metadata.
6. Updates `lastSyncedAt`.

The synchronized metadata includes:

- Repository name.
- Full repository name.
- Repository URL.
- Description.
- Default branch.

The synchronization does not replace the repository's locally associated contribution notes.

### 2.2 Issue synchronization

Implementation:

- `backend/src/controllers/issues.controller.ts`
- `backend/src/services/issues/github.provider.ts`
- `backend/src/services/issues/gitlab.provider.ts`
- `backend/src/services/issues/types.ts`

The issue synchronization flow:

1. Finds the issue through its ID and the authenticated user's repository ownership.
2. Validates the stored provider URL and resource identity.
3. Fetches the latest issue information from the provider.
4. Normalizes provider-specific information.
5. Updates provider-owned fields.
6. Updates `lastSyncedAt`.

Provider-owned fields include:

- Title and description.
- Provider URL.
- Platform status.
- Labels.
- Assignees.
- Author.
- Provider creation and update timestamps.

The user's `personalStatus` is not overwritten during synchronization.

The existing implementation also preserves the tracked issue record when a provider resource becomes inaccessible or returns a not-found response.

### 2.3 Pull-request and merge-request synchronization

Implementation:

- `backend/src/controllers/pull-requests.controller.ts`
- `backend/src/services/pull-requests/github.provider.ts`
- `backend/src/services/pull-requests/gitlab.provider.ts`
- `backend/src/services/pull-requests/types.ts`

The synchronization flow:

1. Finds the pull request belonging to the authenticated user.
2. Validates the provider, repository identity and external resource ID.
3. Fetches the latest pull-request or merge-request information.
4. Retrieves and processes review information.
5. Normalizes provider-specific fields.
6. Updates provider-owned information.
7. Updates `lastSyncedAt`.

Provider-owned fields include:

- Title and description.
- Provider URL.
- Platform status.
- Review status.
- Author.
- Labels and reviewers.
- Source and target branches.
- Draft status.
- Provider creation, update, merge and closure timestamps.

The user's `workflowStatus` is not overwritten during synchronization.

The existing implementation also prevents users from changing their personal workflow status when the provider reports that a pull request is already merged or closed.

### 2.4 Provider normalization

GitHub and GitLab have different API response formats and terminology.

The application uses provider-specific adapters to convert those responses into shared application-level types.

Examples:

| Information         | Normalized representation                                  |
| ------------------- | ---------------------------------------------------------- |
| Issue status        | `OPEN` / `CLOSED`                                          |
| Pull-request status | `OPEN` / `CLOSED` / `MERGED`                               |
| Review status       | `PENDING` / `APPROVED` / `CHANGES_REQUESTED` / `COMMENTED` |

This keeps the controllers and database independent of individual provider response formats.

The frontend can therefore work with consistent application-level values regardless of whether a resource originates from GitHub or GitLab.

## 3. Source of Truth and Data Ownership

One of the most important architectural decisions is separating information controlled by GitHub or GitLab from information controlled by the Workbench user.

The provider is authoritative for information about the actual repository, issue or pull request.

The Workbench is authoritative for the user's personal organization and workflow.

### 3.1 Ownership matrix

| Data                                        | Source of truth                          |
| ------------------------------------------- | ---------------------------------------- |
| Repository name and URL                     | Provider                                 |
| Repository default branch                   | Provider                                 |
| Repository description                      | Provider                                 |
| Issue title and provider status             | Provider                                 |
| Issue labels and assignees                  | Provider                                 |
| Pull-request title and status               | Provider                                 |
| Pull-request review information             | Provider                                 |
| Pull-request branches and draft status      | Provider                                 |
| Personal issue status                       | Workbench                                |
| Personal pull-request workflow status       | Workbench                                |
| Contribution notes                          | Workbench                                |
| User activity history                       | Workbench                                |
| Workbench account and preferences           | Workbench                                |
| Connected provider identity and credentials | Provider connection managed by Workbench |

### 3.2 Important preservation rule

Provider synchronization must never overwrite user-managed workflow information.

For example:

A user changes an issue's personal status to `IN_PROGRESS`.

Later, the issue is synchronized with GitHub.

GitHub may report that the issue is still open, but that does not mean the user's personal status should return to `TODO`.

The same rule applies to pull requests.

A user may organize an open pull request using the Workbench's personal workflow status. Synchronization should refresh the provider's information without replacing that personal choice.

This separation is already implemented for issue and pull-request synchronization.

## 4. Duplicate Prevention and Idempotency

Synchronization and resource tracking must not create duplicate records.

### 4.1 Existing duplicate protection

The issue implementation uses:

- Repository ownership validation.
- Provider external IDs.
- A database uniqueness constraint on the repository and external issue identity.
- Duplicate checks before creating tracked issues.

The pull-request implementation uses:

- Repository ownership validation.
- Provider external IDs.
- Duplicate checks before creating tracked pull requests.
- Database unique-conflict handling.

The create operations also use database transactions when creating the tracked resource and associated activity.

### 4.2 Synchronization behaviour

Synchronizing an existing resource updates its existing database record.

It should not create a second tracked issue or pull request.

### 4.3 Future webhook idempotency

The current API synchronization does not require webhook event deduplication because incoming webhook event processing has not yet been implemented.

When webhooks are introduced, the system must handle:

- Duplicate delivery of the same event.
- Repeated event processing.
- Events delivered more than once.
- Database updates that have already been applied.

A future event-processing implementation should identify events using provider event identifiers or an appropriate stable event identity.

Processing the same event repeatedly must not create duplicate records or duplicate side effects.

## 5. Conflict Resolution

The application has two different categories of information:

1. Provider-controlled information.
2. Workbench-controlled information.

The synchronization process must respect that distinction.

### 5.1 Provider-controlled fields

When a synchronization request successfully retrieves current provider information, the provider's latest data replaces the corresponding stored provider fields.

For example:

- A GitHub issue title changes.
- The user synchronizes the issue.
- The Workbench updates the stored title.

### 5.2 Workbench-controlled fields

Personal information remains under Workbench control.

Examples:

- Personal issue status.
- Personal pull-request workflow status.
- Contribution notes.
- User activity history.

Provider synchronization must not update these fields.

### 5.3 Stale updates

The current implementation uses direct API requests to retrieve provider information.

It does not yet implement webhook event ordering or stale-event protection.

When webhook processing is introduced, an older event must not overwrite information obtained from a newer provider update.

The future implementation should use reliable provider timestamps and event-processing rules to prevent stale updates.

## 6. Synchronization Failures and Recovery

Provider API requests can fail for several reasons.

Examples include:

- Expired or revoked credentials.
- Insufficient provider permissions.
- Deleted or inaccessible resources.
- API rate limits.
- Network failures.
- Provider service interruptions.
- Request timeouts.

### 6.1 Existing error handling

The GitHub and GitLab provider adapters already handle important provider errors, including:

- Authentication failures.
- Permission errors.
- Not-found responses.
- Rate-limit responses.
- Network and request failures.

The individual provider adapters also use a 15-second request timeout.

### 6.2 Preserve existing records

A failed synchronization must not automatically delete a tracked resource.

For example, if a provider issue becomes inaccessible, the Workbench should preserve its existing local record and personal information.

The application can report the synchronization failure to the user without destroying locally stored data.

### 6.3 Retry behaviour

The individual repository, issue and pull-request provider adapters do not currently implement a unified automatic retry strategy.

A user can initiate synchronization again after a recoverable failure.

A future shared synchronization mechanism should consider:

- Retrying temporary network failures.
- Respecting provider rate-limit information.
- Using appropriate backoff delays.
- Avoiding repeated retries for permanent errors such as invalid credentials or missing permissions.

Retry behaviour should be introduced where it provides a real reliability benefit rather than adding unnecessary complexity to every request.

## 7. Incremental Synchronization

The current implementation supports individual-resource synchronization.

For example:

- Synchronize one repository.
- Synchronize one issue.
- Synchronize one pull request.

The application fetches the latest provider information for the selected resource.

The current implementation does not establish a complete event-driven or collection-wide incremental synchronization system.

### Future direction

Later synchronization improvements may include:

- Background synchronization.
- Provider event notifications.
- Synchronizing only resources that have changed.
- Avoiding unnecessary API requests.
- Coordinating synchronization across multiple resources.

These improvements should build on the existing provider adapters rather than duplicate their API and normalization logic.

## 8. Provider Connections and Authentication

GitHub and GitLab connections are managed independently.

The existing OAuth implementation includes:

- OAuth state validation.
- PKCE where applicable.
- Secure token exchange.
- Encrypted token storage.
- Token refresh handling.
- Provider identity storage.
- Connection status and disconnection functionality.

Access tokens are not exposed through the normal connection-status responses.

Provider API operations use the appropriate connected account.

A disconnected or invalid provider connection must be handled before attempting operations that require provider authentication.

Existing locally stored repositories, issues and pull requests are preserved when a provider connection is disconnected.

### Multi-instance consideration

The token-refresh services currently prevent simultaneous refresh operations within a single backend process.

Coordination across multiple backend instances is not yet implemented.

This remains a future deployment consideration and is not required to complete Session 7.

## 9. Background Synchronization and Webhook Architecture

The current implementation uses user-initiated API synchronization.

It does not yet include a complete webhook processing system or background synchronization worker.

These capabilities are planned for later sessions.

### 9.1 API synchronization versus webhooks

**API synchronization**

The Workbench explicitly requests the latest resource information from GitHub or GitLab.

Advantages:

- Straightforward implementation.
- Retrieves authoritative current provider information.
- Useful for manual refresh operations.

Limitation:

- The application does not automatically know when a provider resource changes.

**Webhook synchronization**

GitHub or GitLab sends an event to the Workbench when a supported provider action occurs.

Advantages:

- Faster awareness of provider changes.
- Less need for repeated polling.
- Enables automatic synchronization.

Additional responsibilities:

- Verify webhook authenticity.
- Handle duplicate event delivery.
- Handle out-of-order events.
- Process failures safely.
- Avoid blocking webhook delivery while performing lengthy work.

### 9.2 Proposed future webhook flow

The intended architecture is:

1. GitHub or GitLab sends a webhook.
2. The backend verifies the event's authenticity.
3. The backend identifies the provider and event type.
4. The event is checked for duplicate processing.
5. The backend identifies the affected tracked resource.
6. The application retrieves authoritative provider information when appropriate.
7. The existing provider adapter normalizes that information.
8. The database updates provider-owned fields only.
9. Workbench-owned fields remain unchanged.
10. Processing results are recorded for reliable recovery and debugging.

The existing synchronization and normalization logic should be reused wherever practical.

### 9.3 Event processing

Webhook requests should be acknowledged promptly.

If processing becomes lengthy or requires reliable retries, a background job or queue can be introduced.

The implementation should not introduce a complex distributed event-processing system without a demonstrated need.

### 9.4 Webhook event ordering

Events may arrive more than once or in a different order from the original provider actions.

Future processing must prevent older information from replacing newer information.

Fetching the current provider resource state, rather than blindly applying every event payload, is a preferred approach where practical.

**Implementation is deferred to Session 9.**

## 10. Confirmed Implementation Status

The following table records the findings from the Session 7 audit.

| Capability                                           | Status                |
| ---------------------------------------------------- | --------------------- |
| Repository API synchronization                       | Implemented           |
| Issue API synchronization                            | Implemented           |
| Pull-request API synchronization                     | Implemented           |
| GitHub and GitLab provider adapters                  | Implemented           |
| Shared normalized provider types                     | Implemented           |
| Repository ownership checks                          | Implemented           |
| Issue ownership checks                               | Implemented           |
| Pull-request ownership checks                        | Implemented           |
| Provider external-ID validation                      | Implemented           |
| Issue duplicate prevention                           | Implemented           |
| Pull-request duplicate prevention                    | Implemented           |
| Personal issue status preservation                   | Implemented           |
| Personal PR workflow status preservation             | Implemented           |
| Provider review-status normalization                 | Implemented           |
| Synchronization timestamps                           | Implemented           |
| Provider authentication and token handling           | Implemented           |
| Provider error handling                              | Implemented           |
| Individual adapter request timeouts                  | Implemented           |
| Unified synchronization architecture documentation   | Session 7 deliverable |
| Generic automatic retry for individual sync adapters | Not implemented       |
| Background synchronization workers                   | Deferred              |
| Webhook event verification and processing            | Deferred to Session 9 |
| Persistent webhook event deduplication               | Deferred to Session 9 |
| Out-of-order webhook protection                      | Deferred to Session 9 |

## 11. Architectural Decisions

The following decisions are established for the remaining integration work.

1. Retain the existing provider-specific adapters.
2. Reuse shared normalized types for GitHub and GitLab.
3. Keep provider-controlled and Workbench-controlled data separate.
4. Never overwrite personal workflow statuses during provider synchronization.
5. Preserve locally stored resources when provider synchronization fails.
6. Retain ownership validation for all resource synchronization operations.
7. Prevent duplicate tracked resources using provider identity and database protection.
8. Use authoritative provider data when refreshing provider-controlled fields.
9. Design webhook processing to reuse existing synchronization logic.
10. Introduce background processing and event deduplication when implementing the relevant future capabilities.
11. Avoid unnecessary architectural complexity.
12. Preserve working functionality and introduce changes incrementally.

## 12. Future Improvements

The following items may be considered when their corresponding implementation sessions begin:

- Shared retry and backoff strategy for provider synchronization.
- Background synchronization workers.
- GitHub and GitLab webhook integration.
- Persistent webhook event deduplication.
- Protection against out-of-order webhook events.
- Shared coordination for multi-instance token refresh.
- Shared persistent rate-limit coordination before production deployment.

These are future improvements, not reasons to rebuild the current synchronization implementation.

## 13. Session 7 Completion Checklist

- [x] Review repository synchronization implementation.
- [x] Review issue synchronization implementation.
- [x] Review pull-request synchronization implementation.
- [x] Review GitHub and GitLab provider adapters.
- [x] Review provider normalization.
- [x] Review OAuth connections and token management.
- [x] Verify synchronization route registration.
- [x] Review resource ownership validation.
- [x] Confirm issue personal-status preservation.
- [x] Confirm pull-request workflow-status preservation.
- [x] Review duplicate prevention.
- [x] Establish provider and Workbench data ownership.
- [x] Define synchronization conflict-resolution rules.
- [x] Review failure handling and recovery.
- [x] Distinguish existing API synchronization from future webhook synchronization.
- [x] Define the intended future webhook architecture.
- [ ] Add and review this architecture document.
- [ ] Review the final Git diff.
- [ ] Commit the Session 7 documentation.

**Session 7 outcome:** The existing GitHub and GitLab synchronization implementation has been reviewed. Data ownership, synchronization behaviour, duplicate prevention, conflict resolution, failure handling and the future webhook architecture have been documented. No unnecessary changes to the working synchronization implementation are required.

---

**Next session:** Session 8 — Background Jobs and Synchronization.

**Audit principle:** Build on the existing implementation. Keep provider data authoritative, preserve user-owned information, make synchronization recoverable, and introduce complexity only when the application needs it.
