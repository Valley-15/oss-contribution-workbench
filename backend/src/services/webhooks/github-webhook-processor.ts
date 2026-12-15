import { prisma } from '../../lib/prisma.js';
import { logSanitizedError } from '../../lib/safe-error-logger.js';
import {
  claimDueWebhookDeliveries,
  markWebhookDeliveryFailed,
  markWebhookDeliveryProcessed,
  recoverStaleWebhookDeliveries,
  type ClaimedWebhookDelivery,
} from './webhook-delivery.service.js';

import { scheduleImmediateSync } from '../synchronization/sync-job.service.js';

const WEBHOOK_BATCH_SIZE = 10;
const INITIAL_RETRY_DELAY_MS = 60 * 1000;
const MAX_RETRY_DELAY_MS = 60 * 60 * 1000;

const issueActions = new Set([
  'opened',
  'edited',
  'closed',
  'reopened',
  'assigned',
  'unassigned',
  'labeled',
  'unlabeled',
  'milestoned',
  'demilestoned',
  'transferred',
  'pinned',
  'unpinned',
  'locked',
  'unlocked',
]);

const pullRequestActions = new Set([
  'opened',
  'edited',
  'closed',
  'reopened',
  'synchronize',
  'ready_for_review',
  'converted_to_draft',
  'review_requested',
  'review_request_removed',
  'assigned',
  'unassigned',
  'labeled',
  'unlabeled',
]);

const reviewActions = new Set(['submitted', 'edited', 'dismissed']);

const repositoryActions = new Set([
  'created',
  'edited',
  'archived',
  'unarchived',
  'publicized',
  'privatized',
  'transferred',
  'renamed',
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function getExternalId(value: unknown): string | null {
  if (typeof value === 'string' && value.trim().length > 0) {
    return value.trim();
  }

  if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) {
    return String(value);
  }

  return null;
}

function getRetryDelay(attempts: number): number {
  return Math.min(
    INITIAL_RETRY_DELAY_MS * 2 ** Math.max(0, attempts - 1),
    MAX_RETRY_DELAY_MS,
  );
}

async function processGitHubEvent(
  delivery: ClaimedWebhookDelivery,
): Promise<'PROCESSED' | 'IGNORED'> {
  const payload = delivery.payload;

  if (!isRecord(payload) || !isRecord(payload.repository)) {
    return 'IGNORED';
  }

  const repositoryExternalId = getExternalId(payload.repository.id);

  if (!repositoryExternalId) {
    return 'IGNORED';
  }

  const repository = await prisma.repository.findFirst({
    where: {
      platform: 'GITHUB',
      externalId: repositoryExternalId,
    },
    select: {
      id: true,
    },
  });

  if (!repository) {
    return 'IGNORED';
  }

  switch (delivery.eventType) {
    case 'push': {
      await scheduleImmediateSync('REPOSITORY', repository.id);

      return 'PROCESSED';
    }

    case 'repository': {
      if (!delivery.action || !repositoryActions.has(delivery.action)) {
        return 'IGNORED';
      }

      await scheduleImmediateSync('REPOSITORY', repository.id);

      return 'PROCESSED';
    }

    case 'issues': {
      if (
        !delivery.action ||
        !issueActions.has(delivery.action) ||
        !isRecord(payload.issue)
      ) {
        return 'IGNORED';
      }

      const issueExternalId = getExternalId(payload.issue.id);

      if (!issueExternalId) {
        return 'IGNORED';
      }

      const issue = await prisma.issue.findFirst({
        where: {
          repositoryId: repository.id,
          externalId: issueExternalId,
        },
        select: {
          id: true,
        },
      });

      if (!issue) {
        return 'IGNORED';
      }

      await scheduleImmediateSync('ISSUE', issue.id);

      return 'PROCESSED';
    }

    case 'pull_request': {
      if (
        !delivery.action ||
        !pullRequestActions.has(delivery.action) ||
        !isRecord(payload.pull_request)
      ) {
        return 'IGNORED';
      }

      const pullRequestExternalId = getExternalId(payload.pull_request.id);

      if (!pullRequestExternalId) {
        return 'IGNORED';
      }

      const pullRequest = await prisma.pullRequest.findFirst({
        where: {
          repositoryId: repository.id,
          externalId: pullRequestExternalId,
        },
        select: {
          id: true,
        },
      });

      if (!pullRequest) {
        return 'IGNORED';
      }

      await scheduleImmediateSync('PULL_REQUEST', pullRequest.id);

      return 'PROCESSED';
    }

    case 'pull_request_review': {
      if (
        !delivery.action ||
        !reviewActions.has(delivery.action) ||
        !isRecord(payload.pull_request)
      ) {
        return 'IGNORED';
      }

      const pullRequestExternalId = getExternalId(payload.pull_request.id);

      if (!pullRequestExternalId) {
        return 'IGNORED';
      }

      const pullRequest = await prisma.pullRequest.findFirst({
        where: {
          repositoryId: repository.id,
          externalId: pullRequestExternalId,
        },
        select: {
          id: true,
        },
      });

      if (!pullRequest) {
        return 'IGNORED';
      }

      await scheduleImmediateSync('PULL_REQUEST', pullRequest.id);

      return 'PROCESSED';
    }

    default:
      return 'IGNORED';
  }
}

async function processDelivery(
  delivery: ClaimedWebhookDelivery,
): Promise<void> {
  try {
    const status = await processGitHubEvent(delivery);

    await markWebhookDeliveryProcessed(delivery.id, delivery.lockedAt, status);

    console.info(
      `GitHub webhook ${status.toLowerCase()}: ${delivery.eventType} (${delivery.deliveryId})`,
    );
  } catch (error) {
    const retryDelay = getRetryDelay(delivery.attempts);

    try {
      await markWebhookDeliveryFailed(
        delivery.id,
        delivery.lockedAt,
        error,
        retryDelay,
      );
    } catch (markError) {
      logSanitizedError(
        `Failed to update GitHub webhook delivery status: ${delivery.deliveryId}`,
        markError,
      );

      throw markError;
    }

    logSanitizedError(
      `GitHub webhook processing failed: ${delivery.deliveryId}`,
      error,
    );
  }
}

export async function processGitHubWebhookDeliveries(): Promise<void> {
  const recovered = await recoverStaleWebhookDeliveries(
    5 * 60 * 1000,
    'GITHUB',
  );

  if (recovered > 0) {
    console.warn(`Recovered ${recovered} abandoned webhook deliveries.`);
  }

  const deliveries = await claimDueWebhookDeliveries(
    WEBHOOK_BATCH_SIZE,
    'GITHUB',
  );

  if (deliveries.length === 0) {
    return;
  }

  console.info(`Processing ${deliveries.length} GitHub webhook deliveries.`);

  await Promise.all(deliveries.map((delivery) => processDelivery(delivery)));
}
