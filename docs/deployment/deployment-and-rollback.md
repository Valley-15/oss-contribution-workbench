# Deployment and Rollback Guide

This document explains how the OSS Contribution Workbench is deployed to production, how automatic deployments work, how to verify a deployment, and how to recover from an unsuccessful application release.

## 1. Production Architecture

The application uses separate hosting services for its frontend, backend, database, Redis storage, and email delivery.

| Component      | Platform | Responsibility                                             |
| -------------- | -------- | ---------------------------------------------------------- |
| Frontend       | Vercel   | Hosts the Next.js application.                             |
| Backend        | Render   | Hosts the Express REST API.                                |
| Database       | Neon     | Managed PostgreSQL database.                               |
| Redis          | Upstash  | Managed Redis storage used for shared rate limiting.       |
| Email          | Brevo    | SMTP email delivery for password-reset functionality.      |
| Source control | GitHub   | Stores the application source code and deployment history. |

### Production URLs

| Component               | URL                                                           |
| ----------------------- | ------------------------------------------------------------- |
| Frontend                | https://oss-contribution-workbench.vercel.app                 |
| Backend                 | https://oss-contribution-workbench.onrender.com               |
| Backend health endpoint | https://oss-contribution-workbench.onrender.com/api/v1/health |
| GitHub repository       | https://github.com/Valley-15/oss-contribution-workbench       |

## 2. Automatic Deployment Architecture

Both Render and Vercel are connected to the GitHub repository:

```text
Valley-15/oss-contribution-workbench
```

The production branch is:

```text
main
```

Pushing a new commit to `main` automatically triggers deployments on both platforms.

### Render automatic deployment

The Render backend service uses:

- Connected GitHub repository.
- Production branch: `main`.
- Auto-Deploy: `On Commit`.

Whenever a new commit is pushed to the linked branch, Render automatically starts a backend deployment.

The Render service builds and runs the backend using its Docker configuration.

### Vercel automatic deployment

The Vercel project is connected to the same GitHub repository.

Its Production environment uses branch tracking:

```text
main
```

Vercel explicitly indicates that every commit pushed to `main` creates a Production Deployment.

Successful production deployments are associated with the production domain:

```text
https://oss-contribution-workbench.vercel.app
```

### Normal deployment workflow

For application changes that do not require a database migration:

1. Complete and test the changes locally.
2. Commit the changes to Git.
3. Push the commit to GitHub `main`.
4. Render automatically starts the backend deployment.
5. Vercel automatically starts the frontend deployment.
6. Monitor both deployment dashboards.
7. Wait for both deployments to finish successfully.
8. Verify the deployed application.

The two platforms manage their deployments independently. A successful deployment on one platform does not guarantee that the other deployment has succeeded.

## 3. Backend Deployment — Render

The backend is hosted on Render using Docker.

### Build configuration

The backend deployment uses:

| Setting           | Configuration                          |
| ----------------- | -------------------------------------- |
| Repository        | `Valley-15/oss-contribution-workbench` |
| Branch            | `main`                                 |
| Root directory    | `backend`                              |
| Dockerfile        | `Dockerfile`                           |
| Health-check path | `/api/v1/health`                       |

The backend Dockerfile uses a multi-stage build and runs the compiled Express application through:

```bash
node dist/server.js
```

### Deployment procedure

For normal application changes:

1. Push the changes to GitHub `main`.
2. Open the Render Dashboard.
3. Select the OSS Contribution Workbench backend service.
4. Open the Deploys section.
5. Find the deployment associated with the latest commit.
6. Monitor its build and deployment logs.
7. Confirm that the deployment succeeds.

### Verify backend health

Open:

```text
https://oss-contribution-workbench.onrender.com/api/v1/health
```

Confirm that the health endpoint responds successfully.

Also inspect the Render logs for startup errors.

Important production startup checks include:

- Database connectivity.
- Redis connectivity.
- Required production environment variables.
- Successful backend initialization.
- Background synchronization worker initialization.

## 4. Frontend Deployment — Vercel

The frontend is hosted on Vercel.

### Deployment configuration

The Vercel project is connected to:

```text
Valley-15/oss-contribution-workbench
```

Its production branch is:

```text
main
```

The frontend application is located in:

```text
frontend/
```

The frontend uses Next.js and is built through the Vercel deployment pipeline.

The production backend URL is configured through the frontend environment variable:

```text
BACKEND_URL=https://oss-contribution-workbench.onrender.com
```

Google Sign-In also uses:

```text
NEXT_PUBLIC_GOOGLE_CLIENT_ID
```

Refer to `production-environment.md` for the frontend environment configuration.

### Deployment procedure

1. Push the changes to GitHub `main`.
2. Open the Vercel Dashboard.
3. Select the OSS Contribution Workbench project.
4. Open Deployments.
5. Find the deployment associated with the latest commit.
6. Confirm that it is a Production deployment.
7. Wait until its status becomes Ready.
8. Open the production domain and verify the frontend.

Production URL:

```text
https://oss-contribution-workbench.vercel.app
```

## 5. Database Migration Deployment Order

Application deployments and database migrations must be coordinated.

The backend and frontend deploy automatically when a commit is pushed to `main`, but Prisma database migrations are not automatically applied by those deployment triggers.

