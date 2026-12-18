# Hosting Limitations and Free-Tier Quotas

This document records the hosting platforms used by the OSS Contribution Workbench, their relevant limitations, and operational considerations when running the application on free or entry-level plans.

Provider limits and pricing can change. Always verify current usage and plan details in the respective provider dashboards before making hosting decisions.

## 1. Current Hosting Architecture

| Platform | Responsibility      | Current deployment arrangement |
| -------- | ------------------- | ------------------------------ |
| Render   | Express backend     | Free web service               |
| Vercel   | Next.js frontend    | Hobby plan                     |
| Neon     | PostgreSQL database | Managed PostgreSQL             |
| Upstash  | Redis storage       | Managed Redis                  |
| Brevo    | Transactional email | SMTP integration               |

Production application URLs:

- Frontend: https://oss-contribution-workbench.vercel.app
- Backend: https://oss-contribution-workbench.onrender.com

The application uses separate providers for hosting, database storage, Redis, and email delivery. Each provider has independent quotas and availability characteristics.

## 2. Render — Backend Hosting

The Express backend is hosted on a Render Free web service.

### Free web service limitations

According to Render's published documentation:

| Resource               | Free-tier limitation                                                                    |
| ---------------------- | --------------------------------------------------------------------------------------- |
| Idle spin-down         | Service spins down after 15 minutes without inbound traffic.                            |
| Cold start             | Approximately one minute to start again after spinning down.                            |
| Monthly instance hours | 750 free instance hours per workspace per calendar month.                               |
| Local filesystem       | Ephemeral; changes are lost after restarts, redeployments, or spin-down.                |
| Persistent disks       | Not available for Free web services.                                                    |
| Rollback history       | Rollbacks are supported only to the two most recent previous deploys on Free instances. |

### Operational impact

The backend may not respond immediately after a period of inactivity.

The first request after the service spins down can experience a noticeable delay while Render starts the service again.

This is an expected hosting limitation rather than necessarily an application error.

The application uses Neon for persistent PostgreSQL data and Upstash for Redis storage. It must not depend on the Render container's local filesystem for persistent application data.

### Monthly usage

Render provides 750 free instance hours per workspace per calendar month.

A continuously running Free web service would consume approximately 730–744 hours in a typical month, leaving relatively little room for other Free services in the same workspace.

When the included instance hours are exhausted, Render suspends Free web services until the next monthly reset.

Outbound bandwidth and build pipeline minutes also have monthly usage allowances. Check the Render Dashboard for the workspace's actual included usage and consumption.

### Production considerations

- Expect cold starts after inactivity.
- Monitor service health and deployment logs.
- Avoid depending on local filesystem persistence.
- Keep database and Redis data in their respective managed services.
- Review usage before introducing additional Render Free services.
- Consider a paid instance if predictable response times and availability become important.

Render's documentation states that Free instances are intended for testing, hobby projects, and previews rather than production applications.

Official references:

- https://render.com/docs/free
- https://render.com/articles/do-render-apps-sleep-or-have-cold-starts

## 3. Vercel — Frontend Hosting

The Next.js frontend is deployed through Vercel's Hobby plan.

The Vercel project is connected to the GitHub repository and tracks the `main` branch for Production deployments.

### Hobby plan limitations

Vercel publishes monthly usage allowances and deployment limits for its Hobby plan.

Some relevant published limits include:

| Resource                    | Hobby allowance or limit |
| --------------------------- | ------------------------ |
| Active CPU                  | 4 CPU-hours              |
| Provisioned memory          | 360 GB-hours             |
| Function invocations        | 1,000,000                |
| Function duration           | 100 GB-hours             |
| Projects                    | Up to 200                |
| Deployments created per day | Up to 100                |
| Concurrent builds           | 1                        |
| Build time per deployment   | Up to 45 minutes         |
| Static file uploads         | Up to 100 MB             |

These are provider-published reference limits, not measurements of this application's actual consumption.

