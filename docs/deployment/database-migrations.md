# Database Migration Guide

This document explains how database schema changes are managed in the OSS Contribution Workbench using Prisma ORM and PostgreSQL.

It covers local development migrations, Docker migrations, production migration deployment, and migration verification.

## 1. Prisma Configuration

The project uses Prisma 7 with a custom configuration file.

Important files:

| File                            | Responsibility                                                                      |
| ------------------------------- | ----------------------------------------------------------------------------------- |
| `backend/prisma/schema.prisma`  | Defines the PostgreSQL database schema, models, enums, and Prisma Client generator. |
| `backend/prisma/migrations/`    | Stores version-controlled database migration history.                               |
| `backend/prisma7.config.ts`     | Configures the Prisma schema, migration directory, and database connection URL.     |
| `backend/src/generated/prisma/` | Contains the generated Prisma Client code.                                          |

The Prisma configuration selects the database URL using:

```typescript
url: process.env['DATABASE_URL_UNPOOLED'] ?? process.env['DATABASE_URL'];
```

This means:

1. `DATABASE_URL_UNPOOLED` is preferred when available.
2. `DATABASE_URL` is used as a fallback.

The direct/unpooled connection is preferred for migration operations, while the pooled connection is used by the running application.

## 2. Database Migration Workflow

Database schema changes should be managed through Prisma migrations.

The general workflow is:

1. Update the Prisma schema.
2. Create a migration during local development.
3. Review the generated SQL migration.
4. Test the migration against a development database.
5. Commit the schema changes and migration files to Git.
6. Apply the committed migrations to the production database during deployment.
7. Verify the migration status.

Migration files must be committed to the repository so that development and production environments use the same database changes.

## 3. Local Development Migrations

Run Prisma commands from the backend directory.

### Step 1: Navigate to the backend

```powershell
cd backend
```

### Step 2: Configure the database connection

Ensure `backend/.env` contains a valid local PostgreSQL connection string.

For a local Docker Compose database, the host connection uses port `5433`.

Example:

```env
DATABASE_URL=postgresql://postgres:<password>@localhost:5433/oss_workbench?schema=public
```

Replace `<password>` with the configured local PostgreSQL password.

### Step 3: Create a migration

After modifying `prisma/schema.prisma`, create a migration:

```powershell
npx prisma migrate dev --config prisma7.config.ts --name descriptive_migration_name
```

Replace `descriptive_migration_name` with a short description of the schema change.

For example:

```powershell
npx prisma migrate dev --config prisma7.config.ts --name add_example_field
```

This command creates a migration, applies it to the development database, and updates the generated Prisma Client as part of the development migration workflow.

Review the generated SQL before committing it.

### Step 4: Generate Prisma Client when needed

If Prisma Client needs to be regenerated independently:

```powershell
npx prisma generate --config prisma7.config.ts
```

### Step 5: Check migration status

```powershell
npx prisma migrate status --config prisma7.config.ts
```

This reports whether the local database has pending migrations.

## 4. Docker Database Migrations

The root `compose.yaml` defines a dedicated migration service.

The migration service uses:

- Backend Docker build target: `migrator`
- Prisma configuration: `prisma7.config.ts`
- Migration command: `prisma migrate deploy`

Before running migrations, ensure the PostgreSQL container is healthy.

From the project root:

```powershell
docker compose up -d postgres
```

Then execute:

```powershell
docker compose --profile tools run --rm migrate
```

The migration service waits for PostgreSQL health checks and applies the migrations available in the repository.

The Docker migration service receives its database connection configuration through Docker Compose.

For this local workflow, the database connection uses the PostgreSQL service name and internal container port:

```text
postgres:5432
```

The Docker migration command applies existing migrations. It does not create new development migrations.

## 5. Production Database Migrations

Production uses Neon PostgreSQL.

The production database connection variables are:

| Variable                | Purpose                                                           |
| ----------------------- | ----------------------------------------------------------------- |
| `DATABASE_URL`          | Pooled Neon connection used by the application.                   |
| `DATABASE_URL_UNPOOLED` | Direct Neon connection preferred for Prisma migration operations. |

