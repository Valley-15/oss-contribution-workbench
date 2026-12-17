const REQUIRED_PRODUCTION_VARIABLES = [
  'DATABASE_URL',
  'SESSION_SECRET',
  'REDIS_URL',
  'FRONTEND_URL',
  'OAUTH_ENCRYPTION_KEY',
  'PASSWORD_RESET_SECRET',
  'SMTP_HOST',
  'SMTP_PORT',
  'SMTP_USER',
  'SMTP_PASSWORD',
  'SMTP_FROM',
  'GITHUB_WEBHOOK_SECRET',
  'GITLAB_WEBHOOK_SECRET',
] as const;

const OPTIONAL_OAUTH_PROVIDERS = [
  {
    name: 'GitHub',
    variables: [
      'GITHUB_CLIENT_ID',
      'GITHUB_CLIENT_SECRET',
      'GITHUB_REDIRECT_URI',
    ],
  },
  {
    name: 'GitLab',
    variables: [
      'GITLAB_CLIENT_ID',
      'GITLAB_CLIENT_SECRET',
      'GITLAB_REDIRECT_URI',
    ],
  },
  {
    name: 'Google',
    variables: ['GOOGLE_CLIENT_ID'],
  },
] as const;

export function validateEnvironment(): void {
  if (process.env.NODE_ENV !== 'production') {
    return;
  }

  const errors: string[] = [];

  for (const variable of REQUIRED_PRODUCTION_VARIABLES) {
    if (!process.env[variable]?.trim()) {
      errors.push(`${variable} is required.`);
    }
  }

  const databaseUrl = process.env.DATABASE_URL;

  if (databaseUrl) {
    try {
      const parsed = new URL(databaseUrl);

      if (
        parsed.protocol !== 'postgres:' &&
        parsed.protocol !== 'postgresql:'
      ) {
        errors.push('DATABASE_URL must use PostgreSQL.');
      }
    } catch {
      errors.push('DATABASE_URL must be a valid URL.');
    }
  }

  const redisUrl = process.env.REDIS_URL;

  if (redisUrl) {
    try {
      const parsed = new URL(redisUrl);

      if (parsed.protocol !== 'redis:' && parsed.protocol !== 'rediss:') {
        errors.push('REDIS_URL must use redis:// or rediss://.');
      }
    } catch {
      errors.push('REDIS_URL must be a valid URL.');
    }
  }

  const frontendUrl = process.env.FRONTEND_URL;

  if (frontendUrl) {
    try {
      const parsed = new URL(frontendUrl);

      if (
        parsed.protocol !== 'https:' ||
        parsed.username ||
        parsed.password ||
        parsed.pathname !== '/' ||
        parsed.search ||
        parsed.hash
      ) {
        errors.push(
          'FRONTEND_URL must be a valid HTTPS origin without credentials, paths, query parameters, or fragments.',
        );
      }
    } catch {
      errors.push('FRONTEND_URL must be a valid absolute URL.');
    }
  }

  const smtpPort = Number(process.env.SMTP_PORT);

  if (
    process.env.SMTP_PORT &&
    (!Number.isInteger(smtpPort) || smtpPort < 1 || smtpPort > 65535)
  ) {
    errors.push('SMTP_PORT must be an integer between 1 and 65535.');
  }

  const encryptionKey = process.env.OAUTH_ENCRYPTION_KEY;

  if (encryptionKey) {
    const decodedKey = Buffer.from(encryptionKey, 'base64');

    if (
      decodedKey.length !== 32 ||
      decodedKey.toString('base64') !== encryptionKey
    ) {
      errors.push(
        'OAUTH_ENCRYPTION_KEY must be a valid Base64-encoded 32-byte key.',
      );
    }
  }

  for (const provider of OPTIONAL_OAUTH_PROVIDERS) {
    const configuredVariables = provider.variables.filter((variable) =>
      Boolean(process.env[variable]?.trim()),
    );

    if (
      configuredVariables.length > 0 &&
      configuredVariables.length !== provider.variables.length
    ) {
      errors.push(
        `${provider.name} OAuth configuration is incomplete. Configure all required variables or leave the integration disabled.`,
      );
    }
  }

  if (errors.length > 0) {
    throw new Error(
      `Production environment validation failed:\n- ${errors.join('\n- ')}`,
    );
  }
}