Vercel's usage limits and plan features may change. Consult the current Vercel documentation and project usage dashboard.

### Important Hobby plan restriction

Vercel describes the Hobby plan as intended for personal, non-commercial use.

If the application moves toward commercial use, paid hosting, or monetization, review Vercel's current plan terms and determine whether an upgrade is required.

### Operational considerations

- Monitor frontend build results after GitHub pushes.
- Check deployment status when a new production build fails.
- Monitor monthly usage in the Vercel dashboard.
- Review function and bandwidth usage as traffic grows.
- Ensure frontend environment variables are configured correctly.

Official references:

- https://vercel.com/docs/plans/hobby
- https://vercel.com/docs/limits

## 4. Neon — PostgreSQL Database

Neon provides the managed PostgreSQL database used by the application.

The application uses two database connection strings:

| Variable                | Purpose                                                      |
| ----------------------- | ------------------------------------------------------------ |
| `DATABASE_URL`          | Pooled connection used by the application.                   |
| `DATABASE_URL_UNPOOLED` | Direct connection preferred for Prisma migration operations. |

### Free plan reference limits

Neon's published Free plan currently includes:

| Resource                | Free plan allowance                |
| ----------------------- | ---------------------------------- |
| Projects                | Up to 100                          |
| Branches                | Up to 10 per project               |
| Compute                 | 100 CU-hours per project per month |
| PostgreSQL storage      | 1 GB per project                   |
| Public network transfer | 5 GB per project per month         |
| Compute scale-to-zero   | After 5 minutes of inactivity      |
| Maximum autoscaling     | Up to 2 CU                         |

These limits describe the provider's published Free plan. Confirm the actual plan and consumption in the Neon Console.

### Operational impact

Database compute can scale to zero after inactivity on the Free plan.

Consequently, the first database operation after an idle period may experience additional startup latency.

Monitor:

- Database storage usage.
- Compute-hour consumption.
- Network transfer.
- Connection usage.
- Database health and availability.

### Database safety

- Keep production connection strings private.
- Prefer direct/unpooled connections for migration operations.
- Apply schema changes through Prisma migrations.
- Back up important data before risky schema changes.
- Do not treat an application rollback as a database rollback.

Official reference:

- https://neon.com/docs/introduction/pro-plan

For current Free plan limits, consult:

- https://neon.com/docs/introduction/pro-plan
- https://neon.com/pricing

## 5. Upstash — Redis

Upstash provides managed Redis storage used by the backend.

The production Redis connection is configured through:

```text
REDIS_URL
```

The backend requires Redis in production. Redis also provides the shared persistent store used by the application's rate-limiting implementation.

### Free plan reference limits

Upstash currently publishes the following Redis Free plan limits:

| Resource                    | Free plan allowance |
| --------------------------- | ------------------- |
| Data size                   | 250 MB              |
| Monthly commands            | 500,000             |
| Monthly bandwidth           | 10 GB               |
| Maximum commands per second | 10,000              |
| Maximum request size        | 10 MB               |
| Maximum record size         | 100 MB              |
| Databases                   | 1                   |

Confirm the actual Upstash plan and consumption in the Upstash Console.

### Operational impact

Redis is an important production dependency.

If the Redis connection becomes unavailable, backend startup can fail because production requires a successful Redis connection.

Monitor:

- Monthly command consumption.
- Stored data size.
- Bandwidth consumption.
- Redis connection availability.
- Rate-limit behavior.

The application should not be configured to silently fall back to an in-memory rate-limit store in production.

### Scaling considerations

If usage grows beyond the Free plan, evaluate the Upstash Pay-As-You-Go or Fixed plans based on actual command volume, storage, and bandwidth requirements.

Official references:

- https://upstash.com/docs/redis/overall/billing
- https://upstash.com/pricing/redis

## 6. Brevo — Email Delivery

Brevo is integrated with the backend through SMTP.

