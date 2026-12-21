# Production Environment Variables

This document describes the environment variables required to run the OSS Contribution Workbench in production.

The production deployment uses the following services:

| Platform | Responsibility              |
| -------- | --------------------------- |
| Render   | Express backend hosting     |
| Vercel   | Next.js frontend hosting    |
| Neon     | Managed PostgreSQL database |
| Upstash  | Managed Redis storage       |
| Brevo    | SMTP email delivery         |

Production environment variables must be configured through the respective hosting provider dashboards. Do not commit production credentials or secret values to Git.

## 1. Environment Configuration Overview

The application separates configuration between the frontend and backend.

- Render stores backend runtime variables and production secrets.
- Vercel stores frontend build-time variables.
- Neon provides PostgreSQL connection strings.
- Upstash provides the Redis connection string.
- Brevo provides SMTP credentials for password-reset emails.

The backend validates its required production environment variables during startup.

The validation is implemented in:

```text
backend/src/config/environment.ts
```

When `NODE_ENV=production`, the backend requires all variables listed in the production validation configuration.

## 2. Required Backend Variables — Render

The following variables must be configured in the Render backend service.

| Variable                | Purpose                                                                              |
| ----------------------- | ------------------------------------------------------------------------------------ |
| `NODE_ENV`              | Set to `production` to enable production configuration and validation.               |
| `PORT`                  | Backend listening port. Render provides the port through its runtime environment.    |
| `DATABASE_URL`          | Pooled Neon PostgreSQL connection string used by the application.                    |
| `DATABASE_URL_UNPOOLED` | Direct Neon PostgreSQL connection string used for Prisma migration operations.       |
| `SESSION_SECRET`        | Secret used to sign application session cookies.                                     |
| `REDIS_URL`             | Upstash Redis TLS connection string used for shared Redis storage and rate limiting. |
| `FRONTEND_URL`          | Public frontend origin: `https://oss-contribution-workbench.vercel.app`.             |
| `OAUTH_ENCRYPTION_KEY`  | Base64-encoded 32-byte key used to encrypt stored OAuth tokens.                      |
| `PASSWORD_RESET_SECRET` | Secret used by the password-reset functionality.                                     |
| `SMTP_HOST`             | Brevo SMTP server hostname.                                                          |
| `SMTP_PORT`             | Brevo SMTP port. The deployed configuration uses port `2525`.                        |
| `SMTP_USER`             | Brevo SMTP username.                                                                 |
| `SMTP_PASSWORD`         | Brevo SMTP password/key.                                                             |
| `SMTP_FROM`             | Sender address used for application emails.                                          |

### Database connection strings

The application uses two Neon connection strings.

**DATABASE_URL**

Use the Neon pooled connection string for normal application database access.

**DATABASE_URL_UNPOOLED**

Use the Neon direct/unpooled connection string for Prisma migration operations.

The Prisma configuration is located at:

```text
backend/prisma7.config.ts
```

It selects `DATABASE_URL_UNPOOLED` when available and otherwise falls back to `DATABASE_URL`.

Keep both variables configured in Render so application connections and migration operations use their intended connection types.

Never publish either connection string because they contain database credentials.

### Redis configuration

The production backend uses Upstash Redis through a TLS connection.

The connection string uses the `rediss://` protocol.

Redis is required in production. The backend establishes its Redis connection during startup, and production startup must not proceed without the required Redis configuration.

The shared Redis store is used by the application's rate-limiting implementation.

### Webhook secrets

Webhook secrets are configured separately from the globally required production variables.

| Variable                | Purpose                                                   |
| ----------------------- | --------------------------------------------------------- |
| `GITHUB_WEBHOOK_SECRET` | Secret used to verify incoming GitHub webhook signatures. |
| `GITLAB_WEBHOOK_SECRET` | Token used to authenticate incoming GitLab webhooks.      |

Configure the relevant secret when enabling its corresponding webhook integration. The backend must verify incoming webhook requests before processing them.

## 3. Optional OAuth Provider Variables — Render

OAuth integrations are optional, but each provider must have its complete configuration.

If an integration is enabled, configure all variables belonging to that provider.

### GitHub OAuth

| Variable               | Purpose                                 |
| ---------------------- | --------------------------------------- |
| `GITHUB_CLIENT_ID`     | GitHub OAuth application client ID.     |
| `GITHUB_CLIENT_SECRET` | GitHub OAuth application client secret. |
| `GITHUB_REDIRECT_URI`  | Registered GitHub OAuth callback URL.   |

### GitLab OAuth

