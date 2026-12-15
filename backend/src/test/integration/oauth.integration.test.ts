import { config } from 'dotenv';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';

import { cleanupTestUser } from '../helpers/database.js';
import { registerAndLogin } from '../helpers/auth.js';

// Load the isolated test database configuration before importing the app.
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

// Use test-only OAuth configuration. No real provider credentials are needed.
process.env.OAUTH_ENCRYPTION_KEY = Buffer.alloc(32, 1).toString('base64');
process.env.FRONTEND_URL = 'http://localhost:3000';

process.env.GITHUB_CLIENT_ID = 'test-github-client';
process.env.GITHUB_CLIENT_SECRET = 'test-github-secret';
process.env.GITHUB_REDIRECT_URI =
  'http://localhost:4000/api/v1/auth/github/callback';

process.env.GITLAB_CLIENT_ID = 'test-gitlab-client';
process.env.GITLAB_CLIENT_SECRET = 'test-gitlab-secret';
process.env.GITLAB_REDIRECT_URI =
  'http://localhost:4000/api/v1/auth/gitlab/callback';
process.env.GOOGLE_CLIENT_ID = 'test-google-client';

const [{ default: app }, { prisma }] = await Promise.all([
  import('../../app.js'),
  import('../../lib/prisma.js'),
]);

const server = app.listen(0);

let baseUrl: string;
let user: Awaited<ReturnType<typeof registerAndLogin>>;

before(async () => {
  await new Promise<void>((resolve) => {
    server.once('listening', resolve);
  });

  const address = server.address();

  if (!address || typeof address === 'string') {
    throw new Error('Could not determine test server address');
  }

  baseUrl = `http://127.0.0.1:${address.port}`;

  user = await registerAndLogin(baseUrl, `oauth-${randomUUID()}@example.com`);
});

