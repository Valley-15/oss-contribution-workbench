import { createHash, randomBytes, randomUUID } from 'node:crypto';

const GITHUB_BASE_URL = 'https://github.com';
const GITHUB_API_URL = 'https://api.github.com';

const REQUESTED_SCOPES = ['read:user', 'offline_access'];

export type GitHubOAuthTokens = {
  accessToken: string;
  refreshToken: string | null;
  expiresAt: Date | null;
  refreshTokenExpiresAt: Date | null;
  scopes: string[];
};

export type GitHubProfile = {
  id: number;
  username: string;
  name: string | null;
};

type GitHubTokenResponse = {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  refresh_token_expires_in?: number;
  scope?: string;
  token_type?: string;
  error?: string;
  error_description?: string;
};

type GitHubUserResponse = {
  id: number;
  login: string;
  name: string | null;
};

function getOAuthConfig() {
  const clientId = process.env.GITHUB_CLIENT_ID;
  const clientSecret = process.env.GITHUB_CLIENT_SECRET;
  const redirectUri = process.env.GITHUB_REDIRECT_URI;

  if (!clientId || !clientSecret || !redirectUri) {
    throw new Error('GitHub OAuth environment variables are not configured.');
  }

  return { clientId, clientSecret, redirectUri };
}

function createCodeChallenge(codeVerifier: string): string {
  return createHash('sha256').update(codeVerifier).digest('base64url');
}

export function generateGitHubOAuthState(): string {
  return randomUUID();
}

export function generateGitHubCodeVerifier(): string {
  return randomBytes(32).toString('base64url');
}

export function createGitHubAuthorizationUrl(
  state: string,
  codeVerifier: string,
): string {
  const { clientId, redirectUri } = getOAuthConfig();

  const url = new URL(`${GITHUB_BASE_URL}/login/oauth/authorize`);

  url.searchParams.set('client_id', clientId);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('scope', REQUESTED_SCOPES.join(' '));
  url.searchParams.set('state', state);
  url.searchParams.set('code_challenge', createCodeChallenge(codeVerifier));
  url.searchParams.set('code_challenge_method', 'S256');

  return url.toString();
}

function parseGitHubTokenResponse(
  data: GitHubTokenResponse,
): GitHubOAuthTokens {
  if (data.error) {
    throw new Error(
      `GitHub OAuth error: ${data.error_description ?? data.error}`,
    );
  }

  if (!data.access_token) {
    throw new Error('GitHub returned an invalid token response.');
  }

  if (data.token_type && data.token_type.toLowerCase() !== 'bearer') {
    throw new Error('GitHub returned an unsupported token type.');
  }

  const hasRefreshToken = Boolean(data.refresh_token);

  const hasExpirationData =
    data.expires_in !== undefined ||
    data.refresh_token_expires_in !== undefined;

  if (hasRefreshToken !== hasExpirationData) {
    throw new Error('GitHub returned an incomplete OAuth token response.');
  }

  if (
    hasRefreshToken &&
    (data.expires_in === undefined ||
      data.refresh_token_expires_in === undefined)
  ) {
    throw new Error('GitHub returned incomplete token expiration details.');
  }

  if (
    data.expires_in !== undefined &&
    (!Number.isSafeInteger(data.expires_in) || data.expires_in <= 0)
  ) {
    throw new Error('GitHub returned an invalid access-token expiration.');
  }

  if (
    data.refresh_token_expires_in !== undefined &&
    (!Number.isSafeInteger(data.refresh_token_expires_in) ||
      data.refresh_token_expires_in <= 0)
  ) {
    throw new Error('GitHub returned an invalid refresh-token expiration.');
  }

  const scopes = data.scope ? data.scope.split(/[,\s]+/).filter(Boolean) : [];

  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token ?? null,
    expiresAt:
      data.expires_in !== undefined
        ? new Date(Date.now() + data.expires_in * 1000)
        : null,
    refreshTokenExpiresAt:
      data.refresh_token_expires_in !== undefined
        ? new Date(Date.now() + data.refresh_token_expires_in * 1000)
        : null,
    scopes,
  };
}

async function requestGitHubTokens(
  parameters: URLSearchParams,
): Promise<GitHubOAuthTokens> {
  const response = await fetch(`${GITHUB_BASE_URL}/login/oauth/access_token`, {
    method: 'POST',
    signal: AbortSignal.timeout(15_000),
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: parameters,
  });

  const data = (await response.json()) as GitHubTokenResponse;

  if (data.error) {
    return parseGitHubTokenResponse(data);
  }

  if (!response.ok) {
    throw new Error(`GitHub token request failed (${response.status}).`);
  }

  return parseGitHubTokenResponse(data);
}

export async function exchangeGitHubAuthorizationCode(
  code: string,
  codeVerifier: string,
): Promise<GitHubOAuthTokens> {
  const { clientId, clientSecret, redirectUri } = getOAuthConfig();

  const parameters = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    code,
    redirect_uri: redirectUri,
    code_verifier: codeVerifier,
  });

  return requestGitHubTokens(parameters);
}

export async function refreshGitHubAccessToken(
  refreshToken: string,
): Promise<GitHubOAuthTokens> {
  const { clientId, clientSecret } = getOAuthConfig();

  const parameters = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
  });

  return requestGitHubTokens(parameters);
}

export async function fetchGitHubProfile(
  accessToken: string,
): Promise<GitHubProfile> {
  const response = await fetch(`${GITHUB_API_URL}/user`, {
    signal: AbortSignal.timeout(15_000),
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    },
  });

  if (!response.ok) {
    throw new Error(`GitHub profile request failed (${response.status}).`);
  }

  const data = (await response.json()) as GitHubUserResponse;

  if (
    !Number.isSafeInteger(data.id) ||
    data.id <= 0 ||
    typeof data.login !== 'string' ||
    !data.login
  ) {
    throw new Error('GitHub returned an invalid user profile.');
  }

  return {
    id: data.id,
    username: data.login,
    name: data.name ?? null,
  };
}
