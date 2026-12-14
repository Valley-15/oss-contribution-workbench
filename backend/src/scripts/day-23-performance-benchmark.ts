import { performance } from 'node:perf_hooks';

import { prisma } from '../lib/prisma.js';
import { requestGitHub } from '../services/github-api.service.js';
import { requestGitLab } from '../services/gitlab-api.service.js';

const ITERATIONS = 100;
const WARMUP_ITERATIONS = 10;
const SIMULATED_NETWORK_DELAY_MS = 8;

type FetchMode = 'ok' | 'not-modified';

type BenchmarkResult = {
  scenario: string;
  iterations: number;
  medianMs: number;
  p95Ms: number;
  averageMs: number;
  fetchesDuringMeasurement: number;
};

function percentile(sorted: number[], percent: number): number {
  const index = Math.min(
    sorted.length - 1,
    Math.ceil(sorted.length * percent) - 1,
  );

  return sorted[index] ?? 0;
}

async function measure(
  scenario: string,
  operation: () => Promise<unknown>,
  getFetchCount: () => number,
): Promise<BenchmarkResult> {
  // Warm up the service before collecting measurements.
  for (let index = 0; index < WARMUP_ITERATIONS; index++) {
    await operation();
  }

  const fetchesBefore = getFetchCount();
  const samples: number[] = [];

  for (let index = 0; index < ITERATIONS; index++) {
    const startedAt = performance.now();

    await operation();

    samples.push(performance.now() - startedAt);
  }

  const fetchesDuringMeasurement = getFetchCount() - fetchesBefore;

  const sorted = [...samples].sort((a, b) => a - b);

  const averageMs =
    samples.reduce((total, value) => total + value, 0) / samples.length;

  return {
    scenario,
    iterations: ITERATIONS,
    medianMs: percentile(sorted, 0.5),
    p95Ms: percentile(sorted, 0.95),
    averageMs,
    fetchesDuringMeasurement,
  };
}

function createMockFetch(getMode: () => FetchMode) {
  let requestCount = 0;

  const mockFetch: typeof fetch = async () => {
    requestCount++;

    // Simulate a predictable network delay.
    await new Promise((resolve) =>
      setTimeout(resolve, SIMULATED_NETWORK_DELAY_MS),
    );

    if (getMode() === 'not-modified') {
      return new Response(null, {
        status: 304,
        headers: {
          ETag: '"day-23-benchmark-etag"',
        },
      });
    }

    return new Response(
      JSON.stringify({
        value: 'day-23-benchmark-data',
      }),
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          ETag: '"day-23-benchmark-etag"',
        },
      },
    );
  };

  return {
    fetch: mockFetch,
    getRequestCount: () => requestCount,
  };
}

async function runGitHubBenchmark(): Promise<BenchmarkResult[]> {
  console.log('\n========== GITHUB API BENCHMARK ==========');

  const originalFetch = globalThis.fetch;

  let mode: FetchMode = 'ok';

  const mock = createMockFetch(() => mode);

  globalThis.fetch = mock.fetch;

  try {
    const options = {
      accessToken: 'day-23-github-benchmark-token',
      userId: 'day-23-github-benchmark-user',
    };

    const cachePath = '/repos/benchmark/cache-hit';
    const freshPath = '/repos/benchmark/forced-refresh';
    const revalidationPath = '/repos/benchmark/etag-revalidation';

    // Prime the cache before measuring cache hits.
    await requestGitHub(cachePath, options);

    const cacheHit = await measure(
      'GitHub cached response',
      () => requestGitHub(cachePath, options),
      mock.getRequestCount,
    );

    // Force a network request. The mock returns HTTP 200.
    const forcedRefresh = await measure(
      'GitHub forced refresh (HTTP 200)',
      () =>
        requestGitHub(freshPath, {
          ...options,
          forceRefresh: true,
        }),
      mock.getRequestCount,
    );

    // Prime a separate cache entry for ETag revalidation.
    mode = 'ok';

    await requestGitHub(revalidationPath, options);

    // Simulate GitHub confirming that the cached representation
    // has not changed by returning HTTP 304.
    mode = 'not-modified';

    const etagRevalidation = await measure(
      'GitHub ETag revalidation (HTTP 304)',
      () =>
        requestGitHub(revalidationPath, {
          ...options,
          forceRefresh: true,
        }),
      mock.getRequestCount,
    );

    return [cacheHit, forcedRefresh, etagRevalidation];
  } finally {
    globalThis.fetch = originalFetch;
  }
}

