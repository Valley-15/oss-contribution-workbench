import type { Request, Response, NextFunction } from 'express';
import { timingSafeEqual } from 'node:crypto';

import { prisma } from '../lib/prisma.js';
import {
  createGitLabAuthorizationUrl,
  exchangeGitLabAuthorizationCode,
  fetchGitLabProfile,
  generateGitLabCodeVerifier,
  generateGitLabOAuthState,
} from '../services/gitlab-oauth.service.js';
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
  delete req.session.gitlabOAuthState;
  delete req.session.gitlabOAuthCodeVerifier;
  delete req.session.gitlabOAuthStartedAt;
}

function redirectToSettings(res: Response, status: string): void {
  const frontendUrl = process.env.FRONTEND_URL;

  if (!frontendUrl) {
    throw new Error('FRONTEND_URL is not configured.');
  }

  const url = new URL('/settings', frontendUrl);
  url.searchParams.set('gitlab', status);

  res.redirect(url.toString());
}

function isGitLabAccountAlreadyLinkedError(error: unknown): boolean {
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
    ? target.includes('gitlabUserId')
    : typeof target === 'string' && target.includes('gitlabUserId');
}

export async function connectGitLab(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const state = generateGitLabOAuthState();
    const codeVerifier = generateGitLabCodeVerifier();

    req.session.gitlabOAuthState = state;
    req.session.gitlabOAuthCodeVerifier = codeVerifier;
    req.session.gitlabOAuthStartedAt = Date.now();

    // Persist the OAuth session before redirecting to GitLab.
    await saveSession(req);

    const authorizationUrl = createGitLabAuthorizationUrl(state, codeVerifier);

    res.redirect(authorizationUrl);
  } catch (error) {
    next(error);
  }
}

export async function handleGitLabOAuthCallback(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const code = getQueryString(req.query.code);
    const returnedState = getQueryString(req.query.state);
    const oauthError = getQueryString(req.query.error);

    const expectedState = req.session.gitlabOAuthState;
    const codeVerifier = req.session.gitlabOAuthCodeVerifier;
    const startedAt = req.session.gitlabOAuthStartedAt;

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

    const tokens = await exchangeGitLabAuthorizationCode(code, codeVerifier);

    const profile = await fetchGitLabProfile(tokens.accessToken);

    await prisma.gitLabConnection.upsert({
      where: {
        userId: req.session.userId,
      },
      create: {
        userId: req.session.userId,
        gitlabUserId: String(profile.id),
        username: profile.username,
        accessTokenEncrypted: encryptOAuthToken(tokens.accessToken),
        refreshTokenEncrypted: encryptOAuthToken(tokens.refreshToken),
        tokenExpiresAt: tokens.expiresAt,
        scopes: tokens.scopes,
      },
      update: {
        gitlabUserId: String(profile.id),
        username: profile.username,
        accessTokenEncrypted: encryptOAuthToken(tokens.accessToken),
        refreshTokenEncrypted: encryptOAuthToken(tokens.refreshToken),
        tokenExpiresAt: tokens.expiresAt,
        scopes: tokens.scopes,
      },
    });

    redirectToSettings(res, 'connected');
  } catch (error) {
    if (isGitLabAccountAlreadyLinkedError(error)) {
      redirectToSettings(res, 'already_linked');
      return;
    }

    next(error);
  }
}

export async function getGitLabConnection(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const connection = await prisma.gitLabConnection.findUnique({
      where: {
        userId: req.session.userId,
      },
      select: {
        gitlabUserId: true,
        username: true,
        scopes: true,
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

export async function disconnectGitLab(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    await prisma.gitLabConnection.deleteMany({
      where: {
        userId: req.session.userId,
      },
    });

    res.status(200).json({
      message: 'GitLab account disconnected successfully.',
    });
  } catch (error) {
    next(error);
  }
}
