import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';

process.env.OAUTH_ENCRYPTION_KEY = Buffer.alloc(32, 1).toString('base64');

const { gitlabProvider } = await import('../pull-requests/gitlab.provider.js');
const { prisma } = await import('../../lib/prisma.js');
const { encryptOAuthToken } = await import('../oauth-token-encryption.js');

const USER_ID = 'test-user-123';

function createParsedUrl(repositoryFullName: string) {
  return {
    platform: 'GITLAB' as const,
    repositoryFullName,
    externalId: '42',
    pullRequestUrl: `https://gitlab.com/${repositoryFullName}/-/merge_requests/42`,
  };
}

const parsedUrl = createParsedUrl('group/project');

function createConnection() {
  return {
    userId: USER_ID,
    accessTokenEncrypted: encryptOAuthToken('test-access-token'),
    refreshTokenEncrypted: encryptOAuthToken('test-refresh-token'),
    tokenExpiresAt: new Date(Date.now() + 10 * 60 * 1000),
    scopes: ['read_api', 'read_user'],
  };
}

function createMergeRequest(overrides: Record<string, unknown> = {}) {
  return {
    iid: 42,
    title: 'Add new feature',
    description: 'Implements a new feature.',
    web_url: parsedUrl.pullRequestUrl,
    state: 'opened',
    created_at: '2026-01-10T10:00:00.000Z',
    updated_at: '2026-01-11T10:00:00.000Z',
    closed_at: null,
    merged_at: null,
    author: {
      username: 'test-author',
    },
    labels: [],
    reviewers: [],
    source_project: {
      path_with_namespace: 'group/project',
    },
    source_branch: 'feature/new-feature',
    target_branch: 'main',
    ...overrides,
  };
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function createApprovalResponse(
  approvedBy: Array<{
    user: { id: number; username: string };
    approved_at?: string;
  }> = [],
) {
  return { approved_by: approvedBy };
}

function createDiscussion(system = false) {
  return {
    notes: [{ system }],
  };
}

async function withPrismaConnection(run: () => Promise<void>) {
  const delegate = prisma.gitLabConnection;
  const originalFindUnique = delegate.findUnique;

  delegate.findUnique = (async () =>
    createConnection()) as unknown as typeof delegate.findUnique;

  try {
    await run();
  } finally {
    delegate.findUnique = originalFindUnique;
  }
}

function mockGitLabFetch(t: TestContext, responses: Response[]) {
  const requests: Array<{
    url: string;
    authorization: string | null;
    accept: string | null;
  }> = [];

  t.mock.method(
    globalThis,
    'fetch',
    async (input: string | URL | Request, init?: RequestInit) => {
      const url =
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.toString()
            : input.url;

      const headers = new Headers(init?.headers);

      requests.push({
        url,
        authorization: headers.get('Authorization'),
        accept: headers.get('Accept'),
      });

      const response = responses.shift();

      assert.ok(response, `Unexpected GitLab API request: ${url}`);

      return response;
    },
  );

  return requests;
}

// --------------------------------------------------
// Merge request mapping and review status
// --------------------------------------------------

test('fetches and maps an approved GitLab merge request', async (t) => {
  const requests = mockGitLabFetch(t, [
    jsonResponse(createMergeRequest()),
    jsonResponse(
      createApprovalResponse([
        {
          user: { id: 10, username: 'reviewer' },
          approved_at: '2026-01-11T12:00:00.000Z',
        },
      ]),
    ),
  ]);

  await withPrismaConnection(async () => {
    const result = await gitlabProvider.fetchPullRequest(parsedUrl, USER_ID);

    assert.equal(result.externalId, '42');
    assert.equal(result.title, 'Add new feature');
    assert.equal(result.description, 'Implements a new feature.');
    assert.equal(result.url, parsedUrl.pullRequestUrl);

    assert.equal(result.platformStatus, 'OPEN');
    assert.equal(result.reviewStatus, 'APPROVED');

    assert.equal(result.authorLogin, 'test-author');
    assert.equal(result.headRepositoryFullName, 'group/project');
    assert.equal(result.headBranch, 'feature/new-feature');
    assert.equal(result.baseBranch, 'main');

    assert.equal(result.isDraft, false);

    assert.equal(
      result.providerCreatedAt?.toISOString(),
      '2026-01-10T10:00:00.000Z',
    );

    assert.equal(
      result.providerUpdatedAt?.toISOString(),
      '2026-01-11T10:00:00.000Z',
    );

    assert.equal(result.mergedAt, null);
    assert.equal(result.closedAt, null);
  });

  assert.equal(requests.length, 2);
  assert.ok(
    requests[0]?.url.includes('/projects/group%2Fproject/merge_requests/42'),
  );
  assert.ok(requests[1]?.url.includes('/approvals'));
  assert.equal(requests[0]?.authorization, 'Bearer test-access-token');
  assert.equal(requests[0]?.accept, 'application/json');
});

test('returns COMMENTED when ordinary discussion comments exist', async (t) => {
  const url = createParsedUrl('commented-test/group/project');

  mockGitLabFetch(t, [
    jsonResponse(createMergeRequest()),
    jsonResponse(createApprovalResponse()),
    jsonResponse([createDiscussion(false)]),
  ]);

  await withPrismaConnection(async () => {
    const result = await gitlabProvider.fetchPullRequest(url, USER_ID);

    assert.equal(result.reviewStatus, 'COMMENTED');
  });
});

test('returns PENDING when there are no approvals or ordinary comments', async (t) => {
  const url = createParsedUrl('pending-test/group/project');

  mockGitLabFetch(t, [
    jsonResponse(createMergeRequest()),
    jsonResponse(createApprovalResponse()),
    jsonResponse([createDiscussion(true)]),
  ]);

  await withPrismaConnection(async () => {
    const result = await gitlabProvider.fetchPullRequest(url, USER_ID);

    assert.equal(result.reviewStatus, 'PENDING');
  });
});

test('returns PENDING when there are no discussions', async (t) => {
  const url = createParsedUrl('no-discussions-test/group/project');

  mockGitLabFetch(t, [
    jsonResponse(createMergeRequest()),
    jsonResponse(createApprovalResponse()),
    jsonResponse([]),
  ]);

  await withPrismaConnection(async () => {
    const result = await gitlabProvider.fetchPullRequest(url, USER_ID);

    assert.equal(result.reviewStatus, 'PENDING');
  });
});

// --------------------------------------------------
// Merge request status and optional fields
// --------------------------------------------------

test('maps a closed merge request', async (t) => {
  const url = createParsedUrl('closed-test/group/project');

  mockGitLabFetch(t, [
    jsonResponse(
      createMergeRequest({
        state: 'closed',
        closed_at: '2026-01-12T10:00:00.000Z',
      }),
    ),
    jsonResponse(createApprovalResponse()),
    jsonResponse([]),
  ]);

  await withPrismaConnection(async () => {
    const result = await gitlabProvider.fetchPullRequest(url, USER_ID);

    assert.equal(result.platformStatus, 'CLOSED');
    assert.equal(result.closedAt?.toISOString(), '2026-01-12T10:00:00.000Z');
  });
});

test('maps a merged merge request', async (t) => {
  const url = createParsedUrl('merged-test/group/project');

  mockGitLabFetch(t, [
    jsonResponse(
      createMergeRequest({
        state: 'merged',
        merged_at: '2026-01-12T10:00:00.000Z',
        closed_at: '2026-01-12T10:00:00.000Z',
      }),
    ),
    jsonResponse(createApprovalResponse()),
    jsonResponse([]),
  ]);

  await withPrismaConnection(async () => {
    const result = await gitlabProvider.fetchPullRequest(url, USER_ID);

    assert.equal(result.platformStatus, 'MERGED');
    assert.equal(result.mergedAt?.toISOString(), '2026-01-12T10:00:00.000Z');
  });
});

test('maps a merge request with the draft flag', async (t) => {
  const url = createParsedUrl('draft-test/group/project');

  mockGitLabFetch(t, [
    jsonResponse(createMergeRequest({ draft: true })),
    jsonResponse(createApprovalResponse()),
    jsonResponse([]),
  ]);

  await withPrismaConnection(async () => {
    const result = await gitlabProvider.fetchPullRequest(url, USER_ID);

    assert.equal(result.isDraft, true);
  });
});

test('supports the work_in_progress draft field', async (t) => {
  const url = createParsedUrl('wip-test/group/project');

  mockGitLabFetch(t, [
    jsonResponse(createMergeRequest({ work_in_progress: true })),
    jsonResponse(createApprovalResponse()),
    jsonResponse([]),
  ]);

  await withPrismaConnection(async () => {
    const result = await gitlabProvider.fetchPullRequest(url, USER_ID);

    assert.equal(result.isDraft, true);
  });
});

test('prefers draft when both draft fields are present', async (t) => {
  const url = createParsedUrl('draft-precedence-test/group/project');

  mockGitLabFetch(t, [
    jsonResponse(
      createMergeRequest({
        draft: false,
        work_in_progress: true,
      }),
    ),
    jsonResponse(createApprovalResponse()),
    jsonResponse([]),
  ]);

  await withPrismaConnection(async () => {
    const result = await gitlabProvider.fetchPullRequest(url, USER_ID);

    assert.equal(result.isDraft, false);
  });
});

test('handles missing author and source project', async (t) => {
  const url = createParsedUrl('missing-author-test/group/project');

  mockGitLabFetch(t, [
    jsonResponse(
      createMergeRequest({
        author: null,
        source_project: null,
      }),
    ),
    jsonResponse(createApprovalResponse()),
    jsonResponse([]),
  ]);

  await withPrismaConnection(async () => {
    const result = await gitlabProvider.fetchPullRequest(url, USER_ID);

    assert.equal(result.authorLogin, null);
    assert.equal(result.headRepositoryFullName, null);
  });
});

test('handles a null description', async (t) => {
  const url = createParsedUrl('null-description-test/group/project');

  mockGitLabFetch(t, [
    jsonResponse(createMergeRequest({ description: null })),
    jsonResponse(createApprovalResponse()),
    jsonResponse([]),
  ]);

  await withPrismaConnection(async () => {
    const result = await gitlabProvider.fetchPullRequest(url, USER_ID);

    assert.equal(result.description, null);
  });
});

// --------------------------------------------------
// URL validation
// --------------------------------------------------

test('rejects an invalid platform', async () => {
  await assert.rejects(
    gitlabProvider.fetchPullRequest(
      { ...parsedUrl, platform: 'GITHUB' },
      USER_ID,
    ),
    { message: 'INVALID_PULL_REQUEST_URL' },
  );
});

test('rejects a missing repository name', async () => {
  await assert.rejects(
    gitlabProvider.fetchPullRequest(
      { ...parsedUrl, repositoryFullName: '' },
      USER_ID,
    ),
    { message: 'INVALID_PULL_REQUEST_URL' },
  );
});

test('rejects invalid merge request IDs', async () => {
  for (const externalId of ['0', '-1', 'abc', '1.5', '01']) {
    await assert.rejects(
      gitlabProvider.fetchPullRequest({ ...parsedUrl, externalId }, USER_ID),
      { message: 'INVALID_PULL_REQUEST_URL' },
    );
  }
});

// --------------------------------------------------
// Invalid API responses
// --------------------------------------------------

test('rejects malformed merge request responses', async (t) => {
  const url = createParsedUrl('malformed-mr-test/group/project');

  mockGitLabFetch(t, [jsonResponse({ iid: 42, title: 'Incomplete response' })]);

  await withPrismaConnection(async () => {
    await assert.rejects(gitlabProvider.fetchPullRequest(url, USER_ID), {
      message: 'INVALID_PROVIDER_RESPONSE',
    });
  });
});

test('rejects invalid approval responses', async (t) => {
  const url = createParsedUrl('invalid-approval-test/group/project');

  mockGitLabFetch(t, [
    jsonResponse(createMergeRequest()),
    jsonResponse({ approved_by: [{ user: { id: 'invalid' } }] }),
  ]);

  await withPrismaConnection(async () => {
    await assert.rejects(gitlabProvider.fetchPullRequest(url, USER_ID), {
      message: 'INVALID_PROVIDER_RESPONSE',
    });
  });
});

test('rejects an approval response without approved_by', async (t) => {
  const url = createParsedUrl('missing-approval-test/group/project');

  mockGitLabFetch(t, [jsonResponse(createMergeRequest()), jsonResponse({})]);

  await withPrismaConnection(async () => {
    await assert.rejects(gitlabProvider.fetchPullRequest(url, USER_ID), {
      message: 'INVALID_PROVIDER_RESPONSE',
    });
  });
});

test('rejects malformed discussion responses', async (t) => {
  const url = createParsedUrl('malformed-discussion-test/group/project');

  mockGitLabFetch(t, [
    jsonResponse(createMergeRequest()),
    jsonResponse(createApprovalResponse()),
    jsonResponse([{ notes: [{ system: 'invalid' }] }]),
  ]);

  await withPrismaConnection(async () => {
    await assert.rejects(gitlabProvider.fetchPullRequest(url, USER_ID), {
      message: 'INVALID_PROVIDER_RESPONSE',
    });
  });
});

// --------------------------------------------------
// Discussion pagination
// --------------------------------------------------

test('paginates discussions when a page contains 100 results', async (t) => {
  const url = createParsedUrl('pagination-test/group/project');

  const firstPage = Array.from({ length: 100 }, () => createDiscussion(true));

  const requests = mockGitLabFetch(t, [
    jsonResponse(createMergeRequest()),
    jsonResponse(createApprovalResponse()),
    jsonResponse(firstPage),
    jsonResponse([createDiscussion(false)]),
  ]);

  await withPrismaConnection(async () => {
    const result = await gitlabProvider.fetchPullRequest(url, USER_ID);

    assert.equal(result.reviewStatus, 'COMMENTED');
  });

  assert.equal(requests.length, 4);
  assert.ok(requests[2]?.url.includes('page=1'));
  assert.ok(requests[3]?.url.includes('page=2'));
});

test('throws when the discussion pagination limit is exceeded', async (t) => {
  const url = createParsedUrl('pagination-limit-test/group/project');

  const fullPage = Array.from({ length: 100 }, () => createDiscussion(true));

  const responses = [
    jsonResponse(createMergeRequest()),
    jsonResponse(createApprovalResponse()),
    ...Array.from({ length: 20 }, () => jsonResponse(fullPage)),
  ];

  const requests = mockGitLabFetch(t, responses);

  await withPrismaConnection(async () => {
    await assert.rejects(gitlabProvider.fetchPullRequest(url, USER_ID), {
      message: 'PROVIDER_REVIEW_LIMIT_EXCEEDED',
    });
  });

  assert.equal(requests.length, 22);
});

// --------------------------------------------------
// GitLab API error handling
// --------------------------------------------------

test('maps GitLab API error responses correctly', async (t) => {
  const cases = [
    { status: 401, error: 'GITLAB_AUTHENTICATION_FAILED' },
    { status: 403, error: 'GITLAB_ACCESS_DENIED' },
    { status: 404, error: 'PROVIDER_PR_NOT_FOUND' },
    { status: 429, error: 'PROVIDER_RATE_LIMITED' },
    { status: 500, error: 'PROVIDER_API_ERROR' },
  ];

  for (const { status, error } of cases) {
    await t.test(`${status} returns ${error}`, async (st) => {
      const url = createParsedUrl(`api-error-${status}/group/project`);

      mockGitLabFetch(st, [
        jsonResponse({ message: 'GitLab API error' }, status),
      ]);

      await withPrismaConnection(async () => {
        await assert.rejects(gitlabProvider.fetchPullRequest(url, USER_ID), {
          message: error,
        });
      });
    });
  }
});

test('handles invalid JSON responses', async (t) => {
  const url = createParsedUrl('invalid-json-test/group/project');

  mockGitLabFetch(t, [
    new Response('not valid JSON', {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }),
  ]);

  await withPrismaConnection(async () => {
    await assert.rejects(gitlabProvider.fetchPullRequest(url, USER_ID), {
      message: 'INVALID_PROVIDER_RESPONSE',
    });
  });
});

test('handles network failures', async (t) => {
  const url = createParsedUrl('network-error-test/group/project');

  t.mock.method(globalThis, 'fetch', async () => {
    throw new Error('Network unavailable');
  });

  await withPrismaConnection(async () => {
    await assert.rejects(gitlabProvider.fetchPullRequest(url, USER_ID), {
      message: 'PROVIDER_API_ERROR',
    });
  });
});

// --------------------------------------------------
// Caching
// --------------------------------------------------

test('reuses cached merge request, approval, and discussion data', async (t) => {
  const url = createParsedUrl('cache-reuse-test/group/project');

  const requests = mockGitLabFetch(t, [
    jsonResponse(createMergeRequest()),
    jsonResponse(createApprovalResponse()),
    jsonResponse([]),
  ]);

  await withPrismaConnection(async () => {
    const firstResult = await gitlabProvider.fetchPullRequest(url, USER_ID);
    const secondResult = await gitlabProvider.fetchPullRequest(url, USER_ID);

    assert.equal(firstResult.reviewStatus, 'PENDING');
    assert.equal(secondResult.reviewStatus, 'PENDING');
  });

  // Only the first call should reach GitLab.
  assert.equal(requests.length, 3);
});

test('forceRefresh bypasses all three cached GitLab endpoints', async (t) => {
  const url = createParsedUrl('force-refresh-test/group/project');

  const requests = mockGitLabFetch(t, [
    // First fetch
    jsonResponse(createMergeRequest()),
    jsonResponse(createApprovalResponse()),
    jsonResponse([createDiscussion(false)]),

    // Forced refresh
    jsonResponse(createMergeRequest()),
    jsonResponse(createApprovalResponse()),
    jsonResponse([createDiscussion(false)]),
  ]);

  await withPrismaConnection(async () => {
    const firstResult = await gitlabProvider.fetchPullRequest(url, USER_ID);

    const refreshedResult = await gitlabProvider.fetchPullRequest(
      url,
      USER_ID,
      { forceRefresh: true },
    );

    assert.equal(firstResult.reviewStatus, 'COMMENTED');
    assert.equal(refreshedResult.reviewStatus, 'COMMENTED');
  });

  // Both calls must reach all three GitLab endpoints.
  assert.equal(requests.length, 6);
});
