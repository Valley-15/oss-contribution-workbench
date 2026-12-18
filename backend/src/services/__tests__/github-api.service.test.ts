import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  GitHubApiError,
  paginateGitHub,
  requestGitHub,
} from '../github-api.service.js';

test('rejects requests without an access token', async () => {
  await assert.rejects(
    requestGitHub('/user', {
      accessToken: '',
      userId: 'test-user',
    }),
    {
      message: 'GITHUB_ACCESS_TOKEN_REQUIRED',
    },
  );
});

test('rejects requests without a user ID', async () => {
  await assert.rejects(
    requestGitHub('/user', {
      accessToken: 'test-token',
      userId: '',
    }),
    {
      message: 'GITHUB_USER_ID_REQUIRED',
    },
  );
});

test('sends authenticated requests to GitHub', async (t) => {
  let capturedAuthorization: string | null = null;

  t.mock.method(
    globalThis,
    'fetch',
    async (_url: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const headers = new Headers(init?.headers);
      capturedAuthorization = headers.get('Authorization');

      return new Response(
        JSON.stringify({
          id: 123,
          login: 'test-user',
        }),
        {
          status: 200,
          headers: {
            'Content-Type': 'application/json',
            ETag: '"test-etag"',
          },
        },
      );
    },
  );

  const response = await requestGitHub<{
    id: number;
    login: string;
  }>('/user', {
    accessToken: 'test-token',
    userId: 'test-workbench-user',
  });

  assert.equal(capturedAuthorization, 'Bearer test-token');

  assert.deepEqual(response.data, {
    id: 123,
    login: 'test-user',
  });

  assert.equal(response.status, 200);
  assert.equal(response.etag, '"test-etag"');
  assert.equal(response.notModified, false);
});

test('handles GitHub 401 unauthorized responses', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    async (_url: RequestInfo | URL, _init?: RequestInit): Promise<Response> =>
      new Response(JSON.stringify({ message: 'Bad credentials' }), {
        status: 401,
      }),
  );

  await assert.rejects(
    requestGitHub('/test-unauthorized', {
      accessToken: 'invalid-token',
      userId: 'error-test-user',
    }),
    (error: unknown) =>
      error instanceof GitHubApiError &&
      error.code === 'UNAUTHORIZED' &&
      error.status === 401,
  );
});

test('handles GitHub 403 forbidden responses', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    async (_url: RequestInfo | URL, _init?: RequestInit): Promise<Response> =>
      new Response(JSON.stringify({ message: 'Resource access denied' }), {
        status: 403,
        headers: {
          'X-RateLimit-Remaining': '10',
        },
      }),
  );

  await assert.rejects(
    requestGitHub('/test-forbidden', {
      accessToken: 'test-token',
      userId: 'error-test-user',
    }),
    (error: unknown) =>
      error instanceof GitHubApiError &&
      error.code === 'FORBIDDEN' &&
      error.status === 403,
  );
});

test('handles GitHub 404 not found responses', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    async (_url: RequestInfo | URL, _init?: RequestInit): Promise<Response> =>
      new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 }),
  );

  await assert.rejects(
    requestGitHub('/test-not-found', {
      accessToken: 'test-token',
      userId: 'error-test-user',
    }),
    (error: unknown) =>
      error instanceof GitHubApiError &&
      error.code === 'NOT_FOUND' &&
      error.status === 404,
  );
});

test('handles invalid JSON responses from GitHub', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    async (_url: RequestInfo | URL, _init?: RequestInit): Promise<Response> =>
      new Response('This is not valid JSON', {
        status: 200,
      }),
  );

  await assert.rejects(
    requestGitHub('/test-invalid-json', {
      accessToken: 'test-token',
      userId: 'error-test-user',
    }),
    (error: unknown) =>
      error instanceof GitHubApiError && error.code === 'INVALID_RESPONSE',
  );
});

test('handles GitHub 429 rate-limit responses', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    async (): Promise<Response> =>
      new Response(JSON.stringify({ message: 'API rate limit exceeded' }), {
        status: 429,
        headers: {
          'Retry-After': '31',
          'X-RateLimit-Limit': '5000',
          'X-RateLimit-Remaining': '0',
        },
      }),
  );

  await assert.rejects(
    requestGitHub('/test-rate-limit', {
      accessToken: 'test-token',
      userId: 'rate-limit-user',
    }),
    (error: unknown) =>
      error instanceof GitHubApiError &&
      error.code === 'RATE_LIMITED' &&
      error.status === 429 &&
      error.rateLimit.remaining === 0 &&
      error.rateLimit.retryAfterSeconds === 31,
  );
});

