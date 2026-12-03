import { createHash } from 'node:crypto';
import type { RequestHandler } from 'express';
import { Prisma } from '../generated/prisma/client.js';
import { prisma } from '../lib/prisma.js';
import { AppError } from '../lib/app-error.js';

const supportedGitLabEvents = new Set([
  'Push Hook',
  'Tag Push Hook',
  'Issue Hook',
  'Merge Request Hook',
  'Note Hook',
]);

type CreateWebhookDelivery = (args: {
  data: Array<{
    provider: 'GITLAB';
    deliveryId: string;
    eventType: string;
    action: string | null;
    payload: Prisma.InputJsonValue;
    status: 'RECEIVED';
  }>;
  skipDuplicates: boolean;
}) => Promise<{ count: number }>;

function getDeliveryId(
  req: Parameters<RequestHandler>[0],
  eventType: string,
): string {
  const suppliedId =
    req.get('webhook-id') ??
    req.get('idempotency-key') ??
    req.get('x-gitlab-event-uuid');

  if (suppliedId?.trim()) {
    return suppliedId.trim();
  }

  return createHash('sha256')
    .update(eventType)
    .update(':')
    .update(req.body as Buffer)
    .digest('hex');
}

export function createReceiveGitLabWebhook(
  createMany: CreateWebhookDelivery,
): RequestHandler {
  return async (req, res, next) => {
    try {
      const eventType = req.get('x-gitlab-event');

      if (!eventType) {
        throw new AppError(
          400,
          'INVALID_WEBHOOK_HEADERS',
          'GitLab event type is required',
        );
      }

      if (!supportedGitLabEvents.has(eventType)) {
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

      const attributes =
        'object_attributes' in payload &&
        typeof payload.object_attributes === 'object' &&
        payload.object_attributes !== null
          ? payload.object_attributes
          : null;

      const action =
        attributes &&
        'action' in attributes &&
        typeof attributes.action === 'string'
          ? attributes.action
          : null;

      const result = await createMany({
        data: [
          {
            provider: 'GITLAB',
            deliveryId: getDeliveryId(req, eventType),
            eventType,
            action,
            payload: payload as Prisma.InputJsonValue,
            status: 'RECEIVED',
          },
        ],
        skipDuplicates: true,
      });

      res.status(202).json({
        received: true,
        duplicate: result.count === 0,
      });
    } catch (error) {
      next(error);
    }
  };
}

export const receiveGitLabWebhook = createReceiveGitLabWebhook(async (args) => {
  const result = await prisma.webhookDelivery.createMany(args);
  return { count: result.count };
});
