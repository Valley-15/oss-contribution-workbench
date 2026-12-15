import { Prisma } from '../../generated/prisma/client.js';
import { config } from 'dotenv';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';

import { cleanupTestUser } from '../helpers/database.js';
import { registerAndLogin } from '../helpers/auth.js';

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

const [{ default: app }, { prisma }, githubProcessor, gitlabProcessor] =
  await Promise.all([
    import('../../app.js'),
    import('../../lib/prisma.js'),
    import('../../services/webhooks/github-webhook-processor.js'),
    import('../../services/webhooks/gitlab-webhook-processor.js'),
  ]);

const server = app.listen(0);

let baseUrl: string;
let user: Awaited<ReturnType<typeof registerAndLogin>>;

const deliveryIds: string[] = [];
const resourceIds: string[] = [];

before(async () => {
  await new Promise<void>((resolve) => {
    server.once('listening', resolve);
  });

  const address = server.address();

  if (!address || typeof address === 'string') {
    throw new Error('Could not determine test server address');
  }

  baseUrl = `http://127.0.0.1:${address.port}`;

  user = await registerAndLogin(
    baseUrl,
    `webhook-processors-${randomUUID()}@example.com`,
  );
});

after(async () => {
  try {
    if (deliveryIds.length > 0) {
      await prisma.webhookDelivery.deleteMany({
        where: { deliveryId: { in: deliveryIds } },
      });
    }

    if (resourceIds.length > 0) {
      await prisma.syncJob.deleteMany({
        where: { resourceId: { in: resourceIds } },
      });
    }

    if (user) {
      await cleanupTestUser(prisma, user.id);
    }
  } finally {
    server.closeAllConnections();

    await new Promise<void>((resolve, reject) => {
      server.close((error) => {
        if (error) reject(error);
        else resolve();
      });
    });

    await prisma.$disconnect();
  }
});

async function createRepository(
  platform: 'GITHUB' | 'GITLAB',
  externalId: string,
) {
  const suffix = randomUUID();

  const repository = await prisma.repository.create({
    data: {
      userId: user.id,
      platform,
      externalId,
      name: `webhook-test-${suffix}`,
      fullName:
        platform === 'GITHUB'
          ? `test-user/webhook-test-${suffix}`
          : `test-group/webhook-test-${suffix}`,
      url:
        platform === 'GITHUB'
          ? `https://github.com/test-user/webhook-test-${suffix}`
          : `https://gitlab.com/test-group/webhook-test-${suffix}`,
      description: 'Webhook processor integration test',
      defaultBranch: 'main',
    },
  });

  resourceIds.push(repository.id);

  return repository;
}

async function createDelivery(options: {
  provider: 'GITHUB' | 'GITLAB';
  eventType: string;
  action?: string | null;
  payload: Record<string, unknown>;
}) {
  const deliveryId = `processor-${randomUUID()}`;
  deliveryIds.push(deliveryId);

  return prisma.webhookDelivery.create({
    data: {
      provider: options.provider,
      deliveryId,
      eventType: options.eventType,
      action: options.action ?? null,
      payload: options.payload as Prisma.InputJsonValue,
    },
  });
}

async function createSyncResources(repositoryId: string, prefix: string) {
  const issue = await prisma.issue.create({
    data: {
      repositoryId,
      externalId: prefix,
      title: 'Webhook test issue',
      platformStatus: 'OPEN',
    },
  });

  const pullRequest = await prisma.pullRequest.create({
    data: {
      repositoryId,
      externalId: prefix,
      title: 'Webhook test pull request',
      platformStatus: 'OPEN',
    },
  });

  resourceIds.push(issue.id, pullRequest.id);

  return { issue, pullRequest };
}

