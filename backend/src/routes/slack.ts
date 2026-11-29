import { Router } from 'express';
import { env } from '../config/env.js';
import { logger } from '../lib/logger.js';
import { requireAuth, requireAuthPage, signState, verifyState } from '../middleware/auth.js';
import { HttpError } from '../middleware/error.js';
import {
  disconnectSlack,
  exchangeSlackCode,
  getSlackConnection,
  postToSlack,
  slackAuthorizeUrl,
  slackConfigured,
} from '../services/slackService.js';

/** Browser-navigated OAuth endpoints, mounted at /auth/slack. */
export const slackAuthRouter = Router();

slackAuthRouter.get('/', requireAuthPage, (req, res) => {
  if (!slackConfigured()) {
    res.redirect(`${env.FRONTEND_URL}/?slack=not_configured`);
    return;
  }
  res.redirect(slackAuthorizeUrl(signState({ uid: req.user!.id, p: 'slack' })));
});

slackAuthRouter.get('/callback', async (req, res) => {
  const state = verifyState<{ uid: string; p: string }>(req.query.state as string | undefined);
  if (!state || state.p !== 'slack') {
    res.redirect(`${env.FRONTEND_URL}/?slack=invalid_state`);
    return;
  }
  if (typeof req.query.code !== 'string') {
    res.redirect(`${env.FRONTEND_URL}/?slack=${encodeURIComponent((req.query.error as string) ?? 'denied')}`);
    return;
  }
  try {
    const conn = await exchangeSlackCode(state.uid, req.query.code);
    await postToSlack(state.uid, `:white_check_mark: ReachInbox is connected to ${conn.channel ?? 'this channel'}. You'll be alerted here when a sender hits its hourly limit.`);
    res.redirect(`${env.FRONTEND_URL}/?slack=connected`);
  } catch (err) {
    logger.error(err, 'slack oauth failed');
    res.redirect(`${env.FRONTEND_URL}/?slack=error`);
  }
});

/** JSON API, mounted at /api/slack. */
export const slackApiRouter = Router();
slackApiRouter.use(requireAuth);

slackApiRouter.get('/', async (req, res) => {
  const conn = await getSlackConnection(req.user!.id);
  res.json({
    configured: slackConfigured(),
    connected: Boolean(conn),
    teamName: conn?.team_name ?? null,
    channel: conn?.channel ?? null,
  });
});

slackApiRouter.post('/test', async (req, res) => {
  const ok = await postToSlack(req.user!.id, ':wave: Test notification from ReachInbox.');
  if (!ok) throw new HttpError(400, 'Slack is not connected (or the webhook was revoked)');
  res.json({ ok });
});

slackApiRouter.delete('/', async (req, res) => {
  await disconnectSlack(req.user!.id);
  res.json({ ok: true });
});
