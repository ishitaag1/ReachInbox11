import 'dotenv/config';
import { z } from 'zod';

const bool = z
  .string()
  .optional()
  .transform((v) => v === 'true' || v === '1');

// On Render, RENDER_EXTERNAL_URL is the service's public https URL. When the API
// and the built dashboard are served from that one service, it is the default
// for both API_URL and FRONTEND_URL, so no URL has to be typed in by hand.
const renderUrl = process.env.RENDER_EXTERNAL_URL;

const schema = z.object({
  NODE_ENV: z.string().default('development'),
  PORT: z.coerce.number().default(4000),

  /** Where the React dashboard lives. Used for post-login redirects and CORS. */
  FRONTEND_URL: z.string().default(renderUrl ?? 'http://localhost:5173'),
  /** Public base URL of this API. Used to build OAuth redirect URIs. */
  API_URL: z.string().default(renderUrl ?? 'http://localhost:4000'),

  DATABASE_URL: z.string().default('postgres://reachinbox:reachinbox@localhost:5432/reachinbox'),
  REDIS_URL: z.string().default('redis://localhost:6379'),
  /** Set to an empty string to run without Elasticsearch (search then uses Postgres). */
  ELASTICSEARCH_URL: z.string().default('http://localhost:9200'),
  ELASTICSEARCH_INDEX: z.string().default('emails'),

  JWT_SECRET: z.string().min(16, 'JWT_SECRET must be at least 16 characters'),

  GOOGLE_CLIENT_ID: z.string().default(''),
  GOOGLE_CLIENT_SECRET: z.string().default(''),

  SLACK_CLIENT_ID: z.string().default(''),
  SLACK_CLIENT_SECRET: z.string().default(''),
  /**
   * Must be HTTPS for Slack (use an ngrok / cloudflared tunnel in local dev).
   * Defaults to `${API_URL}/auth/slack/callback` when API_URL is HTTPS (e.g. on Render).
   */
  SLACK_REDIRECT_URI: z.string().default(''),

  // ---- Throughput controls (all configurable, nothing hard-coded) ----
  /** How many jobs one worker process may run in parallel. */
  WORKER_CONCURRENCY: z.coerce.number().int().positive().default(5),
  /** Minimum gap between two SMTP sends, across ALL workers (BullMQ global limiter). */
  MIN_DELAY_BETWEEN_EMAILS_MS: z.coerce.number().int().nonnegative().default(2000),
  /** Hard ceiling of emails per sender per clock hour (Redis counter). */
  MAX_EMAILS_PER_HOUR_PER_SENDER: z.coerce.number().int().positive().default(200),
  /** How many times a failing SMTP send is retried before the email is marked failed. */
  SEND_MAX_ATTEMPTS: z.coerce.number().int().positive().default(3),

  /** Run the BullMQ worker inside the API process (handy for local dev / single-box deploys). */
  RUN_WORKER_IN_API: bool,
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  // eslint-disable-next-line no-console
  console.error('Invalid environment configuration:\n', parsed.error.issues);
  process.exit(1);
}

export const env = parsed.data;
if (!env.SLACK_REDIRECT_URI && env.API_URL.startsWith('https://')) {
  env.SLACK_REDIRECT_URI = `${env.API_URL.replace(/\/$/, '')}/auth/slack/callback`;
}
export const isProd = env.NODE_ENV === 'production';
