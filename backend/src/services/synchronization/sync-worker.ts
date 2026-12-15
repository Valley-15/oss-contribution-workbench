import { prisma } from '../../lib/prisma.js';
import { logSanitizedError } from '../../lib/safe-error-logger.js';
import { AppError } from '../../lib/app-error.js';
import { SyncResourceType } from '../../generated/prisma/enums.js';

import { synchronizeRepository } from './repository-sync.service.js';
import { synchronizeIssue } from './issue-sync.service.js';
import { synchronizePullRequest } from './pull-request-sync.service.js';

import type { ClaimedSyncJob } from './sync-job.service.js';

const SYNC_INTERVAL_MS = 15 * 60 * 1000;
const INITIAL_RETRY_DELAY_MS = 60 * 1000;

async function synchronizeResource(job: ClaimedSyncJob): Promise<void> {
  switch (job.resourceType) {
    case SyncResourceType.REPOSITORY: {
      const repository = await prisma.repository.findUnique({
        where: { id: job.resourceId },
        select: { userId: true },
      });

      if (!repository) {
        throw new AppError(
          404,
          'REPOSITORY_NOT_FOUND',
          'Repository no longer exists.',
        );
      }

      await synchronizeRepository(job.resourceId, repository.userId);
      return;
    }

    case SyncResourceType.ISSUE: {
      const issue = await prisma.issue.findUnique({
        where: { id: job.resourceId },
        select: {
          repository: {
            select: { userId: true },
          },
        },
      });

      if (!issue) {
        throw new AppError(404, 'ISSUE_NOT_FOUND', 'Issue no longer exists.');
      }

      await synchronizeIssue(job.resourceId, issue.repository.userId);
      return;
    }

    case SyncResourceType.PULL_REQUEST: {
      const pullRequest = await prisma.pullRequest.findUnique({
        where: { id: job.resourceId },
        select: {
          repository: {
            select: { userId: true },
          },
        },
      });

      if (!pullRequest) {
        throw new AppError(
          404,
          'PULL_REQUEST_NOT_FOUND',
          'Pull request no longer exists.',
        );
      }

      await synchronizePullRequest(
        job.resourceId,
        pullRequest.repository.userId,
      );
      return;
    }
  }
}

function isRetryableError(error: unknown): boolean {
  if (!(error instanceof AppError)) {
    // Network errors and unexpected infrastructure errors may be temporary.
    return true;
  }

  return error.statusCode === 429 || error.statusCode >= 500;
}

function getRetryDelay(attempts: number): number {
  return INITIAL_RETRY_DELAY_MS * 2 ** (attempts - 1);
}

