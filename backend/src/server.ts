import 'dotenv/config';

import type { Server } from 'node:http';

import { validateEnvironment } from './config/environment.js';

import { logSanitizedError } from './lib/safe-error-logger.js';

let server: Server | null = null;
let isShuttingDown = false;

let disconnectPrisma: (() => Promise<void>) | null = null;
let closeRedisConnection: (() => Promise<void>) | null = null;
let stopScheduler: (() => Promise<void>) | null = null;

async function shutdown(signal: string): Promise<void> {
  if (isShuttingDown) {
    return;
  }

  isShuttingDown = true;

  console.log(`${signal} received. Shutting down gracefully...`);

  try {
    if (stopScheduler) {
      await stopScheduler();
    }

    if (server?.listening) {
      await new Promise<void>((resolve, reject) => {
        server!.close((error) => {
          if (error) {
            reject(error);
          } else {
            resolve();
          }
        });
      });
    }

    if (closeRedisConnection) {
      await closeRedisConnection();
    }

    if (disconnectPrisma) {
      await disconnectPrisma();
    }

    console.log('Redis and database connections closed.');
  } catch (error) {
    logSanitizedError('Error during graceful shutdown:', error);
    process.exitCode = 1;
  }
}

process.on('SIGINT', () => {
  void shutdown('SIGINT');
});

process.on('SIGTERM', () => {
  void shutdown('SIGTERM');
});

async function startServer(): Promise<void> {
  // Validate configuration before loading modules that depend on environment variables.
  validateEnvironment();

  // Load application dependencies only after environment validation succeeds.
  const [database, redis, scheduler] = await Promise.all([
    import('./lib/prisma.js'),
    import('./lib/redis.js'),
    import('./services/synchronization/sync-scheduler.js'),
  ]);

  disconnectPrisma = () => database.prisma.$disconnect();
  closeRedisConnection = redis.closeRedis;
  stopScheduler = scheduler.stopSyncScheduler;

  // Connect Redis before importing the application and its rate-limit stores.
  await redis.connectRedis();

  if (isShuttingDown) {
    await redis.closeRedis();
    await database.prisma.$disconnect();
    return;
  }

  // Dynamic import ensures Redis is connected before rate-limit store initialization.
  const { default: app } = await import('./app.js');

  if (isShuttingDown) {
    await redis.closeRedis();
    await database.prisma.$disconnect();
    return;
  }

  const port = Number(process.env.PORT) || 3001;
  const host = '0.0.0.0';

  server = app.listen(port, host, () => {
    console.log(`API server listening on ${host}:${port}`);

    scheduler.startSyncScheduler();
  });
}

void startServer().catch(async (error: unknown) => {
  logSanitizedError('Failed to start API server:', error);

  try {
    if (closeRedisConnection) {
      await closeRedisConnection();
    }

    if (disconnectPrisma) {
      await disconnectPrisma();
    }
  } catch (shutdownError) {
    logSanitizedError('Startup cleanup failed:', shutdownError);
  }

  process.exitCode = 1;
});
