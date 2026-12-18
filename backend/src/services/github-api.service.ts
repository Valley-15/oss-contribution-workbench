import { createHash } from 'node:crypto';

const GITHUB_API_BASE_URL = 'https://api.github.com';

const GITHUB_API_VERSION = '2022-11-28';

const REQUEST_TIMEOUT_MS = 15_000;

const MAX_RETRIES = 2;

const BASE_RETRY_DELAY_MS = 1_000;

const MAX_AUTOMATIC_RETRY_DELAY_MS = 30_000;

const GITHUB_CACHE_TTL_MS = 60_000;

const GITHUB_CACHE_MAX_AGE_MS = 15 * 60_000;

const GITHUB_CACHE_MAX_ENTRIES = 500;

const GITHUB_HEADERS = {
  Accept: 'application/vnd.github+json',
  'X-GitHub-Api-Version': GITHUB_API_VERSION,
};

export type GitHubRateLimit = {
  limit: number | null;
  remaining: number | null;
  resetAt: Date | null;
  retryAfterSeconds: number | null;
};

export type GitHubApiResponse<T> = {
  data: T | null;
  status: number;
  etag: string | null;
  notModified: boolean;
  nextPage: string | null;
  rateLimit: GitHubRateLimit;
};

export type GitHubApiRequestOptions = {
  accessToken: string;
  userId: string;
  etag?: string;
  headers?: Record<string, string>;
  timeoutMs?: number;
  forceRefresh?: boolean;
};

export type GitHubApiErrorCode =
  | 'NETWORK_ERROR'
  | 'TIMEOUT'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'RATE_LIMITED'
  | 'SERVER_ERROR'
  | 'INVALID_RESPONSE'
  | 'REQUEST_FAILED';

export class GitHubApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code: GitHubApiErrorCode,
    public readonly rateLimit: GitHubRateLimit,
    public readonly retryable: boolean = false,
  ) {
    super(message);
    this.name = 'GitHubApiError';
  }
}

type GitHubCacheEntry = {
  data: unknown;
  etag: string | null;
  nextPage: string | null;
  rateLimit: GitHubRateLimit;
  expiresAt: number;
  removeAt: number;
};

const githubResponseCache = new Map<string, GitHubCacheEntry>();

function getGitHubCacheKey(
  userId: string,
  accessToken: string,
  path: string,
  headers?: Record<string, string>,
): string {
  const normalizedHeaders = Object.entries(headers ?? {})
    .filter(
      ([name]) =>
        !['authorization', 'if-none-match'].includes(name.toLowerCase()),
    )
    .map(([name, value]) => [name.toLowerCase(), value] as const)
    .sort(
      ([a, valueA], [b, valueB]) =>
        a.localeCompare(b) || valueA.localeCompare(valueB),
    );

  const tokenHash = createHash('sha256').update(accessToken).digest('hex');

  return JSON.stringify([userId, tokenHash, path, normalizedHeaders]);
}

function getCachedGitHubResponse(key: string): GitHubCacheEntry | null {
  const entry = githubResponseCache.get(key);

  if (!entry) return null;

  const now = Date.now();

  if (now >= entry.removeAt) {
    githubResponseCache.delete(key);
    return null;
  }

  // Refresh the entry's position in the Map for LRU eviction.
  githubResponseCache.delete(key);
  githubResponseCache.set(key, entry);

  return entry;
}

function storeGitHubResponse(key: string, entry: GitHubCacheEntry): void {
  // Remove entries that have exceeded their maximum age.
  for (const [cacheKey, cachedEntry] of githubResponseCache) {
    if (Date.now() >= cachedEntry.removeAt) {
      githubResponseCache.delete(cacheKey);
    }
  }

  // Evict the least recently used entry when the cache is full.
  if (
    !githubResponseCache.has(key) &&
    githubResponseCache.size >= GITHUB_CACHE_MAX_ENTRIES
  ) {
    const oldestKey = githubResponseCache.keys().next().value;

    if (oldestKey !== undefined) {
      githubResponseCache.delete(oldestKey);
    }
  }

  githubResponseCache.set(key, entry);
}