The application uses the SMTP configuration for password-reset email delivery.

Relevant environment variables:

- `SMTP_HOST`
- `SMTP_PORT`
- `SMTP_USER`
- `SMTP_PASSWORD`
- `SMTP_FROM`

### Free plan reference limits

Brevo's published Free plan includes:

| Resource        | Free plan allowance    |
| --------------- | ---------------------- |
| Email sends     | 300 per day            |
| Contact storage | Up to 100,000 contacts |

The actual account plan and email usage should be checked in the Brevo dashboard.

### Operational considerations

- Monitor daily email consumption.
- Check SMTP delivery errors in the backend logs.
- Verify password-reset emails after deployment changes.
- Monitor sender authentication and domain configuration.
- Avoid repeatedly sending test emails unnecessarily.

Transactional emails beyond the daily Free plan limit may be held in a retry queue, subject to Brevo's documented queue limits. Emails beyond those limits may not be delivered.

The existing Brevo integration should remain unchanged unless a deployment compatibility issue requires a deliberate change.

Official references:

- https://help.brevo.com/hc/en-us/articles/208580669-FAQs-What-are-the-limits-of-the-Free-plan
- https://help.brevo.com/hc/en-us/articles/208589409-About-Brevo-s-pricing-plans

## 7. Combined Operational Considerations

The application depends on several independently hosted services.

| Dependency | Potential limitation                   | Application impact                                                              |
| ---------- | -------------------------------------- | ------------------------------------------------------------------------------- |
| Render     | Idle spin-down and cold starts         | Backend requests may initially be slow.                                         |
| Vercel     | Build and usage quotas                 | Frontend deployment or usage may be restricted when limits are reached.         |
| Neon       | Compute and storage quotas             | Database performance or availability may be affected by plan limits.            |
| Upstash    | Command, storage, and bandwidth quotas | Redis-dependent functionality and rate limiting may be affected.                |
| Brevo      | Daily email allowance                  | Password-reset emails may be delayed or not delivered after limits are reached. |

A successful deployment does not guarantee that every external dependency is operating normally.

Check the relevant provider dashboards and application logs when investigating production issues.

## 8. Growth and Upgrade Considerations

The current infrastructure is suitable for an early-stage application and initial user adoption, provided its plan restrictions are understood and monitored.

As the application gains genuine users, review the following areas:

### Backend

Consider upgrading Render when:

- Cold starts negatively affect user experience.
- Consistent backend availability becomes important.
- Service resource usage exceeds the Free instance's practical capacity.

### Frontend

Review Vercel plan requirements if:

- The project becomes commercial.
- Usage exceeds Hobby allowances.
- Additional build capacity or production features are required.

### Database

Review Neon usage when:

- Storage grows significantly.
- Compute-hour consumption approaches monthly allowances.
- Database performance requires greater resources.

### Redis

Review Upstash usage when:

- Monthly commands approach the Free allowance.
- Storage or bandwidth requirements increase.
- Higher availability or production support becomes necessary.

### Email

Review Brevo limits when:

- Password-reset and other transactional emails increase.
- Daily email sends approach the Free allowance.
- Higher sending volume or additional email features are required.

Upgrade decisions should be based on actual usage, reliability requirements, and application growth rather than assumptions about future traffic.

## 9. Official Hosting Documentation

Use the providers' official documentation for the latest limits, pricing, and plan changes:

| Provider | Documentation                       |
| -------- | ----------------------------------- |
| Render   | https://render.com/docs/free        |
| Vercel   | https://vercel.com/docs/plans/hobby |
| Neon     | https://neon.com/pricing            |
| Upstash  | https://upstash.com/pricing/redis   |
| Brevo    | https://www.brevo.com/pricing/      |

---

**Important:** Provider quotas and plan restrictions are subject to change. The figures in this document are reference limits published by the providers at the time of documentation. Verify the current account plan, actual usage, and applicable limits in each provider dashboard before making operational or upgrade decisions.
