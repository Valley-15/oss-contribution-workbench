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
    `pull-request-a-${randomUUID()}@example.com`,
  );

  userB = await registerAndLogin(
    baseUrl,
    `pull-request-b-${randomUUID()}@example.com`,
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

test('GitHub and GitLab pull request tracking, synchronization and workflow preservation', async (t) => {
  const userHeaders = {
    Origin: 'http://localhost:3000',
    Cookie: userA.cookie,
  };

  const githubRepositoryName = `github-${randomUUID()}`;
  const gitlabRepositoryName = `gitlab-${randomUUID()}`;

  const githubConnectedUserId = '123456';
  const gitlabConnectedUserId = '456789';

  const originalGitHubFindUnique = prisma.gitHubConnection.findUnique;
  const originalGitLabFindUnique = prisma.gitLabConnection.findUnique;

  prisma.gitHubConnection.findUnique = (async () => ({
    githubUserId: githubConnectedUserId,
    accessTokenEncrypted: encryptOAuthToken(
      'test-github-access-token',
      'GITHUB',
    ),
    refreshTokenEncrypted: null,
    tokenExpiresAt: null,
    refreshTokenExpiresAt: null,
  })) as unknown as typeof prisma.gitHubConnection.findUnique;

  let gitlabTokenVersion = 0;

  prisma.gitLabConnection.findUnique = (async () => ({
    gitlabUserId: gitlabConnectedUserId,
    accessTokenEncrypted: encryptOAuthToken(
      `test-gitlab-access-token-${++gitlabTokenVersion}`,
    ),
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
    // 1. Create GitHub and GitLab repositories through the actual API.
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
          description: 'GitHub PR integration test',
          defaultBranch: 'main',
        }),
      },
    );

    assert.equal(githubRepositoryResponse.status, 201);

    const githubRepositoryResult = await githubRepositoryResponse.json();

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
          description: 'GitLab MR integration test',
          defaultBranch: 'main',
        }),
      },
    );

    assert.equal(gitlabRepositoryResponse.status, 201);

    const gitlabRepositoryResult = await gitlabRepositoryResponse.json();

    // 2. Mock GitHub pull request and review history.
    const githubPullRequestUrl = `https://github.com/test-user/${githubRepositoryName}/pull/103`;

    const githubNotOwnedPullRequestUrl = `https://github.com/test-user/${githubRepositoryName}/pull/101`;

    const githubUnverifiedPullRequestUrl = `https://github.com/test-user/${githubRepositoryName}/pull/102`;

    function githubPullRequest(
      title: string,
      updatedAt: string,
      state: 'open' | 'closed',
      mergedAt: string | null = null,
      authorId: number | null = 123456,
      pullRequestNumber = 101,
    ) {
      return {
        number: pullRequestNumber,
        title,
        body: 'Implement the requested feature.',
        html_url:
          `https://github.com/test-user/${githubRepositoryName}` +
          `/pull/${pullRequestNumber}`,
        state,
        draft: false,
        created_at: '2026-11-01T10:00:00.000Z',
        updated_at: updatedAt,
        closed_at: state === 'closed' ? updatedAt : null,
        merged_at: mergedAt,
        user: {
          ...(authorId !== null ? { id: authorId } : {}),
          login: 'github-author',
        },
        labels: [{ name: 'enhancement' }, { name: 'backend' }],
        requested_reviewers: [{ login: 'reviewer-one' }],
        head: {
          ref: 'feature/authentication',
          repo: {
            full_name: `test-user/${githubRepositoryName}`,
          },
        },
        base: {
          ref: 'main',
        },
      };
    }

    function githubReview(id: number, state: string, login: string) {
      return {
        id,
        state,
        submitted_at: '2026-11-02T10:00:00.000Z',
        user: { login },
      };
    }

    // Reject GitHub PRs created by another account.
    githubResponses.push(
      githubPullRequest(
        'Add authentication',
        '2026-11-02T10:00:00.000Z',
        'open',
        null,
        999999,
      ),
      [githubReview(1, 'APPROVED', 'reviewer-one')],
    );

    const githubNotOwnedResponse = await originalFetch(
      `${baseUrl}/api/v1/pull-requests`,
      {
        method: 'POST',
        headers: {
          ...userHeaders,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          url: githubNotOwnedPullRequestUrl,
        }),
      },
    );

    assert.equal(githubNotOwnedResponse.status, 403);

    const githubNotOwnedResult = await githubNotOwnedResponse.json();

    assert.equal(githubNotOwnedResult.error.code, 'PULL_REQUEST_NOT_OWNED');

    // Reject GitHub PRs when the author ID cannot be verified.
    githubResponses.push(
      githubPullRequest(
        'Add authentication',
        '2026-11-02T10:00:00.000Z',
        'open',
        null,
        null,
        102,
      ),
      [githubReview(1, 'APPROVED', 'reviewer-one')],
    );

    const githubUnverifiedResponse = await originalFetch(
      `${baseUrl}/api/v1/pull-requests`,
      {
        method: 'POST',
        headers: {
          ...userHeaders,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          url: githubUnverifiedPullRequestUrl,
        }),
      },
    );

    assert.equal(githubUnverifiedResponse.status, 422);

    const githubUnverifiedResult = await githubUnverifiedResponse.json();

    assert.equal(
      githubUnverifiedResult.error.code,
      'PULL_REQUEST_AUTHOR_UNVERIFIED',
    );

    // Neither rejected request should create a PR or tracking activity.
    assert.equal(
      await prisma.pullRequest.count({
        where: { repositoryId: githubRepositoryResult.repository.id },
      }),
      0,
    );

    assert.equal(
      await prisma.activity.count({
        where: {
          repositoryId: githubRepositoryResult.repository.id,
          type: 'PULL_REQUEST_TRACKED',
        },
      }),
      0,
    );

    // 3. Track GitHub PR.
    githubResponses.push(
      githubPullRequest(
        'Add authentication',
        '2026-11-02T10:00:00.000Z',
        'open',
        null,
        123456,
        103,
      ),
      [githubReview(1, 'APPROVED', 'reviewer-one')],
    );

    const githubCreateResponse = await originalFetch(
      `${baseUrl}/api/v1/pull-requests`,
      {
        method: 'POST',
        headers: {
          ...userHeaders,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          url: githubPullRequestUrl,
        }),
      },
    );

    assert.equal(githubCreateResponse.status, 201);

    const githubCreateResult = await githubCreateResponse.json();
    const githubPullRequestId = githubCreateResult.pullRequest.id;

    assert.equal(githubCreateResult.pullRequest.title, 'Add authentication');
    assert.equal(githubCreateResult.pullRequest.platformStatus, 'OPEN');
    assert.equal(githubCreateResult.pullRequest.reviewStatus, 'APPROVED');
    assert.equal(githubCreateResult.pullRequest.workflowStatus, 'TODO');
    assert.equal(githubCreateResult.pullRequest.authorLogin, 'github-author');

    assert.deepEqual(githubCreateResult.pullRequest.labels, [
      'enhancement',
      'backend',
    ]);

    assert.deepEqual(githubCreateResult.pullRequest.reviewers, [
      'reviewer-one',
    ]);

    assert.equal(
      githubCreateResult.pullRequest.headBranch,
      'feature/authentication',
    );

    assert.equal(githubCreateResult.pullRequest.baseBranch, 'main');
    assert.equal(githubCreateResult.activity.type, 'PULL_REQUEST_TRACKED');

    const storedGitHubPR = await prisma.pullRequest.findUnique({
      where: { id: githubPullRequestId },
    });

    assert.ok(storedGitHubPR);
    assert.equal(
      storedGitHubPR.repositoryId,
      githubRepositoryResult.repository.id,
    );

    // 4. Duplicate GitHub tracking must be rejected.

    const duplicateGitHubResponse = await originalFetch(
      `${baseUrl}/api/v1/pull-requests`,
      {
        method: 'POST',
        headers: {
          ...userHeaders,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          url: githubPullRequestUrl,
        }),
      },
    );

    assert.equal(duplicateGitHubResponse.status, 409);

    const duplicateGitHubResult = await duplicateGitHubResponse.json();

    assert.equal(
      duplicateGitHubResult.error.code,
      'PULL_REQUEST_ALREADY_TRACKED',
    );

    // 5. Change the personal workflow status before synchronization.
    const workflowResponse = await originalFetch(
      `${baseUrl}/api/v1/pull-requests/${githubPullRequestId}/workflow`,
      {
        method: 'PATCH',
        headers: {
          ...userHeaders,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          workflowStatus: 'IN_PROGRESS',
        }),
      },
    );

    assert.equal(workflowResponse.status, 200);

    // 6. Synchronize newer GitHub data.
    githubResponses.push(
      githubPullRequest(
        'Add authentication and authorization',
        '2026-11-03T10:00:00.000Z',
        'open',
        null,
        123456,
        103,
      ),
      [githubReview(2, 'CHANGES_REQUESTED', 'reviewer-one')],
    );

    const githubSyncResponse = await originalFetch(
      `${baseUrl}/api/v1/pull-requests/${githubPullRequestId}/sync`,
      {
        method: 'POST',
        headers: userHeaders,
      },
    );

    assert.equal(githubSyncResponse.status, 200);

    const githubSyncResult = await githubSyncResponse.json();

    assert.equal(
      githubSyncResult.pullRequest.title,
      'Add authentication and authorization',
    );
    assert.equal(githubSyncResult.pullRequest.platformStatus, 'OPEN');
    assert.equal(
      githubSyncResult.pullRequest.reviewStatus,
      'CHANGES_REQUESTED',
    );

    // Provider synchronization must preserve the user's Kanban status.
    assert.equal(githubSyncResult.pullRequest.workflowStatus, 'IN_PROGRESS');

    const synchronizedGitHubPR = await prisma.pullRequest.findUnique({
      where: { id: githubPullRequestId },
    });

    assert.ok(synchronizedGitHubPR);
    assert.equal(
      synchronizedGitHubPR.title,
      'Add authentication and authorization',
    );
    assert.equal(synchronizedGitHubPR.reviewStatus, 'CHANGES_REQUESTED');
    assert.equal(synchronizedGitHubPR.workflowStatus, 'IN_PROGRESS');

    assert.equal(
      synchronizedGitHubPR.providerUpdatedAt?.toISOString(),
      '2026-11-03T10:00:00.000Z',
    );

    assert.ok(synchronizedGitHubPR.lastSyncedAt);

    // 7. Verify GitHub open -> closed transition.
    githubResponses.push(
      githubPullRequest(
        'Add authentication and authorization',
        '2026-11-05T10:00:00.000Z',
        'closed',
        null,
        123456,
        103,
      ),
      [githubReview(3, 'CHANGES_REQUESTED', 'reviewer-one')],
    );

    const githubClosedSyncResponse = await originalFetch(
      `${baseUrl}/api/v1/pull-requests/${githubPullRequestId}/sync`,
      {
        method: 'POST',
        headers: userHeaders,
      },
    );

    assert.equal(githubClosedSyncResponse.status, 200);

    const githubClosedResult = await githubClosedSyncResponse.json();

    assert.equal(githubClosedResult.pullRequest.platformStatus, 'CLOSED');
    assert.equal(githubClosedResult.pullRequest.workflowStatus, 'IN_PROGRESS');

    // 8. Verify GitHub closed -> merged transition.
    githubResponses.push(
      githubPullRequest(
        'Add authentication and authorization',
        '2026-11-05T10:00:00.000Z',
        'closed',
        '2026-11-05T10:00:00.000Z',
      ),
      [githubReview(3, 'CHANGES_REQUESTED', 'reviewer-one')],
    );

    const githubMergedSyncResponse = await originalFetch(
      `${baseUrl}/api/v1/pull-requests/${githubPullRequestId}/sync`,
      {
        method: 'POST',
        headers: userHeaders,
      },
    );

    assert.equal(githubMergedSyncResponse.status, 200);

    const githubMergedResult = await githubMergedSyncResponse.json();

    assert.equal(githubMergedResult.pullRequest.platformStatus, 'MERGED');
    assert.equal(githubMergedResult.pullRequest.workflowStatus, 'IN_PROGRESS');

    const mergedGitHubPR = await prisma.pullRequest.findUnique({
      where: { id: githubPullRequestId },
    });

    assert.ok(mergedGitHubPR);
    assert.equal(mergedGitHubPR.platformStatus, 'MERGED');
    assert.equal(mergedGitHubPR.workflowStatus, 'IN_PROGRESS');
    assert.equal(
      mergedGitHubPR.mergedAt?.toISOString(),
      '2026-11-05T10:00:00.000Z',
    );

    // 7. Track GitLab merge request.
    const gitlabMergeRequestUrl = `https://gitlab.com/group/subgroup/${gitlabRepositoryName}/-/merge_requests/42`;

    function gitlabMergeRequest(
      title: string,
      updatedAt: string,
      state: 'opened' | 'closed' | 'merged' = 'opened',
      mergedAt: string | null = null,
      authorId: number | null = 456789,
    ) {
      return {
        iid: 42,
        title,
        description: 'Improve the project documentation.',
        web_url: gitlabMergeRequestUrl,
        state,
        draft: false,
        created_at: '2026-11-01T10:00:00.000Z',
        updated_at: updatedAt,
        closed_at: state === 'opened' ? null : updatedAt,
        merged_at: mergedAt,
        author: {
          ...(authorId !== null ? { id: authorId } : {}),
          username: 'gitlab-author',
        },
        labels: ['documentation', 'maintenance'],
        reviewers: [{ username: 'gitlab-reviewer' }],
        source_project: {
          path_with_namespace: `group/subgroup/${gitlabRepositoryName}`,
        },
        source_branch: 'feature/documentation',
        target_branch: 'main',
      };
    }

    function gitlabReviewResponses(approved: boolean) {
      if (approved) {
        return [
          {
            approved_by: [
              {
                user: {
                  id: 10,
                  username: 'gitlab-reviewer',
                },
                approved_at: '2026-11-03T10:00:00.000Z',
              },
            ],
          },
        ];
      }

      return [
        {
          approved_by: [],
        },
        [],
      ];
    }

    // Reject GitLab MRs created by another account.
    gitlabResponses.push(
      gitlabMergeRequest(
        'Improve documentation',
        '2026-11-02T10:00:00.000Z',
        'opened',
        null,
        999999,
      ),
      ...gitlabReviewResponses(false),
    );

    const gitlabNotOwnedResponse = await originalFetch(
      `${baseUrl}/api/v1/pull-requests`,
      {
        method: 'POST',
        headers: {
          ...userHeaders,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          url: gitlabMergeRequestUrl,
        }),
      },
    );

    assert.equal(gitlabNotOwnedResponse.status, 403);

    const gitlabNotOwnedResult = await gitlabNotOwnedResponse.json();

    assert.equal(gitlabNotOwnedResult.error.code, 'PULL_REQUEST_NOT_OWNED');

    // Reject GitLab MRs when the author ID cannot be verified.
    gitlabResponses.push(
      gitlabMergeRequest(
        'Improve documentation',
        '2026-11-02T10:00:00.000Z',
        'opened',
        null,
        null,
      ),
      ...gitlabReviewResponses(false),
    );

    const gitlabUnverifiedResponse = await originalFetch(
      `${baseUrl}/api/v1/pull-requests`,
      {
        method: 'POST',
        headers: {
          ...userHeaders,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          url: gitlabMergeRequestUrl,
        }),
      },
    );

    assert.equal(gitlabUnverifiedResponse.status, 422);

    const gitlabUnverifiedResult = await gitlabUnverifiedResponse.json();

    assert.equal(
      gitlabUnverifiedResult.error.code,
      'PULL_REQUEST_AUTHOR_UNVERIFIED',
    );

    // Neither rejected request should create a PR or tracking activity.
    assert.equal(
      await prisma.pullRequest.count({
        where: { repositoryId: gitlabRepositoryResult.repository.id },
      }),
      0,
    );

    assert.equal(
      await prisma.activity.count({
        where: {
          repositoryId: gitlabRepositoryResult.repository.id,
          type: 'PULL_REQUEST_TRACKED',
        },
      }),
      0,
    );

    gitlabResponses.push(
      gitlabMergeRequest('Improve documentation', '2026-11-02T10:00:00.000Z'),
      ...gitlabReviewResponses(false),
    );

    const gitlabCreateResponse = await originalFetch(
      `${baseUrl}/api/v1/pull-requests`,
      {
        method: 'POST',
        headers: {
          ...userHeaders,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          url: gitlabMergeRequestUrl,
        }),
      },
    );

    assert.equal(gitlabCreateResponse.status, 201);

    const gitlabCreateResult = await gitlabCreateResponse.json();
    const gitlabPullRequestId = gitlabCreateResult.pullRequest.id;

    assert.equal(gitlabCreateResult.pullRequest.title, 'Improve documentation');
    assert.equal(gitlabCreateResult.pullRequest.platformStatus, 'OPEN');
    assert.equal(gitlabCreateResult.pullRequest.reviewStatus, 'PENDING');
    assert.equal(gitlabCreateResult.pullRequest.workflowStatus, 'TODO');
    assert.equal(gitlabCreateResult.pullRequest.authorLogin, 'gitlab-author');

    assert.deepEqual(gitlabCreateResult.pullRequest.labels, [
      'documentation',
      'maintenance',
    ]);

    assert.deepEqual(gitlabCreateResult.pullRequest.reviewers, [
      'gitlab-reviewer',
    ]);

    assert.equal(
      gitlabCreateResult.pullRequest.headBranch,
      'feature/documentation',
    );

    assert.equal(gitlabCreateResult.pullRequest.baseBranch, 'main');
    assert.equal(gitlabCreateResult.activity.type, 'PULL_REQUEST_TRACKED');

    const storedGitLabPR = await prisma.pullRequest.findUnique({
      where: { id: gitlabPullRequestId },
    });

    assert.ok(storedGitLabPR);
    assert.equal(
      storedGitLabPR.repositoryId,
      gitlabRepositoryResult.repository.id,
    );

    // 8. Duplicate GitLab tracking must be rejected.
    gitlabResponses.push(
      gitlabMergeRequest('Improve documentation', '2026-11-02T10:00:00.000Z'),
      ...gitlabReviewResponses(false),
    );

    const duplicateGitLabResponse = await originalFetch(
      `${baseUrl}/api/v1/pull-requests`,
      {
        method: 'POST',
        headers: {
          ...userHeaders,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          url: gitlabMergeRequestUrl,
        }),
      },
    );

    assert.equal(duplicateGitLabResponse.status, 409);

    const duplicateGitLabResult = await duplicateGitLabResponse.json();

    assert.equal(
      duplicateGitLabResult.error.code,
      'PULL_REQUEST_ALREADY_TRACKED',
    );

    // 9. Change GitLab workflow status before synchronization.
    const gitlabWorkflowResponse = await originalFetch(
      `${baseUrl}/api/v1/pull-requests/${gitlabPullRequestId}/workflow`,
      {
        method: 'PATCH',
        headers: {
          ...userHeaders,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          workflowStatus: 'IN_REVIEW',
        }),
      },
    );

    assert.equal(gitlabWorkflowResponse.status, 200);

    // 10. Synchronize GitLab provider data and approval status.
    gitlabResponses.push(
      gitlabMergeRequest(
        'Improve documentation and contribution guide',
        '2026-11-03T10:00:00.000Z',
      ),
      ...gitlabReviewResponses(true),
    );

    const gitlabSyncResponse = await originalFetch(
      `${baseUrl}/api/v1/pull-requests/${gitlabPullRequestId}/sync`,
      {
        method: 'POST',
        headers: userHeaders,
      },
    );

    assert.equal(gitlabSyncResponse.status, 200);

    const gitlabSyncResult = await gitlabSyncResponse.json();

    assert.equal(
      gitlabSyncResult.pullRequest.title,
      'Improve documentation and contribution guide',
    );
    assert.equal(gitlabSyncResult.pullRequest.reviewStatus, 'APPROVED');
    assert.equal(gitlabSyncResult.pullRequest.workflowStatus, 'IN_REVIEW');

    const synchronizedGitLabPR = await prisma.pullRequest.findUnique({
      where: { id: gitlabPullRequestId },
    });

    assert.ok(synchronizedGitLabPR);
    assert.equal(
      synchronizedGitLabPR.title,
      'Improve documentation and contribution guide',
    );
    assert.equal(synchronizedGitLabPR.reviewStatus, 'APPROVED');
    assert.equal(synchronizedGitLabPR.workflowStatus, 'IN_REVIEW');

    assert.equal(
      synchronizedGitLabPR.providerUpdatedAt?.toISOString(),
      '2026-11-03T10:00:00.000Z',
    );

    assert.ok(synchronizedGitLabPR.lastSyncedAt);

    // 11. Verify GitLab open -> closed transition.
    gitlabResponses.push(
      gitlabMergeRequest(
        'Improve documentation and contribution guide',
        '2026-11-04T10:00:00.000Z',
        'closed',
      ),
      ...gitlabReviewResponses(true),
    );

    const gitlabClosedSyncResponse = await originalFetch(
      `${baseUrl}/api/v1/pull-requests/${gitlabPullRequestId}/sync`,
      {
        method: 'POST',
        headers: userHeaders,
      },
    );

    const gitlabClosedSyncBody = await gitlabClosedSyncResponse.json();

    assert.equal(
      gitlabClosedSyncResponse.status,
      200,
      `GitLab closed sync failed: ${JSON.stringify(gitlabClosedSyncBody)}`,
    );

    const gitlabClosedResult = gitlabClosedSyncBody;

    assert.equal(gitlabClosedResult.pullRequest.platformStatus, 'CLOSED');
    assert.equal(gitlabClosedResult.pullRequest.workflowStatus, 'IN_REVIEW');

    // 12. Verify GitLab closed -> merged transition.
    gitlabResponses.push(
      gitlabMergeRequest(
        'Improve documentation and contribution guide',
        '2026-11-05T10:00:00.000Z',
        'merged',
        '2026-11-05T10:00:00.000Z',
      ),
      ...gitlabReviewResponses(true),
    );

    const gitlabMergedSyncResponse = await originalFetch(
      `${baseUrl}/api/v1/pull-requests/${gitlabPullRequestId}/sync`,
      {
        method: 'POST',
        headers: userHeaders,
      },
    );

    assert.equal(gitlabMergedSyncResponse.status, 200);

    const gitlabMergedResult = await gitlabMergedSyncResponse.json();

    assert.equal(gitlabMergedResult.pullRequest.platformStatus, 'MERGED');
    assert.equal(gitlabMergedResult.pullRequest.workflowStatus, 'IN_REVIEW');

    const mergedGitLabPR = await prisma.pullRequest.findUnique({
      where: { id: gitlabPullRequestId },
    });

    assert.ok(mergedGitLabPR);
    assert.equal(mergedGitLabPR.platformStatus, 'MERGED');
    assert.equal(mergedGitLabPR.workflowStatus, 'IN_REVIEW');
    assert.equal(
      mergedGitLabPR.mergedAt?.toISOString(),
      '2026-11-05T10:00:00.000Z',
    );

    // 11. Verify retrieval and filtering.
    const getPRResponse = await originalFetch(
      `${baseUrl}/api/v1/pull-requests/${githubPullRequestId}`,
      {
        headers: userHeaders,
      },
    );

    assert.equal(getPRResponse.status, 200);

    const getPRResult = await getPRResponse.json();

    assert.equal(getPRResult.pullRequest.workflowStatus, 'IN_PROGRESS');

    const filteredPRResponse = await originalFetch(
      `${baseUrl}/api/v1/pull-requests?workflowStatus=IN_REVIEW&platformStatus=MERGED`,
      {
        headers: userHeaders,
      },
    );

    assert.equal(filteredPRResponse.status, 200);

    const filteredPRResult = await filteredPRResponse.json();

    assert.ok(
      filteredPRResult.pullRequests.some(
        (pullRequest: { id: string }) => pullRequest.id === gitlabPullRequestId,
      ),
    );

    // 12. Another user must not access or synchronize these PRs.
    const unauthorizedGetResponse = await originalFetch(
      `${baseUrl}/api/v1/pull-requests/${githubPullRequestId}`,
      {
        headers: {
          Origin: 'http://localhost:3000',
          Cookie: userB.cookie,
        },
      },
    );

    assert.equal(unauthorizedGetResponse.status, 404);

    const unauthorizedSyncResponse = await originalFetch(
      `${baseUrl}/api/v1/pull-requests/${gitlabPullRequestId}/sync`,
      {
        method: 'POST',
        headers: {
          Origin: 'http://localhost:3000',
          Cookie: userB.cookie,
        },
      },
    );

    assert.equal(unauthorizedSyncResponse.status, 404);

    // 13. Verify provider requests were actually made.
    assert.ok(
      githubRequests.some((url) =>
        url.includes(`/repos/test-user/${githubRepositoryName}/pulls/101`),
      ),
    );

    assert.ok(githubRequests.some((url) => url.includes(`/pulls/101/reviews`)));

    assert.ok(gitlabRequests.some((url) => url.includes('/merge_requests/42')));

    assert.ok(
      gitlabRequests.some((url) =>
        url.includes('/merge_requests/42/approvals'),
      ),
    );

    assert.ok(
      gitlabRequests.some((url) =>
        url.includes('/merge_requests/42/discussions'),
      ),
    );
  } finally {
    prisma.gitHubConnection.findUnique = originalGitHubFindUnique;
    prisma.gitLabConnection.findUnique = originalGitLabFindUnique;
  }
});
