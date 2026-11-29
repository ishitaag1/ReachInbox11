import { query, withTransaction } from '../db/pool.js';
import { env } from '../config/env.js';
import { indexEmails, searchEmails } from '../lib/elastic.js';
import { logger } from '../lib/logger.js';
import { enqueueEmails } from '../queue/emailQueue.js';
import { planSchedule } from '../queue/rateLimiter.js';
import type { EmailRow, EmailStatus, SenderRow } from '../types.js';

export interface ScheduleInput {
  userId: string;
  sender: SenderRow;
  subject: string;
  body: string;
  recipients: string[];
  startAt: Date;
  delayMs: number;
  hourlyLimit: number;
  idempotencyKey?: string;
}

export interface BatchResult {
  batchId: string;
  total: number;
  firstSendAt: string;
  lastSendAt: string;
  duplicate: boolean;
}

const normalise = (emails: string[]) => [...new Set(emails.map((e) => e.trim().toLowerCase()).filter(Boolean))];

/**
 * 1. Persist batch + one row per recipient (single transaction).
 * 2. Enqueue one delayed BullMQ job per row (jobId = row id → idempotent).
 * 3. Index rows into Elasticsearch (best effort).
 *
 * If step 2 fails after the commit, the startup reconciler re-enqueues any
 * pending row that has no job, so nothing is ever lost.
 */
