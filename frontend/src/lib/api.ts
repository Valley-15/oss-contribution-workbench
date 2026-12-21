import { trackEvent } from '@/lib/analytics/client';

export const API_BASE_URL =
  process.env.NODE_ENV === 'production'
    ? '/api/v1'
    : 'http://localhost:3001/api/v1';

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly retryAfter: number | null = null,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export class ApiConnectionError extends Error {
  constructor() {
    super('Unable to connect to the service.');
    this.name = 'ApiConnectionError';
  }
}

async function apiRequest<T>(
  path: string,
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  body?: unknown,
): Promise<T> {
  let response: Response;

  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      credentials: 'include',
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
  } catch (error) {
    if (error instanceof TypeError) {
      trackEvent('application_error', {
        error_category: 'network',
      });

      throw new ApiConnectionError();
    }

    throw error;
  }

  if (!response.ok) {
    let message = `API request failed (${response.status})`;

    try {
      const responseBody = await response.json();
      message = responseBody.error?.message ?? message;
    } catch {
      // Keep the default message if the response isn't JSON.
    }

    const retryAfterHeader = response.headers.get('Retry-After');
    const parsedRetryAfter = retryAfterHeader
      ? Number(retryAfterHeader)
      : Number.NaN;

    const retryAfter = Number.isFinite(parsedRetryAfter)
      ? Math.max(0, Math.ceil(parsedRetryAfter))
      : null;

    if (response.status >= 500) {
      trackEvent('application_error', {
        error_category: 'server',
        status_code: response.status,
      });
    }

    throw new ApiError(message, response.status, retryAfter);
  }

  // DELETE requests may return 204 No Content.
  if (response.status === 204) {
    return undefined as T;
  }

  return response.json() as Promise<T>;
}

export function apiGet<T>(path: string): Promise<T> {
  return apiRequest<T>(path, 'GET');
}

export function apiPost<T>(path: string, body: unknown): Promise<T> {
  return apiRequest<T>(path, 'POST', body);
}

export function apiPatch<T>(path: string, body: unknown): Promise<T> {
  return apiRequest<T>(path, 'PATCH', body);
}

export function apiDelete(path: string): Promise<void> {
  return apiRequest<void>(path, 'DELETE');
}
