import { config } from 'dotenv';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';

import { cleanupTestUser } from '../helpers/database.js';
import { registerAndLogin } from '../helpers/auth.js';

// Load the test database configuration before importing Prisma or Express.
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

const [{ default: app }, { prisma }] = await Promise.all([
  import('../../app.js'),
  import('../../lib/prisma.js'),
]);

const server = app.listen(0);

let baseUrl: string;
let userA: Awaited<ReturnType<typeof registerAndLogin>>;
let userB: Awaited<ReturnType<typeof registerAndLogin>>;

before(async () => {
  await new Promise<void>((resolve) => {
    server.once('listening', resolve);
  });

  const address = server.address();

  if (!address || typeof address === 'string') {
    throw new Error('Could not determine test server address');
  }

  baseUrl = `http://127.0.0.1:${address.port}`;

  userA = await registerAndLogin(
    baseUrl,
    `analytics-a-${randomUUID()}@example.com`,
  );

  userB = await registerAndLogin(
    baseUrl,
    `analytics-b-${randomUUID()}@example.com`,
  );
});

after(async () => {
  try {
    if (userA) {
      await cleanupTestUser(prisma, userA.id);
    }

    if (userB) {
      await cleanupTestUser(prisma, userB.id);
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

test('analytics aggregation, platform distribution and user isolation', async () => {
  // 1. Create two repositories belonging to User A.
  const githubRepository = await prisma.repository.create({
    data: {
      userId: userA.id,
      platform: 'GITHUB',
      externalId: `github-${randomUUID()}`,
      name: 'analytics-github',
      fullName: 'test-user/analytics-github',
      url: 'https://github.com/test-user/analytics-github',
      defaultBranch: 'main',
    },
  });

  const gitlabRepository = await prisma.repository.create({
    data: {
      userId: userA.id,
      platform: 'GITLAB',
      externalId: `gitlab-${randomUUID()}`,
      name: 'analytics-gitlab',
      fullName: 'test-group/analytics-gitlab',
      url: 'https://gitlab.com/test-group/analytics-gitlab',
      defaultBranch: 'main',
    },
  });

  // 2. Create one repository belonging to User B.
  const userBRepository = await prisma.repository.create({
    data: {
      userId: userB.id,
      platform: 'GITHUB',
      externalId: `github-${randomUUID()}`,
      name: 'another-users-repository',
      fullName: 'another-user/analytics',
      url: 'https://github.com/another-user/analytics',
      defaultBranch: 'main',
    },
  });

  // 3. Seed three issues with different personal statuses for User A.
  const issueStatuses = ['TODO', 'IN_PROGRESS', 'DONE'] as const;

  for (const [index, personalStatus] of issueStatuses.entries()) {
    await prisma.issue.create({
      data: {
        repositoryId: index === 0 ? githubRepository.id : gitlabRepository.id,
        externalId: `issue-${randomUUID()}`,
        title: `Analytics issue ${index + 1}`,
        platformStatus: 'OPEN',
        personalStatus,
        authorLogin: 'another-contributor',
      },
    });
  }

  // User B's issue must not appear in User A's analytics.
  await prisma.issue.create({
    data: {
      repositoryId: userBRepository.id,
      externalId: `issue-${randomUUID()}`,
      title: 'Another users issue',
      platformStatus: 'OPEN',
      personalStatus: 'TODO',
    },
  });

  // 4. Seed six pull requests covering every workflow status.
  const pullRequestData = [
    {
      platformStatus: 'OPEN',
      reviewStatus: 'PENDING',
      workflowStatus: 'TODO',
    },
    {
      platformStatus: 'OPEN',
      reviewStatus: 'APPROVED',
      workflowStatus: 'IN_PROGRESS',
    },
    {
      platformStatus: 'MERGED',
      reviewStatus: 'CHANGES_REQUESTED',
      workflowStatus: 'IN_REVIEW',
    },
    {
      platformStatus: 'MERGED',
      reviewStatus: 'COMMENTED',
      workflowStatus: 'CHANGES_REQUESTED',
    },
    {
      platformStatus: 'CLOSED',
      reviewStatus: 'PENDING',
      workflowStatus: 'MERGED',
    },
    {
      platformStatus: null,
      reviewStatus: 'APPROVED',
      workflowStatus: 'CLOSED',
    },
  ] as const;

  for (const [index, data] of pullRequestData.entries()) {
    await prisma.pullRequest.create({
      data: {
        repositoryId:
          index % 2 === 0 ? githubRepository.id : gitlabRepository.id,
        externalId: `pr-${randomUUID()}`,
        title: `Analytics pull request ${index + 1}`,
        platformStatus: data.platformStatus,
        reviewStatus: data.reviewStatus,
        workflowStatus: data.workflowStatus,
      },
    });
  }

  // User B's PR must not appear in User A's analytics.
  await prisma.pullRequest.create({
    data: {
      repositoryId: userBRepository.id,
      externalId: `pr-${randomUUID()}`,
      title: 'Another users pull request',
      platformStatus: 'OPEN',
      reviewStatus: 'PENDING',
      workflowStatus: 'TODO',
    },
  });

  // 5. Retrieve User A's analytics through the actual API.
  const response = await fetch(`${baseUrl}/api/v1/analytics`, {
    headers: {
      Origin: 'http://localhost:3000',
      Cookie: userA.cookie,
    },
  });

  assert.equal(response.status, 200);

  const result = await response.json();

  // Repository analytics.
  assert.equal(result.repositories.total, 2);

  assert.deepEqual(result.repositories.platformDistribution, [
    { platform: 'GITHUB', count: 1 },
    { platform: 'GITLAB', count: 1 },
  ]);

  // Issue analytics.
  assert.equal(result.issues.total, 3);

  assert.deepEqual(result.issues.statusDistribution, {
    TODO: 1,
    IN_PROGRESS: 1,
    DONE: 1,
  });

  assert.equal(result.issues.byRepository.length, 2);

  // Pull-request analytics.
  assert.equal(result.pullRequests.total, 6);

  assert.deepEqual(result.pullRequests.platformStatusDistribution, {
    OPEN: 2,
    MERGED: 2,
    CLOSED: 1,
    UNKNOWN: 1,
  });

  assert.deepEqual(result.pullRequests.reviewStatusDistribution, {
    PENDING: 2,
    APPROVED: 2,
    CHANGES_REQUESTED: 1,
    COMMENTED: 1,
  });

  assert.deepEqual(result.pullRequests.workflowStatusDistribution, {
    TODO: 1,
    IN_PROGRESS: 1,
    IN_REVIEW: 1,
    CHANGES_REQUESTED: 1,
    MERGED: 1,
    CLOSED: 1,
  });

  assert.equal(result.pullRequests.byRepository.length, 2);

  // 6. Verify User B only sees their own repository.
  const userBResponse = await fetch(`${baseUrl}/api/v1/analytics`, {
    headers: {
      Origin: 'http://localhost:3000',
      Cookie: userB.cookie,
    },
  });

  assert.equal(userBResponse.status, 200);

  const userBResult = await userBResponse.json();

  assert.equal(userBResult.repositories.total, 1);

  // Only one platform is tracked, so no platform distribution is needed.
  assert.equal(userBResult.repositories.platformDistribution, null);

  assert.equal(userBResult.issues.total, 1);
  assert.equal(userBResult.pullRequests.total, 1);

  // 7. Verify authentication is required.
  const unauthenticatedResponse = await fetch(`${baseUrl}/api/v1/analytics`, {
    headers: {
      Origin: 'http://localhost:3000',
    },
  });

  assert.equal(unauthenticatedResponse.status, 401);
});
