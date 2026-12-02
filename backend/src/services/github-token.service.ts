import { prisma } from '../lib/prisma.js';
import { AppError } from '../lib/app-error.js';
import {
  decryptOAuthToken,
  encryptOAuthToken,
} from './oauth-token-encryption.js';

import { refreshGitHubAccessToken } from './github-oauth.service.js';

// Refresh the access token one minute before its actual expiration.
const TOKEN_EXPIRY_BUFFER_MS = 60 * 1000;

// Prevent simultaneous refresh attempts for the same user
// within this backend process.
const refreshOperations = new Map<string, Promise<string>>();

async function refreshUserGitHubToken(userId: string): Promise<string> {
  const existingOperation = refreshOperations.get(userId);

  if (existingOperation) {
    return existingOperation;
  }

  const operation = performTokenRefresh(userId);

  refreshOperations.set(userId, operation);

  try {
    return await operation;
  } finally {
    if (refreshOperations.get(userId) === operation) {
      refreshOperations.delete(userId);
    }
  }
}

async function performTokenRefresh(userId: string): Promise<string> {
  const connection = await prisma.gitHubConnection.findUnique({
    where: { userId },
  });

  if (!connection) {
    throw new AppError(
      409,
      'GITHUB_NOT_CONNECTED',
      'Connect your GitHub account in Settings to synchronize this repository.',
    );
  }

  if (!connection.refreshTokenEncrypted) {
    throw new AppError(
      409,
      'GITHUB_REAUTH_REQUIRED',
      'Your GitHub connection needs to be renewed. Reconnect GitHub in Settings.',
    );
  }

  const refreshTokenExpiresAt = connection.refreshTokenExpiresAt?.getTime();

  if (
    refreshTokenExpiresAt !== undefined &&
    refreshTokenExpiresAt <= Date.now()
  ) {
    throw new AppError(
      409,
      'GITHUB_REAUTH_REQUIRED',
      'Your GitHub connection has expired. Reconnect GitHub in Settings.',
    );
  }

  const refreshToken = decryptOAuthToken(
    connection.refreshTokenEncrypted,
    'GITHUB',
  );

  const tokens = await refreshGitHubAccessToken(refreshToken);

  // GitHub refresh tokens rotate. Require and save the complete new token pair.
  if (
    !tokens.refreshToken ||
    !tokens.expiresAt ||
    !tokens.refreshTokenExpiresAt
  ) {
    throw new AppError(
      409,
      'GITHUB_REAUTH_REQUIRED',
      'Your GitHub connection could not be renewed. Reconnect GitHub in Settings.',
    );
  }

  const accessTokenEncrypted = encryptOAuthToken(tokens.accessToken, 'GITHUB');

  const refreshTokenEncrypted = encryptOAuthToken(
    tokens.refreshToken,
    'GITHUB',
  );

  await prisma.gitHubConnection.update({
    where: { userId },
    data: {
      accessTokenEncrypted,
      refreshTokenEncrypted,
      tokenExpiresAt: tokens.expiresAt,
      refreshTokenExpiresAt: tokens.refreshTokenExpiresAt,
      scopes: tokens.scopes,
    },
  });

  return tokens.accessToken;
}

export async function getValidGitHubAccessToken(
  userId: string,
): Promise<string> {
  const connection = await prisma.gitHubConnection.findUnique({
    where: { userId },
    select: {
      accessTokenEncrypted: true,
      refreshTokenEncrypted: true,
      tokenExpiresAt: true,
      refreshTokenExpiresAt: true,
    },
  });

  if (!connection) {
    throw new AppError(
      409,
      'GITHUB_NOT_CONNECTED',
      'Connect your GitHub account in Settings to synchronize this repository.',
    );
  }

  const expiresAt = connection.tokenExpiresAt?.getTime();

  // A token without an expiration and without a refresh token
  // is treated as a non-expiring access token.
  if (expiresAt === undefined && !connection.refreshTokenEncrypted) {
    return decryptOAuthToken(connection.accessTokenEncrypted, 'GITHUB');
  }

  const tokenIsValid =
    expiresAt !== undefined && expiresAt > Date.now() + TOKEN_EXPIRY_BUFFER_MS;

  if (tokenIsValid) {
    return decryptOAuthToken(connection.accessTokenEncrypted, 'GITHUB');
  }

  return refreshUserGitHubToken(userId);
}