test('identifies secondary rate limits returned as 403', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    async (): Promise<Response> =>
      new Response(
        JSON.stringify({
          message: 'You have exceeded a secondary rate limit.',
        }),
        {
          status: 403,
          headers: {
            'Retry-After': '31',
            'X-RateLimit-Remaining': '100',
          },
        },
      ),
  );

  await assert.rejects(
    requestGitHub('/test-secondary-limit', {
      accessToken: 'test-token',
      userId: 'secondary-limit-user',
    }),
    (error: unknown) =>
      error instanceof GitHubApiError &&
      error.code === 'RATE_LIMITED' &&
      error.status === 403 &&
      error.rateLimit.remaining === 100,
  );
});

test('parses HTTP-date Retry-After headers', async (t) => {
  const retryDate = new Date(Date.now() + 31_000).toUTCString();

  t.mock.method(
    globalThis,
    'fetch',
    async (): Promise<Response> =>
      new Response(JSON.stringify({ message: 'Rate limit exceeded' }), {
        status: 429,
        headers: {
          'Retry-After': retryDate,
        },
      }),
  );

  await assert.rejects(
    requestGitHub('/test-date-retry-after', {
      accessToken: 'test-token',
      userId: 'date-retry-user',
    }),
    (error: unknown) =>
      error instanceof GitHubApiError &&
      error.code === 'RATE_LIMITED' &&
      error.rateLimit.retryAfterSeconds !== null &&
      error.rateLimit.retryAfterSeconds >= 29 &&
      error.rateLimit.retryAfterSeconds <= 31,
  );
});

test('retries a server error and succeeds when the next request works', async (t) => {
  let requestCount = 0;

  t.mock.method(globalThis, 'fetch', async (): Promise<Response> => {
    requestCount++;

    if (requestCount === 1) {
      return new Response(
        JSON.stringify({ message: 'Temporary server error' }),
        {
          status: 503,
          headers: {
            'Retry-After': '0',
          },
        },
      );
    }

    return new Response(JSON.stringify({ success: true }), { status: 200 });
  });

  const response = await requestGitHub<{ success: boolean }>(
    '/test-server-retry',
    {
      accessToken: 'test-token',
      userId: 'server-retry-user',
    },
  );

  assert.equal(requestCount, 2);
  assert.deepEqual(response.data, { success: true });
});

test('classifies exhausted server errors correctly', async (t) => {
  let requestCount = 0;

  t.mock.method(globalThis, 'fetch', async (): Promise<Response> => {
    requestCount++;

    return new Response(JSON.stringify({ message: 'Server unavailable' }), {
      status: 503,
      headers: {
        'Retry-After': '31',
      },
    });
  });

  await assert.rejects(
    requestGitHub('/test-server-error', {
      accessToken: 'test-token',
      userId: 'server-error-user',
    }),
    (error: unknown) =>
      error instanceof GitHubApiError &&
      error.code === 'SERVER_ERROR' &&
      error.status === 503 &&
      error.retryable === true,
  );

  assert.equal(requestCount, 1);
});

test('retries network failures and eventually reports the error', async (t) => {
  let requestCount = 0;

  t.mock.method(globalThis, 'fetch', async (): Promise<Response> => {
    requestCount++;
    throw new Error('Simulated network failure');
  });

  await assert.rejects(
    requestGitHub('/test-network-error', {
      accessToken: 'test-token',
      userId: 'network-error-user',
    }),
    (error: unknown) =>
      error instanceof GitHubApiError &&
      error.code === 'NETWORK_ERROR' &&
      error.retryable === true,
  );

  assert.equal(requestCount, 3);
});

test('retrieves and combines results from multiple pages', async (t) => {
  const requestedUrls: string[] = [];

  t.mock.method(
    globalThis,
    'fetch',
    async (url: RequestInfo | URL): Promise<Response> => {
      const requestedUrl = String(url);
      requestedUrls.push(requestedUrl);

      if (requestedUrl.endsWith('/test-pagination?page=2')) {
        return new Response(JSON.stringify([{ id: 2 }]), { status: 200 });
      }

      return new Response(JSON.stringify([{ id: 1 }]), {
        status: 200,
        headers: {
          Link: '<https://api.github.com/test-pagination?page=2>; rel="next"',
        },
      });
    },
  );

  const results = await paginateGitHub<{ id: number }>('/test-pagination', {
    accessToken: 'test-token',
    userId: 'pagination-user',
  });

  assert.deepEqual(results, [{ id: 1 }, { id: 2 }]);
  assert.equal(requestedUrls.length, 2);
});

