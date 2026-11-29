/**
 * Load demo: schedules N emails (default 1000) for the same moment, from the
 * first user's first sender, so you can watch the global send gap and the
 * per-sender hourly limit kick in (Bull Board + dashboard + Slack alert).
 *
 *   npm run demo:load -- 1000 50     # 1000 emails, hourly limit 50
 */
import { pool, query } from '../src/db/pool.js';
import { redis } from '../src/lib/redis.js';
import { emailQueue } from '../src/queue/emailQueue.js';
import { scheduleBatch } from '../src/services/emailService.js';
import type { SenderRow } from '../src/types.js';

const count = Number(process.argv[2] ?? 1000);
const hourlyLimit = Number(process.argv[3] ?? 50);

const { rows } = await query<SenderRow>('SELECT * FROM senders ORDER BY created_at LIMIT 1');
const sender = rows[0];
if (!sender) throw new Error('No sender found: log in once through the dashboard first.');

const recipients = Array.from({ length: count }, (_, i) => `lead${i + 1}@example.com`);
const started = Date.now();
const res = await scheduleBatch({
  userId: sender.user_id,
  sender,
  subject: `Load test ${new Date().toISOString()}`,
  body: '<p>Hello from the ReachInbox load test.</p>',
  recipients,
  startAt: new Date(),
  delayMs: 0, // everything "at the same time": throttling is left to the limiter
  hourlyLimit,
});
console.log(`Scheduled ${res.total} emails in ${Date.now() - started} ms (batch ${res.batchId}).`);
console.log(`Planned window: ${res.firstSendAt} -> ${res.lastSendAt}`);
await emailQueue.close();
await redis.quit();
await pool.end();
