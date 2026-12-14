import assert from 'node:assert/strict';
import { test } from 'node:test';

import { GitLabApiError, requestGitLab } from '../gitlab-api.service.js';

test('rejects requests without an access token', async () => {
  await assert.rejects(
    requestGitLab('/user', {
      accessToken: '',
      userId: 'test-user',
    }),
    {
      message: 'GITLAB_ACCESS_TOKEN_REQUIRED',
    },
  );
});

test('rejects requests without a user ID', async () => {
  await assert.rejects(
    requestGitLab('/user', {
      accessToken: 'test-token',
      userId: '',
    }),
    {
      message: 'GITLAB_USER_ID_REQUIRED',
    },
  );
});

test('reuses cached responses without another API request', async (t) => {
  let requestCount = 0;

  t.mock.method(globalThis, 'fetch', async (): Promise<Response> => {
    requestCount++;

    return new Response(JSON.stringify({ value: 'cached-data' }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
      },
    });
  });

  const options = {
    accessToken: 'test-token',
    userId: 'cache-hit-user',
  };

  const first = await requestGitLab<{ value: string }>(
    '/test-cache-hit',
    options,
  );

  const second = await requestGitLab<{ value: string }>(
    '/test-cache-hit',
    options,
  );

  assert.deepEqual(first, { value: 'cached-data' });
  assert.deepEqual(second, { value: 'cached-data' });
  assert.equal(requestCount, 1);
});

test('keeps cached responses separate for different users', async (t) => {
  let requestCount = 0;

  t.mock.method(globalThis, 'fetch', async (): Promise<Response> => {
    requestCount++;

    return new Response(JSON.stringify({ requestNumber: requestCount }), {
      status: 200,
    });
  });

  const first = await requestGitLab<{ requestNumber: number }>(
    '/test-cache-user-isolation',
    {
      accessToken: 'same-token',
      userId: 'cache-user-one',
    },
  );

  const second = await requestGitLab<{ requestNumber: number }>(
    '/test-cache-user-isolation',
    {
      accessToken: 'same-token',
      userId: 'cache-user-two',
    },
  );

  assert.equal(first.requestNumber, 1);
  assert.equal(second.requestNumber, 2);
  assert.equal(requestCount, 2);
});

test('does not share cached responses between different GitLab accounts', async (t) => {
  let requestCount = 0;

  t.mock.method(globalThis, 'fetch', async (): Promise<Response> => {
    requestCount++;

    return new Response(JSON.stringify({ accountRequest: requestCount }), {
      status: 200,
    });
  });

  const first = await requestGitLab<{ accountRequest: number }>(
    '/test-gitlab-account-isolation',
    {
      accessToken: 'gitlab-account-one-token',
      userId: 'same-workbench-user',
    },
  );

  const second = await requestGitLab<{ accountRequest: number }>(
    '/test-gitlab-account-isolation',
    {
      accessToken: 'gitlab-account-two-token',
      userId: 'same-workbench-user',
    },
  );

  assert.equal(first.accountRequest, 1);
  assert.equal(second.accountRequest, 2);
  assert.equal(requestCount, 2);
});

test('prevents callers from modifying cached response data', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    async (): Promise<Response> =>
      new Response(
        JSON.stringify({
          user: {
            username: 'original-user',
          },
        }),
        { status: 200 },
      ),
  );

  const options = {
    accessToken: 'test-token',
    userId: 'cache-clone-user',
  };

  const first = await requestGitLab<{
    user: { username: string };
  }>('/test-cache-clone', options);

  first.user.username = 'modified-user';

  const second = await requestGitLab<{
    user: { username: string };
  }>('/test-cache-clone', options);

  assert.equal(second.user.username, 'original-user');
});

test('fetches fresh data after the cache expires', async (t) => {
  t.mock.timers.enable({ apis: ['Date'] });

  let requestCount = 0;

  t.mock.method(globalThis, 'fetch', async (): Promise<Response> => {
    requestCount++;

    return new Response(JSON.stringify({ requestNumber: requestCount }), {
      status: 200,
    });
  });

  const options = {
    accessToken: 'test-token',
    userId: 'cache-expiration-user',
  };

  const first = await requestGitLab<{ requestNumber: number }>(
    '/test-cache-expiration',
    options,
  );

  assert.equal(first.requestNumber, 1);

  // Advance time beyond the default 60-second cache lifetime.
  t.mock.timers.tick(60_001);

  const second = await requestGitLab<{ requestNumber: number }>(
    '/test-cache-expiration',
    options,
  );

  assert.equal(second.requestNumber, 2);
  assert.equal(requestCount, 2);
});

test('bypasses fresh cached responses when forceRefresh is enabled', async (t) => {
  let requestCount = 0;

  t.mock.method(globalThis, 'fetch', async (): Promise<Response> => {
    requestCount++;

    return new Response(JSON.stringify({ requestNumber: requestCount }), {
      status: 200,
    });
  });

  const options = {
    accessToken: 'test-token',
    userId: 'force-refresh-user',
  };

  const first = await requestGitLab<{ requestNumber: number }>(
    '/test-force-refresh',
    options,
  );

  const second = await requestGitLab<{ requestNumber: number }>(
    '/test-force-refresh',
    options,
  );

  const third = await requestGitLab<{ requestNumber: number }>(
    '/test-force-refresh',
    {
      ...options,
      forceRefresh: true,
    },
  );

  assert.equal(first.requestNumber, 1);
  assert.equal(second.requestNumber, 1);
  assert.equal(third.requestNumber, 2);
  assert.equal(requestCount, 2);
});

test('does not cache failed API responses', async (t) => {
  let requestCount = 0;

  t.mock.method(globalThis, 'fetch', async (): Promise<Response> => {
    requestCount++;

    if (requestCount === 1) {
      return new Response(
        JSON.stringify({ message: 'Temporary server error' }),
        { status: 500 },
      );
    }

    return new Response(JSON.stringify({ value: 'successful-data' }), {
      status: 200,
    });
  });

  const options = {
    accessToken: 'test-token',
    userId: 'failed-cache-user',
  };

  await assert.rejects(
    requestGitLab('/test-failed-cache', options),
    (error: unknown) =>
      error instanceof GitLabApiError &&
      error.code === 'SERVER_ERROR' &&
      error.status === 500,
  );

  const response = await requestGitLab<{ value: string }>(
    '/test-failed-cache',
    options,
  );

  assert.deepEqual(response, { value: 'successful-data' });
  assert.equal(requestCount, 2);
});

test('evicts old cache entries when the cache reaches its limit', async (t) => {
  let requestCount = 0;

  t.mock.method(globalThis, 'fetch', async (): Promise<Response> => {
    requestCount++;

    return new Response(JSON.stringify({ requestNumber: requestCount }), {
      status: 200,
    });
  });

  const options = {
    accessToken: 'test-token',
    userId: 'cache-eviction-user',
  };

  // Fill the cache with 501 different entries.
  for (let index = 0; index < 501; index++) {
    await requestGitLab(`/test-cache-eviction-${index}`, options);
  }

  const initialRequestCount = requestCount;

  // The oldest entry should have been evicted.
  await requestGitLab('/test-cache-eviction-0', options);

  assert.equal(requestCount, initialRequestCount + 1);
});
