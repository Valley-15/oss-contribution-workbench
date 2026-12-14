import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';

process.env.OAUTH_ENCRYPTION_KEY = Buffer.alloc(32, 1).toString('base64');

const { getGitLabRepository } =
  await import('../repositories/gitlab.provider.js');
const { prisma } = await import('../../lib/prisma.js');
const { encryptOAuthToken } = await import('../oauth-token-encryption.js');
const { AppError } = await import('../../lib/app-error.js');

const USER_ID = 'test-user-123';

function createConnection() {
  return {
    userId: USER_ID,
    accessTokenEncrypted: encryptOAuthToken('test-access-token'),
    refreshTokenEncrypted: encryptOAuthToken('test-refresh-token'),
    tokenExpiresAt: new Date(Date.now() + 10 * 60 * 1000),
    scopes: ['read_api', 'read_user'],
  };
}

function createRepository(overrides: Record<string, unknown> = {}) {
  return {
    id: 12345,
    name: 'project',
    path_with_namespace: 'group/project',
    web_url: 'https://gitlab.com/group/project',
    description: 'A test repository.',
    default_branch: 'main',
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

test('fetches and maps GitLab repository metadata', async (t) => {
  const requests = mockGitLabFetch(t, [jsonResponse(createRepository())]);

  await withPrismaConnection(async () => {
    const result = await getGitLabRepository(USER_ID, 'group', 'project');

    assert.deepEqual(result, {
      externalId: '12345',
      name: 'project',
      fullName: 'group/project',
      url: 'https://gitlab.com/group/project',
      description: 'A test repository.',
      defaultBranch: 'main',
    });
  });

  assert.equal(requests.length, 1);
  assert.ok(requests[0]?.url.includes('/projects/group%2Fproject'));
  assert.equal(requests[0]?.authorization, 'Bearer test-access-token');
  assert.equal(requests[0]?.accept, 'application/json');
});

test('reuses cached repository metadata without another API request', async (t) => {
  const requests = mockGitLabFetch(t, [jsonResponse(createRepository())]);

  await withPrismaConnection(async () => {
    const firstResult = await getGitLabRepository(
      USER_ID,
      'cache-test-group',
      'project',
    );

    const secondResult = await getGitLabRepository(
      USER_ID,
      'cache-test-group',
      'project',
    );

    assert.deepEqual(secondResult, firstResult);
  });

  assert.equal(requests.length, 1);
});

test('maps repository metadata with null optional fields', async (t) => {
  mockGitLabFetch(t, [
    jsonResponse(
      createRepository({
        description: null,
        default_branch: null,
      }),
    ),
  ]);

  await withPrismaConnection(async () => {
    const result = await getGitLabRepository(
      USER_ID,
      'null-fields-group',
      'project',
    );

    assert.equal(result.description, null);
    assert.equal(result.defaultBranch, null);
  });
});

test('rejects an empty namespace without making an API request', async () => {
  await assert.rejects(getGitLabRepository(USER_ID, '  ', 'project'), {
    message: 'INVALID_GITLAB_REPOSITORY',
  });
});

test('rejects an empty repository name without making an API request', async () => {
  await assert.rejects(getGitLabRepository(USER_ID, 'group', '  '), {
    message: 'INVALID_GITLAB_REPOSITORY',
  });
});

test('rejects malformed GitLab repository responses', async (t) => {
  mockGitLabFetch(t, [jsonResponse({ id: 12345, name: 'project' })]);

  await withPrismaConnection(async () => {
    await assert.rejects(
      getGitLabRepository(USER_ID, 'malformed-group', 'project'),
      { message: 'INVALID_GITLAB_REPOSITORY_RESPONSE' },
    );
  });
});

test('rejects invalid repository IDs', async (t) => {
  mockGitLabFetch(t, [jsonResponse(createRepository({ id: -1 }))]);

  await withPrismaConnection(async () => {
    await assert.rejects(
      getGitLabRepository(USER_ID, 'invalid-id-group', 'project'),
      { message: 'INVALID_GITLAB_REPOSITORY_RESPONSE' },
    );
  });
});

test('maps GitLab API errors to repository-specific AppErrors', async (t) => {
  const cases = [
    { status: 401, code: 'GITLAB_UNAUTHORIZED' },
    { status: 403, code: 'GITLAB_FORBIDDEN' },
    { status: 404, code: 'GITLAB_REPOSITORY_NOT_FOUND' },
    { status: 429, code: 'GITLAB_RATE_LIMITED' },
    { status: 500, code: 'GITLAB_API_ERROR' },
  ];

  for (const { status, code } of cases) {
    await t.test(`${status} maps to ${code}`, async (st) => {
      mockGitLabFetch(st, [
        jsonResponse({ message: 'GitLab API error' }, status),
      ]);

      await withPrismaConnection(async () => {
        await assert.rejects(
          getGitLabRepository(USER_ID, `api-error-${status}`, 'project'),
          (error: unknown) => {
            assert.ok(error instanceof AppError);
            assert.equal(error.statusCode, status === 500 ? 502 : status);
            assert.equal(error.code, code);
            return true;
          },
        );
      });
    });
  }
});
