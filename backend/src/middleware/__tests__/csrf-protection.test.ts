import assert from 'node:assert/strict';
import type { NextFunction, Request, Response } from 'express';
import { test } from 'node:test';

import { csrfProtection } from '../csrf-protection.js';

function withFrontendOrigin(callback: () => void): void {
  const originalNodeEnv = process.env.NODE_ENV;
  const originalFrontendUrl = process.env.FRONTEND_URL;

  process.env.NODE_ENV = 'test';
  process.env.FRONTEND_URL = 'http://localhost:3000';

  try {
    callback();
  } finally {
    if (originalNodeEnv === undefined) {
      delete process.env.NODE_ENV;
    } else {
      process.env.NODE_ENV = originalNodeEnv;
    }

    if (originalFrontendUrl === undefined) {
      delete process.env.FRONTEND_URL;
    } else {
      process.env.FRONTEND_URL = originalFrontendUrl;
    }
  }
}

function createMocks(method: string, origin?: string) {
  let nextCalled = false;
  let responseStatus: number | undefined;
  let responseBody: unknown;

  const req = {
    method,
    get: (header: string) =>
      header.toLowerCase() === 'origin' ? origin : undefined,
  } as unknown as Request;

  const res = {
    status(code: number) {
      responseStatus = code;
      return this;
    },
    json(body: unknown) {
      responseBody = body;
      return this;
    },
  } as unknown as Response;

  const next: NextFunction = () => {
    nextCalled = true;
  };

  return {
    req,
    res,
    next,
    get nextCalled() {
      return nextCalled;
    },
    get responseStatus() {
      return responseStatus;
    },
    get responseBody() {
      return responseBody;
    },
  };
}

test('allows POST requests from the configured frontend origin', () => {
  withFrontendOrigin(() => {
    const mocks = createMocks('POST', 'http://localhost:3000');

    csrfProtection(mocks.req, mocks.res, mocks.next);

    assert.equal(mocks.nextCalled, true);
    assert.equal(mocks.responseStatus, undefined);
  });
});

test('rejects POST requests from an untrusted origin', () => {
  withFrontendOrigin(() => {
    const mocks = createMocks('POST', 'https://untrusted.example.com');

    csrfProtection(mocks.req, mocks.res, mocks.next);

    assert.equal(mocks.nextCalled, false);
    assert.equal(mocks.responseStatus, 403);
    assert.deepEqual(mocks.responseBody, {
      error: {
        code: 'CSRF_VALIDATION_FAILED',
        message: 'Request origin is not allowed',
      },
    });
  });
});

test('rejects state-changing requests without an origin', () => {
  withFrontendOrigin(() => {
    const mocks = createMocks('POST');

    csrfProtection(mocks.req, mocks.res, mocks.next);

    assert.equal(mocks.nextCalled, false);
    assert.equal(mocks.responseStatus, 403);
  });
});

test('allows GET requests without an origin header', () => {
  withFrontendOrigin(() => {
    const mocks = createMocks('GET');

    csrfProtection(mocks.req, mocks.res, mocks.next);

    assert.equal(mocks.nextCalled, true);
    assert.equal(mocks.responseStatus, undefined);
  });
});

test('allows PUT requests from the configured frontend origin', () => {
  withFrontendOrigin(() => {
    const mocks = createMocks('PUT', 'http://localhost:3000');

    csrfProtection(mocks.req, mocks.res, mocks.next);

    assert.equal(mocks.nextCalled, true);
  });
});

test('allows DELETE requests from the configured frontend origin', () => {
  withFrontendOrigin(() => {
    const mocks = createMocks('DELETE', 'http://localhost:3000');

    csrfProtection(mocks.req, mocks.res, mocks.next);

    assert.equal(mocks.nextCalled, true);
  });
});
