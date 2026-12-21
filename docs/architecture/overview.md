# OSS Contribution Workbench — Architecture Overview

## 1. Introduction

OSS Contribution Workbench is a web application that helps users organize and track their open-source contributions across GitHub and GitLab.

The application follows a client-server architecture consisting of:

- A Next.js frontend.
- An Express.js backend API.
- PostgreSQL for persistent application data.
- Redis for shared rate-limit storage.
- External integrations with GitHub, GitLab, and Google.

The backend is responsible for authentication, authorization, application data management, provider integrations, webhook processing, and background synchronization.

This document describes the main application components, their responsibilities, and how they interact.

For a visual representation, see the [High-Level Architecture Diagram](diagram.md).

## 2. Frontend

**Technology:** Next.js, React, TypeScript.

**Location:** `frontend/`

The frontend provides the user interface and communicates with the backend API.

Its main responsibilities include:

- User registration and login.
- Google Sign-In.
- Account management.
- Repository management.
- Issue tracking.
- Pull request tracking.
- Contribution workflow management.
- Dashboard and contribution analytics.
- Displaying application data and API responses.

### Frontend structure

The main source directories are:

| Directory                  | Responsibility                         |
| -------------------------- | -------------------------------------- |
| `frontend/src/app/`        | Application pages and routes           |
| `frontend/src/components/` | Reusable UI components                 |
| `frontend/src/lib/`        | Shared utilities and API communication |
| `frontend/src/types/`      | TypeScript types                       |

The frontend communicates with the backend through API requests. Authentication uses server-managed sessions rather than storing session credentials in application-managed browser storage.

## 3. Backend API

**Technology:** Node.js, Express, TypeScript.

**Location:** `backend/`

The backend contains the application's business logic and manages communication with the database and external providers.

Its responsibilities include:

- Authentication and authorization.
- User and account management.
- Repository management.
- Issue management.
- Pull request management.
- Contribution and activity management.
- OAuth integrations.
- Password-reset processing.
- Webhook processing.
- Background synchronization.
- API validation and error handling.

### Backend structure

| Directory                  | Responsibility                                       |
| -------------------------- | ---------------------------------------------------- |
| `backend/src/config/`      | Application and environment configuration            |
| `backend/src/controllers/` | Request handling and application operations          |
| `backend/src/lib/`         | Shared infrastructure utilities                      |
| `backend/src/middleware/`  | Authentication, sessions, security and rate limiting |
| `backend/src/routes/`      | API route definitions                                |
| `backend/src/services/`    | Business logic and provider integrations             |
| `backend/src/validation/`  | Request validation                                   |
| `backend/src/types/`       | Shared backend TypeScript types                      |

The backend API is mounted under:

`/api/v1`

Protected application routes use authentication middleware. Resource access is also scoped to the authenticated user.

## 4. Authentication and Session Management

The application uses session-based authentication.

The general authentication flow is:

1. A user signs in through the frontend.
2. The frontend sends the authentication request to the backend.
3. The backend validates the credentials or external identity.
4. The backend establishes a server-side session.
5. The browser receives a session cookie.
6. Subsequent authenticated requests use that cookie.
7. The backend loads the session and identifies the authenticated user.

### Session storage

PostgreSQL is used for persistent session storage through `connect-pg-simple`.

The session cookie is configured with security-related settings, including:

- HTTP-only cookies.
- Secure cookies in production.
- SameSite protection.
- A seven-day maximum session age.

### Additional security protections

The application also implements:

- CSRF protection.
- Configured-origin CORS.
- Protected API routes.
- Resource ownership checks.
- Password-reset verification.
- OAuth token encryption.
- API rate limiting.

For the detailed security implementation, see [Security Architecture](../security-architecture.md).

## 5. Database

**Technology:** PostgreSQL.

The database stores the application's persistent information.

Prisma is used as the ORM for database access.

The main data areas include:

- User accounts.
- Repositories.
- Issues.
- Pull requests.
- Contribution notes.
- Activities.
- GitHub and GitLab connections.
- Password-reset tokens.
- Synchronization jobs.
- Webhook deliveries.
- Sessions.

The database schema is maintained in:

`backend/prisma/schema.prisma`

Database migrations are managed through Prisma migrations.

