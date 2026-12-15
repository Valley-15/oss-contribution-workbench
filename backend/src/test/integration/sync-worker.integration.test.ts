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

const [{ prisma }, { executeSyncJob }] = await Promise.all([
  import('../../lib/prisma.js'),
  import('../../services/synchronization/sync-worker.js'),
]);

const syncJobIds: string[] = [];

after(async () => {
  try {
    if (syncJobIds.length > 0) {
      await prisma.syncJob.deleteMany({
        where: {
          id: { in: syncJobIds },
        },
      });
    }
  } finally {
    await prisma.$disconnect();
  }
});

test('sync worker stores a sanitized error when synchronization fails', async () => {
  const sensitiveError = 'Sensitive provider token: secret-test-token';
  const resourceId = `missing-repository-${randomUUID()}`;
  const lockedAt = new Date();

  const job = await prisma.syncJob.create({
    data: {
      resourceType: 'REPOSITORY',
      resourceId,
      status: 'RUNNING',
      attempts: 1,
      maxAttempts: 5,
      lockedAt,
      heartbeatAt: lockedAt,
    },
  });

  syncJobIds.push(job.id);

  await executeSyncJob({
    id: job.id,
    resourceType: 'REPOSITORY',
    resourceId,
    attempts: 1,
    maxAttempts: 5,
    lockedAt,
  });

  const updatedJob = await prisma.syncJob.findUnique({
    where: { id: job.id },
  });

  assert.ok(updatedJob);
  assert.equal(updatedJob.status, 'FAILED');
  assert.equal(
    updatedJob.lastError,
    'Synchronization failed. See server logs for details.',
  );
  assert.equal(updatedJob.lastError?.includes(sensitiveError), false);
  assert.equal(updatedJob.lockedAt, null);
  assert.equal(updatedJob.heartbeatAt, null);
  assert.ok(updatedJob.completedAt);
});
