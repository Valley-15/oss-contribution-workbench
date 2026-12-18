import { prisma } from '../../lib/prisma.js';

export async function discoverSyncJobs() {
  const [repositories, issues, pullRequests] = await Promise.all([
    prisma.repository.findMany({
      select: { id: true },
    }),
    prisma.issue.findMany({
      where: {
        externalId: { not: null },
        url: { not: null },
      },
      select: { id: true },
    }),
    prisma.pullRequest.findMany({
      where: {
        externalId: { not: null },
        url: { not: null },
      },
      select: { id: true },
    }),
  ]);

  const jobs = [
    ...repositories.map((resource) => ({
      resourceType: 'REPOSITORY' as const,
      resourceId: resource.id,
    })),
    ...issues.map((resource) => ({
      resourceType: 'ISSUE' as const,
      resourceId: resource.id,
    })),
    ...pullRequests.map((resource) => ({
      resourceType: 'PULL_REQUEST' as const,
      resourceId: resource.id,
    })),
  ];

  if (jobs.length === 0) {
    return 0;
  }

  const result = await prisma.syncJob.createMany({
    data: jobs,
    skipDuplicates: true,
  });

  return result.count;
}

export interface ClaimedSyncJob {
  id: string;
  resourceType: 'REPOSITORY' | 'ISSUE' | 'PULL_REQUEST';
  resourceId: string;
  attempts: number;
  maxAttempts: number;
  lockedAt: Date;
}

export async function claimDueSyncJobs(limit = 3): Promise<ClaimedSyncJob[]> {
  if (!Number.isInteger(limit) || limit < 1) {
    throw new Error('Job claim limit must be a positive integer.');
  }

  return prisma.$queryRaw<ClaimedSyncJob[]>`
    WITH due_jobs AS (
      SELECT "id"
      FROM "SyncJob"
      WHERE
        "status" = 'PENDING'::"SyncJobStatus"
        AND "nextRunAt" <= NOW()
      ORDER BY "nextRunAt" ASC
      LIMIT ${limit}
      FOR UPDATE SKIP LOCKED
    )
    UPDATE "SyncJob" AS job
    SET
      "status" = 'RUNNING'::"SyncJobStatus",
      "lockedAt" = NOW(),
      "heartbeatAt" = NOW(),
      "startedAt" = NOW(),
      "attempts" = job."attempts" + 1,
      "updatedAt" = NOW()
    FROM due_jobs
    WHERE job."id" = due_jobs."id"
    RETURNING
      job."id",
      job."resourceType",
      job."resourceId",
      job."attempts",
      job."maxAttempts",
      job."lockedAt"
  `;
}

export async function recoverStaleSyncJobs(
  leaseDurationMs = 10 * 60 * 1000,
): Promise<number> {
  if (!Number.isInteger(leaseDurationMs) || leaseDurationMs < 1) {
    throw new Error('Job lease duration must be a positive integer.');
  }

  return prisma.$executeRaw`
    UPDATE "SyncJob"
    SET
      "status" = CASE
        WHEN "attempts" >= "maxAttempts"
          THEN 'FAILED'::"SyncJobStatus"
        ELSE 'PENDING'::"SyncJobStatus"
      END,
      "nextRunAt" = CASE
        WHEN "attempts" >= "maxAttempts"
          THEN "nextRunAt"
        ELSE NOW()
      END,
      "lockedAt" = NULL,
      "heartbeatAt" = NULL,
      "completedAt" = CASE
        WHEN "attempts" >= "maxAttempts"
          THEN NOW()
        ELSE NULL
      END,
      "lastError" = CASE
        WHEN "attempts" >= "maxAttempts"
          THEN 'Job exhausted its attempts after its worker stopped unexpectedly.'
        ELSE 'Job recovered after its worker stopped unexpectedly.'
      END,
      "updatedAt" = NOW()
    WHERE
      "status" = 'RUNNING'::"SyncJobStatus"
      AND "lockedAt" IS NOT NULL
      AND COALESCE("heartbeatAt", "lockedAt") <= NOW() - (
        ${leaseDurationMs} * INTERVAL '1 millisecond'
      )
  `;
}

export async function scheduleImmediateSync(
  resourceType: 'REPOSITORY' | 'ISSUE' | 'PULL_REQUEST',
  resourceId: string,
): Promise<void> {
  // Atomically create or wake the synchronization job.
  //
  // PENDING: run immediately.
  // RUNNING: request another run after the current run finishes.
  // FAILED: reset the job and give it another opportunity.
  await prisma.$executeRaw`
    INSERT INTO "SyncJob" (
      "id",
      "resourceType",
      "resourceId",
      "nextRunAt",
      "updatedAt"
    )
    VALUES (
      gen_random_uuid()::text,
      ${resourceType}::"SyncResourceType",
      ${resourceId},
      NOW(),
      NOW()
    )
    ON CONFLICT ("resourceId")
    DO UPDATE SET
      "status" = CASE
        WHEN "SyncJob"."status" = 'FAILED'::"SyncJobStatus"
          THEN 'PENDING'::"SyncJobStatus"
        ELSE "SyncJob"."status"
      END,
      "attempts" = CASE
        WHEN "SyncJob"."status" = 'FAILED'::"SyncJobStatus"
          THEN 0
        ELSE "SyncJob"."attempts"
      END,
      "nextRunAt" = CASE
        WHEN "SyncJob"."status" IN (
          'PENDING'::"SyncJobStatus",
          'FAILED'::"SyncJobStatus"
        )
          THEN NOW()
        ELSE "SyncJob"."nextRunAt"
      END,
      "rerunRequested" = CASE
        WHEN "SyncJob"."status" = 'RUNNING'::"SyncJobStatus"
          THEN TRUE
        WHEN "SyncJob"."status" = 'FAILED'::"SyncJobStatus"
          THEN FALSE
        ELSE "SyncJob"."rerunRequested"
      END,
      "lockedAt" = CASE
        WHEN "SyncJob"."status" = 'FAILED'::"SyncJobStatus"
          THEN NULL
        ELSE "SyncJob"."lockedAt"
      END,
      "heartbeatAt" = CASE
        WHEN "SyncJob"."status" = 'FAILED'::"SyncJobStatus"
          THEN NULL
        ELSE "SyncJob"."heartbeatAt"
      END,
      "completedAt" = CASE
        WHEN "SyncJob"."status" = 'FAILED'::"SyncJobStatus"
          THEN NULL
        ELSE "SyncJob"."completedAt"
      END,
      "lastError" = CASE
        WHEN "SyncJob"."status" = 'FAILED'::"SyncJobStatus"
          THEN NULL
        ELSE "SyncJob"."lastError"
      END,
      "updatedAt" = NOW()
  `;
}

export async function reactivateFailedSyncJob(
  resourceId: string,
): Promise<void> {
  await prisma.syncJob.updateMany({
    where: {
      resourceId,
      status: 'FAILED',
    },
    data: {
      status: 'PENDING',
      attempts: 0,
      nextRunAt: new Date(Date.now() + 15 * 60 * 1000),
      rerunRequested: false,
      lockedAt: null,
      heartbeatAt: null,
      startedAt: null,
      completedAt: null,
      lastError: null,
    },
  });
}
