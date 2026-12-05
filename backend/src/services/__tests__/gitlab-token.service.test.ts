import test from 'node:test';
import assert from 'node:assert/strict';

process.env.OAUTH_ENCRYPTION_KEY = Buffer.alloc(32, 1).toString('base64');

const { getValidGitLabAccessToken } =
  await import('../gitlab-token.service.js');

const { prisma } = await import('../../lib/prisma.js');

const { encryptOAuthToken, decryptOAuthToken } =
  await import('../oauth-token-encryption.js');

const USER_ID = 'test-user-123';

function createConnection(overrides: Record<string, unknown> = {}) {
  return {
    userId: USER_ID,
    accessTokenEncrypted: encryptOAuthToken('old-access-token'),
    refreshTokenEncrypted: encryptOAuthToken('old-refresh-token'),
    tokenExpiresAt: new Date(Date.now() - 60_000),
    scopes: ['read_api', 'read_user'],
    ...overrides,
  };
}

function createGitLabTokenResponse() {
  return new Response(
    JSON.stringify({
      access_token: 'new-access-token',
      refresh_token: 'new-refresh-token',
      token_type: 'Bearer',
      expires_in: 7200,
      scope: 'read_api read_user',
    }),
    {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    },
  );
}

async function withPrismaMocks(
  findUnique: (...args: never[]) => Promise<unknown>,
  update: (...args: never[]) => Promise<unknown>,
  run: () => Promise<void>,
) {
  const delegate = prisma.gitLabConnection;

  const originalFindUnique = delegate.findUnique;
  const originalUpdate = delegate.update;

  delegate.findUnique = findUnique as typeof delegate.findUnique;
  delegate.update = update as typeof delegate.update;

  try {
    await run();
  } finally {
    delegate.findUnique = originalFindUnique;
    delegate.update = originalUpdate;
  }
}

test('returns the existing access token when it is still valid', async () => {
  const connection = createConnection({
    tokenExpiresAt: new Date(Date.now() + 10 * 60 * 1000),
  });

  await withPrismaMocks(
    async () => connection,
    async () => connection,
    async () => {
      const result = await getValidGitLabAccessToken(USER_ID);

      assert.equal(result, 'old-access-token');
    },
  );
});

test('refreshes an expired access token and saves both rotated tokens', async (t) => {
  const connection = createConnection();

  let lookupCount = 0;
  let updatedData: Record<string, unknown> | undefined;

  await withPrismaMocks(
    async () => {
      lookupCount += 1;
      return connection;
    },
    async (args) => {
      updatedData = (args as { data: Record<string, unknown> }).data;
      return connection;
    },
    async () => {
      t.mock.method(globalThis, 'fetch', async () =>
        createGitLabTokenResponse(),
      );

      const result = await getValidGitLabAccessToken(USER_ID);

      assert.equal(result, 'new-access-token');
      assert.equal(lookupCount, 2);

      assert.ok(updatedData);

      assert.equal(
        decryptOAuthToken(updatedData.accessTokenEncrypted as string),
        'new-access-token',
      );

      assert.equal(
        decryptOAuthToken(updatedData.refreshTokenEncrypted as string),
        'new-refresh-token',
      );

      assert.ok(updatedData.tokenExpiresAt instanceof Date);

      assert.deepEqual(updatedData.scopes, ['read_api', 'read_user']);
    },
  );
});

test('throws when the GitLab account is not connected', async () => {
  await withPrismaMocks(
    async () => null,
    async () => null,
    async () => {
      await assert.rejects(getValidGitLabAccessToken(USER_ID), {
        message:
          'Connect your GitLab account in Settings to synchronize this repository.',
      });
    },
  );
});

test('throws when the refresh token is unavailable', async () => {
  const connection = createConnection({
    refreshTokenEncrypted: null,
  });

  await withPrismaMocks(
    async () => connection,
    async () => connection,
    async () => {
      await assert.rejects(getValidGitLabAccessToken(USER_ID), {
        message:
          'Your GitLab connection needs to be renewed. Reconnect GitLab in Settings.',
      });
    },
  );
});

test('propagates GitLab refresh failures without updating stored tokens', async (t) => {
  const connection = createConnection();

  let updateCalled = false;

  await withPrismaMocks(
    async () => connection,
    async () => {
      updateCalled = true;
      return connection;
    },
    async () => {
      t.mock.method(
        globalThis,
        'fetch',
        async () =>
          new Response('Invalid refresh token', {
            status: 400,
            statusText: 'Bad Request',
          }),
      );

      await assert.rejects(getValidGitLabAccessToken(USER_ID));

      assert.equal(updateCalled, false);
    },
  );
});

test('refreshes an access token that expires within the one-minute buffer', async (t) => {
  const connection = createConnection({
    tokenExpiresAt: new Date(Date.now() + 30_000),
  });

  await withPrismaMocks(
    async () => connection,
    async () => connection,
    async () => {
      t.mock.method(globalThis, 'fetch', async () =>
        createGitLabTokenResponse(),
      );

      const result = await getValidGitLabAccessToken(USER_ID);

      assert.equal(result, 'new-access-token');
    },
  );
});

test('shares one refresh operation across concurrent requests for the same user', async (t) => {
  const connection = createConnection();

  let lookupCount = 0;
  let fetchCount = 0;
  let updateCount = 0;

  await withPrismaMocks(
    async () => {
      lookupCount += 1;
      return connection;
    },
    async () => {
      updateCount += 1;
      return connection;
    },
    async () => {
      t.mock.method(globalThis, 'fetch', async () => {
        fetchCount += 1;

        await new Promise((resolve) => setTimeout(resolve, 50));

        return createGitLabTokenResponse();
      });

      const results = await Promise.all([
        getValidGitLabAccessToken(USER_ID),
        getValidGitLabAccessToken(USER_ID),
        getValidGitLabAccessToken(USER_ID),
      ]);

      assert.deepEqual(results, [
        'new-access-token',
        'new-access-token',
        'new-access-token',
      ]);

      assert.equal(fetchCount, 1);
      assert.equal(updateCount, 1);
      assert.equal(lookupCount, 4);
    },
  );
});