| Variable               | Purpose                                 |
| ---------------------- | --------------------------------------- |
| `GITLAB_CLIENT_ID`     | GitLab OAuth application client ID.     |
| `GITLAB_CLIENT_SECRET` | GitLab OAuth application client secret. |
| `GITLAB_REDIRECT_URI`  | Registered GitLab OAuth callback URL.   |

### Google Sign-In

| Variable           | Purpose                                                                |
| ------------------ | ---------------------------------------------------------------------- |
| `GOOGLE_CLIENT_ID` | Google OAuth client ID used by the backend authentication integration. |

Configure the redirect URI values to match the callback URLs registered with the respective OAuth providers and the application's deployed authentication routing.

Do not configure only part of a provider's OAuth credentials. The backend validates that each enabled provider has its complete required configuration.

## 4. Frontend Variables — Vercel

The following variables are used by the Next.js frontend.

| Variable                       | Purpose                                                                     |
| ------------------------------ | --------------------------------------------------------------------------- |
| `BACKEND_URL`                  | Server-side backend URL used by Next.js to communicate with the Render API. |
| `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | Google client ID exposed to the frontend for Google Sign-In.                |

Configure:

```text
BACKEND_URL=https://oss-contribution-workbench.onrender.com
```

`NEXT_PUBLIC_GOOGLE_CLIENT_ID` should contain the same Google OAuth client ID configured for the backend.

### Important: Public and private variables

The `NEXT_PUBLIC_` prefix makes a variable available to browser-side frontend code.

Only use it for values that are safe to expose publicly.

Google OAuth client IDs are public identifiers, not client secrets.

Never expose any of the following through frontend environment variables:

- Session secrets.
- OAuth client secrets.
- Database connection strings.
- Redis credentials.
- SMTP passwords.
- Webhook secrets.
- Password-reset secrets.
- OAuth encryption keys.

`BACKEND_URL` is a server-side configuration variable and should not use the `NEXT_PUBLIC_` prefix.

## 5. Local Development Variables

The repository provides a backend environment template:

```text
backend/.env.example
```

Create the local environment file with:

```powershell
Copy-Item backend/.env.example backend/.env
```

Update the values required by your local development environment.

The local Docker Compose configuration supplies the backend container with its internal PostgreSQL, Redis, and frontend addresses.

The local Compose configuration also supports these root-level variables:

| Variable                       | Purpose                                                     |
| ------------------------------ | ----------------------------------------------------------- |
| `POSTGRES_PASSWORD`            | Local PostgreSQL password.                                  |
| `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | Google client ID supplied during the frontend Docker build. |

These local Docker settings are separate from the production hosting configuration.

## 6. Production Environment Validation

The backend checks required environment variables when running in production.

The validation includes:

- Required variables must be present and non-empty.
- `DATABASE_URL` must be a valid PostgreSQL connection URL.
- `REDIS_URL` must use `redis://` or `rediss://`.
- `FRONTEND_URL` must be a valid HTTPS origin without credentials, paths, query parameters, or fragments.
- `SMTP_PORT` must be a valid integer between 1 and 65535.
- `OAUTH_ENCRYPTION_KEY` must decode to exactly 32 bytes and be valid Base64.
- Enabled GitHub and GitLab OAuth integrations must have all required credentials and callback URLs configured.

The production environment validation is implemented in:

```text
backend/src/config/environment.ts
```

## 7. Secret Management and Security

Follow these practices when managing production configuration:

1. Store production secrets only in the relevant hosting provider's environment-variable settings.
2. Never commit `.env` files containing actual credentials.
3. Never put backend secrets in frontend variables.
4. Do not expose database or Redis connection strings in browser code.
5. Keep OAuth client secrets private.
6. Use strong, independently generated values for session, password-reset, and encryption secrets.
7. Protect GitHub and GitLab webhook secrets.
8. Rotate credentials if they are accidentally exposed.
9. Ensure the production frontend and backend use HTTPS.

The `.env.example` file should contain variable names and safe local defaults only, never real production credentials.

## 8. Deployment Reference

| Component      | Hosting service | Configuration location        |
| -------------- | --------------- | ----------------------------- |
| Frontend       | Vercel          | Project environment variables |
| Backend        | Render          | Service environment variables |
| PostgreSQL     | Neon            | Database connection settings  |
| Redis          | Upstash         | Redis connection settings     |
| Email delivery | Brevo           | SMTP account settings         |

Production application URLs:

- Frontend: https://oss-contribution-workbench.vercel.app
- Backend: https://oss-contribution-workbench.onrender.com

Refer to the other documents in this directory for Docker setup, database migrations, deployment and rollback procedures, and hosting limitations.
