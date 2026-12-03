import express from 'express';
import cors from 'cors';
import apiRouter from './routes/api.js';
import { logger } from './middleware/logger.js';
import { sessionMiddleware } from './middleware/session.js';
import { errorHandler } from './middleware/error-handler.js';
import { csrfProtection } from './middleware/csrf-protection.js';

import {
  startSyncScheduler,
  stopSyncScheduler,
} from './services/synchronization/sync-scheduler.js';
import { prisma } from './lib/prisma.js';
import webhookRouter from './routes/webhook.routes.js';

const app = express();

app.use(logger);

app.use(
  cors({
    origin: 'http://localhost:3000',
    credentials: true,
  }),
);

// Provider webhooks are public endpoints authenticated by their signatures/tokens.
app.use(
  '/api/webhooks',
  express.raw({
    type: 'application/json',
    limit: '1mb',
  }),
  webhookRouter,
);

app.use('/api/v1', csrfProtection);

app.use(express.json());
app.use(sessionMiddleware);

app.use('/api/v1', apiRouter);

app.use(errorHandler);

const server = app.listen(3001, () => {
  console.log('API running on http://localhost:3001');

  startSyncScheduler();
});

let isShuttingDown = false;

async function shutdown(signal: string): Promise<void> {
  if (isShuttingDown) {
    return;
  }

  isShuttingDown = true;

  console.log(`${signal} received. Shutting down gracefully...`);

  const serverClosed = new Promise<void>((resolve, reject) => {
    server.close((error) => {
      if (error) {
        reject(error);
      } else {
        resolve();
      }
    });
  });

  try {
    // Stop new scheduler cycles and wait for the active batch.
    await stopSyncScheduler();

    // Wait for existing HTTP connections to close.
    await serverClosed;

    await prisma.$disconnect();

    console.log('Database connection closed.');
  } catch (error) {
    console.error('Error during graceful shutdown:', error);
    process.exitCode = 1;
  }
}

process.on('SIGINT', () => {
  void shutdown('SIGINT');
});

process.on('SIGTERM', () => {
  void shutdown('SIGTERM');
});