test('GitHub and GitLab webhook processors schedule the correct synchronization jobs', async () => {
  // --------------------------------------------------
  // 1. Prepare GitHub resources and webhook deliveries.
  // --------------------------------------------------

  const githubRepositoryId = `gh-${randomUUID()}`;

  const githubRepository = await createRepository('GITHUB', githubRepositoryId);

  const githubResources = await createSyncResources(githubRepository.id, '501');

  const githubDeliveries = [
    await createDelivery({
      provider: 'GITHUB',
      eventType: 'push',
      payload: {
        repository: { id: githubRepositoryId },
      },
    }),

    await createDelivery({
      provider: 'GITHUB',
      eventType: 'issues',
      action: 'opened',
      payload: {
        repository: { id: githubRepositoryId },
        issue: { id: 501 },
      },
    }),

    await createDelivery({
      provider: 'GITHUB',
      eventType: 'pull_request',
      action: 'synchronize',
      payload: {
        repository: { id: githubRepositoryId },
        pull_request: { id: 501 },
      },
    }),

    await createDelivery({
      provider: 'GITHUB',
      eventType: 'pull_request_review',
      action: 'submitted',
      payload: {
        repository: { id: githubRepositoryId },
        pull_request: { id: 501 },
      },
    }),

    await createDelivery({
      provider: 'GITHUB',
      eventType: 'deployment_status',
      payload: {
        repository: { id: githubRepositoryId },
      },
    }),
  ];

  // --------------------------------------------------
  // 2. Process GitHub deliveries.
  // --------------------------------------------------

  await githubProcessor.processGitHubWebhookDeliveries();

  const githubDeliveryRecords = await prisma.webhookDelivery.findMany({
    where: {
      id: { in: githubDeliveries.map((delivery) => delivery.id) },
    },
  });

  const githubStatuses = new Map(
    githubDeliveryRecords.map((delivery) => [delivery.id, delivery.status]),
  );

  for (const delivery of githubDeliveries.slice(0, 4)) {
    assert.equal(githubStatuses.get(delivery.id), 'PROCESSED');
  }

  assert.equal(githubStatuses.get(githubDeliveries[4]!.id), 'IGNORED');

  // The push event schedules repository synchronization.
  // Issue and PR events schedule their respective synchronization jobs.
  const githubJobs = await prisma.syncJob.findMany({
    where: {
      resourceId: {
        in: [
          githubRepository.id,
          githubResources.issue.id,
          githubResources.pullRequest.id,
        ],
      },
    },
  });

  assert.equal(githubJobs.length, 3);

  assert.equal(
    githubJobs.find((job) => job.resourceId === githubRepository.id)
      ?.resourceType,
    'REPOSITORY',
  );

  assert.equal(
    githubJobs.find((job) => job.resourceId === githubResources.issue.id)
      ?.resourceType,
    'ISSUE',
  );

  assert.equal(
    githubJobs.find((job) => job.resourceId === githubResources.pullRequest.id)
      ?.resourceType,
    'PULL_REQUEST',
  );

  // --------------------------------------------------
  // 3. Prepare GitLab resources and webhook deliveries.
  // --------------------------------------------------

  const gitlabRepositoryId = `gl-${randomUUID()}`;

  const gitlabRepository = await createRepository('GITLAB', gitlabRepositoryId);

  const gitlabResources = await createSyncResources(gitlabRepository.id, '42');

  const gitlabDeliveries = [
    await createDelivery({
      provider: 'GITLAB',
      eventType: 'Push Hook',
      payload: {
        project: { id: gitlabRepositoryId },
      },
    }),

    await createDelivery({
      provider: 'GITLAB',
      eventType: 'Issue Hook',
      payload: {
        project: { id: gitlabRepositoryId },
        object_attributes: { iid: 42 },
      },
    }),

    await createDelivery({
      provider: 'GITLAB',
      eventType: 'Merge Request Hook',
      payload: {
        project: { id: gitlabRepositoryId },
        object_attributes: { iid: 42 },
      },
    }),

    await createDelivery({
      provider: 'GITLAB',
      eventType: 'Note Hook',
      payload: {
        project: { id: gitlabRepositoryId },
        object_attributes: {
          noteable_type: 'Issue',
        },
        issue: { iid: 42 },
      },
    }),

    await createDelivery({
      provider: 'GITLAB',
      eventType: 'Note Hook',
      payload: {
        project: { id: gitlabRepositoryId },
        object_attributes: {
          noteable_type: 'MergeRequest',
        },
        merge_request: { iid: 42 },
      },
    }),

    await createDelivery({
      provider: 'GITLAB',
      eventType: 'Wiki Page Hook',
      payload: {
        project: { id: gitlabRepositoryId },
      },
    }),
  ];

  // --------------------------------------------------
  // 4. Process GitLab deliveries.
  // --------------------------------------------------

  await gitlabProcessor.processGitLabWebhookDeliveries();

  const gitlabDeliveryRecords = await prisma.webhookDelivery.findMany({
    where: {
      id: { in: gitlabDeliveries.map((delivery) => delivery.id) },
    },
  });

  const gitlabStatuses = new Map(
    gitlabDeliveryRecords.map((delivery) => [delivery.id, delivery.status]),
  );

  for (const delivery of gitlabDeliveries.slice(0, 5)) {
    assert.equal(gitlabStatuses.get(delivery.id), 'PROCESSED');
  }

  assert.equal(gitlabStatuses.get(gitlabDeliveries[5]!.id), 'IGNORED');

  const gitlabJobs = await prisma.syncJob.findMany({
    where: {
      resourceId: {
        in: [
          gitlabRepository.id,
          gitlabResources.issue.id,
          gitlabResources.pullRequest.id,
        ],
      },
    },
  });

  assert.equal(gitlabJobs.length, 3);

  assert.equal(
    gitlabJobs.find((job) => job.resourceId === gitlabRepository.id)
      ?.resourceType,
    'REPOSITORY',
  );

  assert.equal(
    gitlabJobs.find((job) => job.resourceId === gitlabResources.issue.id)
      ?.resourceType,
    'ISSUE',
  );

  assert.equal(
    gitlabJobs.find((job) => job.resourceId === gitlabResources.pullRequest.id)
      ?.resourceType,
    'PULL_REQUEST',
  );

  // --------------------------------------------------
  // 5. Verify failures are recorded and scheduled for retry.
  // --------------------------------------------------

  const failingDelivery = await createDelivery({
    provider: 'GITHUB',
    eventType: 'push',
    payload: {
      repository: { id: githubRepositoryId },
    },
  });

  const originalFindFirst = prisma.repository.findFirst;

  prisma.repository.findFirst = (async () => {
    throw new Error('Simulated database failure');
  }) as unknown as typeof prisma.repository.findFirst;

  try {
    await githubProcessor.processGitHubWebhookDeliveries();
  } finally {
    prisma.repository.findFirst = originalFindFirst;
  }

  const failedRecord = await prisma.webhookDelivery.findUnique({
    where: { id: failingDelivery.id },
  });

  assert.equal(failedRecord?.status, 'FAILED');
  assert.equal(failedRecord?.attempts, 1);
  assert.equal(
    failedRecord?.lastError,
    'Webhook processing failed. See server logs for details.',
  );
  assert.ok(failedRecord?.nextAttemptAt);
  assert.ok(failedRecord.nextAttemptAt.getTime() > Date.now());
});
