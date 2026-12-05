import 'dotenv/config';

import app from './app.js';
import { prisma } from './lib/prisma.js';

import {
  startSyncScheduler,
  stopSyncScheduler,
} from './services/synchronization/sync-scheduler.js';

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
    await stopSyncScheduler();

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
