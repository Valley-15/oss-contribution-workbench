import { prisma } from '../../lib/prisma.js';

export interface ClaimedWebhookDelivery {
  id: string;
  provider: 'GITHUB' | 'GITLAB';
  deliveryId: string;
  eventType: string;
  action: string | null;
  payload: unknown;
  attempts: number;
  maxAttempts: number;
  lockedAt: Date;
}

export async function claimDueWebhookDeliveries(
  limit = 10,
  provider: 'GITHUB' | 'GITLAB' = 'GITHUB',
): Promise<ClaimedWebhookDelivery[]> {
  if (!Number.isInteger(limit) || limit < 1) {
    throw new Error('Webhook claim limit must be a positive integer.');
  }

  return prisma.$queryRaw<ClaimedWebhookDelivery[]>`
    WITH due_deliveries AS (
      SELECT "id"
      FROM "WebhookDelivery"
      WHERE
        "provider" = ${provider}::"WebhookProvider"
        AND "status" IN (
          'RECEIVED'::"WebhookDeliveryStatus",
          'FAILED'::"WebhookDeliveryStatus"
        )
        AND "attempts" < "maxAttempts"
        AND (
          "nextAttemptAt" IS NULL
          OR "nextAttemptAt" <= NOW()
        )
      ORDER BY "receivedAt" ASC
      LIMIT ${limit}
      FOR UPDATE SKIP LOCKED
    )
    UPDATE "WebhookDelivery" AS delivery
    SET
      "status" = 'PROCESSING'::"WebhookDeliveryStatus",
      "lockedAt" = NOW(),
      "attempts" = delivery."attempts" + 1,
      "updatedAt" = NOW()
    FROM due_deliveries
    WHERE delivery."id" = due_deliveries."id"
    RETURNING
      delivery."id",
      delivery."provider",
      delivery."deliveryId",
      delivery."eventType",
      delivery."action",
      delivery."payload",
      delivery."attempts",
      delivery."maxAttempts",
      delivery."lockedAt"
  `;
}

export async function recoverStaleWebhookDeliveries(
  leaseDurationMs = 5 * 60 * 1000,
  provider: 'GITHUB' | 'GITLAB' = 'GITHUB',
): Promise<number> {
  if (!Number.isInteger(leaseDurationMs) || leaseDurationMs < 1) {
    throw new Error('Webhook lease duration must be a positive integer.');
  }

  return prisma.$executeRaw`
    UPDATE "WebhookDelivery"
    SET
      "status" = 'FAILED'::"WebhookDeliveryStatus",
      "nextAttemptAt" = CASE
        WHEN "attempts" < "maxAttempts" THEN NOW()
        ELSE NULL
      END,
      "lockedAt" = NULL,
      "lastError" = 'Webhook delivery recovered after its worker stopped unexpectedly.',
      "updatedAt" = NOW()
      WHERE
        "provider" = ${provider}::"WebhookProvider"
        AND "status" = 'PROCESSING'::"WebhookDeliveryStatus"
      AND "lockedAt" IS NOT NULL
      AND "lockedAt" <= NOW() - (
        ${leaseDurationMs} * INTERVAL '1 millisecond'
      )
  `;
}

export async function markWebhookDeliveryProcessed(
  id: string,
  lockedAt: Date,
  status: 'PROCESSED' | 'IGNORED' = 'PROCESSED',
): Promise<void> {
  await prisma.webhookDelivery.updateMany({
    where: {
      id,
      status: 'PROCESSING',
      lockedAt,
    },
    data: {
      status,
      lockedAt: null,
      processedAt: new Date(),
      nextAttemptAt: null,
      lastError: null,
    },
  });
}

export async function markWebhookDeliveryFailed(
  id: string,
  lockedAt: Date,
  error: unknown,
  retryDelayMs: number,
): Promise<void> {
  if (!Number.isInteger(retryDelayMs) || retryDelayMs < 0) {
    throw new Error('Webhook retry delay must be a non-negative integer.');
  }

  const message =
    error instanceof Error ? error.message : 'Unknown webhook processing error';

  await prisma.$executeRaw`
    UPDATE "WebhookDelivery"
    SET
      "status" = 'FAILED'::"WebhookDeliveryStatus",
      "lockedAt" = NULL,
      "nextAttemptAt" = CASE
        WHEN "attempts" < "maxAttempts"
          THEN NOW() + (${retryDelayMs} * INTERVAL '1 millisecond')
        ELSE NULL
      END,
      "lastError" = ${message.slice(0, 10000)},
      "updatedAt" = NOW()
    WHERE
      "id" = ${id}
      AND "status" = 'PROCESSING'::"WebhookDeliveryStatus"
      AND "lockedAt" = ${lockedAt}
  `;
}
