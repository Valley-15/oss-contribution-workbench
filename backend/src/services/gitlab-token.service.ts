import { prisma } from '../lib/prisma.js';

import {
  decryptOAuthToken,
  encryptOAuthToken,
} from './oauth-token-encryption.js';

import { refreshGitLabAccessToken } from './gitlab-oauth.service.js';

// Refresh the access token one minute before its actual expiration.
const TOKEN_EXPIRY_BUFFER_MS = 60 * 1000;

// Prevent simultaneous refresh attempts for the same user
// within this backend process.
const refreshOperations = new Map<string, Promise<string>>();

async function refreshUserGitLabToken(userId: string): Promise<string> {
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
  const connection = await prisma.gitLabConnection.findUnique({
    where: { userId },
  });

  if (!connection) {
    throw new Error('GitLab account is not connected.');
  }

  if (!connection.refreshTokenEncrypted) {
    throw new Error('GitLab refresh token is unavailable. Reconnect GitLab.');
  }

  const refreshToken = decryptOAuthToken(connection.refreshTokenEncrypted);

  const tokens = await refreshGitLabAccessToken(refreshToken);

  // GitLab rotates refresh tokens. Always save both newly issued tokens.
  const accessTokenEncrypted = encryptOAuthToken(tokens.accessToken);
  const refreshTokenEncrypted = encryptOAuthToken(tokens.refreshToken);

  await prisma.gitLabConnection.update({
    where: { userId },
    data: {
      accessTokenEncrypted,
      refreshTokenEncrypted,
      tokenExpiresAt: tokens.expiresAt,
      scopes: tokens.scopes,
    },
  });

  return tokens.accessToken;
}

export async function getValidGitLabAccessToken(
  userId: string,
): Promise<string> {
  const connection = await prisma.gitLabConnection.findUnique({
    where: { userId },
    select: {
      accessTokenEncrypted: true,
      tokenExpiresAt: true,
    },
  });

  if (!connection) {
    throw new Error('GitLab account is not connected.');
  }

  const expiresAt = connection.tokenExpiresAt?.getTime();

  const tokenIsValid =
    expiresAt !== undefined && expiresAt > Date.now() + TOKEN_EXPIRY_BUFFER_MS;

  if (tokenIsValid) {
    return decryptOAuthToken(connection.accessTokenEncrypted);
  }

  return refreshUserGitLabToken(userId);
}
