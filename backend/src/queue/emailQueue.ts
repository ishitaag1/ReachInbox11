import { Queue } from 'bullmq';
import { redis } from '../lib/redis.js';
import { env } from '../config/env.js';
import type { SendEmailJobData } from '../types.js';

export const EMAIL_QUEUE = 'email-send';

export const emailQueue = new Queue<SendEmailJobData>(EMAIL_QUEUE, {
  connection: redis,
  defaultJobOptions: {
    attempts: env.SEND_MAX_ATTEMPTS,
    backoff: { type: 'exponential', delay: 10_000 },
    // Keep history around so the Bull Board shows it, but bound memory.
    removeOnComplete: { age: 7 * 24 * 3600, count: 10_000 },
    removeOnFail: { age: 14 * 24 * 3600 },
  },
});

/** jobId == email row id. BullMQ ignores an add() whose jobId already exists, which
 *  makes enqueueing idempotent (double-clicks, retries, restart reconciliation). */
export const jobIdFor = (emailId: string) => `email-${emailId}`;

export interface EnqueueItem {
  emailId: string;
  senderId: string;
  userId: string;
  hourlyLimit: number;
  scheduledAt: Date;
}

export async function enqueueEmails(items: EnqueueItem[]): Promise<void> {
  const now = Date.now();
  // addBulk is a single Redis round-trip per chunk: 1000+ emails schedule in milliseconds.
  for (let i = 0; i < items.length; i += 500) {
    const chunk = items.slice(i, i + 500);
    await emailQueue.addBulk(
      chunk.map((it) => ({
        name: 'send',
        data: { emailId: it.emailId, senderId: it.senderId, userId: it.userId, hourlyLimit: it.hourlyLimit },
        opts: { jobId: jobIdFor(it.emailId), delay: Math.max(0, it.scheduledAt.getTime() - now) },
      })),
    );
  }
}