For a change that includes a new database migration, use the following workflow.

### Step 1: Prepare the migration

During development:

1. Update the Prisma schema.
2. Create the migration using `prisma migrate dev`.
3. Review the generated SQL.
4. Test the migration against the development database.
5. Commit the migration files with the application changes.

### Step 2: Apply the production migration

Before deploying application code that requires the new schema:

1. Ensure the production database is backed up appropriately.
2. Configure the production database connection variables securely.
3. Run the production migration command from the backend directory:

```powershell
npx prisma migrate deploy --config prisma7.config.ts
```

The Prisma configuration prefers `DATABASE_URL_UNPOOLED` for migration operations when available.

### Step 3: Deploy the application

After the migration succeeds:

1. Push the approved commit to GitHub `main`.
2. Allow Render and Vercel to start their automatic deployments.
3. Monitor both deployment pipelines.
4. Verify the backend and frontend.

### Important migration considerations

- Do not use `prisma migrate dev` against the production database.
- Do not assume application deployment automatically applies database migrations.
- Do not immediately remove database fields still needed by the currently deployed application.
- Prefer backward-compatible schema changes.
- Rolling back application code does not automatically reverse database migrations.

For complete migration instructions, refer to `database-migrations.md`.

## 6. Post-Deployment Verification

After each production deployment, verify the following areas.

### Backend verification

- Render deployment completed successfully.
- Backend health endpoint responds successfully.
- Backend logs show successful startup.
- PostgreSQL connection is working.
- Redis connection is working.
- No unexpected runtime errors are present.

### Frontend verification

- Vercel deployment status is Ready.
- Production frontend URL loads successfully.
- Login and registration pages load.
- Authenticated workspace pages are accessible.
- Frontend API communication works correctly.

### Application verification

Depending on the changes included in the release, verify:

- User authentication and session persistence.
- Logout and session termination.
- GitHub, GitLab, and Google authentication.
- Repository, issue, and pull-request tracking.
- Provider synchronization.
- Password-reset email delivery.
- Password-reset and change-password flows.
- Background synchronization.
- Analytics and activity history.

Security-sensitive functionality should also be checked when its implementation or configuration changes.

## 7. Application Rollback

If a deployment introduces a production issue, the application can be rolled back to a previous successful deployment through the hosting platform dashboards.

Application rollback should be considered separately for Render and Vercel because they deploy independently.

### Render backend rollback

1. Open the Render Dashboard.
2. Select the backend service.
3. Open Deploys.
4. Identify the last known-good deployment.
5. Use the available rollback action for that deployment.
6. Monitor the rollback operation.
7. Verify backend health and inspect service logs.

### Vercel frontend rollback

1. Open the Vercel Dashboard.
2. Select the OSS Contribution Workbench project.
3. Open Deployments.
4. Identify the previous successful Production deployment.
5. Open its deployment actions.
6. Select the available rollback or promote-to-production action.
7. Confirm the operation.
8. Verify the production frontend.

The exact rollback options depend on the hosting platform's deployment state and available deployment history.

### Coordinated application rollback

If both frontend and backend deployments introduce incompatible changes:

1. Identify the last known-good frontend and backend deployments.
2. Determine which components need to be restored.
3. Roll back the affected services.
4. Verify that the frontend and backend versions are compatible.
5. Test authentication and the affected application workflows.
6. Monitor production logs.

Do not assume that rolling back one service automatically rolls back the other.

## 8. Database Recovery Precautions

Database migrations require separate recovery planning.

Rolling back a Render or Vercel deployment does not reverse database schema changes.

Before attempting database recovery:

1. Identify the migration responsible for the problem.
2. Inspect the database state.
3. Determine whether the migration completed or failed.
4. Assess whether application code can safely run against the current schema.
5. Review the required recovery procedure.
6. Restore data from an appropriate backup if necessary.

Prisma migrations are not automatically reversible.

For schema changes, prefer backward-compatible migrations and an expand-and-contract approach.

Never reset the production database or delete migration history as a routine rollback procedure.

Refer to `database-migrations.md` for migration recovery guidance.

## 9. Deployment Monitoring and Operational Considerations

After a release, monitor:

- Render deployment logs.
- Render application logs.
- Vercel deployment status and build logs.
- Database connectivity.
- Redis connectivity.
- Application health.
- Authentication and synchronization behavior.

The production backend is hosted on Render's free tier. Its idle spin-down and service limits can affect initial response times and availability.

These hosting limitations are documented separately in `hosting-limitations.md`.

## 10. Deployment Reference

| Task                        | Location                    |
| --------------------------- | --------------------------- |
| Source code and commits     | GitHub `main` branch        |
| Backend deployment          | Render Dashboard            |
| Frontend deployment         | Vercel Dashboard            |
| Production database         | Neon                        |
| Production Redis            | Upstash                     |
| Email delivery              | Brevo                       |
| Backend health verification | `/api/v1/health`            |
| Local Docker instructions   | `docker-setup.md`           |
| Production variables        | `production-environment.md` |
| Database migrations         | `database-migrations.md`    |
| Hosting limitations         | `hosting-limitations.md`    |

---

**Deployment principle:** Every application change should be tested before release, every production deployment should be verified, and every database migration should have a clear recovery plan.