Both variables should be configured securely in the production environment.

### Apply production migrations

Run the following command from the backend directory in a trusted deployment environment with the production database variables configured:

```powershell
npx prisma migrate deploy --config prisma7.config.ts
```

This applies pending migration files that have already been committed to the repository.

The custom Prisma configuration selects `DATABASE_URL_UNPOOLED` when it is available.

### Important production rules

- Do not use `prisma migrate dev` against the production database.
- Do not create production schema changes manually.
- Do not use `prisma db push` as a replacement for the production migration workflow.
- Do not edit previously applied migration files.
- Always commit new migration files alongside their corresponding schema changes.
- Review and test migrations before applying them to production.
- Back up important production data before migrations that could alter or remove existing data.
- Coordinate migrations with application deployment when a schema change requires a specific deployment order.

## 6. Verify Production Migration Status

Use the following command from the backend directory:

```powershell
npx prisma migrate status --config prisma7.config.ts
```

Ensure the command uses the intended production database connection.

A successful up-to-date result indicates that the database migration history matches the migration files available in the project.

### Production verification already completed

During the deployment-readiness work, the production Neon database was checked using Prisma migration status.

The result confirmed:

- 19 migration directories were found.
- The production database schema was up to date.
- No pending migrations were reported.

The local development database was also checked and reported as up to date at that time.

These results describe the verification performed during the Day 24 deployment work. Run the status command again whenever a new migration is introduced.

## 7. Handling Migration Problems

### Migration fails during development

1. Read the Prisma error output.
2. Check the database connection.
3. Inspect the generated migration SQL.
4. Resolve the schema or migration issue.
5. Retry the development migration after correcting the problem.

Do not delete migration history or manually modify an already-applied migration to work around an error.

### Production migration fails

1. Stop and inspect the deployment logs.
2. Identify the migration that failed.
3. Check the Prisma error and database state.
4. Determine whether the migration was partially applied or recorded as failed.
5. Review the migration before attempting recovery.
6. Follow the appropriate Prisma migration recovery procedure.

Do not blindly rerun migrations, delete migration records, or reset the production database.

For migrations that require manual recovery, use Prisma's documented `prisma migrate resolve` workflow only after determining the actual database state and the correct recovery action.

### Application rollback and database rollback

Rolling back an application deployment does not automatically reverse database migrations.

Prisma migrations should not be treated as automatically reversible.

For production changes:

- Prefer backward-compatible schema changes.
- Avoid immediately removing columns or tables used by the currently deployed application.
- Use an expand-and-contract migration strategy for breaking schema changes.
- Plan data restoration separately when a migration causes irreversible data changes.

Refer to `deployment-and-rollback.md` for application deployment and rollback procedures.

## 8. Migration Reference Commands

Run these commands from the backend directory unless otherwise specified.

| Command                                                           | Purpose                                                |
| ----------------------------------------------------------------- | ------------------------------------------------------ |
| `npx prisma migrate dev --config prisma7.config.ts --name <name>` | Create and apply a development migration.              |
| `npx prisma migrate deploy --config prisma7.config.ts`            | Apply committed migrations to the configured database. |
| `npx prisma migrate status --config prisma7.config.ts`            | Check migration status.                                |
| `npx prisma generate --config prisma7.config.ts`                  | Generate Prisma Client.                                |

The local Docker migration command is executed from the repository root:

```powershell
docker compose --profile tools run --rm migrate
```

## 9. Official Prisma Documentation

For additional details about Prisma migration workflows and recovery:

- [Prisma Migrate](https://www.prisma.io/docs/orm/prisma-migrate)
- [Development and production migration workflows](https://www.prisma.io/docs/orm/prisma-migrate/workflows/development-and-production)
- [Prisma migrate deploy](https://www.prisma.io/docs/orm/prisma-migrate/workflows/development-and-production#migrate-deploy)
- [Prisma migration troubleshooting](https://www.prisma.io/docs/orm/prisma-migrate/workflows/troubleshooting)

---

**Important:** Always verify the target database before executing migration commands. A migration command applies changes to whichever database is selected by the active Prisma environment configuration.
