# Phase 8 - Background Synchronization

**Project:** OSS Contribution Workbench
**Phase:** 8 - Background Synchronization
**Session:** 8 of 11
**Status:** Implementation, runtime verification and documentation completed
**Scope:** PostgreSQL-backed background synchronization for repositories, issues and pull requests

---

## 1. Objective

Implement a persistent background synchronization system that periodically synchronizes tracked resources without requiring users to trigger synchronization manually.

The objectives are to:

- Synchronize tracked repositories, issues and pull requests automatically.
- Store synchronization jobs persistently in PostgreSQL.
- Discover resources that require synchronization.
- Process jobs using a background worker.
- Prevent multiple workers from claiming the same job.
- Retry temporary failures using exponential backoff.
- Recover jobs abandoned after unexpected backend shutdowns.
- Shut down the scheduler gracefully.
- Reuse the existing synchronization services and provider integrations.

Unlike Phase 7, which focused on reviewing and documenting the synchronization architecture, Phase 8 implements the background synchronization infrastructure.

## 2. Architecture Overview

The background synchronization system uses PostgreSQL as its persistent job queue and a native Node.js timer to periodically trigger the scheduler.

The main components are:

- **SyncJob database model:** Stores synchronization jobs and their execution state.
- **Sync Job Service:** Discovers resources, creates jobs, claims due jobs and recovers stale jobs.
- **Sync Worker:** Executes synchronization jobs and handles success, failure and retries.
- **Sync Scheduler:** Coordinates discovery, recovery and job execution.
- **Server lifecycle integration:** Starts the scheduler when the backend starts and stops it during graceful shutdown.

The synchronization flow is:

1. The scheduler starts when the Express server begins listening.
2. The scheduler immediately runs its first processing cycle.
3. The job service discovers tracked repositories, issues and pull requests.
4. Missing jobs are inserted into PostgreSQL.
5. Stale jobs left behind by interrupted executions are recovered.
6. Due jobs are atomically claimed by the worker.
7. The worker invokes the appropriate synchronization service.
8. Successful jobs are scheduled for their next synchronization.
9. Temporary failures are retried according to the retry policy.
10. Permanent failures are marked as failed.

The scheduler repeats this process every 60 seconds.

## 3. Persistent Job Storage

Implementation:

- `backend/prisma/schema.prisma`
- `backend/prisma/migrations/20261202124645_add_background_sync_jobs/`
- `backend/prisma/migrations/20261202144010_add_sync_job_heartbeat/`

A new `SyncJob` model stores background synchronization jobs.

The model includes:

| Field          | Purpose                                          |
| -------------- | ------------------------------------------------ |
| `id`           | Unique job identifier                            |
| `resourceType` | Repository, issue or pull request                |
| `resourceId`   | ID of the resource being synchronized            |
| `status`       | Current job execution status                     |
| `nextRunAt`    | Time when the job becomes eligible for execution |
| `attempts`     | Number of execution attempts                     |
| `maxAttempts`  | Maximum permitted attempts                       |
| `lockedAt`     | Time when the job was claimed                    |
| `heartbeatAt`  | Last worker heartbeat                            |
| `startedAt`    | Time when execution started                      |
| `completedAt`  | Time of the last successful execution            |
| `lastError`    | Most recent execution or recovery error          |
| `createdAt`    | Job creation timestamp                           |
| `updatedAt`    | Last update timestamp                            |

### 3.1 Job types

The `SyncResourceType` enum supports:

- `REPOSITORY`
- `ISSUE`
- `PULL_REQUEST`

The `SyncJobStatus` enum supports:

- `PENDING`
- `RUNNING`
- `COMPLETED`
- `FAILED`

Successful recurring jobs return to `PENDING` with a future `nextRunAt` value.

### 3.2 Persistent queue

PostgreSQL is used as the queue instead of introducing an external queue service.

This provides:

- Persistent job storage across backend restarts.
- Shared job state across backend instances.
- Atomic job claiming.
- Recovery of interrupted jobs.

A unique constraint on `resourceId` prevents duplicate jobs for the same tracked resource.

## 4. Synchronization Job Discovery

Implementation:

- `backend/src/services/synchronization/sync-job.service.ts`

The discovery process identifies tracked resources belonging to users.

It discovers:

- Tracked repositories.
- Issues with an external ID and URL.
- Pull requests with an external ID and URL.

The service creates missing jobs using Prisma `createMany` with `skipDuplicates: true`.

This makes discovery safe to repeat without continuously creating duplicate jobs.

Resources are synchronized through their existing synchronization services rather than implementing provider API logic again.

## 5. Atomic Job Claiming

The job service claims due jobs using a PostgreSQL query with:

`FOR UPDATE SKIP LOCKED`

This prevents multiple workers from claiming the same job simultaneously.

During claiming, the service:

1. Selects eligible pending jobs.
2. Locks selected rows.
3. Marks the jobs as `RUNNING`.
4. Records the lock and heartbeat timestamps.
5. Records the execution start time.
6. Increments the attempt counter.

The worker processes a maximum batch of three jobs at a time.

This provides controlled concurrency without requiring Redis or another queue infrastructure.

## 6. Background Worker

Implementation:

- `backend/src/services/synchronization/sync-worker.ts`

The worker resolves the resource and its owner, then calls the appropriate reusable synchronization service.

The existing services are:

- `repository-sync.service.ts`
- `issue-sync.service.ts`
- `pull-request-sync.service.ts`

