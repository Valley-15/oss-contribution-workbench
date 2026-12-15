import { createHash, randomBytes, randomUUID } from 'node:crypto';

const GITLAB_BASE_URL = 'https://gitlab.com';
const GITLAB_API_URL = `${GITLAB_BASE_URL}/api/v4`;
const GITLAB_REQUEST_TIMEOUT_MS = 10_000;

const REQUIRED_SCOPES = ['read_api', 'read_user'];

export type GitLabOAuthTokens = {
  accessToken: string;
  refreshToken: string;
  expiresAt: Date;
  scopes: string[];
};

export type GitLabProfile = {
  id: number;
  username: string;
  name: string;
  email: string | null;
};

type GitLabTokenResponse = {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
  created_at: number;
  scope?: string;
};

type GitLabUserResponse = {
  id: number;
  username: string;
  name: string;
  email?: string | null;
};

function getOAuthConfig() {
  const clientId = process.env.GITLAB_CLIENT_ID;
  const clientSecret = process.env.GITLAB_CLIENT_SECRET;
  const redirectUri = process.env.GITLAB_REDIRECT_URI;

  if (!clientId || !clientSecret || !redirectUri) {
    throw new Error('GitLab OAuth environment variables are not configured.');
  }

  return { clientId, clientSecret, redirectUri };
}

function createCodeChallenge(codeVerifier: string): string {
  return createHash('sha256').update(codeVerifier).digest('base64url');
}

export function generateGitLabOAuthState(): string {
  return randomUUID();
}

export function generateGitLabCodeVerifier(): string {
  return randomBytes(32).toString('base64url');
}

export function createGitLabAuthorizationUrl(
  state: string,
  codeVerifier: string,
): string {
  const { clientId, redirectUri } = getOAuthConfig();

  const url = new URL(`${GITLAB_BASE_URL}/oauth/authorize`);

  url.searchParams.set('client_id', clientId);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('state', state);
  url.searchParams.set('scope', REQUIRED_SCOPES.join(' '));
  url.searchParams.set('code_challenge', createCodeChallenge(codeVerifier));
  url.searchParams.set('code_challenge_method', 'S256');

  return url.toString();
}

async function requestGitLabTokens(
  parameters: URLSearchParams,
): Promise<GitLabOAuthTokens> {
  const response = await fetch(`${GITLAB_BASE_URL}/oauth/token`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    },
    body: parameters,
    signal: AbortSignal.timeout(GITLAB_REQUEST_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`GitLab token request failed (${response.status}).`);
  }

  const data = (await response.json()) as GitLabTokenResponse;

  if (
    !data.access_token ||
    !data.refresh_token ||
    !Number.isFinite(data.expires_in) ||
    data.expires_in <= 0
  ) {
    throw new Error('GitLab returned an invalid token response.');
  }

  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresAt: new Date(Date.now() + data.expires_in * 1000),
    scopes: data.scope ? data.scope.split(' ') : REQUIRED_SCOPES,
  };
}

export async function exchangeGitLabAuthorizationCode(
  code: string,
  codeVerifier: string,
): Promise<GitLabOAuthTokens> {
  const { clientId, clientSecret, redirectUri } = getOAuthConfig();

  const parameters = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    code,
    grant_type: 'authorization_code',
    redirect_uri: redirectUri,
    code_verifier: codeVerifier,
  });

  return requestGitLabTokens(parameters);
}

export async function refreshGitLabAccessToken(
  refreshToken: string,
): Promise<GitLabOAuthTokens> {
  const { clientId, clientSecret, redirectUri } = getOAuthConfig();

  const parameters = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: refreshToken,
    grant_type: 'refresh_token',
    redirect_uri: redirectUri,
  });

  return requestGitLabTokens(parameters);
}

export async function fetchGitLabProfile(
  accessToken: string,
): Promise<GitLabProfile> {
  const response = await fetch(`${GITLAB_API_URL}/user`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(GITLAB_REQUEST_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`GitLab profile request failed (${response.status}).`);
  }

  const data = (await response.json()) as GitLabUserResponse;

  if (!Number.isInteger(data.id) || !data.username || !data.name) {
    throw new Error('GitLab returned an invalid user profile.');
  }

  return {
    id: data.id,
    username: data.username,
    name: data.name,
    email: data.email ?? null,
  };
}
