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

// Use a deterministic encryption key for test-only OAuth tokens.
process.env.OAUTH_ENCRYPTION_KEY = Buffer.alloc(32, 1).toString('base64');

const [{ default: app }, { prisma }, { encryptOAuthToken }] = await Promise.all(
  [
    import('../../app.js'),
    import('../../lib/prisma.js'),
    import('../../services/oauth-token-encryption.js'),
  ],
);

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
    `issue-provider-a-${randomUUID()}@example.com`,
  );

  userB = await registerAndLogin(
    baseUrl,
    `issue-provider-b-${randomUUID()}@example.com`,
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

test('GitHub and GitLab issue creation and GitHub synchronization', async (t) => {
  const userHeaders = {
    Origin: 'http://localhost:3000',
    Cookie: userA.cookie,
  };

  const githubRepositoryName = `github-${randomUUID()}`;
  const gitlabRepositoryName = `gitlab-${randomUUID()}`;

  // Save the original Prisma methods so they can be restored.
  const originalGitHubFindUnique = prisma.gitHubConnection.findUnique;
  const originalGitLabFindUnique = prisma.gitLabConnection.findUnique;

  // Mock OAuth connection lookups.
  // These return encrypted test tokens without creating real OAuth connections.
  prisma.gitHubConnection.findUnique = (async () => ({
    accessTokenEncrypted: encryptOAuthToken(
      'test-github-access-token',
      'GITHUB',
    ),
    refreshTokenEncrypted: null,
    tokenExpiresAt: null,
    refreshTokenExpiresAt: null,
  })) as unknown as typeof prisma.gitHubConnection.findUnique;

  prisma.gitLabConnection.findUnique = (async () => ({
    accessTokenEncrypted: encryptOAuthToken('test-gitlab-access-token'),
    tokenExpiresAt: new Date(Date.now() + 10 * 60 * 1000),
  })) as unknown as typeof prisma.gitLabConnection.findUnique;

  const githubResponses: unknown[] = [];
  const gitlabResponses: unknown[] = [];

  const githubRequests: string[] = [];
  const gitlabRequests: string[] = [];

  const originalFetch = globalThis.fetch;

  function jsonResponse(data: unknown): Response {
    return new Response(JSON.stringify(data), {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
      },
    });
  }

  // Mock only provider API requests.
  // Requests to the local Express application still use real fetch.
  t.mock.method(
    globalThis,
    'fetch',
    async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const url =
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.toString()
            : input.url;

      if (url.startsWith('https://api.github.com/')) {
        githubRequests.push(url);

        const response = githubResponses.shift();

        assert.notEqual(
          response,
          undefined,
          `Unexpected GitHub API request: ${url}`,
        );

        return jsonResponse(response);
      }

      if (url.startsWith('https://gitlab.com/api/v4/')) {
        gitlabRequests.push(url);

        const response = gitlabResponses.shift();

        assert.notEqual(
          response,
          undefined,
          `Unexpected GitLab API request: ${url}`,
        );

        return jsonResponse(response);
      }

      return originalFetch(input, init);
    },
  );

  try {
    // 1. Create a GitHub repository through the actual API.
    const githubRepositoryResponse = await originalFetch(
      `${baseUrl}/api/v1/repositories`,
      {
        method: 'POST',
        headers: {
          ...userHeaders,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          platform: 'GITHUB',
          externalId: `github-${randomUUID()}`,
          name: githubRepositoryName,
          fullName: `test-user/${githubRepositoryName}`,
          url: `https://github.com/test-user/${githubRepositoryName}`,
          description: 'GitHub provider integration test',
          defaultBranch: 'main',
        }),
      },
    );

    assert.equal(githubRepositoryResponse.status, 201);

    const githubRepositoryResult = await githubRepositoryResponse.json();

    // 2. Create a GitLab repository through the actual API.
    const gitlabRepositoryResponse = await originalFetch(
      `${baseUrl}/api/v1/repositories`,
      {
        method: 'POST',
        headers: {
          ...userHeaders,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          platform: 'GITLAB',
          externalId: `gitlab-${randomUUID()}`,
          name: gitlabRepositoryName,
          fullName: `group/subgroup/${gitlabRepositoryName}`,
          url: `https://gitlab.com/group/subgroup/${gitlabRepositoryName}`,
          description: 'GitLab provider integration test',
          defaultBranch: 'main',
        }),
      },
    );

    assert.equal(gitlabRepositoryResponse.status, 201);

    const gitlabRepositoryResult = await gitlabRepositoryResponse.json();

    // 3. Mock the first GitHub issue response.
    githubResponses.push({
      number: 101,
      title: 'Add authentication feature',
      body: 'Implement user authentication.',
      html_url: `https://github.com/test-user/${githubRepositoryName}/issues/101`,
      state: 'open',
      created_at: '2026-11-01T10:00:00.000Z',
      updated_at: '2026-11-02T10:00:00.000Z',
      user: { login: 'github-author' },
      labels: [{ name: 'enhancement' }, { name: 'backend' }],
      assignees: [{ login: 'developer-one' }],
    });

    // 4. Track the GitHub issue through the actual API.
    const githubIssueResponse = await originalFetch(
      `${baseUrl}/api/v1/issues`,
      {
        method: 'POST',
        headers: {
          ...userHeaders,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          url: `https://github.com/test-user/${githubRepositoryName}/issues/101`,
        }),
      },
    );

    assert.equal(githubIssueResponse.status, 201);

    const githubIssueResult = await githubIssueResponse.json();
    const githubIssueId = githubIssueResult.issue.id;

    assert.equal(githubIssueResult.message, 'Issue tracking started');
    assert.equal(githubIssueResult.issue.title, 'Add authentication feature');
    assert.equal(githubIssueResult.issue.platformStatus, 'OPEN');
    assert.equal(githubIssueResult.issue.personalStatus, 'TODO');
    assert.deepEqual(githubIssueResult.issue.labels, [
      'enhancement',
      'backend',
    ]);
    assert.deepEqual(githubIssueResult.issue.assignees, ['developer-one']);
    assert.equal(githubIssueResult.issue.authorLogin, 'github-author');

    assert.equal(githubIssueResult.activity.type, 'ISSUE_TRACKED');

    assert.ok(
      githubRequests[0]?.includes(
        `/repos/test-user/${githubRepositoryName}/issues/101`,
      ),
    );

    // 5. Verify the GitHub issue was saved in PostgreSQL.
    const storedGitHubIssue = await prisma.issue.findUnique({
      where: { id: githubIssueId },
    });

    assert.ok(storedGitHubIssue);
    assert.equal(
      storedGitHubIssue.repositoryId,
      githubRepositoryResult.repository.id,
    );

    // 6. Duplicate issue tracking must be rejected.
    const duplicateResponse = await originalFetch(`${baseUrl}/api/v1/issues`, {
      method: 'POST',
      headers: {
        ...userHeaders,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        url: `https://github.com/test-user/${githubRepositoryName}/issues/101`,
      }),
    });

    assert.equal(duplicateResponse.status, 409);

    const duplicateResult = await duplicateResponse.json();

    assert.equal(duplicateResult.error.code, 'ISSUE_ALREADY_TRACKED');

    // The duplicate check should happen before another provider request.
    assert.equal(githubRequests.length, 1);

    // 7. Update personal status before synchronization.
    const personalStatusResponse = await originalFetch(
      `${baseUrl}/api/v1/issues/${githubIssueId}`,
      {
        method: 'PATCH',
        headers: {
          ...userHeaders,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          personalStatus: 'IN_PROGRESS',
        }),
      },
    );

    assert.equal(personalStatusResponse.status, 200);

    // 8. Mock newer GitHub issue data for synchronization.
    githubResponses.push({
      number: 101,
      title: 'Add authentication and authorization',
      body: 'Authentication and authorization are now implemented.',
      html_url: `https://github.com/test-user/${githubRepositoryName}/issues/101`,
      state: 'closed',
      created_at: '2026-11-01T10:00:00.000Z',
      updated_at: '2026-11-03T10:00:00.000Z',
      user: { login: 'github-author' },
      labels: [{ name: 'completed' }],
      assignees: [{ login: 'developer-two' }],
    });

    // 9. Synchronize through the actual API.
    const syncResponse = await originalFetch(
      `${baseUrl}/api/v1/issues/${githubIssueId}/sync`,
      {
        method: 'POST',
        headers: userHeaders,
      },
    );

    assert.equal(syncResponse.status, 200);

    const syncResult = await syncResponse.json();

    assert.equal(syncResult.message, 'Issue synchronized successfully.');

    assert.equal(
      syncResult.issue.title,
      'Add authentication and authorization',
    );

    assert.equal(syncResult.issue.platformStatus, 'CLOSED');

    assert.deepEqual(syncResult.issue.labels, ['completed']);
    assert.deepEqual(syncResult.issue.assignees, ['developer-two']);

    // Personal workflow status must not be overwritten by provider data.
    assert.equal(syncResult.issue.personalStatus, 'IN_PROGRESS');

    // 10. Verify synchronization persisted the correct values.
    const synchronizedIssue = await prisma.issue.findUnique({
      where: { id: githubIssueId },
    });

    assert.ok(synchronizedIssue);

    assert.equal(
      synchronizedIssue.title,
      'Add authentication and authorization',
    );

    assert.equal(synchronizedIssue.platformStatus, 'CLOSED');
    assert.equal(synchronizedIssue.personalStatus, 'IN_PROGRESS');

    assert.equal(
      synchronizedIssue.providerUpdatedAt?.toISOString(),
      '2026-11-03T10:00:00.000Z',
    );

    assert.ok(synchronizedIssue.lastSyncedAt);

    // 11. Mock GitLab issue data.
    gitlabResponses.push({
      iid: 42,
      title: 'Improve project documentation',
      description: 'Update the project README.',
      web_url: `https://gitlab.com/group/subgroup/${gitlabRepositoryName}/-/issues/42`,
      state: 'opened',
      created_at: '2026-11-01T10:00:00.000Z',
      updated_at: '2026-11-02T10:00:00.000Z',
      author: { username: 'gitlab-author' },
      labels: ['documentation', 'good first issue'],
      assignees: [{ username: 'gitlab-developer' }],
    });

    // 12. Track a GitLab issue through the actual API.
    const gitlabIssueResponse = await originalFetch(
      `${baseUrl}/api/v1/issues`,
      {
        method: 'POST',
        headers: {
          ...userHeaders,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          url: `https://gitlab.com/group/subgroup/${gitlabRepositoryName}/-/issues/42`,
        }),
      },
    );

    assert.equal(gitlabIssueResponse.status, 201);

    const gitlabIssueResult = await gitlabIssueResponse.json();

    assert.equal(gitlabIssueResult.message, 'Issue tracking started');

    assert.equal(
      gitlabIssueResult.issue.title,
      'Improve project documentation',
    );

    assert.equal(gitlabIssueResult.issue.platformStatus, 'OPEN');
    assert.equal(gitlabIssueResult.issue.personalStatus, 'TODO');

    assert.deepEqual(gitlabIssueResult.issue.labels, [
      'documentation',
      'good first issue',
    ]);

    assert.deepEqual(gitlabIssueResult.issue.assignees, ['gitlab-developer']);

    assert.equal(gitlabIssueResult.issue.authorLogin, 'gitlab-author');

    assert.equal(gitlabIssueResult.activity.type, 'ISSUE_TRACKED');

    assert.ok(
      gitlabRequests[0]?.includes(
        `/projects/group%2Fsubgroup%2F${gitlabRepositoryName}/issues/42`,
      ),
    );

    // 13. Verify the GitLab issue was saved in PostgreSQL.
    const storedGitLabIssue = await prisma.issue.findUnique({
      where: { id: gitlabIssueResult.issue.id },
    });

    assert.ok(storedGitLabIssue);

    assert.equal(
      storedGitLabIssue.repositoryId,
      gitlabRepositoryResult.repository.id,
    );

    // 14. An issue from a repository that isn't tracked must be rejected.
    const untrackedRepositoryResponse = await originalFetch(
      `${baseUrl}/api/v1/issues`,
      {
        method: 'POST',
        headers: {
          ...userHeaders,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          url: 'https://github.com/unknown-user/unknown-repository/issues/1',
        }),
      },
    );

    assert.equal(untrackedRepositoryResponse.status, 404);

    const untrackedResult = await untrackedRepositoryResponse.json();

    assert.equal(untrackedResult.error.code, 'REPOSITORY_NOT_FOUND');

    // 15. Update the GitLab issue's personal workflow status.
    const gitlabPersonalStatusResponse = await originalFetch(
      `${baseUrl}/api/v1/issues/${gitlabIssueResult.issue.id}`,
      {
        method: 'PATCH',
        headers: {
          ...userHeaders,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          personalStatus: 'IN_PROGRESS',
        }),
      },
    );

    assert.equal(gitlabPersonalStatusResponse.status, 200);

    // 16. Mock newer GitLab issue data for synchronization.
    gitlabResponses.push({
      iid: 42,
      title: 'Improve project documentation and examples',
      description: 'Documentation and examples have been updated.',
      web_url: `https://gitlab.com/group/subgroup/${gitlabRepositoryName}/-/issues/42`,
      state: 'closed',
      created_at: '2026-11-01T10:00:00.000Z',
      updated_at: '2026-11-03T10:00:00.000Z',
      author: { username: 'gitlab-author' },
      labels: ['documentation', 'completed'],
      assignees: [{ username: 'gitlab-developer-two' }],
    });

    // 17. Synchronize the GitLab issue through the actual API.
    const gitlabSyncResponse = await originalFetch(
      `${baseUrl}/api/v1/issues/${gitlabIssueResult.issue.id}/sync`,
      {
        method: 'POST',
        headers: userHeaders,
      },
    );

    assert.equal(gitlabSyncResponse.status, 200);

    const gitlabSyncResult = await gitlabSyncResponse.json();

    assert.equal(gitlabSyncResult.message, 'Issue synchronized successfully.');

    assert.equal(
      gitlabSyncResult.issue.title,
      'Improve project documentation and examples',
    );

    assert.equal(gitlabSyncResult.issue.platformStatus, 'CLOSED');

    assert.deepEqual(gitlabSyncResult.issue.labels, [
      'documentation',
      'completed',
    ]);

    assert.deepEqual(gitlabSyncResult.issue.assignees, [
      'gitlab-developer-two',
    ]);

    // Provider synchronization must preserve personal workflow status.
    assert.equal(gitlabSyncResult.issue.personalStatus, 'IN_PROGRESS');

    // 18. Verify the synchronized GitLab issue in PostgreSQL.
    const synchronizedGitLabIssue = await prisma.issue.findUnique({
      where: { id: gitlabIssueResult.issue.id },
    });

    assert.ok(synchronizedGitLabIssue);

    assert.equal(
      synchronizedGitLabIssue.title,
      'Improve project documentation and examples',
    );

    assert.equal(synchronizedGitLabIssue.platformStatus, 'CLOSED');
    assert.equal(synchronizedGitLabIssue.personalStatus, 'IN_PROGRESS');

    assert.equal(
      synchronizedGitLabIssue.providerUpdatedAt?.toISOString(),
      '2026-11-03T10:00:00.000Z',
    );

    assert.ok(synchronizedGitLabIssue.lastSyncedAt);

    // 19. Another user cannot synchronize the GitHub issue.

    const unauthorizedSyncResponse = await originalFetch(
      `${baseUrl}/api/v1/issues/${githubIssueId}/sync`,
      {
        method: 'POST',
        headers: {
          Origin: 'http://localhost:3000',
          Cookie: userB.cookie,
        },
      },
    );

    assert.equal(unauthorizedSyncResponse.status, 404);
  } finally {
    // Restore real Prisma methods.
    prisma.gitHubConnection.findUnique = originalGitHubFindUnique;
    prisma.gitLabConnection.findUnique = originalGitLabFindUnique;
  }
});
