import { env } from '../config/env.js';
import { query } from '../db/pool.js';
import { logger } from '../lib/logger.js';

export interface SlackConnection {
  user_id: string;
  team_id: string | null;
  team_name: string | null;
  channel: string | null;
  webhook_url: string;
  access_token: string | null;
  created_at: Date;
}

export const slackConfigured = () => Boolean(env.SLACK_CLIENT_ID && env.SLACK_CLIENT_SECRET && env.SLACK_REDIRECT_URI);

export function slackAuthorizeUrl(state: string): string {
  const u = new URL('https://slack.com/oauth/v2/authorize');
  u.searchParams.set('client_id', env.SLACK_CLIENT_ID);
  // incoming-webhook lets the user pick the channel during the OAuth consent screen.
  u.searchParams.set('scope', 'incoming-webhook');
  u.searchParams.set('redirect_uri', env.SLACK_REDIRECT_URI);
  u.searchParams.set('state', state);
  return u.toString();
}

interface SlackOAuthResponse {
  ok: boolean;
  error?: string;
  access_token?: string;
  team?: { id: string; name: string };
  incoming_webhook?: { channel: string; url: string };
}

export async function exchangeSlackCode(userId: string, code: string): Promise<SlackConnection> {
  const res = await fetch('https://slack.com/api/oauth.v2.access', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: env.SLACK_CLIENT_ID,
      client_secret: env.SLACK_CLIENT_SECRET,
      redirect_uri: env.SLACK_REDIRECT_URI,
    }),
  });
  const data = (await res.json()) as SlackOAuthResponse;
  if (!data.ok || !data.incoming_webhook?.url) throw new Error(`Slack OAuth failed: ${data.error ?? 'no webhook returned'}`);

  const { rows } = await query<SlackConnection>(
    `INSERT INTO slack_connections (user_id, team_id, team_name, channel, webhook_url, access_token)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (user_id) DO UPDATE SET team_id = EXCLUDED.team_id, team_name = EXCLUDED.team_name,
       channel = EXCLUDED.channel, webhook_url = EXCLUDED.webhook_url, access_token = EXCLUDED.access_token, created_at = now()
     RETURNING *`,
    [userId, data.team?.id ?? null, data.team?.name ?? null, data.incoming_webhook.channel, data.incoming_webhook.url, data.access_token ?? null],
  );
  return rows[0]!;
}

/** Read fresh from the DB on every alert, so connect / disconnect take effect without a restart. */
export async function getSlackConnection(userId: string): Promise<SlackConnection | null> {
  const { rows } = await query<SlackConnection>('SELECT * FROM slack_connections WHERE user_id = $1', [userId]);
  return rows[0] ?? null;
}

export async function disconnectSlack(userId: string): Promise<void> {
  const conn = await getSlackConnection(userId);
  await query('DELETE FROM slack_connections WHERE user_id = $1', [userId]);
  if (conn?.access_token) {
    // Best effort: also revoke the token on Slack's side.
    await fetch('https://slack.com/api/auth.revoke', {
      method: 'POST',
      headers: { Authorization: `Bearer ${conn.access_token}` },
    }).catch(() => undefined);
  }
}

export async function postToSlack(userId: string, text: string, blocks?: unknown[]): Promise<boolean> {
  const conn = await getSlackConnection(userId);
  if (!conn) return false; // Not connected: silently skip, never crash the worker.
  try {
    const res = await fetch(conn.webhook_url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, blocks }),
    });
    if (!res.ok) {
      const body = await res.text();
      logger.warn({ status: res.status, body }, 'slack webhook rejected message');
      // Webhook revoked/removed on Slack's side: drop it so the UI shows "Connect Slack" again.
      if (res.status === 404 || body.includes('no_service') || body.includes('channel_not_found')) {
        await query('DELETE FROM slack_connections WHERE user_id = $1', [userId]);
      }
      return false;
    }
    return true;
  } catch (err) {
    logger.warn({ err: (err as Error).message }, 'slack webhook call failed');
    return false;
  }
}

export async function notifyRateLimitHit(p: {
  userId: string;
  senderEmail: string;
  limit: number;
  nextWindowAt: Date;
  pending: number;
}): Promise<boolean> {
  const text = `:warning: ReachInbox: sender ${p.senderEmail} hit its hourly limit of ${p.limit} emails. ${p.pending} queued email(s) were moved to the next window (${p.nextWindowAt.toISOString()}).`;
  return postToSlack(p.userId, text, [
    { type: 'header', text: { type: 'plain_text', text: '⚠️ Hourly sending limit reached' } },
    {
      type: 'section',
      fields: [
        { type: 'mrkdwn', text: `*Sender*\n${p.senderEmail}` },
        { type: 'mrkdwn', text: `*Limit*\n${p.limit} emails / hour` },
        { type: 'mrkdwn', text: `*Still queued*\n${p.pending}` },
        { type: 'mrkdwn', text: `*Resumes at*\n<!date^${Math.floor(p.nextWindowAt.getTime() / 1000)}^{date_short_pretty} {time}|${p.nextWindowAt.toISOString()}>` },
      ],
    },
    { type: 'context', elements: [{ type: 'mrkdwn', text: 'No emails were dropped; they will be sent automatically in the next hour window.' }] },
  ]);
}