test('reuses cached pagination data when GitHub returns 304', async (t) => {
  let firstPageRequestCount = 0;

  t.mock.method(
    globalThis,
    'fetch',
    async (url: RequestInfo | URL): Promise<Response> => {
      const requestedUrl = String(url);

      if (requestedUrl.endsWith('/test-pagination-304?page=2')) {
        return new Response(JSON.stringify([{ id: 2 }]), {
          status: 200,
        });
      }

      firstPageRequestCount++;

      if (firstPageRequestCount === 1) {
        return new Response(JSON.stringify([{ id: 1 }]), {
          status: 200,
          headers: {
            ETag: '"pagination-test-etag"',
            Link: '<https://api.github.com/test-pagination-304?page=2>; rel="next"',
          },
        });
      }

      return new Response(null, {
        status: 304,
      });
    },
  );

  const options = {
    accessToken: 'test-token',
    userId: 'pagination-304-user',
  };

  // First request stores the page and its ETag in the cache.
  await requestGitHub('/test-pagination-304', options);

  // Forced refresh receives 304 but should reuse the cached page.
  const results = await paginateGitHub<{ id: number }>('/test-pagination-304', {
    ...options,
    forceRefresh: true,
  });

  assert.deepEqual(results, [{ id: 1 }, { id: 2 }]);
  assert.equal(firstPageRequestCount, 2);
});

test('handles pagination responses without a next page', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    async (): Promise<Response> =>
      new Response(JSON.stringify([{ id: 1 }]), { status: 200 }),
  );

  const results = await paginateGitHub<{ id: number }>(
    '/test-pagination-no-next',
    {
      accessToken: 'test-token',
      userId: 'pagination-no-next-user',
    },
  );

  assert.deepEqual(results, [{ id: 1 }]);
});

test('supports different Link header parameter orders', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    async (url: RequestInfo | URL): Promise<Response> => {
      if (String(url).endsWith('?page=2')) {
        return new Response(JSON.stringify([{ id: 2 }]), { status: 200 });
      }

      return new Response(JSON.stringify([{ id: 1 }]), {
        status: 200,
        headers: {
          Link: '<https://api.github.com/test-link-order?page=2>; type="application/json"; rel="next"',
        },
      });
    },
  );

  const results = await paginateGitHub<{ id: number }>('/test-link-order', {
    accessToken: 'test-token',
    userId: 'link-order-user',
  });

  assert.deepEqual(results, [{ id: 1 }, { id: 2 }]);
});

test('rejects pagination URLs from untrusted hosts', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    async (): Promise<Response> =>
      new Response(JSON.stringify([{ id: 1 }]), {
        status: 200,
        headers: {
          Link: '<https://example.com/test-page?page=2>; rel="next"',
        },
      }),
  );

  await assert.rejects(
    requestGitHub('/test-untrusted-pagination', {
      accessToken: 'test-token',
      userId: 'untrusted-pagination-user',
    }),
    {
      message: 'INVALID_GITHUB_PAGINATION_URL',
    },
  );
});

test('detects pagination loops', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    async (): Promise<Response> =>
      new Response(JSON.stringify([{ id: 1 }]), {
        status: 200,
        headers: {
          Link: '<https://api.github.com/test-pagination-loop>; rel="next"',
        },
      }),
  );

  await assert.rejects(
    paginateGitHub<{ id: number }>('/test-pagination-loop', {
      accessToken: 'test-token',
      userId: 'pagination-loop-user',
    }),
    {
      message: 'GITHUB_PAGINATION_LOOP_DETECTED',
    },
  );
});

test('enforces the maximum pagination page limit', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    async (): Promise<Response> =>
      new Response(JSON.stringify([{ id: 1 }]), {
        status: 200,
        headers: {
          Link: '<https://api.github.com/test-pagination-limit?page=2>; rel="next"',
        },
      }),
  );

  await assert.rejects(
    paginateGitHub<{ id: number }>(
      '/test-pagination-limit',
      {
        accessToken: 'test-token',
        userId: 'pagination-limit-user',
      },
      1,
    ),
    {
      message: 'GITHUB_PAGINATION_LIMIT_EXCEEDED',
    },
  );
});

