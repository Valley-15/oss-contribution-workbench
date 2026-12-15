import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { after, test } from 'node:test';

import {
  createGitLabAuthorizationUrl,
  exchangeGitLabAuthorizationCode,
  fetchGitLabProfile,
  generateGitLabCodeVerifier,
  generateGitLabOAuthState,
  refreshGitLabAccessToken,
} from '../gitlab-oauth.service.js';

const originalEnvironment = {
  clientId: process.env.GITLAB_CLIENT_ID,
  clientSecret: process.env.GITLAB_CLIENT_SECRET,
  redirectUri: process.env.GITLAB_REDIRECT_URI,
};

process.env.GITLAB_CLIENT_ID = 'test-gitlab-client-id';
process.env.GITLAB_CLIENT_SECRET = 'test-gitlab-client-secret';
process.env.GITLAB_REDIRECT_URI =
  'http://localhost:5000/api/auth/gitlab/callback';

after(() => {
  if (originalEnvironment.clientId === undefined) {
    delete process.env.GITLAB_CLIENT_ID;
  } else {
    process.env.GITLAB_CLIENT_ID = originalEnvironment.clientId;
  }

  if (originalEnvironment.clientSecret === undefined) {
    delete process.env.GITLAB_CLIENT_SECRET;
  } else {
    process.env.GITLAB_CLIENT_SECRET = originalEnvironment.clientSecret;
  }

  if (originalEnvironment.redirectUri === undefined) {
    delete process.env.GITLAB_REDIRECT_URI;
  } else {
    process.env.GITLAB_REDIRECT_URI = originalEnvironment.redirectUri;
  }
});

test('generates a valid GitLab OAuth state', () => {
  const firstState = generateGitLabOAuthState();
  const secondState = generateGitLabOAuthState();

  assert.match(
    firstState,
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
  );

  assert.notEqual(firstState, secondState);
});

test('generates a secure base64url PKCE code verifier', () => {
  const firstVerifier = generateGitLabCodeVerifier();
  const secondVerifier = generateGitLabCodeVerifier();

  assert.match(firstVerifier, /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(firstVerifier, secondVerifier);
});

test('creates a GitLab authorization URL with the required parameters', () => {
  const state = 'test-oauth-state';
  const verifier = 'test-code-verifier';

  const authorizationUrl = new URL(
    createGitLabAuthorizationUrl(state, verifier),
  );

  const expectedChallenge = createHash('sha256')
    .update(verifier)
    .digest('base64url');

  assert.equal(
    authorizationUrl.origin + authorizationUrl.pathname,
    'https://gitlab.com/oauth/authorize',
  );

  assert.equal(
    authorizationUrl.searchParams.get('client_id'),
    'test-gitlab-client-id',
  );

  assert.equal(
    authorizationUrl.searchParams.get('redirect_uri'),
    'http://localhost:5000/api/auth/gitlab/callback',
  );

  assert.equal(authorizationUrl.searchParams.get('response_type'), 'code');

  assert.equal(authorizationUrl.searchParams.get('state'), state);
  assert.equal(
    authorizationUrl.searchParams.get('scope'),
    'read_api read_user',
  );
  assert.equal(
    authorizationUrl.searchParams.get('code_challenge'),
    expectedChallenge,
  );

  assert.equal(
    authorizationUrl.searchParams.get('code_challenge_method'),
    'S256',
  );
});

test('exchanges an authorization code for GitLab tokens', async (t) => {
  let capturedUrl = '';
  let capturedMethod = '';
  const capturedHeaders: Headers[] = [];
  const capturedBody: URLSearchParams[] = [];

  t.mock.method(
    globalThis,
    'fetch',
    async (url: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      capturedUrl = String(url);
      capturedMethod = init?.method ?? '';
      capturedHeaders.push(new Headers(init?.headers));
      capturedBody.push(new URLSearchParams(init?.body as URLSearchParams));

      return new Response(
        JSON.stringify({
          access_token: 'test-access-token',
          refresh_token: 'test-refresh-token',
          token_type: 'Bearer',
          expires_in: 7200,
          created_at: 1,
          scope: 'read_api read_user',
        }),
        {
          status: 200,
          headers: {
            'Content-Type': 'application/json',
          },
        },
      );
    },
  );

  const tokens = await exchangeGitLabAuthorizationCode(
    'test-authorization-code',
    'test-code-verifier',
  );

  assert.equal(capturedUrl, 'https://gitlab.com/oauth/token');
  assert.equal(capturedMethod, 'POST');
  assert.equal(
    capturedHeaders[0]?.get('Content-Type'),
    'application/x-www-form-urlencoded',
  );

  assert.equal(capturedBody[0]?.get('client_id'), 'test-gitlab-client-id');

  assert.equal(
    capturedBody[0]?.get('client_secret'),
    'test-gitlab-client-secret',
  );

  assert.equal(capturedBody[0]?.get('code'), 'test-authorization-code');

  assert.equal(capturedBody[0]?.get('grant_type'), 'authorization_code');

  assert.equal(
    capturedBody[0]?.get('redirect_uri'),
    'http://localhost:5000/api/auth/gitlab/callback',
  );

  assert.equal(capturedBody[0]?.get('code_verifier'), 'test-code-verifier');

  assert.equal(tokens.accessToken, 'test-access-token');
  assert.equal(tokens.refreshToken, 'test-refresh-token');
  assert.deepEqual(tokens.scopes, ['read_api', 'read_user']);

  const remainingLifetime = tokens.expiresAt.getTime() - Date.now();

  assert.ok(remainingLifetime > 7_190_000);
  assert.ok(remainingLifetime <= 7_200_000);
});

test('uses the required scopes when the token response omits scope', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    async (): Promise<Response> =>
      new Response(
        JSON.stringify({
          access_token: 'test-access-token',
          refresh_token: 'test-refresh-token',
          token_type: 'Bearer',
          expires_in: 3600,
          created_at: 1,
        }),
        { status: 200 },
      ),
  );

  const tokens = await exchangeGitLabAuthorizationCode(
    'test-code',
    'test-verifier',
  );

  assert.deepEqual(tokens.scopes, ['read_api', 'read_user']);
});

