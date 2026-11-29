/**
 * Standalone worker process: `npm run dev:worker` / `npm run start:worker`.
 * Run as many of these as you like (on one or many machines); concurrency,
 * the send-gap limiter and the hourly counters are all coordinated via Redis.
 */
import { migrate } from './db/migrate.js';
import { pool } from './db/pool.js';
import { logger } from './lib/logger.js';
import { closeTransporters } from './lib/mailer.js';
import { redis } from './lib/redis.js';
import { startWorker } from './queue/worker.js';

async function main() {
  await migrate();
  const worker = startWorker();

  const shutdown = async (signal: string) => {
    logger.info({ signal }, 'worker shutting down (waiting for active jobs)');
    await worker.close();
    await closeTransporters();
    await redis.quit();
    await pool.end();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((err) => {
  logger.error(err, 'failed to start worker');
  process.exit(1);
});
