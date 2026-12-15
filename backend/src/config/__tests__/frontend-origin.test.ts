import assert from 'node:assert/strict';
import { test } from 'node:test';

import { getFrontendOrigin, getFrontendUrl } from '../frontend-origin.js';

function withEnvironment(
  variables: Record<string, string | undefined>,
  callback: () => void,
): void {
  const originalValues = new Map<string, string | undefined>();

  for (const [key, value] of Object.entries(variables)) {
    originalValues.set(key, process.env[key]);

    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }

  try {
    callback();
  } finally {
    for (const [key, value] of originalValues) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  }
}

test('uses localhost as the development frontend origin by default', () => {
  withEnvironment(
    {
      NODE_ENV: 'development',
      FRONTEND_URL: undefined,
    },
    () => {
      assert.equal(getFrontendOrigin(), 'http://localhost:3000');
      assert.equal(getFrontendUrl(), 'http://localhost:3000');
    },
  );
});

test('uses a configured frontend origin in development', () => {
  withEnvironment(
    {
      NODE_ENV: 'development',
      FRONTEND_URL: 'http://localhost:4000',
    },
    () => {
      assert.equal(getFrontendOrigin(), 'http://localhost:4000');
    },
  );
});

test('requires FRONTEND_URL in production', () => {
  withEnvironment(
    {
      NODE_ENV: 'production',
      FRONTEND_URL: undefined,
    },
    () => {
      assert.throws(
        () => getFrontendOrigin(),
        /FRONTEND_URL must be configured in production/,
      );
    },
  );
});

test('rejects HTTP frontend URLs in production', () => {
  withEnvironment(
    {
      NODE_ENV: 'production',
      FRONTEND_URL: 'http://example.com',
    },
    () => {
      assert.throws(
        () => getFrontendOrigin(),
        /FRONTEND_URL must use HTTPS in production/,
      );
    },
  );
});

test('accepts HTTPS frontend URLs in production', () => {
  withEnvironment(
    {
      NODE_ENV: 'production',
      FRONTEND_URL: 'https://workbench.example.com',
    },
    () => {
      assert.equal(getFrontendOrigin(), 'https://workbench.example.com');
    },
  );
});

test('rejects malformed frontend URLs', () => {
  withEnvironment(
    {
      NODE_ENV: 'development',
      FRONTEND_URL: 'not-a-valid-url',
    },
    () => {
      assert.throws(
        () => getFrontendOrigin(),
        /FRONTEND_URL must be a valid absolute URL/,
      );
    },
  );
});

test('rejects frontend URLs containing paths', () => {
  withEnvironment(
    {
      NODE_ENV: 'development',
      FRONTEND_URL: 'http://localhost:3000/dashboard',
    },
    () => {
      assert.throws(
        () => getFrontendOrigin(),
        /without credentials, paths, query parameters, or fragments/,
      );
    },
  );
});

test('rejects frontend URLs containing credentials', () => {
  withEnvironment(
    {
      NODE_ENV: 'development',
      FRONTEND_URL: 'http://user:password@localhost:3000',
    },
    () => {
      assert.throws(
        () => getFrontendOrigin(),
        /without credentials, paths, query parameters, or fragments/,
      );
    },
  );
});

test('rejects frontend URLs containing query parameters', () => {
  withEnvironment(
    {
      NODE_ENV: 'development',
      FRONTEND_URL: 'http://localhost:3000?redirect=test',
    },
    () => {
      assert.throws(
        () => getFrontendOrigin(),
        /without credentials, paths, query parameters, or fragments/,
      );
    },
  );
});

test('rejects unsupported URL protocols', () => {
  withEnvironment(
    {
      NODE_ENV: 'development',
      FRONTEND_URL: 'ftp://example.com',
    },
    () => {
      assert.throws(
        () => getFrontendOrigin(),
        /FRONTEND_URL must use HTTP or HTTPS/,
      );
    },
  );
});
