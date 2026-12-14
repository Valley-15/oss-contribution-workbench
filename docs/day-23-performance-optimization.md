# Day 23 — Performance Optimization

**Project:** OSS Contribution Workbench  
**Date:** 14 December 2026  
**Status:** Implementation and performance measurements completed

## 1. Objective

The objective of Day 23 was to improve and evaluate application performance through:

- API response caching for GitHub and GitLab.
- Reducing unnecessary external API requests.
- Investigating PostgreSQL query performance and index usage.
- Measuring cached versus fresh API requests.
- Recording performance measurements and future optimization criteria.

The implementation prioritizes simplicity and practical performance improvements without introducing unnecessary infrastructure.

## 2. API Caching Architecture

### 2.1 GitHub API caching

The existing GitHub API service uses an in-process `Map` cache.

**Configuration:**

| Setting                 |             Value |
| ----------------------- | ----------------: |
| Default cache TTL       |        60 seconds |
| Maximum cache retention |        15 minutes |
| Maximum entries         |               500 |
| Eviction                |         LRU-style |
| Response cloning        | `structuredClone` |

**Cache key:**

The cache key includes:

- Workbench user ID.
- SHA-256 hash of the GitHub access token.
- API request path.
- Normalized non-authentication request headers.

This prevents cached responses from being shared across different users, GitHub accounts, or materially different request headers.

**Additional capabilities:**

- Fresh cached responses are returned without another network request.
- Expired entries can be revalidated using ETags.
- HTTP 304 responses reuse the previously cached response body.
- `forceRefresh` bypasses a fresh cache entry.
- Existing retry and rate-limit handling are preserved.

**Implementation note:**

The existing GitHub API caching implementation was preserved and extended with `forceRefresh` support so callers can bypass fresh cached responses when necessary.

The GitHub issue and pull-request providers were also integrated with the shared GitHub API service. Existing response validation, mapping, error handling, and review-status behaviour were retained. GitHub pull-request review retrieval now uses the shared pagination helper.

### 2.2 GitLab API caching

A shared GitLab API service was introduced to provide centralized request handling and response caching.

**Configuration:**

| Setting                 |             Value |
| ----------------------- | ----------------: |
| Default cache TTL       |        60 seconds |
| Maximum cache retention |        15 minutes |
| Maximum entries         |               500 |
| Eviction                |         LRU-style |
| Response cloning        | `structuredClone` |

**Cache key:**

The cache key includes:

- Workbench user ID.
- SHA-256 hash of the GitLab access token.
- API request path.

**Additional capabilities:**

- Successful JSON responses are cached.
- Failed responses are not cached.
- Cached response data is cloned before being returned.
- `forceRefresh` bypasses fresh cached responses.
- `cacheTtlMs` allows individual requests to override the default TTL.
- A TTL of zero prevents a fresh response from being stored.

### 2.3 Provider integration

The GitLab API service was integrated into:

- Repository provider.
- Issue provider.
- Pull request provider.

The existing GitHub API caching architecture was preserved and extended, while the GitHub issue and pull-request providers were migrated to use the shared API service.

Existing provider responsibilities were retained, including validation, response mapping, error translation, and domain-specific behaviour.

Both GitHub and GitLab synchronization flows now support forced refresh to avoid relying on fresh cached responses when an explicit synchronization is requested.

**GitLab provider-specific cache lifetimes:**

| Provider operation               |  Cache TTL |
| -------------------------------- | ---------: |
| GitLab repository requests       |  5 minutes |
| GitLab issue requests            | 60 seconds |
| GitLab merge request details     | 60 seconds |
| GitLab approvals and discussions | 30 seconds |

## 3. API Performance Measurements

### 3.1 Measurement methodology

A controlled benchmark was created at:

`backend/src/scripts/day-23-performance-benchmark.ts`

The benchmark used:

- 100 measured iterations per API scenario.
- 10 warm-up iterations.
- An 8 ms simulated network delay.
- Mocked API responses.
- Node.js `performance.now()` for timing.
- Median, P95, average response time, and fetch counts.

No GitHub or GitLab access tokens were required.

**Important limitation:** These are controlled mock measurements, not real external API latency measurements. They demonstrate the behaviour and overhead of the caching implementations under repeatable conditions.

