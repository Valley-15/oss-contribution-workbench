import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';

process.env.OAUTH_ENCRYPTION_KEY = Buffer.alloc(32, 1).toString('base64');

const { gitlabIssueProvider } = await import('../issues/gitlab.provider.js');
const { prisma } = await import('../../lib/prisma.js');
const { encryptOAuthToken } = await import('../oauth-token-encryption.js');

const USER_ID = 'test-user-123';

const parsedUrl = {
  platform: 'GITLAB' as const,
  repositoryFullName: 'group/project',
  externalId: '42',
  issueUrl: 'https://gitlab.com/group/project/-/issues/42',
};

function createConnection() {
  return {
    userId: USER_ID,
    accessTokenEncrypted: encryptOAuthToken('test-access-token'),
    refreshTokenEncrypted: encryptOAuthToken('test-refresh-token'),
    tokenExpiresAt: new Date(Date.now() + 10 * 60 * 1000),
    scopes: ['read_api', 'read_user'],
  };
}

function createIssue(overrides: Record<string, unknown> = {}) {
  return {
    iid: 42,
    title: 'Improve project documentation',
    description: 'Update the project README.',
    web_url: parsedUrl.issueUrl,
    state: 'opened',
    created_at: '2026-11-01T10:00:00.000Z',
    updated_at: '2026-11-02T10:00:00.000Z',
    author: {
      username: 'test-author',
    },
    labels: ['documentation', 'good first issue'],
    assignees: [
      {
        username: 'developer-one',
      },
    ],
    ...overrides,
  };
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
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

test('fetches and maps a GitLab issue', async (t) => {
  const requests = mockGitLabFetch(t, [jsonResponse(createIssue())]);

  await withPrismaConnection(async () => {
    const result = await gitlabIssueProvider.fetchIssue(parsedUrl, USER_ID);

    assert.equal(result.externalId, '42');
    assert.equal(result.title, 'Improve project documentation');
    assert.equal(result.description, 'Update the project README.');
    assert.equal(result.url, parsedUrl.issueUrl);
    assert.equal(result.platformStatus, 'OPEN');

    assert.deepEqual(result.labels, ['documentation', 'good first issue']);

    assert.deepEqual(result.assignees, ['developer-one']);
    assert.equal(result.authorLogin, 'test-author');

    assert.equal(
      result.providerCreatedAt?.toISOString(),
      '2026-11-01T10:00:00.000Z',
    );

    assert.equal(
      result.providerUpdatedAt?.toISOString(),
      '2026-11-02T10:00:00.000Z',
    );
  });

  assert.equal(requests.length, 1);
  assert.ok(requests[0]?.url.includes('/projects/group%2Fproject/issues/42'));
  assert.equal(requests[0]?.authorization, 'Bearer test-access-token');
  assert.equal(requests[0]?.accept, 'application/json');
});

test('reuses cached GitLab issue data without another API request', async (t) => {
  const requests = mockGitLabFetch(t, [jsonResponse(createIssue())]);

  await withPrismaConnection(async () => {
    const cacheTestUrl = {
      ...parsedUrl,
      repositoryFullName: 'cache-test-group/project',
    };

    const firstResult = await gitlabIssueProvider.fetchIssue(
      cacheTestUrl,
      USER_ID,
    );

    const secondResult = await gitlabIssueProvider.fetchIssue(
      cacheTestUrl,
      USER_ID,
    );

    assert.deepEqual(secondResult, firstResult);
  });

  assert.equal(requests.length, 1);
});

test('forceRefresh bypasses cached GitLab issue data', async (t) => {
  const requests = mockGitLabFetch(t, [
    jsonResponse(createIssue()),
    jsonResponse(
      createIssue({
        title: 'Updated documentation',
      }),
    ),
  ]);

  await withPrismaConnection(async () => {
    const refreshTestUrl = {
      ...parsedUrl,
      repositoryFullName: 'refresh-test-group/project',
    };

    const firstResult = await gitlabIssueProvider.fetchIssue(
      refreshTestUrl,
      USER_ID,
    );

    const refreshedResult = await gitlabIssueProvider.fetchIssue(
      refreshTestUrl,
      USER_ID,
      { forceRefresh: true },
    );

    assert.equal(firstResult.title, 'Improve project documentation');
    assert.equal(refreshedResult.title, 'Updated documentation');
  });

  assert.equal(requests.length, 2);
});

test('maps a closed GitLab issue', async (t) => {
  mockGitLabFetch(t, [jsonResponse(createIssue({ state: 'closed' }))]);

  await withPrismaConnection(async () => {
    const result = await gitlabIssueProvider.fetchIssue(
      {
        ...parsedUrl,
        repositoryFullName: 'closed-test-group/project',
      },
      USER_ID,
    );

    assert.equal(result.platformStatus, 'CLOSED');
  });
});

test('handles a null description and author', async (t) => {
  mockGitLabFetch(t, [
    jsonResponse(
      createIssue({
        description: null,
        author: null,
      }),
    ),
  ]);

  await withPrismaConnection(async () => {
    const result = await gitlabIssueProvider.fetchIssue(
      {
        ...parsedUrl,
        repositoryFullName: 'null-fields-group/project',
      },
      USER_ID,
    );

    assert.equal(result.description, null);
    assert.equal(result.authorLogin, null);
  });
});

test('rejects an invalid platform', async () => {
  await assert.rejects(
    gitlabIssueProvider.fetchIssue(
      { ...parsedUrl, platform: 'GITHUB' },
      USER_ID,
    ),
    { message: 'INVALID_ISSUE_URL' },
  );
});

test('rejects a missing repository name', async () => {
  await assert.rejects(
    gitlabIssueProvider.fetchIssue(
      { ...parsedUrl, repositoryFullName: '' },
      USER_ID,
    ),
    { message: 'INVALID_ISSUE_URL' },
  );
});

test('rejects invalid issue IDs', async () => {
  for (const externalId of ['0', '-1', 'abc', '1.5', '01']) {
    await assert.rejects(
      gitlabIssueProvider.fetchIssue({ ...parsedUrl, externalId }, USER_ID),
      { message: 'INVALID_ISSUE_URL' },
    );
  }
});

test('rejects malformed GitLab issue responses', async (t) => {
  mockGitLabFetch(t, [
    jsonResponse({
      iid: 42,
      title: 'Incomplete issue',
    }),
  ]);

  await withPrismaConnection(async () => {
    await assert.rejects(
      gitlabIssueProvider.fetchIssue(
        {
          ...parsedUrl,
          repositoryFullName: 'malformed-test-group/project',
        },
        USER_ID,
      ),
      { message: 'INVALID_PROVIDER_RESPONSE' },
    );
  });
});

test('maps GitLab API error responses correctly', async (t) => {
  const cases = [
    { status: 401, error: 'GITLAB_AUTHENTICATION_FAILED' },
    { status: 403, error: 'GITLAB_ACCESS_DENIED' },
    { status: 404, error: 'PROVIDER_ISSUE_NOT_FOUND' },
    { status: 429, error: 'PROVIDER_RATE_LIMITED' },
    { status: 500, error: 'PROVIDER_API_ERROR' },
  ];

  for (const { status, error } of cases) {
    await t.test(`${status} returns ${error}`, async (st) => {
      mockGitLabFetch(st, [
        jsonResponse({ message: 'GitLab API error' }, status),
      ]);

      await withPrismaConnection(async () => {
        await assert.rejects(
          gitlabIssueProvider.fetchIssue(
            {
              ...parsedUrl,
              repositoryFullName: `api-error-${status}/project`,
            },
            USER_ID,
          ),
          { message: error },
        );
      });
    });
  }
});
