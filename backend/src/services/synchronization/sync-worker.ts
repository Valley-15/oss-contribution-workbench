import { prisma } from '../../lib/prisma.js';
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
      console.error(`Failed to renew job heartbeat: ${job.id}`, error);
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

    const result = await prisma.syncJob.updateMany({
      where: {
        id: job.id,
        status: 'RUNNING',
        lockedAt: job.lockedAt,
      },
      data: {
        status: 'PENDING',
        attempts: 0,
        nextRunAt: new Date(Date.now() + SYNC_INTERVAL_MS),
        lockedAt: null,
        heartbeatAt: null,
        completedAt: new Date(),
        lastError: null,
      },
    });

    if (result.count === 0) {
      console.warn(
        `Synchronization result ignored because job lock was lost: ${job.id}`,
      );
      return;
    }

    console.info(
      `Synchronization completed: ${job.resourceType} ${job.resourceId}`,
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Unknown synchronization error';

    const retryable = isRetryableError(error);
    const hasAttemptsRemaining = job.attempts < job.maxAttempts;
    const shouldRetry = retryable && hasAttemptsRemaining;

    const result = await prisma.syncJob.updateMany({
      where: {
        id: job.id,
        status: 'RUNNING',
        lockedAt: job.lockedAt,
      },
      data: {
        status: shouldRetry ? 'PENDING' : 'FAILED',
        nextRunAt: shouldRetry
          ? new Date(Date.now() + getRetryDelay(job.attempts))
          : new Date(),
        lockedAt: null,
        heartbeatAt: null,
        completedAt: shouldRetry ? null : new Date(),
        lastError: message,
      },
    });

    if (result.count === 0) {
      console.warn(
        `Failure result ignored because job lock was lost: ${job.id}`,
      );
      return;
    }

    if (shouldRetry) {
      console.warn(
        `Synchronization will retry in ${getRetryDelay(job.attempts) / 1000} seconds: ${job.resourceType} ${job.resourceId}`,
        error,
      );
    } else {
      console.error(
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