test('reuses cached responses without another API request', async (t) => {
  let requestCount = 0;

  t.mock.method(globalThis, 'fetch', async (): Promise<Response> => {
    requestCount++;

    return new Response(JSON.stringify({ value: 'cached-data' }), {
      status: 200,
    });
  });

  const options = {
    accessToken: 'test-token',
    userId: 'cache-hit-user',
  };

  const first = await requestGitHub('/test-cache-hit', options);
  const second = await requestGitHub('/test-cache-hit', options);

  assert.deepEqual(first.data, { value: 'cached-data' });
  assert.deepEqual(second.data, { value: 'cached-data' });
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

  const first = await requestGitHub<{ requestNumber: number }>(
    '/test-cache-user-isolation',
    {
      accessToken: 'token-user-one',
      userId: 'cache-user-one',
    },
  );

  const second = await requestGitHub<{ requestNumber: number }>(
    '/test-cache-user-isolation',
    {
      accessToken: 'token-user-two',
      userId: 'cache-user-two',
    },
  );

  assert.equal(first.data?.requestNumber, 1);
  assert.equal(second.data?.requestNumber, 2);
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
            login: 'original-user',
          },
        }),
        { status: 200 },
      ),
  );

  const options = {
    accessToken: 'test-token',
    userId: 'cache-clone-user',
  };

  const first = await requestGitHub<{
    user: { login: string };
  }>('/test-cache-clone', options);

  if (!first.data) {
    assert.fail('Expected response data');
  }

  first.data.user.login = 'modified-user';

  const second = await requestGitHub<{
    user: { login: string };
  }>('/test-cache-clone', options);

  assert.equal(second.data?.user.login, 'original-user');
});

test('revalidates expired cache entries using their ETag', async (t) => {
  t.mock.timers.enable({ apis: ['Date'] });

  let requestCount = 0;
  let capturedIfNoneMatch: string | null = null;

  t.mock.method(
    globalThis,
    'fetch',
    async (_url: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      requestCount++;

      const headers = new Headers(init?.headers);
      capturedIfNoneMatch = headers.get('If-None-Match');

      if (requestCount === 1) {
        return new Response(JSON.stringify({ value: 'original-data' }), {
          status: 200,
          headers: {
            ETag: '"cache-test-etag"',
          },
        });
      }

      return new Response(null, {
        status: 304,
        headers: {
          ETag: '"cache-test-etag"',
        },
      });
    },
  );

  const options = {
    accessToken: 'test-token',
    userId: 'cache-etag-user',
  };

  await requestGitHub('/test-cache-etag', options);

  // Advance time beyond the 60-second fresh-cache lifetime.
  t.mock.timers.tick(60_001);

  const response = await requestGitHub<{ value: string }>(
    '/test-cache-etag',
    options,
  );

  assert.equal(requestCount, 2);
  assert.equal(capturedIfNoneMatch, '"cache-test-etag"');
  assert.deepEqual(response.data, { value: 'original-data' });
  assert.equal(response.status, 304);
  assert.equal(response.notModified, true);
});

test('retries without an ETag when a 304 response has no cached data', async (t) => {
  let requestCount = 0;
  const capturedEtags: Array<string | null> = [];

  t.mock.method(
    globalThis,
    'fetch',
    async (_url: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      requestCount++;

      const headers = new Headers(init?.headers);
      capturedEtags.push(headers.get('If-None-Match'));

      if (requestCount === 1) {
        return new Response(null, {
          status: 304,
        });
      }

      return new Response(JSON.stringify({ value: 'retried-data' }), {
        status: 200,
      });
    },
  );

  const response = await requestGitHub<{ value: string }>(
    '/test-cache-empty-304',
    {
      accessToken: 'test-token',
      userId: 'cache-empty-304-user',
      etag: '"caller-managed-etag"',
    },
  );

  assert.equal(requestCount, 2);
  assert.deepEqual(capturedEtags, ['"caller-managed-etag"', null]);
  assert.deepEqual(response.data, { value: 'retried-data' });
  assert.equal(response.status, 200);
  assert.equal(response.notModified, false);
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

  // Fill the cache with more entries than its 500-entry limit.
  for (let index = 0; index < 501; index++) {
    await requestGitHub(`/test-cache-eviction-${index}`, options);
  }

  const initialRequestCount = requestCount;

  // The oldest entry should have been evicted.
  await requestGitHub('/test-cache-eviction-0', options);

  assert.equal(requestCount, initialRequestCount + 1);
});

test('does not share cached responses between different GitHub accounts', async (t) => {
  let requestCount = 0;

  t.mock.method(globalThis, 'fetch', async (): Promise<Response> => {
    requestCount++;

    return new Response(JSON.stringify({ accountRequest: requestCount }), {
      status: 200,
    });
  });

  const first = await requestGitHub<{ accountRequest: number }>(
    '/test-github-account-isolation',
    {
      accessToken: 'github-account-one-token',
      userId: 'same-workbench-user',
    },
  );

  const second = await requestGitHub<{ accountRequest: number }>(
    '/test-github-account-isolation',
    {
      accessToken: 'github-account-two-token',
      userId: 'same-workbench-user',
    },
  );

  assert.equal(first.data?.accountRequest, 1);
  assert.equal(second.data?.accountRequest, 2);
  assert.equal(requestCount, 2);
});
