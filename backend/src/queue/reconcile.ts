import { query } from '../db/pool.js';
import { docCount, ensureIndex, esEnabled, indexEmails } from '../lib/elastic.js';
import { logger } from '../lib/logger.js';
import type { EmailRow } from '../types.js';
import { emailQueue, enqueueEmails, jobIdFor } from './emailQueue.js';

/**
 * Restart safety net. BullMQ jobs already live in Redis (with AOF persistence),
 * so after a normal restart there is nothing to do: delayed jobs fire at their
 * original timestamp. This covers the rarer case where Redis lost data (or an
 * enqueue failed after the DB commit): any pending DB row without a job gets
 * re-enqueued with its *original* scheduled time. jobId = row id, so this is a
 * no-op for rows that already have a job.
 */
export async function reconcilePendingEmails(): Promise<number> {
  const { rows } = await query<EmailRow & { hourly_limit: number }>(
    `SELECT e.*, b.hourly_limit FROM emails e JOIN email_batches b ON b.id = e.batch_id
     WHERE e.status IN ('scheduled', 'rate_limited', 'sending')`,
  );
  const missing: typeof rows = [];
  for (const r of rows) {
    const job = await emailQueue.getJob(jobIdFor(r.id));
    if (!job) missing.push(r);
    else if (await job.isCompleted()) {
      // Job finished but row says pending (e.g. crash between SMTP and DB update would
      // have left 'sending'). Leave it alone: re-sending would risk a duplicate.
      continue;
    }
  }
  if (missing.length) {
    await enqueueEmails(
      missing.map((r) => ({ emailId: r.id, senderId: r.sender_id, userId: r.user_id, hourlyLimit: r.hourly_limit, scheduledAt: r.scheduled_at })),
    );
  }
  logger.info({ pending: rows.length, reEnqueued: missing.length }, 'startup reconciliation done');
  return missing.length;
}

/** Make sure the ES index exists and backfill it if it is empty (e.g. fresh ES container). */
export async function syncSearchIndex(): Promise<void> {
  if (!esEnabled) {
    logger.info('elasticsearch disabled: search uses postgres');
    return;
  }
  try {
    await ensureIndex();
    if ((await docCount()) > 0) return;
    const { rows } = await query<EmailRow & { sender_email: string }>(
      'SELECT e.*, s.email AS sender_email FROM emails e JOIN senders s ON s.id = e.sender_id',
    );
    for (let i = 0; i < rows.length; i += 1000) await indexEmails(rows.slice(i, i + 1000));
    if (rows.length) logger.info({ count: rows.length }, 'elasticsearch backfilled');
  } catch (err) {
    logger.warn({ err: (err as Error).message }, 'elasticsearch unavailable: search will fall back to postgres');
  }
}