function parseHeaderNumber(value: string | null): number | null {
  if (!value) return null;

  const parsed = Number(value);

  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function parseRetryAfter(value: string | null): number | null {
  if (!value) return null;

  const seconds = Number(value);

  if (Number.isFinite(seconds) && seconds >= 0) {
    return seconds;
  }

  const retryDate = Date.parse(value);

  if (Number.isNaN(retryDate)) {
    return null;
  }

  return Math.max(0, Math.ceil((retryDate - Date.now()) / 1000));
}

function getRateLimit(response: Response): GitHubRateLimit {
  const resetTimestamp = parseHeaderNumber(
    response.headers.get('X-RateLimit-Reset'),
  );

  return {
    limit: parseHeaderNumber(response.headers.get('X-RateLimit-Limit')),
    remaining: parseHeaderNumber(response.headers.get('X-RateLimit-Remaining')),
    resetAt: resetTimestamp !== null ? new Date(resetTimestamp * 1000) : null,
    retryAfterSeconds: parseRetryAfter(response.headers.get('Retry-After')),
  };
}

function wait(milliseconds: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}

function getRetryDelayMs(
  rateLimit: GitHubRateLimit,
  attempt: number,
  secondaryRateLimit: boolean,
): number | null {
  let delayMs: number;

  if (rateLimit.retryAfterSeconds !== null) {
    delayMs = rateLimit.retryAfterSeconds * 1000;
  } else if (secondaryRateLimit) {
    // GitHub recommends waiting at least one minute
    // when a secondary limit has no Retry-After header.
    delayMs = 60_000;
  } else if (rateLimit.remaining === 0 && rateLimit.resetAt !== null) {
    delayMs = Math.max(0, rateLimit.resetAt.getTime() - Date.now());
  } else {
    const exponentialDelay = BASE_RETRY_DELAY_MS * 2 ** attempt;

    // Add 50–100% jitter to spread out simultaneous retries.
    delayMs = exponentialDelay * (0.5 + Math.random() * 0.5);
  }

  if (delayMs > MAX_AUTOMATIC_RETRY_DELAY_MS) {
    return null;
  }

  return Math.ceil(delayMs);
}

function shouldRetryResponse(
  response: Response,
  rateLimit: GitHubRateLimit,
): boolean {
  if (response.status === 429 || response.status >= 500) {
    return true;
  }

  if (response.status === 403) {
    return rateLimit.remaining === 0 || rateLimit.retryAfterSeconds !== null;
  }

  return false;
}

async function isSecondaryRateLimit(response: Response): Promise<boolean> {
  if (response.status !== 403 && response.status !== 429) {
    return false;
  }

  try {
    const body = (await response.clone().json()) as {
      message?: unknown;
    };

    return (
      typeof body.message === 'string' &&
      body.message.toLowerCase().includes('secondary rate limit')
    );
  } catch {
    return false;
  }
}

async function fetchGitHubWithRetry(
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    let response: Response;

    try {
      response = await fetch(url, {
        ...init,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      if (attempt === MAX_RETRIES) {
        const isTimeout =
          error instanceof Error && error.name === 'TimeoutError';

        throw new GitHubApiError(
          isTimeout
            ? 'GitHub API request timed out.'
            : 'GitHub API request failed.',
          0,
          isTimeout ? 'TIMEOUT' : 'NETWORK_ERROR',
          {
            limit: null,
            remaining: null,
            resetAt: null,
            retryAfterSeconds: null,
          },
          true,
        );
      }

      await wait(BASE_RETRY_DELAY_MS * 2 ** attempt);
      continue;
    }

    const rateLimit = getRateLimit(response);

    const secondaryRateLimit = await isSecondaryRateLimit(response);

    const retryableResponse =
      shouldRetryResponse(response, rateLimit) || secondaryRateLimit;

    if (attempt === MAX_RETRIES || !retryableResponse) {
      return response;
    }

    const delayMs = getRetryDelayMs(rateLimit, attempt, secondaryRateLimit);

    if (delayMs === null) {
      return response;
    }

    try {
      await response.body?.cancel();
    } catch {
      // Ignore errors while releasing the response body.
    }

    await wait(delayMs);
  }

  throw new Error('GITHUB_RETRY_LIMIT_REACHED');
}

function getGitHubErrorCode(
  status: number,
  rateLimit: GitHubRateLimit,
  secondaryRateLimit = false,
): GitHubApiErrorCode {
  if (status === 401) return 'UNAUTHORIZED';

  if (status === 404) return 'NOT_FOUND';

  if (status === 429) return 'RATE_LIMITED';

  if (status === 403) {
    return secondaryRateLimit ||
      rateLimit.remaining === 0 ||
      rateLimit.retryAfterSeconds !== null
      ? 'RATE_LIMITED'
      : 'FORBIDDEN';
  }

  if (status >= 500) return 'SERVER_ERROR';

  return 'REQUEST_FAILED';
}

function getNextPageUrl(linkHeader: string | null): string | null {
  if (!linkHeader) return null;

  // Split links on commas, but not commas inside URLs or quoted values.
  const links: string[] = [];
  let currentLink = '';
  let insideAngleBrackets = false;
  let insideQuotes = false;

  for (const character of linkHeader) {
    if (character === '<' && !insideQuotes) {
      insideAngleBrackets = true;
    } else if (character === '>' && !insideQuotes) {
      insideAngleBrackets = false;
    } else if (character === '"' && !insideAngleBrackets) {
      insideQuotes = !insideQuotes;
    }

    if (character === ',' && !insideAngleBrackets && !insideQuotes) {
      links.push(currentLink.trim());
      currentLink = '';
      continue;
    }

    currentLink += character;
  }

  if (currentLink.trim()) {
    links.push(currentLink.trim());
  }

  for (const link of links) {
    const match = link.match(/^<([^<>]+)>\s*(.*)$/);

    if (!match?.[1]) continue;

    const relationMatch = match[2].match(
      /(?:^|;)\s*rel\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s;]+))/i,
    );

    const relation = (
      relationMatch?.[1] ??
      relationMatch?.[2] ??
      relationMatch?.[3] ??
      ''
    ).split(/\s+/);

    if (!relation.includes('next')) continue;

    try {
      const url = new URL(match[1]);

      if (
        url.origin !== GITHUB_API_BASE_URL ||
        url.protocol !== 'https:' ||
        url.username ||
        url.password ||
        url.hash ||
        !url.pathname.startsWith('/')
      ) {
        throw new Error('INVALID_GITHUB_PAGINATION_URL');
      }

      return `${url.pathname}${url.search}`;
    } catch {
      throw new Error('INVALID_GITHUB_PAGINATION_URL');
    }
  }

  return null;
}

