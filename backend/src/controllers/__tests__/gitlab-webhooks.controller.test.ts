import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import type { Request, Response } from 'express';

import { AppError } from '../../lib/app-error.js';
import { createReceiveGitLabWebhook } from '../gitlab-webhooks.controller.js';

function createRequest(
  headers: Record<string, string> = {},
  body: unknown = Buffer.from('{}'),
): Request {
  return {
    get: (name: string) => headers[name.toLowerCase()] ?? undefined,
    body,
  } as unknown as Request;
}

function createResponse() {
  let statusCode = 200;
  let responseBody: unknown;

  const res = {
    status(code: number) {
      statusCode = code;
      return this;
    },
    json(body: unknown) {
      responseBody = body;
      return this;
    },
  } as unknown as Response;

  return {
    res,
    get statusCode() {
      return statusCode;
    },
    get body() {
      return responseBody;
    },
  };
}

async function invokeController(
  headers: Record<string, string>,
  body: unknown = Buffer.from('{}'),
  createMany: Parameters<typeof createReceiveGitLabWebhook>[0] = async () => ({
    count: 1,
  }),
) {
  const req = createRequest(headers, body);
  const response = createResponse();
  let receivedError: unknown;

  const handler = createReceiveGitLabWebhook(createMany);

  await handler(req, response.res, (error?: unknown) => {
    receivedError = error;
  });

  return {
    statusCode: response.statusCode,
    body: response.body,
    error: receivedError,
  };
}

function validHeaders(
  eventType = 'Issue Hook',
  deliveryId = 'gitlab-delivery-001',
) {
  return {
    'x-gitlab-event': eventType,
    'webhook-id': deliveryId,
  };
}

test('rejects requests without an event type', async () => {
  const result = await invokeController({});

  assert.ok(result.error instanceof AppError);
  assert.equal(result.error.statusCode, 400);
  assert.equal(result.error.code, 'INVALID_WEBHOOK_HEADERS');
});

test('ignores unsupported GitLab event types', async () => {
  const result = await invokeController(validHeaders('Pipeline Hook'));

  assert.equal(result.statusCode, 202);
  assert.deepEqual(result.body, {
    received: true,
    ignored: true,
    reason: 'Unsupported event type',
  });
});

test('rejects requests without the original raw body', async () => {
  const result = await invokeController(validHeaders(), {
    object_attributes: { action: 'open' },
  });

  assert.ok(result.error instanceof AppError);
  assert.equal(result.error.statusCode, 400);
  assert.equal(result.error.code, 'INVALID_WEBHOOK_BODY');
});

test('rejects malformed JSON payloads', async () => {
  const result = await invokeController(
    validHeaders(),
    Buffer.from('{invalid-json'),
  );

  assert.ok(result.error instanceof AppError);
  assert.equal(result.error.statusCode, 400);
  assert.equal(result.error.code, 'INVALID_WEBHOOK_BODY');
});

test('rejects JSON payloads that are not objects', async () => {
  const result = await invokeController(validHeaders(), Buffer.from('[]'));

  assert.ok(result.error instanceof AppError);
  assert.equal(result.error.statusCode, 400);
  assert.equal(result.error.code, 'INVALID_WEBHOOK_BODY');
});

test('persists a valid GitLab webhook delivery', async () => {
  let capturedData: unknown;

  const payload = {
    object_attributes: {
      iid: 12,
      action: 'open',
    },
    project: {
      id: 456,
    },
  };

  const result = await invokeController(
    validHeaders('Issue Hook', 'gitlab-delivery-002'),
    Buffer.from(JSON.stringify(payload)),
    async (args) => {
      capturedData = args.data;
      return { count: 1 };
    },
  );

  assert.equal(result.statusCode, 202);
  assert.deepEqual(result.body, {
    received: true,
    duplicate: false,
  });

  assert.deepEqual(capturedData, [
    {
      provider: 'GITLAB',
      deliveryId: 'gitlab-delivery-002',
      eventType: 'Issue Hook',
      action: 'open',
      payload,
      status: 'RECEIVED',
    },
  ]);
});

test('returns duplicate true when a delivery already exists', async () => {
  const result = await invokeController(
    validHeaders(),
    Buffer.from('{}'),
    async () => ({ count: 0 }),
  );

  assert.equal(result.statusCode, 202);
  assert.deepEqual(result.body, {
    received: true,
    duplicate: true,
  });
});

test('uses Idempotency-Key when webhook-id is unavailable', async () => {
  let capturedData: unknown;

  const result = await invokeController(
    {
      'x-gitlab-event': 'Push Hook',
      'idempotency-key': 'gitlab-idempotency-001',
    },
    Buffer.from(JSON.stringify({ project: { id: 456 } })),
    async (args) => {
      capturedData = args.data;
      return { count: 1 };
    },
  );

  assert.equal(result.statusCode, 202);

  assert.deepEqual(capturedData, [
    {
      provider: 'GITLAB',
      deliveryId: 'gitlab-idempotency-001',
      eventType: 'Push Hook',
      action: null,
      payload: { project: { id: 456 } },
      status: 'RECEIVED',
    },
  ]);
});

test('generates a deterministic delivery ID when delivery headers are unavailable', async () => {
  const rawBody = Buffer.from(JSON.stringify({ project: { id: 456 } }));

  const expectedId = createHash('sha256')
    .update('Push Hook')
    .update(':')
    .update(rawBody)
    .digest('hex');

  let capturedData: unknown;

  const result = await invokeController(
    { 'x-gitlab-event': 'Push Hook' },
    rawBody,
    async (args) => {
      capturedData = args.data;
      return { count: 1 };
    },
  );

  assert.equal(result.statusCode, 202);

  assert.deepEqual(capturedData, [
    {
      provider: 'GITLAB',
      deliveryId: expectedId,
      eventType: 'Push Hook',
      action: null,
      payload: { project: { id: 456 } },
      status: 'RECEIVED',
    },
  ]);
});
