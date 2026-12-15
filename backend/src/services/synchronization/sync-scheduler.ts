import { logSanitizedError } from '../../lib/safe-error-logger.js';
import {
  discoverSyncJobs,
  claimDueSyncJobs,
  recoverStaleSyncJobs,
} from './sync-job.service.js';

import { executeSyncJob } from './sync-worker.js';
import { processGitHubWebhookDeliveries } from '../webhooks/github-webhook-processor.js';
import { processGitLabWebhookDeliveries } from '../webhooks/gitlab-webhook-processor.js';

const SCHEDULER_INTERVAL_MS = 60 * 1000;
const JOB_BATCH_SIZE = 3;

let schedulerTimer: ReturnType<typeof setInterval> | null = null;
let isProcessing = false;
let activeProcessing: Promise<void> | null = null;
let isShuttingDown = false;

async function processSyncJobs(): Promise<void> {
  if (isProcessing || isShuttingDown) {
    return;
  }

  isProcessing = true;

  const processing = (async () => {
    // Process GitHub webhook deliveries independently.
    // A webhook processing failure must not stop normal synchronization.
    try {
      await processGitHubWebhookDeliveries();
    } catch (error) {
      logSanitizedError(
        'GitHub webhook processor encountered an error:',
        error,
      );
    }

    // Process GitLab webhook deliveries independently.
    // A webhook processing failure must not stop normal synchronization.
    try {
      await processGitLabWebhookDeliveries();
    } catch (error) {
      logSanitizedError(
        'GitLab webhook processor encountered an error:',
        error,
      );
    }

    // Continue with the existing synchronization workflow.
    try {
      const discovered = await discoverSyncJobs();

      if (discovered > 0) {
        console.info(`Discovered ${discovered} new synchronization jobs.`);
      }

      const recovered = await recoverStaleSyncJobs();

      if (recovered > 0) {
        console.warn(`Recovered ${recovered} abandoned synchronization jobs.`);
      }

      const jobs = await claimDueSyncJobs(JOB_BATCH_SIZE);

      if (jobs.length === 0) {
        return;
      }

      console.info(`Processing ${jobs.length} synchronization jobs.`);

      await Promise.all(jobs.map((job) => executeSyncJob(job)));
    } catch (error) {
      logSanitizedError(
        'Synchronization scheduler encountered an error:',
        error,
      );
    }
  })();

  activeProcessing = processing;

  try {
    await processing;
  } finally {
    isProcessing = false;
    activeProcessing = null;
  }
}

export function startSyncScheduler(): void {
  if (schedulerTimer) {
    console.warn('Synchronization scheduler is already running.');
    return;
  }

  console.info('Starting synchronization scheduler.');

  // Run once immediately instead of waiting for the first interval.
  void processSyncJobs();

  schedulerTimer = setInterval(() => {
    void processSyncJobs();
  }, SCHEDULER_INTERVAL_MS);
}

export async function stopSyncScheduler(): Promise<void> {
  isShuttingDown = true;

  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }

  if (activeProcessing) {
    console.info('Waiting for active synchronization jobs to finish.');
    await activeProcessing;
  }

  console.info('Synchronization scheduler stopped.');
}