The worker does not simulate HTTP requests or create fake Express request and response objects.

It directly invokes the synchronization services.

### 6.1 Successful execution

After successful synchronization:

- The job is returned to `PENDING`.
- `nextRunAt` is scheduled 15 minutes into the future.
- The attempt counter is reset.
- Lock and heartbeat information is cleared.
- The completion timestamp is updated.
- The previous error is cleared.

This allows recurring synchronization without creating a new job for every execution.

### 6.2 Failure handling

The worker distinguishes temporary failures from permanent failures.

Temporary failures include:

- HTTP 429 rate-limit responses.
- HTTP 5xx server errors.
- Network and other non-application errors.

Permanent application errors, such as missing provider authentication or unavailable resources, are not repeatedly retried.

### 6.3 Retry policy

The maximum number of attempts is five.

The retry delay uses exponential backoff:

| Attempt | Retry delay      |
| ------- | ---------------- |
| 1       | 1 minute         |
| 2       | 2 minutes        |
| 3       | 4 minutes        |
| 4       | 8 minutes        |
| 5       | No further retry |

When the retry limit is exhausted, the job is marked `FAILED`.

## 7. Heartbeat and Stale Job Recovery

A worker periodically updates its heartbeat while processing a job.

Configuration:

- Heartbeat interval: 30 seconds.
- Stale job lease: 10 minutes.

If a backend process stops unexpectedly while a job is running, its heartbeat eventually becomes stale.

The job service checks for running jobs whose heartbeat or lock timestamp is older than the configured lease.

It then:

- Returns the job to `PENDING` if attempts remain.
- Marks the job `FAILED` if the retry limit has been exhausted.
- Clears the previous lock and heartbeat.
- Records a recovery diagnostic in `lastError`.

This prevents jobs from remaining permanently stuck in the `RUNNING` state after an interrupted execution.

## 8. Scheduler

Implementation:

- `backend/src/services/synchronization/sync-scheduler.ts`

The scheduler uses the native Node.js `setInterval` API.

Configuration:

| Setting                  | Value      |
| ------------------------ | ---------- |
| Scheduler interval       | 60 seconds |
| Job batch size           | 3          |
| Synchronization interval | 15 minutes |
| Stale job lease          | 10 minutes |
| Heartbeat interval       | 30 seconds |

Each scheduler cycle performs three operations:

1. Discover missing synchronization jobs.
2. Recover stale jobs.
3. Claim and execute due jobs.

The scheduler also prevents overlapping processing cycles within the same process.

It runs immediately on startup instead of waiting for the first 60-second interval.

No additional scheduler or queue dependency was introduced.

## 9. Server Lifecycle and Graceful Shutdown

Implementation:

- `backend/src/server.ts`

The scheduler starts after the Express server begins listening.

The server also handles `SIGINT` and `SIGTERM` shutdown signals.

During shutdown:

1. The application begins shutting down.
2. The HTTP server stops accepting new connections.
3. The scheduler stops its timer.
4. The scheduler waits for its active processing cycle to finish.
5. The Prisma database connection is disconnected.

This allows active synchronization work to finish before the backend exits.

If execution is interrupted unexpectedly, stale job recovery handles abandoned jobs when the scheduler starts again.

## 10. Data Ownership

Background synchronization reuses the existing synchronization services and preserves the ownership rules established in Phase 7.

Provider-owned information can be refreshed from GitHub or GitLab.

User-managed information must remain unchanged.

In particular:

- `Issue.personalStatus` remains user-managed.
- `PullRequest.workflowStatus` remains user-managed.

The background worker does not overwrite these fields during synchronization.

## 11. Runtime Verification

The background synchronization system was tested by running the backend using:

`npm run dev`

The runtime verification confirmed:

- The scheduler starts with the backend.
- Synchronization jobs are discovered and inserted.
- Repository synchronization executes successfully.
- Issue synchronization executes successfully.
- Pull-request synchronization executes successfully.
- Jobs are processed in batches.
- Normal API requests continue to work while background synchronization runs.
- Graceful shutdown stops the scheduler and closes the database connection.

Some repository jobs returned `GITHUB_NOT_CONNECTED` because the corresponding GitHub account was not connected.

These were expected authentication failures rather than scheduler failures.

### 11.1 Regression tests

The existing backend test suite was executed using:

`npm test`

Result:

- 73 tests passed.
- 0 tests failed.
- 0 tests skipped.

The backend production build was also verified using:

`npm run build`

The existing regression suite passed. It should not be interpreted as dedicated unit-test coverage of every new worker and scheduler behavior.

## 12. Limitations and Future Considerations

The current implementation provides persistent background synchronization without introducing unnecessary infrastructure.

Potential future improvements include:

- Requeueing previously failed jobs after a user reconnects a provider account.
- Adding dedicated automated tests for job claiming, retries and stale job recovery.
- Reviewing persistent rate limiting and other production deployment requirements.

These improvements are outside the current Phase 8 implementation scope.

## 13. Implementation Summary

Phase 8 introduces a PostgreSQL-backed background synchronization system for repositories, issues and pull requests.

The implementation reuses existing synchronization services, processes jobs through a controlled worker, retries temporary failures, recovers stale jobs and integrates scheduler shutdown with the Express server lifecycle.

The system was verified through runtime execution, existing regression tests and a successful production build.

**Phase 8 implementation and runtime verification completed.**
