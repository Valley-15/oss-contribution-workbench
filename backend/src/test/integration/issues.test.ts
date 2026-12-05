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

let repositoryId: string;
let issueId: string;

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
    `issue-test-a-${randomUUID()}@example.com`,
  );

  userB = await registerAndLogin(
    baseUrl,
    `issue-test-b-${randomUUID()}@example.com`,
  );

  // Create a repository through the real API.
  const response = await fetch(`${baseUrl}/api/v1/repositories`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: 'http://localhost:3000',
      Cookie: userA.cookie,
    },
    body: JSON.stringify({
      platform: 'GITHUB',
      externalId: `issue-test-${randomUUID()}`,
      name: 'issue-test-repository',
      fullName: 'test-user/issue-test-repository',
      url: 'https://github.com/test-user/issue-test-repository',
      description: 'Repository for issue integration tests',
      defaultBranch: 'main',
    }),
  });

  assert.equal(response.status, 201);

  const result = await response.json();
  repositoryId = result.repository.id;

  // Seed an issue directly in PostgreSQL.
  // This avoids making the basic integration test depend on live provider APIs.
  const issue = await prisma.issue.create({
    data: {
      repositoryId,
      externalId: `issue-${randomUUID()}`,
      title: 'Integration test issue',
      description: 'Original provider description',
      url: 'https://github.com/test-user/issue-test-repository/issues/1',
      platformStatus: 'OPEN',
      personalStatus: 'TODO',
      labels: ['bug'],
      assignees: ['test-user'],
      authorLogin: 'test-author',
    },
  });

  issueId = issue.id;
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
    await new Promise<void>((resolve, reject) => {
      server.close((error) => {
        if (error) reject(error);
        else resolve();
      });
    });

    await prisma.$disconnect();
  }
});

test('issue retrieval, personal status, ownership and deletion', async () => {
  const userAHeaders = {
    Origin: 'http://localhost:3000',
    Cookie: userA.cookie,
  };

  const userBHeaders = {
    Origin: 'http://localhost:3000',
    Cookie: userB.cookie,
  };

  // 1. Retrieve the issue.
  const getResponse = await fetch(`${baseUrl}/api/v1/issues/${issueId}`, {
    headers: userAHeaders,
  });

  assert.equal(getResponse.status, 200);

  const getResult = await getResponse.json();

  assert.equal(getResult.issue.id, issueId);
  assert.equal(getResult.issue.title, 'Integration test issue');
  assert.equal(getResult.issue.platformStatus, 'OPEN');
  assert.equal(getResult.issue.personalStatus, 'TODO');

  // 2. Update the user's personal status.
  const progressResponse = await fetch(`${baseUrl}/api/v1/issues/${issueId}`, {
    method: 'PATCH',
    headers: {
      ...userAHeaders,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      personalStatus: 'IN_PROGRESS',
    }),
  });

  assert.equal(progressResponse.status, 200);

  const progressIssue = await prisma.issue.findUnique({
    where: { id: issueId },
  });

  assert.equal(progressIssue?.personalStatus, 'IN_PROGRESS');
  assert.equal(progressIssue?.platformStatus, 'OPEN');

  // 3. Mark the issue as completed.
  const doneResponse = await fetch(`${baseUrl}/api/v1/issues/${issueId}`, {
    method: 'PATCH',
    headers: {
      ...userAHeaders,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      personalStatus: 'DONE',
    }),
  });

  assert.equal(doneResponse.status, 200);

  const completedIssue = await prisma.issue.findUnique({
    where: { id: issueId },
  });

  assert.equal(completedIssue?.personalStatus, 'DONE');
  assert.equal(completedIssue?.platformStatus, 'OPEN');

  // 4. Verify that completing the issue creates an activity.
  const completionActivities = await prisma.activity.findMany({
    where: {
      userId: userA.id,
      issueId,
      type: 'ISSUE_COMPLETED',
    },
  });

  assert.equal(completionActivities.length, 1);

  // 5. Repeating DONE must not create another completion activity.
  const repeatedDoneResponse = await fetch(
    `${baseUrl}/api/v1/issues/${issueId}`,
    {
      method: 'PATCH',
      headers: {
        ...userAHeaders,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        personalStatus: 'DONE',
      }),
    },
  );

  assert.equal(repeatedDoneResponse.status, 200);

  const repeatedActivities = await prisma.activity.count({
    where: {
      userId: userA.id,
      issueId,
      type: 'ISSUE_COMPLETED',
    },
  });

  assert.equal(repeatedActivities, 1);

  // 6. Another user cannot retrieve the issue.
  const unauthorizedGet = await fetch(`${baseUrl}/api/v1/issues/${issueId}`, {
    headers: userBHeaders,
  });

  assert.equal(unauthorizedGet.status, 404);

  // 7. Another user cannot update the issue.
  const unauthorizedUpdate = await fetch(
    `${baseUrl}/api/v1/issues/${issueId}`,
    {
      method: 'PATCH',
      headers: {
        ...userBHeaders,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        personalStatus: 'TODO',
      }),
    },
  );

  assert.equal(unauthorizedUpdate.status, 404);

  // 8. Another user cannot delete the issue.
  const unauthorizedDelete = await fetch(
    `${baseUrl}/api/v1/issues/${issueId}`,
    {
      method: 'DELETE',
      headers: userBHeaders,
    },
  );

  assert.equal(unauthorizedDelete.status, 404);

  // 9. The original owner can delete the issue.
  const deleteResponse = await fetch(`${baseUrl}/api/v1/issues/${issueId}`, {
    method: 'DELETE',
    headers: userAHeaders,
  });

  assert.equal(deleteResponse.status, 204);

  // 10. Verify deletion in PostgreSQL.
  const deletedIssue = await prisma.issue.findUnique({
    where: { id: issueId },
  });

  assert.equal(deletedIssue, null);

  // The completion activity should remain, with its issue relation cleared.
  const preservedActivity = await prisma.activity.findUnique({
    where: { id: completionActivities[0].id },
  });

  assert.ok(preservedActivity);
  assert.equal(preservedActivity.issueId, null);
});
