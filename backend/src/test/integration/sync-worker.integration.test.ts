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

const [
  { prisma },
  { executeSyncJob },
  { reactivateFailedSyncJob, recoverStaleSyncJobs },
] = await Promise.all([
  import('../../lib/prisma.js'),
  import('../../services/synchronization/sync-worker.js'),
  import('../../services/synchronization/sync-job.service.js'),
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

test('manual sync reactivates a failed job and schedules its next run after 15 minutes', async () => {
  const resourceId = `failed-resource-${randomUUID()}`;
  const oldDate = new Date(Date.now() - 60 * 60 * 1000);

  const job = await prisma.syncJob.create({
    data: {
      resourceType: 'PULL_REQUEST',
      resourceId,
      status: 'FAILED',
      attempts: 5,
      maxAttempts: 5,
      rerunRequested: true,
      nextRunAt: oldDate,
      lockedAt: oldDate,
      heartbeatAt: oldDate,
      startedAt: oldDate,
      completedAt: oldDate,
      lastError: 'Previous synchronization failed.',
    },
  });

  syncJobIds.push(job.id);

  const beforeReactivation = Date.now();

  await reactivateFailedSyncJob(resourceId);

  const afterReactivation = Date.now();

  const updatedJob = await prisma.syncJob.findUnique({
    where: { id: job.id },
  });

  assert.ok(updatedJob);
  assert.equal(updatedJob.status, 'PENDING');
  assert.equal(updatedJob.attempts, 0);
  assert.equal(updatedJob.rerunRequested, false);
  assert.equal(updatedJob.lockedAt, null);
  assert.equal(updatedJob.heartbeatAt, null);
  assert.equal(updatedJob.startedAt, null);
  assert.equal(updatedJob.completedAt, null);
  assert.equal(updatedJob.lastError, null);

  assert.ok(
    updatedJob.nextRunAt.getTime() >= beforeReactivation + 15 * 60 * 1000,
  );

  assert.ok(
    updatedJob.nextRunAt.getTime() <= afterReactivation + 15 * 60 * 1000,
  );
});

test('manual sync does not modify pending or running jobs or create missing jobs', async () => {
  const pendingResourceId = `pending-resource-${randomUUID()}`;
  const runningResourceId = `running-resource-${randomUUID()}`;
  const missingResourceId = `missing-resource-${randomUUID()}`;

  const oldDate = new Date(Date.now() - 60 * 60 * 1000);

  const [pendingJob, runningJob] = await Promise.all([
    prisma.syncJob.create({
      data: {
        resourceType: 'REPOSITORY',
        resourceId: pendingResourceId,
        status: 'PENDING',
        attempts: 2,
        nextRunAt: oldDate,
        lastError: 'Existing pending job error.',
      },
    }),
    prisma.syncJob.create({
      data: {
        resourceType: 'ISSUE',
        resourceId: runningResourceId,
        status: 'RUNNING',
        attempts: 1,
        lockedAt: oldDate,
        heartbeatAt: oldDate,
        nextRunAt: oldDate,
      },
    }),
  ]);

  syncJobIds.push(pendingJob.id, runningJob.id);

  await reactivateFailedSyncJob(pendingResourceId);
  await reactivateFailedSyncJob(runningResourceId);
  await reactivateFailedSyncJob(missingResourceId);

  const [updatedPendingJob, updatedRunningJob, missingJob] = await Promise.all([
    prisma.syncJob.findUnique({ where: { id: pendingJob.id } }),
    prisma.syncJob.findUnique({ where: { id: runningJob.id } }),
    prisma.syncJob.findUnique({
      where: { resourceId: missingResourceId },
    }),
  ]);

  assert.ok(updatedPendingJob);
  assert.equal(updatedPendingJob.status, 'PENDING');
  assert.equal(updatedPendingJob.attempts, 2);
  assert.equal(updatedPendingJob.lastError, 'Existing pending job error.');
  assert.equal(updatedPendingJob.nextRunAt.getTime(), oldDate.getTime());

  assert.ok(updatedRunningJob);
  assert.equal(updatedRunningJob.status, 'RUNNING');
  assert.equal(updatedRunningJob.attempts, 1);
  assert.equal(updatedRunningJob.lockedAt?.getTime(), oldDate.getTime());

  assert.equal(missingJob, null);
});

test('stale jobs recover after restart while exhausted jobs become failed', async () => {
  const recoverableResourceId = `recoverable-${randomUUID()}`;
  const exhaustedResourceId = `exhausted-${randomUUID()}`;

  const staleDate = new Date(Date.now() - 11 * 60 * 1000);

  const [recoverableJob, exhaustedJob] = await Promise.all([
    prisma.syncJob.create({
      data: {
        resourceType: 'REPOSITORY',
        resourceId: recoverableResourceId,
        status: 'RUNNING',
        attempts: 1,
        maxAttempts: 5,
        lockedAt: staleDate,
        heartbeatAt: staleDate,
        startedAt: staleDate,
      },
    }),
    prisma.syncJob.create({
      data: {
        resourceType: 'ISSUE',
        resourceId: exhaustedResourceId,
        status: 'RUNNING',
        attempts: 5,
        maxAttempts: 5,
        lockedAt: staleDate,
        heartbeatAt: staleDate,
        startedAt: staleDate,
      },
    }),
  ]);

  syncJobIds.push(recoverableJob.id, exhaustedJob.id);

  const recoveredCount = await recoverStaleSyncJobs();

  assert.ok(recoveredCount >= 2);

  const [recoveredJob, failedJob] = await Promise.all([
    prisma.syncJob.findUnique({
      where: { id: recoverableJob.id },
    }),
    prisma.syncJob.findUnique({
      where: { id: exhaustedJob.id },
    }),
  ]);

  assert.ok(recoveredJob);
  assert.equal(recoveredJob.status, 'PENDING');
  assert.equal(recoveredJob.lockedAt, null);
  assert.equal(recoveredJob.heartbeatAt, null);
  assert.equal(recoveredJob.completedAt, null);
  const [dueCheck] = await prisma.$queryRaw<{ isDue: boolean }[]>`
    SELECT "nextRunAt" <= NOW() AS "isDue"
    FROM "SyncJob"
    WHERE "id" = ${recoverableJob.id}
  `;

  assert.equal(dueCheck.isDue, true);

  assert.ok(failedJob);
  assert.equal(failedJob.status, 'FAILED');
  assert.equal(failedJob.lockedAt, null);
  assert.equal(failedJob.heartbeatAt, null);
  assert.ok(failedJob.completedAt);
});
