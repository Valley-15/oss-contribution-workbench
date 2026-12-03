import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { test } from 'node:test';
import type { Request, Response } from 'express';

import { AppError } from '../../lib/app-error.js';
import { verifyGitHubWebhookSignature } from '../github-webhook-signature.js';

const TEST_SECRET = 'test-github-webhook-secret';
const TEST_BODY = Buffer.from(
  JSON.stringify({ action: 'opened', repository: { id: 123 } }),
);

function createSignature(body: Buffer, secret = TEST_SECRET): string {
  return `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;
}

function runMiddleware(signature: string | undefined, body: unknown): unknown {
  const headers: Record<string, string> = {};

  if (signature !== undefined) {
    headers['x-hub-signature-256'] = signature;
  }

  const req = {
    get: (name: string) => headers[name.toLowerCase()] ?? undefined,
    body,
  } as unknown as Request;

  let receivedError: unknown;

  verifyGitHubWebhookSignature(req, {} as Response, (error?: unknown) => {
    receivedError = error;
  });

  return receivedError;
}

test('accepts a valid GitHub webhook signature', (t) => {
  const previousSecret = process.env.GITHUB_WEBHOOK_SECRET;
  t.after(() => {
    if (previousSecret === undefined) {
      delete process.env.GITHUB_WEBHOOK_SECRET;
    } else {
      process.env.GITHUB_WEBHOOK_SECRET = previousSecret;
    }
  });

  process.env.GITHUB_WEBHOOK_SECRET = TEST_SECRET;

  const error = runMiddleware(createSignature(TEST_BODY), TEST_BODY);

  assert.equal(error, undefined);
});

test('rejects an invalid GitHub webhook signature', (t) => {
  const previousSecret = process.env.GITHUB_WEBHOOK_SECRET;
  t.after(() => {
    if (previousSecret === undefined) {
      delete process.env.GITHUB_WEBHOOK_SECRET;
    } else {
      process.env.GITHUB_WEBHOOK_SECRET = previousSecret;
    }
  });

  process.env.GITHUB_WEBHOOK_SECRET = TEST_SECRET;

  const invalidSignature = `sha256=${'a'.repeat(64)}`;
  const error = runMiddleware(invalidSignature, TEST_BODY);

  assert.ok(error instanceof AppError);
  assert.equal(error.statusCode, 401);
  assert.equal(error.code, 'INVALID_WEBHOOK_SIGNATURE');
});

test('rejects a missing GitHub webhook signature', (t) => {
  const previousSecret = process.env.GITHUB_WEBHOOK_SECRET;
  t.after(() => {
    if (previousSecret === undefined) {
      delete process.env.GITHUB_WEBHOOK_SECRET;
    } else {
      process.env.GITHUB_WEBHOOK_SECRET = previousSecret;
    }
  });

  process.env.GITHUB_WEBHOOK_SECRET = TEST_SECRET;

  const error = runMiddleware(undefined, TEST_BODY);

  assert.ok(error instanceof AppError);
  assert.equal(error.statusCode, 401);
  assert.equal(error.code, 'INVALID_WEBHOOK_SIGNATURE');
});

test('rejects a malformed GitHub webhook signature', (t) => {
  const previousSecret = process.env.GITHUB_WEBHOOK_SECRET;
  t.after(() => {
    if (previousSecret === undefined) {
      delete process.env.GITHUB_WEBHOOK_SECRET;
    } else {
      process.env.GITHUB_WEBHOOK_SECRET = previousSecret;
    }
  });

  process.env.GITHUB_WEBHOOK_SECRET = TEST_SECRET;

  const error = runMiddleware('invalid-signature', TEST_BODY);

  assert.ok(error instanceof AppError);
  assert.equal(error.statusCode, 401);
  assert.equal(error.code, 'INVALID_WEBHOOK_SIGNATURE');
});

test('rejects requests without the original raw body', (t) => {
  const previousSecret = process.env.GITHUB_WEBHOOK_SECRET;
  t.after(() => {
    if (previousSecret === undefined) {
      delete process.env.GITHUB_WEBHOOK_SECRET;
    } else {
      process.env.GITHUB_WEBHOOK_SECRET = previousSecret;
    }
  });

  process.env.GITHUB_WEBHOOK_SECRET = TEST_SECRET;

  const error = runMiddleware(`sha256=${'a'.repeat(64)}`, { action: 'opened' });

  assert.ok(error instanceof AppError);
  assert.equal(error.statusCode, 400);
  assert.equal(error.code, 'INVALID_WEBHOOK_BODY');
});

test('rejects requests when the GitHub webhook secret is not configured', (t) => {
  const previousSecret = process.env.GITHUB_WEBHOOK_SECRET;
  t.after(() => {
    if (previousSecret === undefined) {
      delete process.env.GITHUB_WEBHOOK_SECRET;
    } else {
      process.env.GITHUB_WEBHOOK_SECRET = previousSecret;
    }
  });

  delete process.env.GITHUB_WEBHOOK_SECRET;

  const error = runMiddleware(createSignature(TEST_BODY), TEST_BODY);

  assert.ok(error instanceof AppError);
  assert.equal(error.statusCode, 500);
  assert.equal(error.code, 'WEBHOOK_CONFIGURATION_ERROR');
});
