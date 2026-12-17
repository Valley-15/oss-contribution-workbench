import assert from 'node:assert/strict';
import { test } from 'node:test';

import { validateEnvironment } from '../environment.js';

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

const validProductionEnvironment: Record<string, string> = {
  NODE_ENV: 'production',
  DATABASE_URL: 'postgresql://user:password@localhost:5432/workbench',
  SESSION_SECRET: 'test-session-secret',
  REDIS_URL: 'redis://localhost:6379',
  FRONTEND_URL: 'https://workbench.example.com',
  OAUTH_ENCRYPTION_KEY: Buffer.alloc(32).toString('base64'),
  PASSWORD_RESET_SECRET: 'test-password-reset-secret',
  SMTP_HOST: 'smtp.example.com',
  SMTP_PORT: '587',
  SMTP_USER: 'test-user',
  SMTP_PASSWORD: 'test-password',
  SMTP_FROM: 'noreply@example.com',
  GITHUB_WEBHOOK_SECRET: 'test-github-webhook-secret',
  GITLAB_WEBHOOK_SECRET: 'test-gitlab-webhook-secret',
};

test('skips production validation outside production', () => {
  withEnvironment(
    {
      NODE_ENV: 'development',
      DATABASE_URL: undefined,
      SESSION_SECRET: undefined,
    },
    () => {
      assert.doesNotThrow(() => validateEnvironment());
    },
  );
});

test('accepts a valid production environment without optional OAuth providers', () => {
  withEnvironment(validProductionEnvironment, () => {
    assert.doesNotThrow(() => validateEnvironment());
  });
});

test('reports all missing required production variables', () => {
  withEnvironment(
    {
      NODE_ENV: 'production',
    },
    () => {
      assert.throws(
        () => validateEnvironment(),
        (error: unknown) => {
          assert.ok(error instanceof Error);
          assert.match(error.message, /DATABASE_URL is required/);
          assert.match(error.message, /SESSION_SECRET is required/);
          assert.match(error.message, /REDIS_URL is required/);
          assert.match(error.message, /FRONTEND_URL is required/);
          assert.match(error.message, /SMTP_HOST is required/);
          assert.match(error.message, /GITHUB_WEBHOOK_SECRET is required/);
          assert.match(error.message, /GITLAB_WEBHOOK_SECRET is required/);
          return true;
        },
      );
    },
  );
});

test('rejects non-PostgreSQL database URLs', () => {
  withEnvironment(
    {
      ...validProductionEnvironment,
      DATABASE_URL: 'mysql://user:password@localhost:3306/workbench',
    },
    () => {
      assert.throws(
        () => validateEnvironment(),
        /DATABASE_URL must use PostgreSQL/,
      );
    },
  );
});

test('rejects invalid Redis URLs', () => {
  withEnvironment(
    {
      ...validProductionEnvironment,
      REDIS_URL: 'http://localhost:6379',
    },
    () => {
      assert.throws(
        () => validateEnvironment(),
        /REDIS_URL must use redis:\/\/ or rediss:\/\//,
      );
    },
  );
});

test('rejects HTTP frontend URLs in production', () => {
  withEnvironment(
    {
      ...validProductionEnvironment,
      FRONTEND_URL: 'http://workbench.example.com',
    },
    () => {
      assert.throws(
        () => validateEnvironment(),
        /FRONTEND_URL must be a valid HTTPS origin/,
      );
    },
  );
});

test('rejects frontend URLs containing paths', () => {
  withEnvironment(
    {
      ...validProductionEnvironment,
      FRONTEND_URL: 'https://workbench.example.com/dashboard',
    },
    () => {
      assert.throws(
        () => validateEnvironment(),
        /FRONTEND_URL must be a valid HTTPS origin/,
      );
    },
  );
});

test('rejects invalid SMTP ports', () => {
  withEnvironment(
    {
      ...validProductionEnvironment,
      SMTP_PORT: '70000',
    },
    () => {
      assert.throws(
        () => validateEnvironment(),
        /SMTP_PORT must be an integer between 1 and 65535/,
      );
    },
  );
});

test('rejects invalid OAuth encryption keys', () => {
  withEnvironment(
    {
      ...validProductionEnvironment,
      OAUTH_ENCRYPTION_KEY: 'invalid-key',
    },
    () => {
      assert.throws(
        () => validateEnvironment(),
        /OAUTH_ENCRYPTION_KEY must be a valid Base64-encoded 32-byte key/,
      );
    },
  );
});

test('rejects incomplete GitHub OAuth configuration', () => {
  withEnvironment(
    {
      ...validProductionEnvironment,
      GITHUB_CLIENT_ID: 'test-client-id',
    },
    () => {
      assert.throws(
        () => validateEnvironment(),
        /GitHub OAuth configuration is incomplete/,
      );
    },
  );
});

test('rejects incomplete GitLab OAuth configuration', () => {
  withEnvironment(
    {
      ...validProductionEnvironment,
      GITLAB_CLIENT_ID: 'test-client-id',
      GITLAB_CLIENT_SECRET: 'test-client-secret',
    },
    () => {
      assert.throws(
        () => validateEnvironment(),
        /GitLab OAuth configuration is incomplete/,
      );
    },
  );
});

test('accepts complete optional OAuth provider configurations', () => {
  withEnvironment(
    {
      ...validProductionEnvironment,
      GITHUB_CLIENT_ID: 'github-client-id',
      GITHUB_CLIENT_SECRET: 'github-client-secret',
      GITHUB_REDIRECT_URI: 'https://api.example.com/auth/github/callback',
      GITLAB_CLIENT_ID: 'gitlab-client-id',
      GITLAB_CLIENT_SECRET: 'gitlab-client-secret',
      GITLAB_REDIRECT_URI: 'https://api.example.com/auth/gitlab/callback',
      GOOGLE_CLIENT_ID: 'google-client-id',
    },
    () => {
      assert.doesNotThrow(() => validateEnvironment());
    },
  );
});
