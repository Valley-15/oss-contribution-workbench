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

function isPrismaUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'P2002'
  );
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

    // Save the session before redirecting to GitLab.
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

    if (oauthError) {
      clearOAuthSession(req);
      await saveSession(req);

      res.status(400).json({
        error: {
          code: 'GITLAB_OAUTH_DENIED',
          message: 'GitLab authorization was not completed.',
        },
      });
      return;
    }

    const expectedState = req.session.gitlabOAuthState;
    const codeVerifier = req.session.gitlabOAuthCodeVerifier;
    const startedAt = req.session.gitlabOAuthStartedAt;

    if (
      !req.session.userId ||
      !code ||
      !returnedState ||
      !expectedState ||
      !codeVerifier ||
      !startedAt
    ) {
      res.status(400).json({
        error: {
          code: 'INVALID_OAUTH_CALLBACK',
          message: 'The GitLab authorization session is missing or invalid.',
        },
      });
      return;
    }

    const stateMatches =
      Buffer.byteLength(returnedState) === Buffer.byteLength(expectedState) &&
      timingSafeEqual(Buffer.from(returnedState), Buffer.from(expectedState));

    if (!stateMatches) {
      clearOAuthSession(req);
      await saveSession(req);

      res.status(400).json({
        error: {
          code: 'INVALID_OAUTH_STATE',
          message: 'GitLab authorization state verification failed.',
        },
      });
      return;
    }

    if (
      Date.now() - startedAt > OAUTH_SESSION_MAX_AGE ||
      Date.now() < startedAt
    ) {
      clearOAuthSession(req);
      await saveSession(req);

      res.status(400).json({
        error: {
          code: 'OAUTH_SESSION_EXPIRED',
          message:
            'The GitLab authorization session has expired. Please try again.',
        },
      });
      return;
    }

    // OAuth state is single-use. Clear it before exchanging the code.
    clearOAuthSession(req);
    await saveSession(req);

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

    res.status(200).json({
      message: 'GitLab account connected successfully.',
      connection: {
        gitlabUserId: String(profile.id),
        username: profile.username,
        scopes: tokens.scopes,
      },
    });
  } catch (error) {
    if (isPrismaUniqueConstraintError(error)) {
      res.status(409).json({
        error: {
          code: 'GITLAB_ACCOUNT_ALREADY_LINKED',
          message:
            'This GitLab account is already connected to another Workbench account.',
        },
      });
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
