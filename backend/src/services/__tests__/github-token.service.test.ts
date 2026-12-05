import test from 'node:test';
import assert from 'node:assert/strict';

process.env.OAUTH_ENCRYPTION_KEY = Buffer.alloc(32, 1).toString('base64');

const { getValidGitHubAccessToken } =
  await import('../github-token.service.js');

const { prisma } = await import('../../lib/prisma.js');

const { encryptOAuthToken, decryptOAuthToken } =
  await import('../oauth-token-encryption.js');

const USER_ID = 'test-user-123';

function createConnection(overrides: Record<string, unknown> = {}) {
  return {
    userId: USER_ID,
    accessTokenEncrypted: encryptOAuthToken('old-access-token', 'GITHUB'),
    refreshTokenEncrypted: encryptOAuthToken('old-refresh-token', 'GITHUB'),
    tokenExpiresAt: new Date(Date.now() - 60_000),
    refreshTokenExpiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    scopes: ['repo', 'read:user'],
    ...overrides,
  };
}

function createGitHubTokenResponse(overrides: Record<string, unknown> = {}) {
  return new Response(
    JSON.stringify({
      access_token: 'new-access-token',
      refresh_token: 'new-refresh-token',
      token_type: 'bearer',
      expires_in: 7200,
      refresh_token_expires_in: 15_768_000,
      scope: 'repo read:user',
      ...overrides,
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
  const delegate = prisma.gitHubConnection;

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

  let lookupCount = 0;

  await withPrismaMocks(
    async () => {
      lookupCount += 1;
      return connection;
    },
    async () => connection,
    async () => {
      const result = await getValidGitHubAccessToken(USER_ID);

      assert.equal(result, 'old-access-token');
      assert.equal(lookupCount, 1);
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
        createGitHubTokenResponse(),
      );

      const result = await getValidGitHubAccessToken(USER_ID);

      assert.equal(result, 'new-access-token');
      assert.equal(lookupCount, 2);

      assert.ok(updatedData);

      assert.equal(
        decryptOAuthToken(updatedData.accessTokenEncrypted as string, 'GITHUB'),
        'new-access-token',
      );

      assert.equal(
        decryptOAuthToken(
          updatedData.refreshTokenEncrypted as string,
          'GITHUB',
        ),
        'new-refresh-token',
      );

      assert.ok(updatedData.tokenExpiresAt instanceof Date);
      assert.ok(updatedData.refreshTokenExpiresAt instanceof Date);

      assert.deepEqual(updatedData.scopes, ['repo', 'read:user']);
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
        createGitHubTokenResponse(),
      );

      const result = await getValidGitHubAccessToken(USER_ID);

      assert.equal(result, 'new-access-token');
    },
  );
});

test('throws when the GitHub account is not connected', async () => {
  await withPrismaMocks(
    async () => null,
    async () => null,
    async () => {
      await assert.rejects(getValidGitHubAccessToken(USER_ID), {
        message:
          'Connect your GitHub account in Settings to synchronize this repository.',
      });
    },
  );
});

test('returns a non-expiring access token when no expiration or refresh token exists', async () => {
  const connection = createConnection({
    tokenExpiresAt: null,
    refreshTokenEncrypted: null,
  });

  await withPrismaMocks(
    async () => connection,
    async () => connection,
    async () => {
      const result = await getValidGitHubAccessToken(USER_ID);

      assert.equal(result, 'old-access-token');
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
      await assert.rejects(getValidGitHubAccessToken(USER_ID), {
        message:
          'Your GitHub connection needs to be renewed. Reconnect GitHub in Settings.',
      });
    },
  );
});

test('throws when the refresh token has expired', async () => {
  const connection = createConnection({
    refreshTokenExpiresAt: new Date(Date.now() - 60_000),
  });

  await withPrismaMocks(
    async () => connection,
    async () => connection,
    async () => {
      await assert.rejects(getValidGitHubAccessToken(USER_ID), {
        message:
          'Your GitHub connection has expired. Reconnect GitHub in Settings.',
      });
    },
  );
});

test('propagates GitHub refresh failures without updating stored tokens', async (t) => {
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

      await assert.rejects(getValidGitHubAccessToken(USER_ID));

      assert.equal(updateCalled, false);
    },
  );
});

test('requires a complete rotated token response before updating the connection', async (t) => {
  const connection = createConnection();

  let updateCalled = false;

  await withPrismaMocks(
    async () => connection,
    async () => {
      updateCalled = true;
      return connection;
    },
    async () => {
      t.mock.method(globalThis, 'fetch', async () =>
        createGitHubTokenResponse({
          refresh_token: undefined,
        }),
      );

      await assert.rejects(getValidGitHubAccessToken(USER_ID), {
        message: 'GitHub returned an incomplete OAuth token response.',
      });

      assert.equal(updateCalled, false);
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

        // Keep the refresh request pending briefly so concurrent
        // calls have an opportunity to share the same operation.
        await new Promise((resolve) => setTimeout(resolve, 50));

        return createGitHubTokenResponse();
      });

      const results = await Promise.all([
        getValidGitHubAccessToken(USER_ID),
        getValidGitHubAccessToken(USER_ID),
        getValidGitHubAccessToken(USER_ID),
      ]);

      assert.deepEqual(results, [
        'new-access-token',
        'new-access-token',
        'new-access-token',
      ]);

      assert.equal(fetchCount, 1);
      assert.equal(updateCount, 1);

      // Three initial lookups and one lookup inside the shared refresh.
      assert.equal(lookupCount, 4);
    },
  );
});
