import { Worker } from 'bullmq';
import { env } from '../config/env.js';
import { logger } from '../lib/logger.js';
import { createRedis } from '../lib/redis.js';
import type { SendEmailJobData } from '../types.js';
import { EMAIL_QUEUE } from './emailQueue.js';
import { processSendEmail, type ProcessResult } from './processor.js';

export function startWorker(): Worker<SendEmailJobData, ProcessResult> {
  const worker = new Worker<SendEmailJobData, ProcessResult>(EMAIL_QUEUE, processSendEmail, {
    connection: createRedis(),
    // Parallel jobs per process. Safe because each job atomically claims its DB
    // row and the hourly counter is an atomic Redis Lua script.
    concurrency: env.WORKER_CONCURRENCY,
    // Global (Redis-backed, shared by every worker process) throttle:
    // at most 1 job starts per MIN_DELAY_BETWEEN_EMAILS_MS.
    limiter: env.MIN_DELAY_BETWEEN_EMAILS_MS > 0 ? { max: 1, duration: env.MIN_DELAY_BETWEEN_EMAILS_MS } : undefined,
  });

  worker.on('ready', () =>
    logger.info(
      { concurrency: env.WORKER_CONCURRENCY, minDelayMs: env.MIN_DELAY_BETWEEN_EMAILS_MS, maxPerHourPerSender: env.MAX_EMAILS_PER_HOUR_PER_SENDER },
      'email worker ready',
    ),
  );
  worker.on('failed', (job, err) => logger.warn({ jobId: job?.id, attemptsMade: job?.attemptsMade, err: err.message }, 'job failed'));
  worker.on('error', (err) => logger.error({ err: err.message }, 'worker error'));
  return worker;
}
