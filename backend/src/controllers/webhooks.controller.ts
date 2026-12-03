import type { RequestHandler } from 'express';
import { Prisma } from '../generated/prisma/client.js';
import { prisma } from '../lib/prisma.js';
import { AppError } from '../lib/app-error.js';

const supportedGitHubEvents = new Set([
  'push',
  'repository',
  'issues',
  'pull_request',
  'pull_request_review',
]);

type CreateWebhookDelivery = (args: {
  data: Array<{
    provider: 'GITHUB';
    deliveryId: string;
    eventType: string;
    action: string | null;
    payload: Prisma.InputJsonValue;
    status: 'RECEIVED';
  }>;
  skipDuplicates: boolean;
}) => Promise<{ count: number }>;

export function createReceiveGitHubWebhook(
  createMany: CreateWebhookDelivery,
): RequestHandler {
  return async (req, res, next) => {
    try {
      const deliveryId = req.get('x-github-delivery');
      const eventType = req.get('x-github-event');

      if (!deliveryId || !eventType) {
        throw new AppError(
          400,
          'INVALID_WEBHOOK_HEADERS',
          'GitHub delivery ID and event type are required',
        );
      }

      if (!supportedGitHubEvents.has(eventType)) {
        res.status(202).json({
          received: true,
          ignored: true,
          reason: 'Unsupported event type',
        });
        return;
      }

      if (!Buffer.isBuffer(req.body)) {
        throw new AppError(
          400,
          'INVALID_WEBHOOK_BODY',
          'Expected the original raw webhook body',
        );
      }

      let payload: unknown;

      try {
        payload = JSON.parse(req.body.toString('utf8'));
      } catch {
        throw new AppError(
          400,
          'INVALID_WEBHOOK_BODY',
          'Webhook body contains invalid JSON',
        );
      }

      if (
        typeof payload !== 'object' ||
        payload === null ||
        Array.isArray(payload)
      ) {
        throw new AppError(
          400,
          'INVALID_WEBHOOK_BODY',
          'Webhook payload must be a JSON object',
        );
      }

      const action =
        'action' in payload && typeof payload.action === 'string'
          ? payload.action
          : null;

      const result = await createMany({
        data: [
          {
            provider: 'GITHUB',
            deliveryId,
            eventType,
            action,
            payload: payload as Prisma.InputJsonValue,
            status: 'RECEIVED',
          },
        ],
        skipDuplicates: true,
      });

      if (result.count === 0) {
        res.status(202).json({
          received: true,
          duplicate: true,
        });
        return;
      }

      res.status(202).json({
        received: true,
        duplicate: false,
      });
    } catch (error) {
      next(error);
    }
  };
}

export const receiveGitHubWebhook = createReceiveGitHubWebhook(async (args) => {
  const result = await prisma.webhookDelivery.createMany(args);
  return { count: result.count };
});
