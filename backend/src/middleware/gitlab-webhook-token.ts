import { timingSafeEqual } from 'node:crypto';
import type { RequestHandler } from 'express';
import { AppError } from '../lib/app-error.js';

export const verifyGitLabWebhookToken: RequestHandler = (req, _res, next) => {
  const secret = process.env.GITLAB_WEBHOOK_SECRET;

  if (!secret) {
    next(
      new AppError(
        500,
        'WEBHOOK_CONFIGURATION_ERROR',
        'GitLab webhook secret is not configured',
      ),
    );
    return;
  }

  const receivedToken = req.get('x-gitlab-token');

  if (!receivedToken) {
    next(
      new AppError(
        401,
        'INVALID_WEBHOOK_TOKEN',
        'GitLab webhook token is missing or invalid',
      ),
    );
    return;
  }

  const expectedBuffer = Buffer.from(secret);
  const receivedBuffer = Buffer.from(receivedToken);

  if (
    expectedBuffer.length !== receivedBuffer.length ||
    !timingSafeEqual(expectedBuffer, receivedBuffer)
  ) {
    next(
      new AppError(
        401,
        'INVALID_WEBHOOK_TOKEN',
        'GitLab webhook token is missing or invalid',
      ),
    );
    return;
  }

  next();
};
