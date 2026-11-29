import type { Worker } from 'bullmq';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { migrate } from './db/migrate.js';
import { pool } from './db/pool.js';
import { logger } from './lib/logger.js';
import { closeTransporters } from './lib/mailer.js';
import { redis } from './lib/redis.js';
import { emailQueue } from './queue/emailQueue.js';
import { reconcilePendingEmails, syncSearchIndex } from './queue/reconcile.js';
import { startWorker } from './queue/worker.js';

async function main() {
  await migrate();
  await reconcilePendingEmails();
  void syncSearchIndex();

  let worker: Worker | undefined;
  if (env.RUN_WORKER_IN_API) worker = startWorker();

  const server = createApp().listen(env.PORT, () => {
    logger.info(`API listening on ${env.API_URL} (Bull Board: ${env.API_URL}/admin/queues)`);
  });

  // Graceful shutdown: stop taking HTTP traffic, let in-flight jobs finish,
  // then close connections. Delayed jobs simply stay in Redis for next boot.
  const shutdown = async (signal: string) => {
    logger.info({ signal }, 'shutting down');
    server.close();
    await worker?.close();
    await emailQueue.close();
    await closeTransporters();
    await redis.quit();
    await pool.end();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((err) => {
  logger.error(err, 'failed to start API');
  process.exit(1);
});