export async function requestGitHub<T>(
  path: string,
  options: GitHubApiRequestOptions,
): Promise<GitHubApiResponse<T>> {
  if (!path.startsWith('/') || path.startsWith('//') || path.includes('://')) {
    throw new Error('INVALID_GITHUB_API_PATH');
  }

  const headers = new Headers({
    ...GITHUB_HEADERS,
    ...options.headers,
  });

  if (!options.accessToken.trim()) {
    throw new Error('GITHUB_ACCESS_TOKEN_REQUIRED');
  }

  if (!options.userId.trim()) {
    throw new Error('GITHUB_USER_ID_REQUIRED');
  }

  const cacheKey = getGitHubCacheKey(
    options.userId,
    options.accessToken,
    path,
    options.headers,
  );

  const cachedEntry = getCachedGitHubResponse(cacheKey);
  const now = Date.now();
  const isFreshCache = cachedEntry !== null && now < cachedEntry.expiresAt;

  if (isFreshCache && cachedEntry && !options.forceRefresh) {
    return {
      data: structuredClone(cachedEntry.data) as T,
      status: 200,
      etag: cachedEntry.etag,
      notModified: false,
      nextPage: cachedEntry.nextPage,
      rateLimit: cachedEntry.rateLimit,
    };
  }

  headers.set('Authorization', `Bearer ${options.accessToken}`);

  const conditionalEtag = cachedEntry?.etag ?? options.etag;

  if (conditionalEtag) {
    headers.set('If-None-Match', conditionalEtag);
  }

  let response = await fetchGitHubWithRetry(
    `${GITHUB_API_BASE_URL}${path}`,
    {
      method: 'GET',
      headers,
    },
    options.timeoutMs ?? REQUEST_TIMEOUT_MS,
  );

  let rateLimit = getRateLimit(response);

  // A 304 response without a cached body cannot be used.
  // Retry once without the conditional ETag to retrieve the actual data.
  if (response.status === 304 && !cachedEntry && headers.has('If-None-Match')) {
    headers.delete('If-None-Match');

    response = await fetchGitHubWithRetry(
      `${GITHUB_API_BASE_URL}${path}`,
      {
        method: 'GET',
        headers,
      },
      options.timeoutMs ?? REQUEST_TIMEOUT_MS,
    );

    rateLimit = getRateLimit(response);
  }

  if (response.status === 304) {
    if (cachedEntry) {
      const refreshedEntry: GitHubCacheEntry = {
        ...cachedEntry,
        expiresAt: Date.now() + GITHUB_CACHE_TTL_MS,
        removeAt: Date.now() + GITHUB_CACHE_MAX_AGE_MS,
        rateLimit,
      };

      storeGitHubResponse(cacheKey, refreshedEntry);

      return {
        data: structuredClone(refreshedEntry.data) as T,
        status: 304,
        etag: refreshedEntry.etag,
        notModified: true,
        nextPage: refreshedEntry.nextPage,
        rateLimit,
      };
    }

    return {
      data: null,
      status: 304,
      nextPage: null,
      etag: response.headers.get('ETag') ?? conditionalEtag ?? null,
      notModified: true,
      rateLimit,
    };
  }

  if (!response.ok) {
    const secondaryRateLimit = await isSecondaryRateLimit(response);

    const code = getGitHubErrorCode(
      response.status,
      rateLimit,
      secondaryRateLimit,
    );

    throw new GitHubApiError(
      `GitHub API request failed (${response.status}).`,
      response.status,
      code,
      rateLimit,
      code === 'RATE_LIMITED' || code === 'SERVER_ERROR',
    );
  }

  let data: T;

  try {
    data = (await response.json()) as T;
  } catch {
    throw new GitHubApiError(
      'GitHub returned an invalid response.',
      response.status,
      'INVALID_RESPONSE',
      rateLimit,
    );
  }

  const responseEtag = response.headers.get('ETag') ?? null;
  const nextPage = getNextPageUrl(response.headers.get('Link'));
  const cachedAt = Date.now();

  storeGitHubResponse(cacheKey, {
    data: structuredClone(data),
    etag: responseEtag,
    nextPage,
    rateLimit,
    expiresAt: cachedAt + GITHUB_CACHE_TTL_MS,
    removeAt: cachedAt + GITHUB_CACHE_MAX_AGE_MS,
  });

  return {
    data,
    status: response.status,
    etag: responseEtag,
    notModified: false,
    nextPage,
    rateLimit,
  };
}

export async function paginateGitHub<T>(
  path: string,
  options: GitHubApiRequestOptions,
  maxPages = 100,
): Promise<T[]> {
  if (!Number.isSafeInteger(maxPages) || maxPages < 1) {
    throw new Error('INVALID_GITHUB_MAX_PAGES');
  }

  const results: T[] = [];
  let nextPage: string | null = path;
  let pageCount = 0;

  const visitedPages = new Set<string>();

  while (nextPage !== null) {
    if (pageCount >= maxPages) {
      throw new Error('GITHUB_PAGINATION_LIMIT_EXCEEDED');
    }

    if (visitedPages.has(nextPage)) {
      throw new Error('GITHUB_PAGINATION_LOOP_DETECTED');
    }

    visitedPages.add(nextPage);

    const response: GitHubApiResponse<T[]> = await requestGitHub<T[]>(
      nextPage,
      options,
    );

    if (response.data === null) {
      throw new Error('UNEXPECTED_EMPTY_GITHUB_PAGE');
    }

    if (!Array.isArray(response.data)) {
      throw new Error('INVALID_GITHUB_PAGE_RESPONSE');
    }

    results.push(...response.data);

    nextPage = response.nextPage;
    pageCount++;
  }

  return results;
}
