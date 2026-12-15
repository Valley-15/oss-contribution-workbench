import { config } from 'dotenv';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, test } from 'node:test';

config({
  path: '.env.test',
  override: true,
});

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error('Test DATABASE_URL is not configured');
}

const databaseName = new URL(databaseUrl).pathname.slice(1);

if (databaseName !== 'oss_workbench_test') {
  throw new Error(
    `Unsafe test database: expected oss_workbench_test, received ${databaseName}`,
  );
}

const [{ prisma }, deliveryService] = await Promise.all([
  import('../../lib/prisma.js'),
  import('../../services/webhooks/webhook-delivery.service.js'),
]);

const deliveryIds: string[] = [];

async function createDelivery(options: {
  provider?: 'GITHUB' | 'GITLAB';
  status?: 'RECEIVED' | 'PROCESSING' | 'PROCESSED' | 'IGNORED' | 'FAILED';
  attempts?: number;
  maxAttempts?: number;
  lockedAt?: Date | null;
  nextAttemptAt?: Date | null;
}) {
  const deliveryId = `integration-${randomUUID()}`;
  deliveryIds.push(deliveryId);

  return prisma.webhookDelivery.create({
    data: {
      provider: options.provider ?? 'GITHUB',
      deliveryId,
      eventType: 'push',
      payload: { repository: { id: 123 } },
      status: options.status ?? 'RECEIVED',
      attempts: options.attempts ?? 0,
      maxAttempts: options.maxAttempts ?? 5,
      lockedAt: options.lockedAt ?? null,
      nextAttemptAt: options.nextAttemptAt ?? null,
    },
  });
}

after(async () => {
  try {
    if (deliveryIds.length > 0) {
      await prisma.webhookDelivery.deleteMany({
        where: {
          deliveryId: { in: deliveryIds },
        },
      });
    }
  } finally {
    await prisma.$disconnect();
  }
});

