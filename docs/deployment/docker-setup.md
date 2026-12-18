# Local Docker Setup

This guide explains how to run the OSS Contribution Workbench locally using Docker Compose.

The local Docker environment includes:

- PostgreSQL 16 for persistent application data.
- Redis 7 for caching and shared rate-limit storage.
- Express backend for the REST API.
- Next.js frontend for the web application.
- A dedicated migration service for applying Prisma database migrations.

## 1. Prerequisites

Install the following tools:

- [Docker Desktop](https://www.docker.com/products/docker-desktop/) with Docker Compose support.
- Git.
- A local copy of the OSS Contribution Workbench repository.

Ensure Docker Desktop is running before executing the commands below.

Verify the installation:

```powershell
docker --version
docker compose version
```

## 2. Configure the Backend Environment

Navigate to the project root and create the backend environment file from the provided example:

```powershell
Copy-Item backend/.env.example backend/.env
```

Open `backend/.env` and configure the required application values.

At minimum, configure the database-independent secrets and credentials required by the application, such as:

- `SESSION_SECRET`
- `OAUTH_ENCRYPTION_KEY`
- `PASSWORD_RESET_SECRET`

Configure OAuth credentials if you want to test GitHub, GitLab, or Google authentication.

Configure SMTP credentials if you want to test password-reset email delivery.

Configure webhook secrets if you want to test incoming provider webhooks.

Do not commit `backend/.env` or share its secrets.

### Docker-specific environment configuration

Docker Compose supplies the backend container with its own internal service addresses:

| Variable       | Docker Compose value                                                         |
| -------------- | ---------------------------------------------------------------------------- |
| `DATABASE_URL` | `postgresql://postgres:<password>@postgres:5432/oss_workbench?schema=public` |
| `REDIS_URL`    | `redis://redis:6379`                                                         |
| `FRONTEND_URL` | `http://localhost:3000`                                                      |
| `PORT`         | `3001`                                                                       |

These values are configured directly in `compose.yaml` and override the corresponding values from `backend/.env` inside the backend container.

The backend environment file is still required because it supplies the other application configuration values.

## 3. Configure Docker Compose Variables

The Compose configuration supports the following optional root-level variables:

| Variable                       | Purpose                                                     | Default |
| ------------------------------ | ----------------------------------------------------------- | ------- |
| `POSTGRES_PASSWORD`            | Local PostgreSQL password                                   | `rambo` |
| `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | Google Sign-In client ID supplied during the frontend build | Empty   |

For a local setup, you can use the defaults.

To override the PostgreSQL password, create a root-level `.env` file next to `compose.yaml`:

```env
POSTGRES_PASSWORD=your_local_database_password
NEXT_PUBLIC_GOOGLE_CLIENT_ID=your_google_client_id
```

Use the same PostgreSQL password in the Compose configuration automatically supplied to the backend and migration service.

The default PostgreSQL password is intended only for local development. Do not use it in production.

## 4. Start PostgreSQL and Redis

From the project root, start the database and Redis containers:

```powershell
docker compose up -d postgres redis
```

Check their status:

```powershell
docker compose ps
```

Both services include health checks. Wait until PostgreSQL and Redis report healthy before proceeding.

## 5. Run Database Migrations

The migration service is configured under the Compose `tools` profile. It does not start automatically with the normal application services.

Run the migrations explicitly:

```powershell
docker compose --profile tools run --rm migrate
```

This executes:

```bash
npx prisma migrate deploy --config prisma7.config.ts
```

The migration service waits for PostgreSQL to become healthy before applying migrations.

Use this command whenever new committed database migrations need to be applied to the local Docker database.

## 6. Build and Start the Application

After configuring the environment and applying database migrations, build and start the application:

```powershell
docker compose up -d --build
```

Docker Compose builds the backend and frontend images and starts the application services.

The startup dependencies are:

- Backend waits for PostgreSQL and Redis health checks.
- Frontend waits for the backend health check.

The frontend is built with the internal backend URL:

```text
http://backend:3001
```

This allows Next.js to communicate with the backend through the Docker Compose network.

## 7. Access the Application

Once all containers are running, open:

| Service                 | Local URL                           |
| ----------------------- | ----------------------------------- |
| Frontend                | http://localhost:3000               |
| Backend API             | http://localhost:3001               |
| Backend health endpoint | http://localhost:3001/api/v1/health |

PostgreSQL and Redis are also exposed on the host for local development tools:

| Service    | Host address     |
| ---------- | ---------------- |
| PostgreSQL | `localhost:5433` |
| Redis      | `localhost:6381` |

Inside Docker, services communicate using their Compose service names and internal ports:

- PostgreSQL: `postgres:5432`
- Redis: `redis:6379`
- Backend: `backend:3001`

## 8. Useful Docker Commands

### View running containers

```powershell
docker compose ps
```

### View logs for all services

```powershell
docker compose logs -f
```

### View backend logs

```powershell
docker compose logs -f backend
```

### View frontend logs

```powershell
docker compose logs -f frontend
```

### View PostgreSQL logs

```powershell
docker compose logs -f postgres
```

### View Redis logs

```powershell
docker compose logs -f redis
```

### Rebuild and restart the application

```powershell
docker compose up -d --build
```

### Stop the application

```powershell
docker compose down
```

Stopping the application this way preserves the named PostgreSQL and Redis volumes.

## 9. Persistent Data

Docker Compose defines two named volumes:

| Volume          | Stores                    |
| --------------- | ------------------------- |
| `postgres_data` | PostgreSQL database files |
| `redis_data`    | Redis persistence data    |

Redis is configured with append-only persistence.

The named volumes allow data to survive normal container removal and recreation.

### Remove containers and persistent data

To remove the containers and their associated named volumes:

```powershell
docker compose down -v
```

**Warning:** This deletes the local PostgreSQL and Redis volumes. PostgreSQL data stored in the Docker volume will be permanently removed unless backed up.

Do not run this command when you want to preserve your local database.

## 10. Troubleshooting

### Backend cannot connect to PostgreSQL

Check that PostgreSQL is running and healthy:

```powershell
docker compose ps postgres
docker compose logs postgres
```

The backend must use the internal Docker address `postgres:5432`, not `localhost:5433`.

### Backend cannot connect to Redis

Check Redis:

```powershell
docker compose ps redis
docker compose logs redis
```

Inside the backend container, Redis must be reachable through:

```text
redis://redis:6379
```

The host port `6381` is intended for connections from outside Docker.

### Migration command fails

Check that PostgreSQL is healthy:

```powershell
docker compose ps postgres
```

Then inspect the migration output and backend Prisma configuration.

Retry the migration command after resolving the underlying issue:

```powershell
docker compose --profile tools run --rm migrate
```

### Frontend cannot reach the backend

Check backend health and logs:

```powershell
docker compose ps backend
docker compose logs backend
```

The frontend build uses `http://backend:3001` as its backend URL inside the Docker network.

### A container is unhealthy

Inspect the relevant service logs:

```powershell
docker compose logs <service-name>
```

For example:

```powershell
docker compose logs backend
```

Resolve the reported issue and rebuild or restart the affected service if necessary.

## 11. Docker Architecture Reference

The local Docker environment is defined by the following files:

| File                  | Responsibility                                                                                            |
| --------------------- | --------------------------------------------------------------------------------------------------------- |
| `compose.yaml`        | Defines PostgreSQL, Redis, migration, backend, frontend, health checks, ports, and persistent volumes.    |
| `backend/Dockerfile`  | Builds the Express backend using multi-stage Docker targets, including the migration and runtime targets. |
| `frontend/Dockerfile` | Builds the Next.js standalone application and its production runtime image.                               |

Both application Dockerfiles use Node.js 22 Bookworm Slim as their base image.

The backend and frontend runtime containers run as the non-root `node` user.

---

**Note:** This guide describes the local Docker Compose environment. Production hosting, environment variables, database migration procedures, and deployment/rollback instructions are documented separately in this directory.