export async function scheduleBatch(input: ScheduleInput): Promise<BatchResult> {
  const recipients = normalise(input.recipients);
  const hourlyLimit = Math.min(input.hourlyLimit, env.MAX_EMAILS_PER_HOUR_PER_SENDER);
  const times = planSchedule(recipients.length, input.startAt.getTime(), input.delayMs, hourlyLimit);

  const { batchId, rows, duplicate } = await withTransaction(async (c) => {
    if (input.idempotencyKey) {
      const existing = await c.query<{ id: string }>('SELECT id FROM email_batches WHERE user_id = $1 AND idempotency_key = $2', [
        input.userId,
        input.idempotencyKey,
      ]);
      if (existing.rows[0]) {
        const r = await c.query<EmailRow>('SELECT * FROM emails WHERE batch_id = $1 ORDER BY scheduled_at', [existing.rows[0].id]);
        return { batchId: existing.rows[0].id, rows: r.rows, duplicate: true };
      }
    }
    const b = await c.query<{ id: string }>(
      `INSERT INTO email_batches (user_id, sender_id, subject, body, start_at, delay_ms, hourly_limit, total, idempotency_key)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
      [input.userId, input.sender.id, input.subject, input.body, input.startAt, input.delayMs, hourlyLimit, recipients.length, input.idempotencyKey ?? null],
    );
    const id = b.rows[0]!.id;
    // Bulk insert via UNNEST: one statement for thousands of recipients.
    const r = await c.query<EmailRow>(
      `INSERT INTO emails (batch_id, user_id, sender_id, to_email, subject, body, scheduled_at)
       SELECT $1, $2, $3, t.to_email, $4, $5, t.scheduled_at
       FROM UNNEST($6::text[], $7::timestamptz[]) AS t(to_email, scheduled_at)
       RETURNING *`,
      [id, input.userId, input.sender.id, input.subject, input.body, recipients, times.map((t) => new Date(t))],
    );
    return { batchId: id, rows: r.rows, duplicate: false };
  });

  if (!duplicate) {
    await enqueueEmails(
      rows.map((r) => ({ emailId: r.id, senderId: r.sender_id, userId: r.user_id, hourlyLimit, scheduledAt: r.scheduled_at })),
    );
    void indexEmails(rows, input.sender.email);
    logger.info({ batchId, count: rows.length }, 'batch scheduled');
  }

  const sorted = rows.map((r) => new Date(r.scheduled_at).getTime()).sort((a, b) => a - b);
  return {
    batchId,
    total: rows.length,
    firstSendAt: new Date(sorted[0] ?? input.startAt.getTime()).toISOString(),
    lastSendAt: new Date(sorted.at(-1) ?? input.startAt.getTime()).toISOString(),
    duplicate,
  };
}

export type EmailTab = 'scheduled' | 'sent';
export const TAB_STATUSES: Record<EmailTab, EmailStatus[]> = {
  scheduled: ['scheduled', 'rate_limited', 'sending'],
  sent: ['sent', 'failed'],
};

export interface EmailListItem {
  id: string;
  to: string;
  from: string;
  subject: string;
  preview: string;
  status: EmailStatus;
  scheduledAt: string;
  sentAt: string | null;
  error: string | null;
}

const preview = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160);

type ListRow = EmailRow & { sender_email: string };

const toItem = (r: ListRow): EmailListItem => ({
  id: r.id,
  to: r.to_email,
  from: r.sender_email,
  subject: r.subject,
  preview: preview(r.body),
  status: r.status,
  scheduledAt: new Date(r.scheduled_at).toISOString(),
  sentAt: r.sent_at ? new Date(r.sent_at).toISOString() : null,
  error: r.error,
});

export async function listEmails(userId: string, tab: EmailTab, limit: number, offset: number) {
  const order = tab === 'scheduled' ? 'e.scheduled_at ASC' : 'COALESCE(e.sent_at, e.failed_at, e.updated_at) DESC';
  const { rows } = await query<ListRow & { total: string }>(
    `SELECT e.*, s.email AS sender_email, COUNT(*) OVER() AS total
     FROM emails e JOIN senders s ON s.id = e.sender_id
     WHERE e.user_id = $1 AND e.status = ANY($2::email_status[])
     ORDER BY ${order} LIMIT $3 OFFSET $4`,
    [userId, TAB_STATUSES[tab], limit, offset],
  );
  return { items: rows.map(toItem), total: Number(rows[0]?.total ?? 0) };
}

export async function emailStats(userId: string) {
  const { rows } = await query<{ status: EmailStatus; count: string }>(
    'SELECT status, COUNT(*) AS count FROM emails WHERE user_id = $1 GROUP BY status',
    [userId],
  );
  const by = Object.fromEntries(rows.map((r) => [r.status, Number(r.count)])) as Partial<Record<EmailStatus, number>>;
  const sum = (s: EmailStatus[]) => s.reduce((acc, k) => acc + (by[k] ?? 0), 0);
  return { scheduled: sum(TAB_STATUSES.scheduled), sent: sum(TAB_STATUSES.sent), byStatus: by };
}

export async function getEmail(userId: string, id: string) {
  const { rows } = await query<ListRow & { sender_name: string }>(
    `SELECT e.*, s.email AS sender_email, s.name AS sender_name
     FROM emails e JOIN senders s ON s.id = e.sender_id WHERE e.id = $1 AND e.user_id = $2`,
    [id, userId],
  );
  const r = rows[0];
  if (!r) return null;
  return {
    ...toItem(r),
    body: r.body,
    fromName: r.sender_name,
    attempts: r.attempts,
    messageId: r.message_id,
    previewUrl: r.preview_url,
    createdAt: new Date(r.created_at).toISOString(),
  };
}

/** Full-text search through Elasticsearch; falls back to Postgres ILIKE if ES is unavailable. */
export async function search(userId: string, q: string, tab?: EmailTab) {
  const statuses = tab ? TAB_STATUSES[tab] : undefined;
  try {
    const docs = await searchEmails({ userId, q, statuses });
    if (docs.length === 0) return { items: [] as EmailListItem[], engine: 'elasticsearch' as const };
    const { rows } = await query<ListRow>(
      `SELECT e.*, s.email AS sender_email FROM emails e JOIN senders s ON s.id = e.sender_id
       WHERE e.user_id = $1 AND e.id = ANY($2::uuid[])`,
      [userId, docs.map((d) => d.id)],
    );
    // Keep ES relevance order, but show live status from Postgres.
    const byId = new Map(rows.map((r) => [r.id, r]));
    const items = docs
      .map((d) => byId.get(d.id))
      .filter((r): r is ListRow => Boolean(r) && (!statuses || statuses.includes(r!.status)))
      .map(toItem);
    return { items, engine: 'elasticsearch' as const };
  } catch (err) {
    logger.warn({ err: (err as Error).message }, 'elasticsearch search failed, falling back to postgres');
    const like = `%${q.replace(/[%_]/g, '\\$&')}%`;
    const { rows } = await query<ListRow>(
      `SELECT e.*, s.email AS sender_email FROM emails e JOIN senders s ON s.id = e.sender_id
       WHERE e.user_id = $1 AND ($2::email_status[] IS NULL OR e.status = ANY($2::email_status[]))
         AND (e.subject ILIKE $3 OR e.to_email ILIKE $3 OR e.body ILIKE $3)
       ORDER BY e.scheduled_at DESC LIMIT 50`,
      [userId, statuses ?? null, like],
    );
    return { items: rows.map(toItem), engine: 'postgres' as const };
  }
}