async function runGitLabBenchmark(): Promise<BenchmarkResult[]> {
  console.log('\n========== GITLAB API BENCHMARK ==========');

  const originalFetch = globalThis.fetch;

  const mock = createMockFetch(() => 'ok');

  globalThis.fetch = mock.fetch;

  try {
    const options = {
      accessToken: 'day-23-gitlab-benchmark-token',
      userId: 'day-23-gitlab-benchmark-user',
    };

    const cachePath = '/projects/benchmark/cache-hit';
    const freshPath = '/projects/benchmark/uncached-request';

    // Prime the cache before measuring cache hits.
    await requestGitLab(cachePath, options);

    const cacheHit = await measure(
      'GitLab cached response',
      () => requestGitLab(cachePath, options),
      mock.getRequestCount,
    );

    // forceRefresh bypasses the cache.
    // cacheTtlMs: 0 prevents fresh responses from being stored.
    const uncachedRequest = await measure(
      'GitLab uncached request',
      () =>
        requestGitLab(freshPath, {
          ...options,
          forceRefresh: true,
          cacheTtlMs: 0,
        }),
      mock.getRequestCount,
    );

    return [cacheHit, uncachedRequest];
  } finally {
    globalThis.fetch = originalFetch;
  }
}

async function runDatabaseBenchmark(): Promise<void> {
  console.log('\n========== POSTGRESQL BENCHMARK ==========');

  // Read-only query: no application records are modified.
  const repositoryQuery = `
    SELECT "id"
    FROM "Repository"
    WHERE "userId" = (
      SELECT "id"
      FROM "User"
      LIMIT 1
    )
    LIMIT 10
  `;

  const operation = async () => {
    return prisma.$queryRawUnsafe<unknown[]>(repositoryQuery);
  };

  const samples: number[] = [];

  const warmupIterations = 5;
  const measuredIterations = 30;

  for (let index = 0; index < warmupIterations; index++) {
    await operation();
  }

  for (let index = 0; index < measuredIterations; index++) {
    const startedAt = performance.now();

    await operation();

    samples.push(performance.now() - startedAt);
  }

  const sorted = [...samples].sort((a, b) => a - b);

  const averageMs =
    samples.reduce((total, value) => total + value, 0) / samples.length;

  console.log('\nRepository lookup query:');
  console.table([
    {
      iterations: measuredIterations,
      medianMs: percentile(sorted, 0.5),
      p95Ms: percentile(sorted, 0.95),
      averageMs,
    },
  ]);

  // Ask PostgreSQL to execute and explain the same query.
  const explainQuery = `
    EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
    ${repositoryQuery}
  `;

  const explainResult = await prisma.$queryRawUnsafe<unknown[]>(explainQuery);

  console.log('\nPostgreSQL EXPLAIN ANALYZE result:');
  console.log(JSON.stringify(explainResult, null, 2));
}

async function main(): Promise<void> {
  console.log('Day 23 — Performance Measurement');
  console.log('================================');
  console.log(`API iterations: ${ITERATIONS}`);
  console.log(`Warm-up iterations: ${WARMUP_ITERATIONS}`);
  console.log(`Simulated network delay: ${SIMULATED_NETWORK_DELAY_MS} ms`);

  try {
    const githubResults = await runGitHubBenchmark();
    const gitlabResults = await runGitLabBenchmark();

    console.log('\n========== API RESULTS ==========');
    console.table([...githubResults, ...gitlabResults]);

    await runDatabaseBenchmark();

    console.log('\n========== BENCHMARK COMPLETED ==========');
    console.log('All API measurements used mocked responses.');
    console.log('PostgreSQL measurements used the configured database.');
    console.log('No application records were modified.');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error('\nPerformance benchmark failed:', error);
  process.exitCode = 1;
});
