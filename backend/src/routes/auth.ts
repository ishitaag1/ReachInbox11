import { randomBytes } from 'node:crypto';
import { Router } from 'express';
import { env } from '../config/env.js';
import { logger } from '../lib/logger.js';
import { clearSession, requireAuth, setSession, signState, verifyState } from '../middleware/auth.js';
import { getUser, toAuthUser, upsertGoogleUser } from '../services/userService.js';

export const authRouter = Router();

const GOOGLE_REDIRECT = () => `${env.API_URL}/auth/google/callback`;
const NONCE_COOKIE = 'ri_oauth_nonce';

/** Step 1: send the browser to Google's consent screen (real OAuth 2.0 authorization-code flow). */
authRouter.get('/google', (_req, res) => {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
    res.redirect(`${env.FRONTEND_URL}/login?error=google_not_configured`);
    return;
  }
  const nonce = randomBytes(16).toString('hex');
  res.cookie(NONCE_COOKIE, nonce, { httpOnly: true, sameSite: 'lax', maxAge: 600_000 });
  const u = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  u.searchParams.set('client_id', env.GOOGLE_CLIENT_ID);
  u.searchParams.set('redirect_uri', GOOGLE_REDIRECT());
  u.searchParams.set('response_type', 'code');
  u.searchParams.set('scope', 'openid email profile');
  u.searchParams.set('prompt', 'select_account');
  u.searchParams.set('state', signState({ nonce }));
  res.redirect(u.toString());
});

interface GoogleTokenResponse {
  access_token?: string;
  error?: string;
  error_description?: string;
}
interface GoogleUserInfo {
  sub: string;
  email: string;
  name?: string;
  picture?: string;
}

/** Step 2: Google redirects back with ?code. Exchange it, fetch the profile, start a session. */
authRouter.get('/google/callback', async (req, res) => {
  const fail = (reason: string) => res.redirect(`${env.FRONTEND_URL}/login?error=${encodeURIComponent(reason)}`);
  try {
    const state = verifyState<{ nonce: string }>(req.query.state as string | undefined);
    if (!state || state.nonce !== req.cookies?.[NONCE_COOKIE]) return fail('invalid_state');
    res.clearCookie(NONCE_COOKIE);
    if (typeof req.query.code !== 'string') return fail((req.query.error as string) ?? 'missing_code');

    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code: req.query.code,
        client_id: env.GOOGLE_CLIENT_ID,
        client_secret: env.GOOGLE_CLIENT_SECRET,
        redirect_uri: GOOGLE_REDIRECT(),
        grant_type: 'authorization_code',
      }),
    });
    const tokens = (await tokenRes.json()) as GoogleTokenResponse;
    if (!tokens.access_token) return fail(tokens.error ?? 'token_exchange_failed');

    const profileRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    });
    const profile = (await profileRes.json()) as GoogleUserInfo;
    if (!profile.sub || !profile.email) return fail('profile_fetch_failed');

    const user = await upsertGoogleUser({
      googleId: profile.sub,
      email: profile.email,
      name: profile.name ?? profile.email.split('@')[0]!,
      avatarUrl: profile.picture ?? null,
    });
    setSession(res, toAuthUser(user));
    res.redirect(`${env.FRONTEND_URL}/`);
  } catch (err) {
    logger.error(err, 'google oauth callback failed');
    fail('oauth_error');
  }
});

authRouter.get('/me', requireAuth, async (req, res) => {
  const user = await getUser(req.user!.id);
  if (!user) {
    clearSession(res);
    res.status(401).json({ error: 'Not authenticated' });
    return;
  }
  res.json({ user: toAuthUser(user) });
});

authRouter.post('/logout', (_req, res) => {
  clearSession(res);
  res.json({ ok: true });
});
