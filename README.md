# OSS Contribution Workbench

**A focused workspace for organizing the open-source contributions that matter to you.**

The user decides what matters. The Workbench keeps it organized.

[Open OSS Contribution Workbench](https://oss-contribution-workbench.vercel.app/)

## Overview

OSS Contribution Workbench is a workspace for organizing and tracking your open-source contributions across GitHub and GitLab.

When you contribute to multiple repositories, keeping track of issues, pull requests, and your contribution progress can become difficult. The Workbench brings these activities together in one place, helping you maintain an organized view of the work you choose to follow.

It complements GitHub and GitLab rather than replacing their native development and collaboration tools.

## Screenshots

### Dashboard

![Workbench overview](frontend/public/assets/overview.png)

### Repositories

![Repository tracking](frontend/public/assets/repositories.png)

### Issues

![Issue tracking](frontend/public/assets/issues.png)

### Pull Requests

![Pull request tracking](frontend/public/assets/pull-requests.png)

## Features

- **Repository tracking:** Add and organize repositories you contribute to.
- **Issue tracking:** Keep track of issues associated with your repositories.
- **Pull request tracking:** Organize pull requests and follow their progress.
- **Contribution workflow:** Maintain your own workflow statuses for tracked work.
- **Dashboard:** View an organized overview of your tracked repositories and contributions.
- **Contribution analytics:** Review information about your contribution activity.
- **GitHub and GitLab support:** Work with repositories and contribution data from both platforms.
- **Account management:** Register, sign in, manage your account, and reset your password.
- **Google Sign-In:** Sign in using your Google account.

## Supported Integrations

| Integration | Purpose                                      |
| ----------- | -------------------------------------------- |
| GitHub      | Repository, issue, and pull request tracking |
| GitLab      | Repository and contribution tracking         |
| Google      | Authentication through Google Sign-In        |

## Technology

| Area                         | Technology                                 |
| ---------------------------- | ------------------------------------------ |
| Frontend                     | Next.js, React, TypeScript                 |
| Backend                      | Node.js, Express, TypeScript               |
| Database                     | PostgreSQL                                 |
| ORM                          | Prisma                                     |
| Cache and rate-limit storage | Redis                                      |
| Authentication               | Session-based authentication, Google OAuth |
| Containerization             | Docker                                     |

## Getting Started

You can run the application locally using Docker Compose.

### Prerequisites

- Git
- Docker Desktop with Docker Compose
- GitHub and/or GitLab OAuth credentials if you want to use those integrations
- Google OAuth credentials if you want to enable Google Sign-In

### 1. Clone the repository

    git clone https://github.com/Valley-15/oss-contribution-workbench.git
    cd oss-contribution-workbench

### 2. Configure environment variables

Create the backend environment file:

    Copy-Item backend/.env.example backend/.env

Open `backend/.env` and configure the required values.

At minimum, provide secure values for:

- `SESSION_SECRET`
- `OAUTH_ENCRYPTION_KEY`
- `PASSWORD_RESET_SECRET`

Configure the database, Redis, frontend URL, and SMTP settings as described in the environment example and deployment documentation.

OAuth credentials are needed for the corresponding sign-in and provider integrations. SMTP credentials are needed for password-reset email delivery.

### 3. Start PostgreSQL and Redis

    docker compose up -d postgres redis

### 4. Run database migrations

    docker compose --profile tools run --rm migrate

### 5. Build and start the application

    docker compose up -d --build

### 6. Open the application

| Service              | Local URL                           |
| -------------------- | ----------------------------------- |
| Frontend             | http://localhost:3000               |
| Backend API          | http://localhost:3001               |
| Backend health check | http://localhost:3001/api/v1/health |

For additional Docker configuration, environment variables, and troubleshooting, see the [Docker Setup Guide](docs/deployment/docker-setup.md).

## Development

The repository includes scripts for formatting and linting the frontend and backend.

From the project root:

    npm run lint
    npm run format:check

For more detailed development and deployment instructions, refer to the documentation in the [`docs`](docs/) directory.

## Security

The application includes:

- Session-based authentication.
- Protected API routes.
- Secure password handling.
- Password-reset verification.
- OAuth token encryption.
- CSRF protection.
- API rate limiting.
- GitHub and GitLab webhook verification.

For more information about the application's security design, see the [Security Architecture](docs/security-architecture.md).

## Deployment

The application is designed to run with separate frontend and backend services, backed by PostgreSQL and Redis.

The deployment documentation covers environment configuration, database migrations, Docker setup, and deployment procedures.

Start with the [Deployment Documentation](docs/deployment/README.md).

## License

This project is licensed under the MIT License. See the [LICENSE](LICENSE) file for details.

Copyright (c) 2026 Valley-15.
