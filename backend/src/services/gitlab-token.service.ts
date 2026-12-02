import { prisma } from '../lib/prisma.js';
import { AppError } from '../lib/app-error.js';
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
    throw new AppError(
      409,
      'GITLAB_NOT_CONNECTED',
      'Connect your GitLab account in Settings to synchronize this repository.',
    );
  }

  if (!connection.refreshTokenEncrypted) {
    throw new AppError(
      409,
      'GITLAB_REAUTH_REQUIRED',
      'Your GitLab connection needs to be renewed. Reconnect GitLab in Settings.',
    );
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
    throw new AppError(
      409,
      'GITLAB_NOT_CONNECTED',
      'Connect your GitLab account in Settings to synchronize this repository.',
    );
  }

  const expiresAt = connection.tokenExpiresAt?.getTime();

  const tokenIsValid =
    expiresAt !== undefined && expiresAt > Date.now() + TOKEN_EXPIRY_BUFFER_MS;

  if (tokenIsValid) {
    return decryptOAuthToken(connection.accessTokenEncrypted);
  }

  return refreshUserGitLabToken(userId);
}
