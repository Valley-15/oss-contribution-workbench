import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Request, Response } from 'express';

import { createReceiveGitHubWebhook } from '../webhooks.controller.js';
import { AppError } from '../../lib/app-error.js';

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
  createMany: Parameters<typeof createReceiveGitHubWebhook>[0] = async () => ({
    count: 1,
  }),
) {
  const req = createRequest(headers, body);
  const response = createResponse();
  let receivedError: unknown;

  const handler = createReceiveGitHubWebhook(createMany);

  await handler(req, response.res, (error?: unknown) => {
    receivedError = error;
  });

  return {
    statusCode: response.statusCode,
    body: response.body,
    error: receivedError,
  };
}

function validHeaders(eventType = 'issues', deliveryId = 'test-delivery-001') {
  return {
    'x-github-delivery': deliveryId,
    'x-github-event': eventType,
  };
}

test('rejects requests without a delivery ID', async () => {
  const result = await invokeController({
    'x-github-event': 'issues',
  });

  assert.ok(result.error instanceof AppError);
  assert.equal(result.error.statusCode, 400);
  assert.equal(result.error.code, 'INVALID_WEBHOOK_HEADERS');
});

test('rejects requests without an event type', async () => {
  const result = await invokeController({
    'x-github-delivery': 'test-delivery-002',
  });

  assert.ok(result.error instanceof AppError);
  assert.equal(result.error.statusCode, 400);
  assert.equal(result.error.code, 'INVALID_WEBHOOK_HEADERS');
});

test('ignores unsupported GitHub event types', async () => {
  const result = await invokeController(validHeaders('workflow_run'));

  assert.equal(result.statusCode, 202);
  assert.deepEqual(result.body, {
    received: true,
    ignored: true,
    reason: 'Unsupported event type',
  });
});

test('rejects requests without the original raw body', async () => {
  const result = await invokeController(validHeaders(), { action: 'opened' });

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

test('persists a valid GitHub webhook delivery', async () => {
  let capturedData: unknown;

  const result = await invokeController(
    validHeaders('issues', 'test-delivery-003'),
    Buffer.from(
      JSON.stringify({
        action: 'opened',
        issue: { id: 123 },
        repository: { id: 456 },
      }),
    ),
    async (args) => {
      capturedData = args.data;
      return { count: 1 };
    },
  );

  const payload = {
    action: 'opened',
    issue: { id: 123 },
    repository: { id: 456 },
  };

  assert.equal(result.statusCode, 202);
  assert.deepEqual(result.body, {
    received: true,
    duplicate: false,
  });

  assert.deepEqual(capturedData, [
    {
      provider: 'GITHUB',
      deliveryId: 'test-delivery-003',
      eventType: 'issues',
      action: 'opened',
      payload,
      status: 'RECEIVED',
    },
  ]);
});

test('returns duplicate true when a delivery already exists', async () => {
  const result = await invokeController(
    validHeaders('issues', 'test-delivery-004'),
    Buffer.from(JSON.stringify({ action: 'opened' })),
    async () => ({ count: 0 }),
  );

  assert.equal(result.statusCode, 202);
  assert.deepEqual(result.body, {
    received: true,
    duplicate: true,
  });
});

test('stores a null action when the event has no action property', async () => {
  let capturedData: unknown;

  const payload = {
    repository: { id: 456 },
    ref: 'refs/heads/main',
  };

  const result = await invokeController(
    validHeaders('push', 'test-delivery-005'),
    Buffer.from(JSON.stringify(payload)),
    async (args) => {
      capturedData = args.data;
      return { count: 1 };
    },
  );

  assert.equal(result.statusCode, 202);

  assert.deepEqual(capturedData, [
    {
      provider: 'GITHUB',
      deliveryId: 'test-delivery-005',
      eventType: 'push',
      action: null,
      payload,
      status: 'RECEIVED',
    },
  ]);
});
