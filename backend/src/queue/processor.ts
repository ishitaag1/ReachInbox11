import { DelayedError, type Job } from 'bullmq';
import { env } from '../config/env.js';
import { query } from '../db/pool.js';
import { updateEmailDoc } from '../lib/elastic.js';
import { logger } from '../lib/logger.js';
import { sendMail } from '../lib/mailer.js';
import { redis } from '../lib/redis.js';
import { notifyRateLimitHit } from '../services/slackService.js';
import { getSender } from '../services/senderService.js';
import type { EmailRow, SendEmailJobData } from '../types.js';
import { HourlyRateLimiter, nextWindowTimestamp, windowStart } from './rateLimiter.js';

const limiter = new HourlyRateLimiter(redis);

/** A row stuck in `sending` longer than this is assumed to belong to a crashed worker. */
const STALE_SENDING_MS = 60_000;

export type ProcessResult =
  | { outcome: 'sent'; messageId: string; previewUrl: string | null }
  | { outcome: 'skipped'; reason: string };

async function loadEmail(id: string): Promise<EmailRow | null> {
  const { rows } = await query<EmailRow>('SELECT * FROM emails WHERE id = $1', [id]);
  return rows[0] ?? null;
}

async function postponeForRateLimit(job: Job<SendEmailJobData>, token: string | undefined, email: EmailRow, limit: number, senderEmail: string, win: number) {
  const now = Date.now();
  const nextAt = nextWindowTimestamp(now, new Date(email.scheduled_at).getTime());

  await query(`UPDATE emails SET status = 'rate_limited', scheduled_at = $2, updated_at = now() WHERE id = $1 AND status IN ('scheduled', 'rate_limited')`, [
    email.id,
    new Date(nextAt),
  ]);
  void updateEmailDoc(email.id, { status: 'rate_limited', scheduledAt: new Date(nextAt).toISOString() });

  // Fire exactly one Slack alert per sender per hour window, no matter how many
  // workers/jobs observe the limit at the same time (Redis SET NX).
  if (await limiter.markLimitNotified(email.sender_id, win)) {
    const { rows } = await query<{ n: string }>(
      `SELECT COUNT(*) AS n FROM emails WHERE sender_id = $1 AND status IN ('scheduled', 'rate_limited') AND scheduled_at < $2`,
      [email.sender_id, new Date(windowStart(win + 1) + 3_600_000)],
    );
    const sent = await notifyRateLimitHit({
      userId: email.user_id,
      senderEmail,
      limit,
      nextWindowAt: new Date(windowStart(win + 1)),
      pending: Number(rows[0]?.n ?? 0),
    });
    logger.info({ sender: senderEmail, slack: sent ? 'sent' : 'not connected / failed' }, 'hourly limit reached');
  }

  // Not a failure: move the job back to "delayed" without consuming an attempt.
  await job.moveToDelayed(nextAt, token);
  throw new DelayedError();
}

export async function processSendEmail(job: Job<SendEmailJobData>, token?: string): Promise<ProcessResult> {
  const { emailId, senderId } = job.data;
  const email = await loadEmail(emailId);
  if (!email) return { outcome: 'skipped', reason: 'email row no longer exists' };

  // Idempotency guard #1: never send something that is already finished.
  if (email.status === 'sent' || email.status === 'failed') return { outcome: 'skipped', reason: `already ${email.status}` };

  // A live worker is mid-send on this row (e.g. stalled-job recovery raced it): check back shortly.
  if (email.status === 'sending' && email.locked_at && Date.now() - new Date(email.locked_at).getTime() < STALE_SENDING_MS) {
    await job.moveToDelayed(Date.now() + STALE_SENDING_MS, token);
    throw new DelayedError();
  }

  const sender = await getSender(senderId);
  if (!sender) {
    await query(`UPDATE emails SET status = 'failed', failed_at = now(), error = 'sender deleted', updated_at = now() WHERE id = $1`, [emailId]);
    return { outcome: 'skipped', reason: 'sender deleted' };
  }

  // Hourly cap per sender (Redis counter keyed by sender + hour window).
  const limit = Math.min(job.data.hourlyLimit || env.MAX_EMAILS_PER_HOUR_PER_SENDER, env.MAX_EMAILS_PER_HOUR_PER_SENDER);
  const slot = await limiter.reserve(senderId, limit);
  if (!slot.ok) await postponeForRateLimit(job, token, email, limit, sender.email, slot.window);

  // Idempotency guard #2: atomically claim the row. Only one worker can win this
  // UPDATE, so parallel workers / duplicate deliveries can never double-send.
  const claim = await query<EmailRow>(
    `UPDATE emails SET status = 'sending', locked_at = now(), attempts = attempts + 1, updated_at = now()
     WHERE id = $1 AND (status IN ('scheduled', 'rate_limited') OR (status = 'sending' AND locked_at < now() - ($2 || ' milliseconds')::interval))
     RETURNING *`,
    [emailId, String(STALE_SENDING_MS)],
  );
  if (claim.rowCount === 0) {
    await limiter.release(senderId, slot.window);
    return { outcome: 'skipped', reason: 'claimed by another worker' };
  }

  try {
    const info = await sendMail(sender, { to: email.to_email, subject: email.subject, html: email.body, emailId });
    const sentAt = new Date();
    await query(
      `UPDATE emails SET status = 'sent', sent_at = $2, message_id = $3, preview_url = $4, error = NULL, locked_at = NULL, updated_at = now() WHERE id = $1`,
      [emailId, sentAt, info.messageId, info.previewUrl],
    );
    void updateEmailDoc(emailId, { status: 'sent', sentAt: sentAt.toISOString() });
    logger.info({ emailId, to: email.to_email, preview: info.previewUrl }, 'email sent');
    return { outcome: 'sent', ...info };
  } catch (err) {
    const message = (err as Error).message;
    await limiter.release(senderId, slot.window);
    const maxAttempts = job.opts.attempts ?? 1;
    const finalAttempt = job.attemptsMade + 1 >= maxAttempts;
    if (finalAttempt) {
      await query(`UPDATE emails SET status = 'failed', failed_at = now(), error = $2, locked_at = NULL, updated_at = now() WHERE id = $1`, [emailId, message]);
      void updateEmailDoc(emailId, { status: 'failed' });
    } else {
      await query(`UPDATE emails SET status = 'scheduled', error = $2, locked_at = NULL, updated_at = now() WHERE id = $1`, [emailId, message]);
    }
    logger.warn({ emailId, attempt: job.attemptsMade + 1, maxAttempts, err: message }, 'send failed');
    throw err; // BullMQ retries with exponential backoff until attempts are exhausted.
  }
}
