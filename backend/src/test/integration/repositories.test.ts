import { config } from 'dotenv';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';

// Load test configuration before importing the application or Prisma.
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

// Dynamic imports ensure test environment variables are loaded first.
const [{ default: app }, { prisma }] = await Promise.all([
  import('../../app.js'),
  import('../../lib/prisma.js'),
]);

import { cleanupTestUser } from '../helpers/database.js';
import { registerAndLogin } from '../helpers/auth.js';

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
    `repository-test-a-${randomUUID()}@example.com`,
  );

  userB = await registerAndLogin(
    baseUrl,
    `repository-test-b-${randomUUID()}@example.com`,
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

test('repository tracking, duplicate prevention, ownership, updates and deletion', async () => {
  const repositoryData = {
    platform: 'GITHUB',
    externalId: `test-${randomUUID()}`,
    name: 'integration-test',
    fullName: 'test-user/integration-test',
    url: 'https://github.com/test-user/integration-test',
    description: 'Original description',
    defaultBranch: 'main',
  };

  const userAHeaders = {
    'Content-Type': 'application/json',
    Origin: 'http://localhost:3000',
    Cookie: userA.cookie,
  };

  const userBHeaders = {
    'Content-Type': 'application/json',
    Origin: 'http://localhost:3000',
    Cookie: userB.cookie,
  };

  // 1. Track a repository.
  const createResponse = await fetch(`${baseUrl}/api/v1/repositories`, {
    method: 'POST',
    headers: userAHeaders,
    body: JSON.stringify(repositoryData),
  });

  assert.equal(createResponse.status, 201);

  const created = await createResponse.json();

  assert.equal(created.message, 'Repository created successfully');
  assert.ok(created.repository.id);
  assert.equal(created.repository.name, 'integration-test');
  assert.equal(created.repository.platform, 'GITHUB');
  assert.equal(created.activity.type, 'REPOSITORY_ADDED');

  const repositoryId = created.repository.id;

  // 2. Verify the actual database record.
  const storedRepository = await prisma.repository.findUnique({
    where: { id: repositoryId },
  });

  assert.ok(storedRepository);
  assert.equal(storedRepository.userId, userA.id);
  assert.equal(storedRepository.externalId, repositoryData.externalId);

  // 3. Verify the activity was created.
  const activity = await prisma.activity.findFirst({
    where: {
      userId: userA.id,
      repositoryId,
      type: 'REPOSITORY_ADDED',
    },
  });

  assert.ok(activity);

  // 4. Attempt duplicate tracking.
  const duplicateResponse = await fetch(`${baseUrl}/api/v1/repositories`, {
    method: 'POST',
    headers: userAHeaders,
    body: JSON.stringify(repositoryData),
  });

  assert.equal(duplicateResponse.status, 409);

  const duplicateResult = await duplicateResponse.json();

  assert.equal(duplicateResult.error.code, 'REPOSITORY_ALREADY_EXISTS');

  // 5. Retrieve the repository by ID.
  const getResponse = await fetch(
    `${baseUrl}/api/v1/repositories/${repositoryId}`,
    {
      headers: userAHeaders,
    },
  );

  assert.equal(getResponse.status, 200);

  const getResult = await getResponse.json();

  assert.equal(getResult.repository.id, repositoryId);
  assert.equal(getResult.repository.description, 'Original description');

  // 6. Verify the repository appears in the owner's repository list.
  const listResponse = await fetch(`${baseUrl}/api/v1/repositories`, {
    headers: userAHeaders,
  });

  assert.equal(listResponse.status, 200);

  const listResult = await listResponse.json();

  assert.ok(
    listResult.repositories.some(
      (repository: { id: string }) => repository.id === repositoryId,
    ),
  );

  // 7. Verify another user cannot see the repository in their list.
  const otherUserListResponse = await fetch(`${baseUrl}/api/v1/repositories`, {
    headers: userBHeaders,
  });

  assert.equal(otherUserListResponse.status, 200);

  const otherUserListResult = await otherUserListResponse.json();

  assert.equal(
    otherUserListResult.repositories.some(
      (repository: { id: string }) => repository.id === repositoryId,
    ),
    false,
  );

  // 8. Update repository metadata.
  const updateResponse = await fetch(
    `${baseUrl}/api/v1/repositories/${repositoryId}`,
    {
      method: 'PATCH',
      headers: userAHeaders,
      body: JSON.stringify({
        description: 'Updated integration test description',
        defaultBranch: 'develop',
      }),
    },
  );

  assert.equal(updateResponse.status, 200);

  const updateResult = await updateResponse.json();

  assert.equal(updateResult.message, 'Repository updated successfully');
  assert.equal(
    updateResult.repository.description,
    'Updated integration test description',
  );
  assert.equal(updateResult.repository.defaultBranch, 'develop');

  // 9. Verify updated metadata persisted in PostgreSQL.
  const updatedRepository = await prisma.repository.findUnique({
    where: { id: repositoryId },
  });

  assert.ok(updatedRepository);

  assert.equal(
    updatedRepository.description,
    'Updated integration test description',
  );

  assert.equal(updatedRepository.defaultBranch, 'develop');

  // 10. Another user cannot retrieve this repository.
  const unauthorizedGet = await fetch(
    `${baseUrl}/api/v1/repositories/${repositoryId}`,
    {
      headers: userBHeaders,
    },
  );

  assert.equal(unauthorizedGet.status, 404);

  // 11. Another user cannot update this repository.
  const unauthorizedUpdate = await fetch(
    `${baseUrl}/api/v1/repositories/${repositoryId}`,
    {
      method: 'PATCH',
      headers: userBHeaders,
      body: JSON.stringify({
        name: 'unauthorized-update',
      }),
    },
  );

  assert.equal(unauthorizedUpdate.status, 404);

  // Verify unauthorized update did not modify the database.
  const repositoryAfterUnauthorizedUpdate = await prisma.repository.findUnique({
    where: { id: repositoryId },
  });

  assert.ok(repositoryAfterUnauthorizedUpdate);

  assert.equal(repositoryAfterUnauthorizedUpdate.name, 'integration-test');

  assert.equal(
    repositoryAfterUnauthorizedUpdate.description,
    'Updated integration test description',
  );

  // 12. Another user cannot delete this repository.
  const unauthorizedDelete = await fetch(
    `${baseUrl}/api/v1/repositories/${repositoryId}`,
    {
      method: 'DELETE',
      headers: userBHeaders,
    },
  );

  assert.equal(unauthorizedDelete.status, 404);

  // 13. The original owner can untrack the repository.
  const deleteResponse = await fetch(
    `${baseUrl}/api/v1/repositories/${repositoryId}`,
    {
      method: 'DELETE',
      headers: userAHeaders,
    },
  );

  assert.equal(deleteResponse.status, 204);

  // 14. Verify the repository was deleted from PostgreSQL.
  const deletedRepository = await prisma.repository.findUnique({
    where: { id: repositoryId },
  });

  assert.equal(deletedRepository, null);

  // 15. Activities should remain, with their repository relationship cleared.
  const preservedActivity = await prisma.activity.findUnique({
    where: { id: activity.id },
  });

  assert.ok(preservedActivity);
  assert.equal(preservedActivity.repositoryId, null);

  // 16. Deleting the same repository again should return 404.
  const secondDeleteResponse = await fetch(
    `${baseUrl}/api/v1/repositories/${repositoryId}`,
    {
      method: 'DELETE',
      headers: userAHeaders,
    },
  );

  assert.equal(secondDeleteResponse.status, 404);
});
