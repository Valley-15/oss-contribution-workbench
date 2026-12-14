import { createHash } from 'node:crypto';

const GITLAB_API_BASE_URL = 'https://gitlab.com/api/v4';

const REQUEST_TIMEOUT_MS = 15_000;

const GITLAB_CACHE_TTL_MS = 60_000;

const GITLAB_CACHE_MAX_AGE_MS = 15 * 60_000;

const GITLAB_CACHE_MAX_ENTRIES = 500;

export type GitLabApiRequestOptions = {
  accessToken: string;
  userId: string;
  forceRefresh?: boolean;
  cacheTtlMs?: number;
  timeoutMs?: number;
};

export type GitLabApiErrorCode =
  | 'NETWORK_ERROR'
  | 'TIMEOUT'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'RATE_LIMITED'
  | 'SERVER_ERROR'
  | 'INVALID_RESPONSE'
  | 'REQUEST_FAILED';

export class GitLabApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code: GitLabApiErrorCode,
  ) {
    super(message);
    this.name = 'GitLabApiError';
  }
}

type GitLabCacheEntry = {
  data: unknown;
  expiresAt: number;
  removeAt: number;
};

const gitlabResponseCache = new Map<string, GitLabCacheEntry>();

function getGitLabCacheKey(
  userId: string,
  accessToken: string,
  path: string,
): string {
  const tokenHash = createHash('sha256').update(accessToken).digest('hex');

  return JSON.stringify([userId, tokenHash, path]);
}

function getCachedGitLabResponse(key: string): GitLabCacheEntry | null {
  const entry = gitlabResponseCache.get(key);

  if (!entry) {
    return null;
  }

  const now = Date.now();

  if (now >= entry.removeAt) {
    gitlabResponseCache.delete(key);
    return null;
  }

  // Move the entry to the newest position for LRU eviction.
  gitlabResponseCache.delete(key);
  gitlabResponseCache.set(key, entry);

  return entry;
}

function storeGitLabResponse(key: string, entry: GitLabCacheEntry): void {
  const now = Date.now();

  // Remove entries that have exceeded their maximum retention age.
  for (const [cacheKey, cachedEntry] of gitlabResponseCache) {
    if (now >= cachedEntry.removeAt) {
      gitlabResponseCache.delete(cacheKey);
    }
  }

  // Evict the least recently used entry when the cache is full.
  if (
    !gitlabResponseCache.has(key) &&
    gitlabResponseCache.size >= GITLAB_CACHE_MAX_ENTRIES
  ) {
    const oldestKey = gitlabResponseCache.keys().next().value;

    if (oldestKey !== undefined) {
      gitlabResponseCache.delete(oldestKey);
    }
  }

  gitlabResponseCache.set(key, entry);
}

function getGitLabApiError(status: number): GitLabApiError {
  switch (status) {
    case 401:
      return new GitLabApiError(
        'GitLab authentication failed.',
        status,
        'UNAUTHORIZED',
      );

    case 403:
      return new GitLabApiError('GitLab access denied.', status, 'FORBIDDEN');

    case 404:
      return new GitLabApiError(
        'GitLab resource not found.',
        status,
        'NOT_FOUND',
      );

    case 429:
      return new GitLabApiError(
        'GitLab rate limit reached.',
        status,
        'RATE_LIMITED',
      );

    default:
      if (status >= 500) {
        return new GitLabApiError(
          'GitLab server error.',
          status,
          'SERVER_ERROR',
        );
      }

      return new GitLabApiError(
        'GitLab API request failed.',
        status,
        'REQUEST_FAILED',
      );
  }
}

export async function requestGitLab<T>(
  path: string,
  options: GitLabApiRequestOptions,
): Promise<T> {
  if (!options.accessToken.trim()) {
    throw new Error('GITLAB_ACCESS_TOKEN_REQUIRED');
  }

  if (!options.userId.trim()) {
    throw new Error('GITLAB_USER_ID_REQUIRED');
  }

  if (!path.startsWith('/') || path.startsWith('//')) {
    throw new Error('INVALID_GITLAB_API_PATH');
  }

  const cacheKey = getGitLabCacheKey(options.userId, options.accessToken, path);

  const now = Date.now();

  const cachedEntry = getCachedGitLabResponse(cacheKey);

  if (cachedEntry && now < cachedEntry.expiresAt && !options.forceRefresh) {
    return structuredClone(cachedEntry.data) as T;
  }

  const controller = new AbortController();

  const timeout = setTimeout(
    () => controller.abort(),
    options.timeoutMs ?? REQUEST_TIMEOUT_MS,
  );

  let response: Response;

  try {
    response = await fetch(`${GITLAB_API_BASE_URL}${path}`, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${options.accessToken}`,
      },
      signal: controller.signal,
    });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.name === 'AbortError' || error.name === 'TimeoutError')
    ) {
      throw new GitLabApiError('GitLab request timed out.', 504, 'TIMEOUT');
    }

    throw new GitLabApiError(
      'Could not communicate with GitLab.',
      0,
      'NETWORK_ERROR',
    );
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok) {
    throw getGitLabApiError(response.status);
  }

  let data: T;

  try {
    data = (await response.json()) as T;
  } catch {
    throw new GitLabApiError(
      'GitLab returned an invalid response.',
      response.status,
      'INVALID_RESPONSE',
    );
  }

  const cacheTtlMs = Math.max(0, options.cacheTtlMs ?? GITLAB_CACHE_TTL_MS);

  // Only successfully parsed responses with a positive TTL are cached.
  if (cacheTtlMs > 0) {
    const storedAt = Date.now();

    storeGitLabResponse(cacheKey, {
      data: structuredClone(data),
      expiresAt: storedAt + cacheTtlMs,
      removeAt: storedAt + GITLAB_CACHE_MAX_AGE_MS,
    });
  }

  return data;
}
