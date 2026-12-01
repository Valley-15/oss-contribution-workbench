import type { Request, Response, NextFunction } from 'express';
import { timingSafeEqual } from 'node:crypto';

import { prisma } from '../lib/prisma.js';
import {
  createGitHubAuthorizationUrl,
  exchangeGitHubAuthorizationCode,
  fetchGitHubProfile,
  generateGitHubCodeVerifier,
  generateGitHubOAuthState,
} from '../services/github-oauth.service.js';
import { encryptOAuthToken } from '../services/oauth-token-encryption.js';

const OAUTH_SESSION_MAX_AGE = 10 * 60 * 1000;

function getQueryString(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function saveSession(req: Request): Promise<void> {
  return new Promise((resolve, reject) => {
    req.session.save((error) => {
      if (error) {
        reject(error);
        return;
      }

      resolve();
    });
  });
}

function clearOAuthSession(req: Request): void {
  delete req.session.githubOAuthState;
  delete req.session.githubOAuthCodeVerifier;
  delete req.session.githubOAuthStartedAt;
}

function redirectToSettings(res: Response, status: string): void {
  const frontendUrl = process.env.FRONTEND_URL;

  if (!frontendUrl) {
    throw new Error('FRONTEND_URL is not configured.');
  }

  const url = new URL('/settings', frontendUrl);
  url.searchParams.set('github', status);

  res.redirect(url.toString());
}

function isGitHubAccountAlreadyLinkedError(error: unknown): boolean {
  if (
    typeof error !== 'object' ||
    error === null ||
    !('code' in error) ||
    error.code !== 'P2002' ||
    !('meta' in error) ||
    typeof error.meta !== 'object' ||
    error.meta === null ||
    !('target' in error.meta)
  ) {
    return false;
  }

  const target = error.meta.target;

  return Array.isArray(target)
    ? target.includes('githubUserId')
    : typeof target === 'string' && target.includes('githubUserId');
}

export async function connectGitHub(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const state = generateGitHubOAuthState();
    const codeVerifier = generateGitHubCodeVerifier();

    req.session.githubOAuthState = state;
    req.session.githubOAuthCodeVerifier = codeVerifier;
    req.session.githubOAuthStartedAt = Date.now();

    // Persist the OAuth session before redirecting to GitHub.
    await saveSession(req);

    const authorizationUrl = createGitHubAuthorizationUrl(state, codeVerifier);

    res.redirect(authorizationUrl);
  } catch (error) {
    next(error);
  }
}

export async function handleGitHubOAuthCallback(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const code = getQueryString(req.query.code);
    const returnedState = getQueryString(req.query.state);
    const oauthError = getQueryString(req.query.error);

    const expectedState = req.session.githubOAuthState;
    const codeVerifier = req.session.githubOAuthCodeVerifier;
    const startedAt = req.session.githubOAuthStartedAt;

    if (
      !req.session.userId ||
      !returnedState ||
      !expectedState ||
      !codeVerifier ||
      !startedAt
    ) {
      clearOAuthSession(req);
      await saveSession(req);

      redirectToSettings(res, 'invalid');
      return;
    }

    const stateMatches =
      Buffer.byteLength(returnedState) === Buffer.byteLength(expectedState) &&
      timingSafeEqual(Buffer.from(returnedState), Buffer.from(expectedState));

    if (!stateMatches) {
      clearOAuthSession(req);
      await saveSession(req);

      redirectToSettings(res, 'invalid');
      return;
    }

    if (
      Date.now() - startedAt > OAUTH_SESSION_MAX_AGE ||
      Date.now() < startedAt
    ) {
      clearOAuthSession(req);
      await saveSession(req);

      redirectToSettings(res, 'expired');
      return;
    }

    // OAuth state is single-use. Clear it before processing the response.
    clearOAuthSession(req);
    await saveSession(req);

    if (oauthError) {
      redirectToSettings(res, 'denied');
      return;
    }

    if (!code) {
      redirectToSettings(res, 'invalid');
      return;
    }

    const tokens = await exchangeGitHubAuthorizationCode(code, codeVerifier);

    const profile = await fetchGitHubProfile(tokens.accessToken);

    await prisma.gitHubConnection.upsert({
      where: {
        userId: req.session.userId,
      },
      create: {
        userId: req.session.userId,
        githubUserId: String(profile.id),
        username: profile.username,
        accessTokenEncrypted: encryptOAuthToken(tokens.accessToken, 'GITHUB'),
        refreshTokenEncrypted: tokens.refreshToken
          ? encryptOAuthToken(tokens.refreshToken, 'GITHUB')
          : null,
        tokenExpiresAt: tokens.expiresAt,
        refreshTokenExpiresAt: tokens.refreshTokenExpiresAt,
        scopes: tokens.scopes,
      },
      update: {
        githubUserId: String(profile.id),
        username: profile.username,
        accessTokenEncrypted: encryptOAuthToken(tokens.accessToken, 'GITHUB'),
        refreshTokenEncrypted: tokens.refreshToken
          ? encryptOAuthToken(tokens.refreshToken, 'GITHUB')
          : null,
        tokenExpiresAt: tokens.expiresAt,
        refreshTokenExpiresAt: tokens.refreshTokenExpiresAt,
        scopes: tokens.scopes,
      },
    });

    redirectToSettings(res, 'connected');
  } catch (error) {
    if (isGitHubAccountAlreadyLinkedError(error)) {
      redirectToSettings(res, 'already_linked');
      return;
    }

    next(error);
  }
}

export async function getGitHubConnection(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const connection = await prisma.gitHubConnection.findUnique({
      where: {
        userId: req.session.userId,
      },
      select: {
        githubUserId: true,
        username: true,
        scopes: true,
        tokenExpiresAt: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    res.status(200).json({
      connected: Boolean(connection),
      connection,
    });
  } catch (error) {
    next(error);
  }
}

export async function disconnectGitHub(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    await prisma.gitHubConnection.deleteMany({
      where: {
        userId: req.session.userId,
      },
    });

    res.status(200).json({
      message: 'GitHub account disconnected successfully.',
    });
  } catch (error) {
    next(error);
  }
}
