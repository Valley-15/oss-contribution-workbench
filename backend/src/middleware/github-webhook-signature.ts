import { createHmac, timingSafeEqual } from 'node:crypto';
import type { RequestHandler } from 'express';
import { AppError } from '../lib/app-error.js';

export const verifyGitHubWebhookSignature: RequestHandler = (
  req,
  _res,
  next,
) => {
  const secret = process.env.GITHUB_WEBHOOK_SECRET;

  if (!secret) {
    next(
      new AppError(
        500,
        'WEBHOOK_CONFIGURATION_ERROR',
        'GitHub webhook secret is not configured',
      ),
    );
    return;
  }

  const signature = req.get('x-hub-signature-256');

  if (!signature || !/^sha256=[a-f0-9]{64}$/i.test(signature)) {
    next(
      new AppError(
        401,
        'INVALID_WEBHOOK_SIGNATURE',
        'GitHub webhook signature is missing or invalid',
      ),
    );
    return;
  }

  if (!Buffer.isBuffer(req.body)) {
    next(
      new AppError(
        400,
        'INVALID_WEBHOOK_BODY',
        'GitHub webhook requires the original raw request body',
      ),
    );
    return;
  }

  const expectedSignature = createHmac('sha256', secret)
    .update(req.body)
    .digest();

  const receivedSignature = Buffer.from(
    signature.slice('sha256='.length),
    'hex',
  );

  if (!timingSafeEqual(expectedSignature, receivedSignature)) {
    next(
      new AppError(
        401,
        'INVALID_WEBHOOK_SIGNATURE',
        'GitHub webhook signature verification failed',
      ),
    );
    return;
  }

  next();
};
