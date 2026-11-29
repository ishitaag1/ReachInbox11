import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env, isProd } from '../config/env.js';
import type { AuthUser } from '../types.js';

export const SESSION_COOKIE = 'ri_session';
const SESSION_TTL_S = 7 * 24 * 3600;

declare module 'express-serve-static-core' {
  interface Request {
    user?: AuthUser;
  }
}

export function setSession(res: Response, user: AuthUser) {
  const token = jwt.sign({ sub: user.id, email: user.email, name: user.name, avatarUrl: user.avatarUrl }, env.JWT_SECRET, {
    expiresIn: SESSION_TTL_S,
  });
  res.cookie(SESSION_COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: isProd, maxAge: SESSION_TTL_S * 1000, path: '/' });
}

export function clearSession(res: Response) {
  res.clearCookie(SESSION_COOKIE, { path: '/' });
}

function readUser(req: Request): AuthUser | null {
  const token = req.cookies?.[SESSION_COOKIE] as string | undefined;
  if (!token) return null;
  try {
    const p = jwt.verify(token, env.JWT_SECRET) as jwt.JwtPayload;
    return { id: p.sub!, email: p.email, name: p.name, avatarUrl: p.avatarUrl ?? null };
  } catch {
    return null;
  }
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const user = readUser(req);
  if (!user) {
    res.status(401).json({ error: 'Not authenticated' });
    return;
  }
  req.user = user;
  next();
}

/** For browser-navigated pages (Bull Board, OAuth starts): redirect to login instead of 401 JSON. */
export function requireAuthPage(req: Request, res: Response, next: NextFunction) {
  const user = readUser(req);
  if (!user) {
    res.redirect(`${env.FRONTEND_URL}/login`);
    return;
  }
  req.user = user;
  next();
}

/** Signed, short-lived OAuth `state` values (CSRF protection without server-side storage). */
export function signState(payload: object): string {
  return jwt.sign(payload, env.JWT_SECRET, { expiresIn: 600 });
}

export function verifyState<T extends object>(state: string | undefined): T | null {
  if (!state) return null;
  try {
    return jwt.verify(state, env.JWT_SECRET) as T;
  } catch {
    return null;
  }
}