test('webhook delivery claiming, retries, recovery and lock ownership', async () => {
  // 1. Claim only due deliveries belonging to the requested provider.
  const githubDelivery = await createDelivery({
    provider: 'GITHUB',
  });

  await createDelivery({
    provider: 'GITLAB',
  });

  const claimed = await deliveryService.claimDueWebhookDeliveries(10, 'GITHUB');

  assert.equal(claimed.length, 1);
  assert.equal(claimed[0]?.id, githubDelivery.id);
  assert.equal(claimed[0]?.attempts, 1);
  assert.ok(claimed[0]?.lockedAt instanceof Date);

  const claimedRecord = await prisma.webhookDelivery.findUnique({
    where: { id: githubDelivery.id },
  });

  assert.equal(claimedRecord?.status, 'PROCESSING');
  assert.equal(claimedRecord?.attempts, 1);
  assert.ok(claimedRecord?.lockedAt);

  // A processing delivery must not be claimed again.
  const secondClaim = await deliveryService.claimDueWebhookDeliveries(
    10,
    'GITHUB',
  );

  assert.equal(secondClaim.length, 0);

  // 2. A stale worker must not mark a delivery as processed.
  const originalLock = claimed[0]!.lockedAt;
  const incorrectLock = new Date(originalLock.getTime() + 1000);

  await deliveryService.markWebhookDeliveryProcessed(
    githubDelivery.id,
    incorrectLock,
  );

  const afterStaleProcess = await prisma.webhookDelivery.findUnique({
    where: { id: githubDelivery.id },
  });

  assert.equal(afterStaleProcess?.status, 'PROCESSING');

  // The worker holding the correct lock can complete it.
  await deliveryService.markWebhookDeliveryProcessed(
    githubDelivery.id,
    originalLock,
  );

  const processedRecord = await prisma.webhookDelivery.findUnique({
    where: { id: githubDelivery.id },
  });

  assert.equal(processedRecord?.status, 'PROCESSED');
  assert.equal(processedRecord?.lockedAt, null);
  assert.ok(processedRecord?.processedAt);

  // 3. A failed delivery becomes eligible for another attempt.
  const retryDelivery = await createDelivery({
    status: 'FAILED',
    attempts: 1,
    nextAttemptAt: new Date(Date.now() - 60_000),
  });

  const retryClaim = await deliveryService.claimDueWebhookDeliveries(
    10,
    'GITHUB',
  );

  assert.equal(retryClaim.length, 1);
  assert.equal(retryClaim[0]?.id, retryDelivery.id);
  assert.equal(retryClaim[0]?.attempts, 2);

  // A stale worker must not overwrite the current worker's failure status.
  const retryLock = retryClaim[0]!.lockedAt;
  const wrongRetryLock = new Date(retryLock.getTime() + 1000);

  await deliveryService.markWebhookDeliveryFailed(
    retryDelivery.id,
    wrongRetryLock,
    new Error('Stale worker error'),
    60_000,
  );

  const afterStaleFailure = await prisma.webhookDelivery.findUnique({
    where: { id: retryDelivery.id },
  });

  assert.equal(afterStaleFailure?.status, 'PROCESSING');

  // The current worker can record the failure and schedule a retry.
  await deliveryService.markWebhookDeliveryFailed(
    retryDelivery.id,
    retryLock,
    new Error('Temporary provider failure'),
    60_000,
  );

  const failedRecord = await prisma.webhookDelivery.findUnique({
    where: { id: retryDelivery.id },
  });

  assert.equal(failedRecord?.status, 'FAILED');
  assert.equal(failedRecord?.lockedAt, null);
  assert.equal(
    failedRecord?.lastError,
    'Webhook processing failed. See server logs for details.',
  );
  assert.ok(failedRecord?.nextAttemptAt);
  assert.ok(failedRecord.nextAttemptAt.getTime() > Date.now());

  // A delivery scheduled for the future must not be claimed yet.
  const notDue = await deliveryService.claimDueWebhookDeliveries(10, 'GITHUB');

  assert.equal(notDue.length, 0);

  // 4. Exhausted deliveries must not receive another retry.
  const exhaustedDelivery = await createDelivery({
    status: 'FAILED',
    attempts: 4,
    maxAttempts: 5,
    nextAttemptAt: new Date(Date.now() - 60_000),
  });

  const exhaustedClaim = await deliveryService.claimDueWebhookDeliveries(
    10,
    'GITHUB',
  );

  assert.equal(exhaustedClaim.length, 1);
  assert.equal(exhaustedClaim[0]?.id, exhaustedDelivery.id);
  assert.equal(exhaustedClaim[0]?.attempts, 5);

  await deliveryService.markWebhookDeliveryFailed(
    exhaustedDelivery.id,
    exhaustedClaim[0]!.lockedAt,
    new Error('Final processing failure'),
    60_000,
  );

  const exhaustedRecord = await prisma.webhookDelivery.findUnique({
    where: { id: exhaustedDelivery.id },
  });

  assert.equal(exhaustedRecord?.status, 'FAILED');
  assert.equal(exhaustedRecord?.nextAttemptAt, null);

  // 5. Recover deliveries abandoned by stopped workers.
  const oldLock = new Date(Date.now() - 10_000);

  const recoverableDelivery = await createDelivery({
    status: 'PROCESSING',
    attempts: 1,
    maxAttempts: 5,
    lockedAt: oldLock,
  });

  const exhaustedRecoveryDelivery = await createDelivery({
    status: 'PROCESSING',
    attempts: 5,
    maxAttempts: 5,
    lockedAt: oldLock,
  });

  const recoveredCount = await deliveryService.recoverStaleWebhookDeliveries(
    1000,
    'GITHUB',
  );

  assert.equal(recoveredCount, 2);

  const recoveredRecord = await prisma.webhookDelivery.findUnique({
    where: { id: recoverableDelivery.id },
  });

  assert.equal(recoveredRecord?.status, 'FAILED');
  assert.equal(recoveredRecord?.lockedAt, null);
  assert.ok(recoveredRecord?.nextAttemptAt);
  assert.equal(
    recoveredRecord?.lastError,
    'Webhook delivery recovered after its worker stopped unexpectedly.',
  );

  const exhaustedRecoveryRecord = await prisma.webhookDelivery.findUnique({
    where: { id: exhaustedRecoveryDelivery.id },
  });

  assert.equal(exhaustedRecoveryRecord?.status, 'FAILED');
  assert.equal(exhaustedRecoveryRecord?.lockedAt, null);
  assert.equal(exhaustedRecoveryRecord?.nextAttemptAt, null);

  // 6. Invalid arguments must be rejected.
  await assert.rejects(deliveryService.claimDueWebhookDeliveries(0, 'GITHUB'), {
    message: 'Webhook claim limit must be a positive integer.',
  });

  await assert.rejects(
    deliveryService.recoverStaleWebhookDeliveries(0, 'GITHUB'),
    { message: 'Webhook lease duration must be a positive integer.' },
  );

  await assert.rejects(
    deliveryService.markWebhookDeliveryFailed(
      githubDelivery.id,
      originalLock,
      new Error('Invalid retry delay'),
      -1,
    ),
    { message: 'Webhook retry delay must be a non-negative integer.' },
  );
});