after(async () => {
  try {
    if (user) {
      await cleanupTestUser(prisma, user.id);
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

test('GitHub and GitLab OAuth connection, state validation and disconnection', async (t) => {
  const headers = {
    Origin: 'http://localhost:3000',
    Cookie: user.cookie,
  };

  const originalFetch = globalThis.fetch;

  const providerRequests: string[] = [];

  function jsonResponse(data: unknown): Response {
    return new Response(JSON.stringify(data), {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
      },
    });
  }

  // Mock external OAuth requests while keeping local API requests real.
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

      if (url === 'https://github.com/login/oauth/access_token') {
        providerRequests.push(url);

        const body =
          init?.body instanceof URLSearchParams
            ? init.body
            : new URLSearchParams(
                typeof init?.body === 'string' ? init.body : '',
              );

        assert.equal(body.get('client_id'), 'test-github-client');
        assert.equal(body.get('code'), 'github-test-code');
        assert.ok(body.get('code_verifier'));

        return jsonResponse({
          access_token: 'github-test-access-token',
          refresh_token: 'github-test-refresh-token',
          expires_in: 28800,
          refresh_token_expires_in: 15897600,
          token_type: 'bearer',
          scope: 'read:user offline_access',
        });
      }

      if (url === 'https://api.github.com/user') {
        providerRequests.push(url);

        assert.equal(
          new Headers(init?.headers).get('Authorization'),
          'Bearer github-test-access-token',
        );

        return jsonResponse({
          id: 987654,
          login: 'oauth-github-user',
          name: 'OAuth GitHub User',
        });
      }

      if (url === 'https://gitlab.com/oauth/token') {
        providerRequests.push(url);

        const body =
          init?.body instanceof URLSearchParams
            ? init.body
            : new URLSearchParams(
                typeof init?.body === 'string' ? init.body : '',
              );

        assert.equal(body.get('client_id'), 'test-gitlab-client');
        assert.equal(body.get('code'), 'gitlab-test-code');
        assert.equal(body.get('grant_type'), 'authorization_code');
        assert.ok(body.get('code_verifier'));

        return jsonResponse({
          access_token: 'gitlab-test-access-token',
          refresh_token: 'gitlab-test-refresh-token',
          token_type: 'Bearer',
          expires_in: 7200,
          created_at: Math.floor(Date.now() / 1000),
          scope: 'read_api read_user',
        });
      }

      if (url === 'https://gitlab.com/api/v4/user') {
        providerRequests.push(url);

        assert.equal(
          new Headers(init?.headers).get('Authorization'),
          'Bearer gitlab-test-access-token',
        );

        return jsonResponse({
          id: 123456,
          username: 'oauth-gitlab-user',
          name: 'OAuth GitLab User',
          email: 'oauth-gitlab@example.com',
        });
      }

      // Requests to the local Express application must use real fetch.
      if (url.startsWith(baseUrl)) {
        return originalFetch(input, init);
      }

      throw new Error(`Unexpected external request: ${url}`);
    },
  );

  // Verify that CORS allows the configured frontend origin.
  const allowedCorsResponse = await originalFetch(
    `${baseUrl}/api/v1/auth/github`,
    {
      method: 'OPTIONS',
      headers: {
        Origin: 'http://localhost:3000',
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'content-type',
      },
    },
  );

  assert.equal(allowedCorsResponse.status, 204);
  assert.equal(
    allowedCorsResponse.headers.get('access-control-allow-origin'),
    'http://localhost:3000',
  );
  assert.equal(
    allowedCorsResponse.headers.get('access-control-allow-credentials'),
    'true',
  );

  // An untrusted origin must not receive permission to access the API.
  const rejectedCorsResponse = await originalFetch(
    `${baseUrl}/api/v1/auth/github`,
    {
      method: 'OPTIONS',
      headers: {
        Origin: 'https://untrusted.example.com',
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'content-type',
      },
    },
  );

  assert.notEqual(
    rejectedCorsResponse.headers.get('access-control-allow-origin'),
    'https://untrusted.example.com',
  );

  // Helper: start OAuth and inspect the provider redirect.
  async function startConnection(
    provider: 'github' | 'gitlab',
  ): Promise<{ state: string; authorizationUrl: URL }> {
    const response = await originalFetch(
      `${baseUrl}/api/v1/auth/${provider}/connect`,
      {
        headers,
        redirect: 'manual',
      },
    );

    assert.equal(response.status, 302);

    const location = response.headers.get('location');

    assert.ok(location, 'OAuth connection should redirect to the provider');

    const authorizationUrl = new URL(location);

    const state = authorizationUrl.searchParams.get('state');

    assert.ok(state, 'Authorization URL should contain OAuth state');

    assert.equal(
      authorizationUrl.searchParams.get('code_challenge_method'),
      'S256',
    );

    assert.ok(
      authorizationUrl.searchParams.get('code_challenge'),
      'Authorization URL should contain a PKCE challenge',
    );

    return { state, authorizationUrl };
  }

  // Helper: invoke an OAuth callback.
  async function callback(
    provider: 'github' | 'gitlab',
    state: string,
    code: string,
  ): Promise<Response> {
    const query = new URLSearchParams({ state, code });

    return originalFetch(
      `${baseUrl}/api/v1/auth/${provider}/callback?${query}`,
      {
        headers,
        redirect: 'manual',
      },
    );
  }

  // Helper: verify the status returned by the settings redirect.
  function assertSettingsRedirect(
    response: Response,
    provider: 'github' | 'gitlab',
    expectedStatus: string,
  ) {
    assert.equal(response.status, 302);

    const location = response.headers.get('location');

    assert.ok(location);

    const redirectUrl = new URL(location);

    assert.equal(redirectUrl.origin, 'http://localhost:3000');
    assert.equal(redirectUrl.pathname, '/settings');
    assert.equal(redirectUrl.searchParams.get(provider), expectedStatus);
  }

  try {
    // 1. Invalid GitHub state must be rejected.
    await startConnection('github');

    const invalidGitHubResponse = await callback(
      'github',
      'incorrect-state',
      'github-test-code',
    );

    assertSettingsRedirect(invalidGitHubResponse, 'github', 'invalid');

    assert.equal(
      providerRequests.length,
      0,
      'Invalid state must not trigger provider requests',
    );

    // 2. A valid GitHub connection must persist encrypted tokens.
    const github = await startConnection('github');

    assert.equal(
      github.authorizationUrl.searchParams.get('client_id'),
      'test-github-client',
    );

    const githubResponse = await callback(
      'github',
      github.state,
      'github-test-code',
    );

    assertSettingsRedirect(githubResponse, 'github', 'connected');

    const githubConnection = await prisma.gitHubConnection.findUnique({
      where: { userId: user.id },
    });

    assert.ok(githubConnection);
    assert.equal(githubConnection.githubUserId, '987654');
    assert.equal(githubConnection.username, 'oauth-github-user');

    assert.notEqual(
      githubConnection.accessTokenEncrypted,
      'github-test-access-token',
      'GitHub access token must be encrypted',
    );

    assert.notEqual(
      githubConnection.refreshTokenEncrypted,
      'github-test-refresh-token',
      'GitHub refresh token must be encrypted',
    );

    assert.ok(githubConnection.tokenExpiresAt);
    assert.ok(githubConnection.refreshTokenExpiresAt);

    assert.deepEqual(githubConnection.scopes, ['read:user', 'offline_access']);

    // 3. OAuth state must be single-use.
    const repeatedGitHubCallback = await callback(
      'github',
      github.state,
      'github-test-code',
    );

    assertSettingsRedirect(repeatedGitHubCallback, 'github', 'invalid');

    // 4. GitHub connection status must be available through the API.
    const githubStatusResponse = await originalFetch(
      `${baseUrl}/api/v1/auth/github`,
      { headers },
    );

    assert.equal(githubStatusResponse.status, 200);

    const githubStatus = await githubStatusResponse.json();

    assert.equal(githubStatus.connected, true);
    assert.equal(githubStatus.connection.username, 'oauth-github-user');

    // 5. Invalid GitLab state must also be rejected.
    await startConnection('gitlab');

    const invalidGitLabResponse = await callback(
      'gitlab',
      'incorrect-state',
      'gitlab-test-code',
    );

    assertSettingsRedirect(invalidGitLabResponse, 'gitlab', 'invalid');

    // 6. A valid GitLab connection must persist encrypted tokens.
    const gitlab = await startConnection('gitlab');

    assert.equal(
      gitlab.authorizationUrl.searchParams.get('client_id'),
      'test-gitlab-client',
    );

    const gitlabResponse = await callback(
      'gitlab',
      gitlab.state,
      'gitlab-test-code',
    );

    assertSettingsRedirect(gitlabResponse, 'gitlab', 'connected');

    const gitlabConnection = await prisma.gitLabConnection.findUnique({
      where: { userId: user.id },
    });

    assert.ok(gitlabConnection);
    assert.equal(gitlabConnection.gitlabUserId, '123456');
    assert.equal(gitlabConnection.username, 'oauth-gitlab-user');

    assert.notEqual(
      gitlabConnection.accessTokenEncrypted,
      'gitlab-test-access-token',
      'GitLab access token must be encrypted',
    );

    assert.notEqual(
      gitlabConnection.refreshTokenEncrypted,
      'gitlab-test-refresh-token',
      'GitLab refresh token must be encrypted',
    );

    assert.ok(gitlabConnection.tokenExpiresAt);

    assert.deepEqual(gitlabConnection.scopes, ['read_api', 'read_user']);

    // 7. GitLab connection status must be available through the API.
    const gitlabStatusResponse = await originalFetch(
      `${baseUrl}/api/v1/auth/gitlab`,
      { headers },
    );

    assert.equal(gitlabStatusResponse.status, 200);

    const gitlabStatus = await gitlabStatusResponse.json();

    assert.equal(gitlabStatus.connected, true);
    assert.equal(gitlabStatus.connection.username, 'oauth-gitlab-user');

    // 8. Disconnect GitHub and verify database removal.
    const disconnectGitHubResponse = await originalFetch(
      `${baseUrl}/api/v1/auth/github`,
      {
        method: 'DELETE',
        headers,
      },
    );

    assert.equal(disconnectGitHubResponse.status, 200);

    assert.equal(
      await prisma.gitHubConnection.count({
        where: { userId: user.id },
      }),
      0,
    );

    const githubAfterDisconnect = await originalFetch(
      `${baseUrl}/api/v1/auth/github`,
      { headers },
    );

    assert.equal(githubAfterDisconnect.status, 200);

    const githubDisconnectedStatus = await githubAfterDisconnect.json();

    assert.equal(githubDisconnectedStatus.connected, false);
    assert.equal(githubDisconnectedStatus.connection, null);

    // 9. Disconnect GitLab and verify database removal.
    const disconnectGitLabResponse = await originalFetch(
      `${baseUrl}/api/v1/auth/gitlab`,
      {
        method: 'DELETE',
        headers,
      },
    );

    assert.equal(disconnectGitLabResponse.status, 200);

    assert.equal(
      await prisma.gitLabConnection.count({
        where: { userId: user.id },
      }),
      0,
    );

    const gitlabAfterDisconnect = await originalFetch(
      `${baseUrl}/api/v1/auth/gitlab`,
      { headers },
    );

    assert.equal(gitlabAfterDisconnect.status, 200);

    const gitlabDisconnectedStatus = await gitlabAfterDisconnect.json();

    assert.equal(gitlabDisconnectedStatus.connected, false);
    assert.equal(gitlabDisconnectedStatus.connection, null);

    // Verify that both providers were actually contacted.
    assert.ok(
      providerRequests.includes('https://github.com/login/oauth/access_token'),
    );

    assert.ok(providerRequests.includes('https://api.github.com/user'));

    assert.ok(providerRequests.includes('https://gitlab.com/oauth/token'));

    assert.ok(providerRequests.includes('https://gitlab.com/api/v4/user'));
  } finally {
    // The test runner restores the mocked fetch after the test.
  }
});

test('Google OAuth nonce expiry and single-use protection', async (t) => {
  const headers = {
    Origin: 'http://localhost:3000',
    Cookie: user.cookie,
    'Content-Type': 'application/json',
  };

  const signInUrl = `${baseUrl}/api/v1/auth/google`;
  const signInNonceUrl = `${baseUrl}/api/v1/auth/google/nonce`;
  const linkUrl = `${baseUrl}/api/v1/auth/google/link`;
  const linkNonceUrl = `${baseUrl}/api/v1/auth/google/link/nonce`;

  // 1. Google sign-in must reject a missing nonce.
  const missingSignInNonce = await fetch(signInUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify({ idToken: 'invalid-test-token' }),
  });

  assert.equal(missingSignInNonce.status, 400);

  // Mock time so expiry can be tested without waiting five minutes.
  let mockedNow = Date.now();

  t.mock.method(Date, 'now', () => mockedNow);

  // 2. Google sign-in must reject an expired nonce.
  const signInNonceResponse = await fetch(signInNonceUrl, { headers });

  assert.equal(signInNonceResponse.status, 200);

  mockedNow += 6 * 60 * 1000;

  const expiredSignInNonce = await fetch(signInUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify({ idToken: 'invalid-test-token' }),
  });

  assert.equal(expiredSignInNonce.status, 400);

  // 3. A valid sign-in nonce must be consumed after token verification fails.
  const freshSignInNonce = await fetch(signInNonceUrl, { headers });

  assert.equal(freshSignInNonce.status, 200);

  const invalidSignInToken = await fetch(signInUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify({ idToken: 'invalid-test-token' }),
  });

  assert.equal(invalidSignInToken.status, 401);

  const reusedSignInNonce = await fetch(signInUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify({ idToken: 'invalid-test-token' }),
  });

  assert.equal(reusedSignInNonce.status, 400);

  // 4. Google account linking must reject a missing nonce.
  const missingLinkNonce = await fetch(linkUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify({ idToken: 'invalid-test-token' }),
  });

  assert.equal(missingLinkNonce.status, 400);

  // 5. Google account linking must reject an expired nonce.
  const linkNonceResponse = await fetch(linkNonceUrl, { headers });

  assert.equal(linkNonceResponse.status, 200);

  mockedNow += 6 * 60 * 1000;

  const expiredLinkNonce = await fetch(linkUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify({ idToken: 'invalid-test-token' }),
  });

  assert.equal(expiredLinkNonce.status, 400);

  // 6. A valid linking nonce must also be single-use.
  const freshLinkNonce = await fetch(linkNonceUrl, { headers });

  assert.equal(freshLinkNonce.status, 200);

  const invalidLinkToken = await fetch(linkUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify({ idToken: 'invalid-test-token' }),
  });

  assert.equal(invalidLinkToken.status, 401);

  const reusedLinkNonce = await fetch(linkUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify({ idToken: 'invalid-test-token' }),
  });

  assert.equal(reusedLinkNonce.status, 400);
});
