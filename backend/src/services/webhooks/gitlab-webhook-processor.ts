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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function getExternalId(value: unknown): string | null {
  if (typeof value === 'string' && value.trim()) {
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

async function processGitLabEvent(
  delivery: ClaimedWebhookDelivery,
): Promise<'PROCESSED' | 'IGNORED'> {
  const payload = delivery.payload;

  if (!isRecord(payload)) {
    return 'IGNORED';
  }

  const project = isRecord(payload.project) ? payload.project : null;

  const projectId = getExternalId(project?.id ?? payload.project_id);

  if (!projectId) {
    return 'IGNORED';
  }

  const repository = await prisma.repository.findFirst({
    where: {
      platform: 'GITLAB',
      externalId: projectId,
    },
    select: { id: true },
  });

  if (!repository) {
    return 'IGNORED';
  }

  switch (delivery.eventType) {
    case 'Push Hook':
    case 'Tag Push Hook': {
      await scheduleImmediateSync('REPOSITORY', repository.id);
      return 'PROCESSED';
    }

    case 'Issue Hook': {
      if (!isRecord(payload.object_attributes)) {
        return 'IGNORED';
      }

      const issueIid = getExternalId(payload.object_attributes.iid);

      if (!issueIid) {
        return 'IGNORED';
      }

      const issue = await prisma.issue.findFirst({
        where: {
          repositoryId: repository.id,
          externalId: issueIid,
        },
        select: { id: true },
      });

      if (!issue) {
        return 'IGNORED';
      }

      await scheduleImmediateSync('ISSUE', issue.id);
      return 'PROCESSED';
    }

    case 'Merge Request Hook': {
      if (!isRecord(payload.object_attributes)) {
        return 'IGNORED';
      }

      const mergeRequestIid = getExternalId(payload.object_attributes.iid);

      if (!mergeRequestIid) {
        return 'IGNORED';
      }

      const pullRequest = await prisma.pullRequest.findFirst({
        where: {
          repositoryId: repository.id,
          externalId: mergeRequestIid,
        },
        select: { id: true },
      });

      if (!pullRequest) {
        return 'IGNORED';
      }

      await scheduleImmediateSync('PULL_REQUEST', pullRequest.id);
      return 'PROCESSED';
    }

    case 'Note Hook': {
      if (
        !isRecord(payload.object_attributes) ||
        (!isRecord(payload.merge_request) && !isRecord(payload.issue))
      ) {
        return 'IGNORED';
      }

      if (payload.object_attributes.noteable_type === 'MergeRequest') {
        if (!isRecord(payload.merge_request)) {
          return 'IGNORED';
        }

        const iid = getExternalId(payload.merge_request.iid);

        if (!iid) {
          return 'IGNORED';
        }

        const pullRequest = await prisma.pullRequest.findFirst({
          where: {
            repositoryId: repository.id,
            externalId: iid,
          },
          select: { id: true },
        });

        if (!pullRequest) {
          return 'IGNORED';
        }

        await scheduleImmediateSync('PULL_REQUEST', pullRequest.id);
        return 'PROCESSED';
      }

      if (payload.object_attributes.noteable_type === 'Issue') {
        if (!isRecord(payload.issue)) {
          return 'IGNORED';
        }

        const iid = getExternalId(payload.issue.iid);

        if (!iid) {
          return 'IGNORED';
        }

        const issue = await prisma.issue.findFirst({
          where: {
            repositoryId: repository.id,
            externalId: iid,
          },
          select: { id: true },
        });

        if (!issue) {
          return 'IGNORED';
        }

        await scheduleImmediateSync('ISSUE', issue.id);
        return 'PROCESSED';
      }

      return 'IGNORED';
    }

    default:
      return 'IGNORED';
  }
}

async function processDelivery(
  delivery: ClaimedWebhookDelivery,
): Promise<void> {
  try {
    const status = await processGitLabEvent(delivery);

    await markWebhookDeliveryProcessed(delivery.id, delivery.lockedAt, status);

    console.info(
      `GitLab webhook ${status.toLowerCase()}: ${delivery.eventType} (${delivery.deliveryId})`,
    );
  } catch (error) {
    try {
      await markWebhookDeliveryFailed(
        delivery.id,
        delivery.lockedAt,
        error,
        getRetryDelay(delivery.attempts),
      );
    } catch (markError) {
      logSanitizedError(
        `Failed to update GitLab webhook delivery status: ${delivery.deliveryId}`,
        markError,
      );

      throw markError;
    }

    logSanitizedError(
      `GitLab webhook processing failed: ${delivery.deliveryId}`,
      error,
    );
  }
}

export async function processGitLabWebhookDeliveries(): Promise<void> {
  const recovered = await recoverStaleWebhookDeliveries(
    5 * 60 * 1000,
    'GITLAB',
  );

  if (recovered > 0) {
    console.warn(`Recovered ${recovered} abandoned GitLab webhook deliveries.`);
  }

  const deliveries = await claimDueWebhookDeliveries(
    WEBHOOK_BATCH_SIZE,
    'GITLAB',
  );

  if (deliveries.length === 0) {
    return;
  }

  console.info(`Processing ${deliveries.length} GitLab webhook deliveries.`);

  await Promise.all(deliveries.map(processDelivery));
}
