import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Request, Response } from 'express';

import { AppError } from '../../lib/app-error.js';
import { verifyGitLabWebhookToken } from '../gitlab-webhook-token.js';

const TEST_SECRET = 'test-gitlab-webhook-secret';

function runMiddleware(token: string | undefined): unknown {
  const headers: Record<string, string> = {};

  if (token !== undefined) {
    headers['x-gitlab-token'] = token;
  }

  const req = {
    get: (name: string) => headers[name.toLowerCase()] ?? undefined,
  } as unknown as Request;

  let receivedError: unknown;

  verifyGitLabWebhookToken(req, {} as Response, (error?: unknown) => {
    receivedError = error;
  });

  return receivedError;
}

function restoreSecret(t: { after: (fn: () => void) => void }) {
  const previousSecret = process.env.GITLAB_WEBHOOK_SECRET;

  t.after(() => {
    if (previousSecret === undefined) {
      delete process.env.GITLAB_WEBHOOK_SECRET;
    } else {
      process.env.GITLAB_WEBHOOK_SECRET = previousSecret;
    }
  });
}

test('accepts a valid GitLab webhook token', (t) => {
  restoreSecret(t);
  process.env.GITLAB_WEBHOOK_SECRET = TEST_SECRET;

  assert.equal(runMiddleware(TEST_SECRET), undefined);
});

test('rejects an invalid GitLab webhook token', (t) => {
  restoreSecret(t);
  process.env.GITLAB_WEBHOOK_SECRET = TEST_SECRET;

  const error = runMiddleware('incorrect-token');

  assert.ok(error instanceof AppError);
  assert.equal(error.statusCode, 401);
  assert.equal(error.code, 'INVALID_WEBHOOK_TOKEN');
});

test('rejects a missing GitLab webhook token', (t) => {
  restoreSecret(t);
  process.env.GITLAB_WEBHOOK_SECRET = TEST_SECRET;

  const error = runMiddleware(undefined);

  assert.ok(error instanceof AppError);
  assert.equal(error.statusCode, 401);
  assert.equal(error.code, 'INVALID_WEBHOOK_TOKEN');
});

test('rejects requests when the GitLab webhook secret is not configured', (t) => {
  restoreSecret(t);
  delete process.env.GITLAB_WEBHOOK_SECRET;

  const error = runMiddleware(TEST_SECRET);

  assert.ok(error instanceof AppError);
  assert.equal(error.statusCode, 500);
  assert.equal(error.code, 'WEBHOOK_CONFIGURATION_ERROR');
});
