import { Client } from '@elastic/elasticsearch';
import { env } from '../config/env.js';
import { logger } from './logger.js';
import type { EmailRow } from '../types.js';

/** Elasticsearch is optional: with ELASTICSEARCH_URL empty, search falls back to Postgres. */
export const esEnabled = env.ELASTICSEARCH_URL.trim() !== '';
const client = esEnabled ? new Client({ node: env.ELASTICSEARCH_URL, requestTimeout: 3000, maxRetries: 1 }) : null;

function es(): Client {
  if (!client) throw new Error('elasticsearch disabled (ELASTICSEARCH_URL is empty)');
  return client;
}
const index = env.ELASTICSEARCH_INDEX;

export interface EmailDoc {
  id: string;
  userId: string;
  batchId: string;
  senderEmail?: string;
  to: string;
  subject: string;
  body: string;
  status: string;
  scheduledAt: string;
  sentAt: string | null;
  updatedAt: string;
}

const stripHtml = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

export function toDoc(row: EmailRow, senderEmail?: string): EmailDoc {
  return {
    id: row.id,
    userId: row.user_id,
    batchId: row.batch_id,
    senderEmail,
    to: row.to_email,
    subject: row.subject,
    body: stripHtml(row.body),
    status: row.status,
    scheduledAt: new Date(row.scheduled_at).toISOString(),
    sentAt: row.sent_at ? new Date(row.sent_at).toISOString() : null,
    updatedAt: new Date().toISOString(),
  };
}

export async function ensureIndex(): Promise<void> {
  const exists = await es().indices.exists({ index });
  if (exists) return;
  await es().indices.create({
    index,
    mappings: {
      properties: {
        id: { type: 'keyword' },
        userId: { type: 'keyword' },
        batchId: { type: 'keyword' },
        senderEmail: { type: 'keyword' },
        to: { type: 'text', fields: { raw: { type: 'keyword' } }, analyzer: 'simple' },
        subject: { type: 'text' },
        body: { type: 'text' },
        status: { type: 'keyword' },
        scheduledAt: { type: 'date' },
        sentAt: { type: 'date' },
        updatedAt: { type: 'date' },
      },
    },
  });
  logger.info({ index }, 'elasticsearch index created');
}

/**
 * Indexing is best-effort: Postgres is the source of truth, so an ES outage must
 * never block scheduling or sending. Failures are logged and the startup
 * backfill re-syncs everything.
 */
export async function indexEmails(rows: EmailRow[], senderEmail?: string): Promise<void> {
  if (rows.length === 0 || !esEnabled) return;
  try {
    const operations = rows.flatMap((r) => [{ index: { _index: index, _id: r.id } }, toDoc(r, senderEmail)]);
    const res = await es().bulk({ operations, refresh: false });
    if (res.errors) logger.warn('elasticsearch bulk index reported item errors');
  } catch (err) {
    logger.warn({ err: (err as Error).message }, 'elasticsearch bulk index failed');
  }
}

export async function updateEmailDoc(id: string, partial: Partial<EmailDoc>): Promise<void> {
  if (!esEnabled) return;
  try {
    await es().update({ index, id, doc: { ...partial, updatedAt: new Date().toISOString() }, retry_on_conflict: 3 });
  } catch (err) {
    logger.warn({ err: (err as Error).message, id }, 'elasticsearch update failed');
  }
}

export async function searchEmails(params: { userId: string; q: string; statuses?: string[]; size?: number }) {
  const filter: object[] = [{ term: { userId: params.userId } }];
  if (params.statuses?.length) filter.push({ terms: { status: params.statuses } });
  const res = await es().search<EmailDoc>({
    index,
    size: params.size ?? 50,
    query: {
      bool: {
        filter,
        must: [
          {
            multi_match: {
              query: params.q,
              fields: ['subject^3', 'to^2', 'body', 'senderEmail'],
              type: 'bool_prefix',
              fuzziness: 'AUTO',
            },
          },
        ],
      },
    },
    sort: [{ _score: { order: 'desc' } }, { scheduledAt: { order: 'desc' } }],
  });
  return res.hits.hits.map((h) => h._source!).filter(Boolean);
}

export async function docCount(): Promise<number> {
  const res = await es().count({ index });
  return res.count;
}