PostgreSQL is also used for server-side session persistence and synchronization job records.

## 6. Redis

**Technology:** Redis.

Redis provides shared storage for API rate limiting.

The application uses Redis-backed rate-limit storage for password-reset operations.

Its responsibilities include:

- Maintaining rate-limit counters.
- Sharing rate-limit state across backend instances.
- Supporting consistent rate limiting across backend restarts when using persistent shared infrastructure.

Redis is not the application's primary database. Application records and persisted synchronization jobs are stored in PostgreSQL.

## 7. External Integrations

The Workbench integrates with external services to support authentication and contribution tracking.

### 7.1 GitHub

GitHub integration supports:

- GitHub account connection.
- Repository-related operations.
- Issue and pull request data.
- Provider synchronization.
- Webhook-based event processing.

OAuth credentials are configured through backend environment variables.

### 7.2 GitLab

GitLab integration supports:

- GitLab account connection.
- Repository-related operations.
- Issue and contribution synchronization.
- Provider API communication.
- Webhook-based event processing.

GitLab OAuth configuration is maintained through backend environment variables.

### 7.3 Google

Google is used for authentication through Google Sign-In.

The backend validates Google identity tokens and checks the expected audience and nonce.

Google authentication can be configured independently of GitHub and GitLab integrations.

### 7.4 Email service

The backend uses SMTP for password-reset email delivery.

SMTP configuration is supplied through backend environment variables.

## 8. Background Synchronization

The application includes background synchronization to retrieve and update contribution-related information from supported providers.

The synchronization architecture uses persisted jobs and backend scheduling and worker services.

Main implementation areas include:

- `backend/src/services/synchronization/`
- `backend/src/services/synchronization/sync-scheduler.ts`
- `backend/src/services/synchronization/sync-worker.ts`
- `backend/src/services/synchronization/sync-job.service.ts`

The synchronization process manages:

- Job creation and processing.
- Provider communication.
- Retry and failure handling.
- Worker heartbeats.
- Stale-worker recovery.
- Synchronization status persistence.

Synchronization job records are stored in PostgreSQL.

## 9. Webhook Processing

GitHub and GitLab can send webhook events to the backend.

The backend processes these events through dedicated webhook routes and services.

The webhook flow includes:

1. A provider sends an event to the backend.
2. The backend receives the request using the webhook route.
3. Provider-specific webhook authentication is verified.
4. Valid events are passed to the appropriate processing service.
5. Delivery and processing information is persisted.

Webhook requests use raw-body handling where required for signature verification.

Invalid or unverifiable requests must not be processed as trusted provider events.

## 10. Local Development Architecture

The application supports local development through Docker Compose.

The local environment includes:

- Frontend container.
- Backend container.
- PostgreSQL container.
- Redis container.
- Database migration service.

The main Docker configuration is:

- `compose.yaml`
- `frontend/Dockerfile`
- `backend/Dockerfile`

### Local service endpoints

| Service              | Local endpoint                        |
| -------------------- | ------------------------------------- |
| Frontend             | `http://localhost:3000`               |
| Backend API          | `http://localhost:3001`               |
| Backend health check | `http://localhost:3001/api/v1/health` |
| PostgreSQL           | `localhost:5433`                      |
| Redis                | `localhost:6381`                      |

The migration service runs database migrations before the application is started.

For setup instructions, see the [Docker Setup Guide](../deployment/docker-setup.md).

## 11. Related Documentation

| Document                                                          | Description                                                                 |
| ----------------------------------------------------------------- | --------------------------------------------------------------------------- |
| [Architecture Diagram](diagram.md)                                | Visual representation of the application architecture                       |
| [Security Architecture](../security-architecture.md)              | Authentication, authorization, security controls and implementation details |
| [Docker Setup](../deployment/docker-setup.md)                     | Local Docker environment and setup instructions                             |
| [Production Environment](../deployment/production-environment.md) | Production environment configuration                                        |
| [Database Migrations](../deployment/database-migrations.md)       | Database migration procedures                                               |
| [Deployment Documentation](../deployment/README.md)               | Deployment guides and procedures                                            |

---

**Document:** Architecture Overview  
**Project:** OSS Contribution Workbench  
**Location:** `docs/architecture/overview.md`