test('refreshes GitLab tokens using the refresh token grant', async (t) => {
  const capturedBody: URLSearchParams[] = [];

  t.mock.method(
    globalThis,
    'fetch',
    async (_url: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      capturedBody.push(new URLSearchParams(init?.body as URLSearchParams));

      return new Response(
        JSON.stringify({
          access_token: 'rotated-access-token',
          refresh_token: 'rotated-refresh-token',
          token_type: 'Bearer',
          expires_in: 7200,
          created_at: 1,
          scope: 'read_api read_user',
        }),
        { status: 200 },
      );
    },
  );

  const tokens = await refreshGitLabAccessToken('previous-refresh-token');

  assert.equal(capturedBody[0]?.get('grant_type'), 'refresh_token');

  assert.equal(capturedBody[0]?.get('refresh_token'), 'previous-refresh-token');

  assert.equal(capturedBody[0]?.get('client_id'), 'test-gitlab-client-id');

  assert.equal(
    capturedBody[0]?.get('client_secret'),
    'test-gitlab-client-secret',
  );

  assert.equal(
    capturedBody[0]?.get('redirect_uri'),
    'http://localhost:5000/api/auth/gitlab/callback',
  );

  assert.equal(tokens.accessToken, 'rotated-access-token');
  assert.equal(tokens.refreshToken, 'rotated-refresh-token');
});

test('rejects unsuccessful GitLab token requests', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    async (): Promise<Response> =>
      new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 }),
  );

  await assert.rejects(
    exchangeGitLabAuthorizationCode('invalid-code', 'test-verifier'),
    {
      message: 'GitLab token request failed (400).',
    },
  );
});

test('rejects token responses without an access token', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    async (): Promise<Response> =>
      new Response(
        JSON.stringify({
          refresh_token: 'test-refresh-token',
          expires_in: 3600,
        }),
        { status: 200 },
      ),
  );

  await assert.rejects(
    exchangeGitLabAuthorizationCode('test-code', 'test-verifier'),
    {
      message: 'GitLab returned an invalid token response.',
    },
  );
});

test('rejects token responses without a refresh token', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    async (): Promise<Response> =>
      new Response(
        JSON.stringify({
          access_token: 'test-access-token',
          expires_in: 3600,
        }),
        { status: 200 },
      ),
  );

  await assert.rejects(
    exchangeGitLabAuthorizationCode('test-code', 'test-verifier'),
    {
      message: 'GitLab returned an invalid token response.',
    },
  );
});