### 3.2 GitHub results

| Scenario                     |    Median |       P95 |   Average | Fetches |
| ---------------------------- | --------: | --------: | --------: | ------: |
| Cached response              |  0.080 ms |  0.229 ms |  0.153 ms |       0 |
| Forced refresh (HTTP 200)    | 15.858 ms | 16.530 ms | 15.876 ms |     100 |
| ETag revalidation (HTTP 304) | 15.890 ms | 16.937 ms | 15.884 ms |     100 |

**Observations:**

1. All 100 cached requests were served without another fetch.
2. Forced refresh successfully bypassed the fresh cache.
3. ETag revalidation successfully reused the cached response body after receiving HTTP 304.
4. HTTP 304 still requires a network request, but avoids retransmitting an unchanged response body.

The cached response median was approximately 197 times lower than the forced-refresh median under these controlled benchmark conditions.

This ratio must not be interpreted as a real-world GitHub API speedup.

### 3.3 GitLab results

| Scenario         |    Median |       P95 |   Average | Fetches |
| ---------------- | --------: | --------: | --------: | ------: |
| Cached response  |  0.042 ms |  0.076 ms |  0.057 ms |       0 |
| Uncached request | 15.884 ms | 16.639 ms | 15.860 ms |     100 |

**Observations:**

1. All 100 cached requests were served without another fetch.
2. `forceRefresh` successfully bypassed the cache.
3. `cacheTtlMs: 0` prevented fresh responses from being stored.
4. Cached responses were cloned before being returned.

The cached response median was approximately 375 times lower than the uncached median under the benchmark conditions.

This is an illustrative controlled comparison, not a real-world GitLab API speedup.

### 3.4 API measurement conclusion

Both caching implementations successfully avoided repeated network calls for fresh cached responses.

The benchmark demonstrated:

- Cache hits do not require another API fetch.
- Forced refresh correctly bypasses fresh cached responses.
- GitHub supports conditional ETag revalidation.
- GitLab supports configurable cache TTLs.
- Both services protect cached response data through cloning.

The measurements validate caching behaviour and its potential benefit. Actual production latency improvements would require measurements against real authenticated GitHub and GitLab requests under representative network conditions.

## 4. PostgreSQL Performance Investigation

### 4.1 Existing index investigation

The existing Prisma schema and PostgreSQL indexes were inspected.

The investigation covered:

- Repository
- Issue
- PullRequest
- Activity
- SyncJob
- WebhookDelivery

Existing indexes were found for important access patterns, including:

- Repository ownership.
- Issue and pull request repository relationships.
- Activity user and creation time.
- Sync job status and scheduling.
- Webhook delivery status and retry scheduling.

The database schema was already up to date with its migrations.

### 4.2 Existing dataset observations

The inspected database contained relatively small tables:

| Table           | Approximate rows |
| --------------- | ---------------: |
| Repository      |               12 |
| Issue           |               12 |
| PullRequest     |                5 |
| Activity        |              101 |
| SyncJob         |               23 |
| WebhookDelivery |                3 |

These values represent the inspected development database, not expected production limits.

### 4.3 Repository query benchmark

A read-only repository lookup was measured using 30 iterations after 5 warm-up iterations.

| Measurement |   Result |
| ----------- | -------: |
| Median      | 2.356 ms |
| P95         | 4.484 ms |
| Average     | 2.816 ms |

These measurements include the application-to-database round trip.

### 4.4 EXPLAIN ANALYZE

The following query was inspected:

```sql
SELECT "id"
FROM "Repository"
WHERE "userId" = (
  SELECT "id"
  FROM "User"
  LIMIT 1
)
LIMIT 10;
```

PostgreSQL reported:

| Measurement                       |   Result |
| --------------------------------- | -------: |
| Planning time                     | 0.386 ms |
| Execution time                    | 0.101 ms |
| Repository rows returned          |        2 |
| Repository rows removed by filter |       10 |
| Shared buffer hits                |        2 |
| Shared buffer reads               |        0 |

The execution plan used sequential scans on the small User and Repository tables.

This is acceptable for the current dataset. A sequential scan is not inherently inefficient; PostgreSQL can choose it when scanning a small table is cheaper than using an index.

### 4.5 Indexing decision

**Decision: No new indexes were added.**