export async function executeSyncJob(job: ClaimedSyncJob): Promise<void> {
  let heartbeatStopped = false;
  let heartbeatTimer: ReturnType<typeof setTimeout> | undefined;

  async function renewHeartbeat(): Promise<void> {
    if (heartbeatStopped) {
      return;
    }

    try {
      const result = await prisma.syncJob.updateMany({
        where: {
          id: job.id,
          status: 'RUNNING',
          lockedAt: job.lockedAt,
        },
        data: {
          heartbeatAt: new Date(),
        },
      });

      if (result.count === 0) {
        console.warn(`Heartbeat stopped because job lock was lost: ${job.id}`);
        heartbeatStopped = true;
        return;
      }
    } catch (error) {
      logSanitizedError(`Failed to renew job heartbeat: ${job.id}`, error);
    }

    if (!heartbeatStopped) {
      heartbeatTimer = setTimeout(() => {
        void renewHeartbeat();
      }, 30 * 1000);
    }
  }

  heartbeatTimer = setTimeout(() => {
    void renewHeartbeat();
  }, 30 * 1000);

  try {
    await synchronizeResource(job);

    const result = await prisma.$executeRaw`
      UPDATE "SyncJob"
      SET
        "status" = 'PENDING'::"SyncJobStatus",
        "attempts" = 0,
        "nextRunAt" = CASE
          WHEN "rerunRequested" = TRUE THEN NOW()
          ELSE NOW() + (${SYNC_INTERVAL_MS} * INTERVAL '1 millisecond')
        END,
        "rerunRequested" = FALSE,
        "lockedAt" = NULL,
        "heartbeatAt" = NULL,
        "completedAt" = NOW(),
        "lastError" = NULL,
        "updatedAt" = NOW()
      WHERE
        "id" = ${job.id}
        AND "status" = 'RUNNING'::"SyncJobStatus"
        AND "lockedAt" = ${job.lockedAt}
    `;

    if (result === 0) {
      console.warn(
        `Synchronization result ignored because job lock was lost: ${job.id}`,
      );
      return;
    }

    console.info(
      `Synchronization completed: ${job.resourceType} ${job.resourceId}`,
    );
  } catch (error) {
    const message = 'Synchronization failed. See server logs for details.';

    const retryable = isRetryableError(error);
    const hasAttemptsRemaining = job.attempts < job.maxAttempts;
    const shouldRetry = retryable && hasAttemptsRemaining;

    const retryDelayMs = getRetryDelay(job.attempts);

    const result = await prisma.$queryRaw<
      {
        status: 'PENDING' | 'FAILED';
        rerunWasRequested: boolean;
      }[]
    >`
      WITH current_job AS (
        SELECT
          "id",
          "rerunRequested"
        FROM "SyncJob"
        WHERE
          "id" = ${job.id}
          AND "status" = 'RUNNING'::"SyncJobStatus"
          AND "lockedAt" = ${job.lockedAt}
        FOR UPDATE
      ),
      updated_job AS (
        UPDATE "SyncJob" AS job
        SET
          "status" = CASE
            WHEN current_job."rerunRequested" = TRUE OR ${shouldRetry}
              THEN 'PENDING'::"SyncJobStatus"
            ELSE 'FAILED'::"SyncJobStatus"
          END,
          "attempts" = CASE
            WHEN current_job."rerunRequested" = TRUE
              THEN 0
            ELSE job."attempts"
          END,
          "nextRunAt" = CASE
            WHEN current_job."rerunRequested" = TRUE
              THEN NOW()
            WHEN ${shouldRetry}
              THEN NOW() + (
                ${retryDelayMs} * INTERVAL '1 millisecond'
              )
            ELSE NOW()
          END,
          "rerunRequested" = FALSE,
          "lockedAt" = NULL,
          "heartbeatAt" = NULL,
          "completedAt" = CASE
            WHEN current_job."rerunRequested" = TRUE OR ${shouldRetry}
              THEN NULL
            ELSE NOW()
          END,
          "lastError" = ${message},
          "updatedAt" = NOW()
        FROM current_job
        WHERE job."id" = current_job."id"
        RETURNING
          job."status",
          current_job."rerunRequested" AS "rerunWasRequested"
      )
      SELECT "status", "rerunWasRequested"
      FROM updated_job
    `;

    if (result.length === 0) {
      console.warn(
        `Failure result ignored because job lock was lost: ${job.id}`,
      );
      return;
    }

    if (result[0].status === 'PENDING') {
      if (result[0].rerunWasRequested) {
        logSanitizedError(
          `Synchronization failed, but a requested rerun was scheduled immediately: ${job.resourceType} ${job.resourceId}`,
          error,
        );
      } else {
        logSanitizedError(
          `Synchronization will retry in ${retryDelayMs / 1000} seconds: ${job.resourceType} ${job.resourceId}`,
          error,
        );
      }
    } else {
      logSanitizedError(
        `Synchronization permanently failed: ${job.resourceType} ${job.resourceId}`,
        error,
      );
    }
  } finally {
    heartbeatStopped = true;

    if (heartbeatTimer !== undefined) {
      clearTimeout(heartbeatTimer);
    }
  }
}