test('rejects token responses with an invalid expiry', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    async (): Promise<Response> =>
      new Response(
        JSON.stringify({
          access_token: 'test-access-token',
          refresh_token: 'test-refresh-token',
          expires_in: 0,
        }),
        { status: 200 },
      ),
  );

  await assert.rejects(
    exchangeGitLabAuthorizationCode('test-code', 'test-verifier'),
    {
      message: 'GitLab returned an invalid token response.',
    },
  );
});

test('fetches the authenticated GitLab user profile', async (t) => {
  let capturedUrl = '';
  let capturedAuthorization: string | null = null;

  t.mock.method(
    globalThis,
    'fetch',
    async (url: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      capturedUrl = String(url);

      const headers = new Headers(init?.headers);
      capturedAuthorization = headers.get('Authorization');

      return new Response(
        JSON.stringify({
          id: 123,
          username: 'test-gitlab-user',
          name: 'Test GitLab User',
          email: 'test@example.com',
        }),
        {
          status: 200,
          headers: {
            'Content-Type': 'application/json',
          },
        },
      );
    },
  );

  const profile = await fetchGitLabProfile('test-access-token');

  assert.equal(capturedUrl, 'https://gitlab.com/api/v4/user');
  assert.equal(capturedAuthorization, 'Bearer test-access-token');

  assert.deepEqual(profile, {
    id: 123,
    username: 'test-gitlab-user',
    name: 'Test GitLab User',
    email: 'test@example.com',
  });
});

test('handles GitLab profiles without an email address', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    async (): Promise<Response> =>
      new Response(
        JSON.stringify({
          id: 123,
          username: 'test-gitlab-user',
          name: 'Test GitLab User',
        }),
        { status: 200 },
      ),
  );

  const profile = await fetchGitLabProfile('test-access-token');

  assert.equal(profile.email, null);
});

test('rejects unsuccessful GitLab profile requests', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    async (): Promise<Response> =>
      new Response(JSON.stringify({ message: 'Unauthorized' }), {
        status: 401,
      }),
  );

  await assert.rejects(fetchGitLabProfile('invalid-access-token'), {
    message: 'GitLab profile request failed (401).',
  });
});

test('rejects invalid GitLab user profiles', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    async (): Promise<Response> =>
      new Response(
        JSON.stringify({
          id: 'not-a-number',
          username: 'test-gitlab-user',
          name: 'Test GitLab User',
        }),
        { status: 200 },
      ),
  );

  await assert.rejects(fetchGitLabProfile('test-access-token'), {
    message: 'GitLab returned an invalid user profile.',
  });
});

test('applies a 10-second timeout to GitLab token requests', async (t) => {
  const timeoutDurations: number[] = [];
  const requestSignals: AbortSignal[] = [];

  t.mock.method(AbortSignal, 'timeout', (milliseconds: number): AbortSignal => {
    timeoutDurations.push(milliseconds);
    return new AbortController().signal;
  });

  t.mock.method(
    globalThis,
    'fetch',
    async (_url: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      assert.ok(init?.signal instanceof AbortSignal);
      requestSignals.push(init.signal);

      return new Response(
        JSON.stringify({
          access_token: 'test-access-token',
          refresh_token: 'test-refresh-token',
          token_type: 'Bearer',
          expires_in: 3600,
          created_at: 1,
          scope: 'read_api read_user',
        }),
        { status: 200 },
      );
    },
  );

  await exchangeGitLabAuthorizationCode('test-code', 'test-verifier');
  await refreshGitLabAccessToken('test-refresh-token');

  assert.deepEqual(timeoutDurations, [10_000, 10_000]);
  assert.equal(requestSignals.length, 2);
});

test('applies a 10-second timeout to GitLab profile requests', async (t) => {
  const timeoutDurations: number[] = [];
  let requestSignal: AbortSignal | undefined;

  t.mock.method(AbortSignal, 'timeout', (milliseconds: number): AbortSignal => {
    timeoutDurations.push(milliseconds);
    return new AbortController().signal;
  });

  t.mock.method(
    globalThis,
    'fetch',
    async (_url: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      requestSignal = init?.signal as AbortSignal;

      return new Response(
        JSON.stringify({
          id: 123,
          username: 'test-gitlab-user',
          name: 'Test GitLab User',
          email: 'test@example.com',
        }),
        { status: 200 },
      );
    },
  );

  await fetchGitLabProfile('test-access-token');

  assert.deepEqual(timeoutDurations, [10_000]);
  assert.ok(requestSignal instanceof AbortSignal);
});