The existing dataset is small, and the inspected query completed quickly.

Adding indexes without evidence of a performance problem would introduce additional write and storage overhead without a demonstrated benefit.

The existing Prisma schema and database indexes were therefore retained unchanged.

## 5. Verification and Tests

### GitLab API service

The dedicated GitLab API service tests verified:

- Required access token and user ID validation.
- Cache reuse.
- User and account isolation.
- Response cloning.
- Cache expiration.
- Forced refresh.
- Failed response handling.
- Maximum cache entry eviction.

Result: **10 tests passed.**

### GitLab provider tests

| Test file                    |    Result |
| ---------------------------- | --------: |
| GitLab repository provider   | 13 passed |
| GitLab issue provider        | 15 passed |
| GitLab pull request provider | 30 passed |

The GitLab pull request provider tests include cache reuse and forced refresh behaviour.

### Pull request integration test

The integration test initially exposed interference between the new GitLab cache and its queued mock responses.

The test used the same user, token, and merge request path across scenarios that deliberately returned different simulated provider responses.

The test mock was corrected to use a distinct token for each connection lookup, isolating those scenarios through the existing cache key.

The targeted integration test was rerun:

`src/test/integration/pull-requests.integration.test.ts`

Result: **1 passed, 0 failed.**

The complete backend test suite was not rerun after this repair. Earlier, the full suite reported 150 passing tests and one failure caused by the integration-test cache interference.

Existing successful tests were not unnecessarily rerun.

## 6. Performance Review Triggers

The following are project-specific investigation thresholds, not mandatory index-creation thresholds.

| Table           | Suggested row count for reviewing performance |
| --------------- | --------------------------------------------: |
| Repository      |                                         1,000 |
| Issue           |                                        10,000 |
| PullRequest     |                                        10,000 |
| Activity        |                                        50,000 |
| SyncJob         |                                        10,000 |
| WebhookDelivery |                                        10,000 |

Performance should also be investigated when:

- A frequently used API endpoint consistently takes more than 200 ms.
- A database query consistently takes more than 100 ms.
- A common query scans thousands of rows to return only a small number.
- Database query plans show increasing execution time or inefficient access patterns as the dataset grows.

Crossing a row-count threshold should trigger measurement and investigation, not automatic index creation.

Any future index should be justified using actual query patterns, `EXPLAIN ANALYZE`, table growth, and measured performance.

## 7. Limitations

1. API benchmarks used mocked responses because authenticated GitHub and GitLab access tokens were unavailable.
2. The 8 ms network delay was simulated; observed timings also include runtime scheduling and service processing.
3. PostgreSQL measurements reflect the current local development database and its small dataset.
4. The benchmark does not establish production-scale throughput or concurrent-user performance.
5. In-process caches are local to a backend process and are not shared across multiple server instances.
6. Cache invalidation and freshness requirements should be reviewed as application usage grows.

## 8. Future Improvements

These improvements should be considered only when justified by actual application requirements.

- Measure real authenticated API latency when credentials are available.
- Review cache hit rates and API request volume in a production environment.
- Reassess cache TTLs based on freshness requirements and actual usage.
- Consider a shared persistent cache only if multiple backend instances or restart-related cache loss become meaningful problems.
- Revisit PostgreSQL indexes as table sizes and measured query times increase.
- Evaluate frequently used endpoints with representative data and realistic concurrency.

No Redis dependency or additional caching infrastructure was introduced for this implementation.

## 9. Final Conclusion

Day 23 established and measured in-process API caching for both GitHub and GitLab.

The controlled benchmark demonstrated that repeated requests for fresh cached responses avoid additional API fetches. GitHub's ETag revalidation and GitLab's configurable TTL and forced-refresh mechanisms were also verified.

GitHub issue and pull-request providers were integrated with the shared GitHub API service, while GitLab repository, issue, and pull-request providers were integrated with the new GitLab API service.

PostgreSQL query performance was investigated using actual local database measurements and `EXPLAIN ANALYZE`. Existing indexes were retained because the current dataset did not demonstrate a need for additional indexing.

The main engineering decision was to prioritize measurable improvements without adding unnecessary infrastructure or database complexity.

**Day 23 outcome:** API caching implementation, provider integration, targeted verification, performance measurement, and database index investigation completed.
