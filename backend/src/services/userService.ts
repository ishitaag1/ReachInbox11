import { query } from '../db/pool.js';
import { logger } from '../lib/logger.js';
import type { AuthUser, UserRow } from '../types.js';
import { createEtherealSender, listSenders } from './senderService.js';

export const toAuthUser = (u: UserRow): AuthUser => ({ id: u.id, email: u.email, name: u.name, avatarUrl: u.avatar_url });

export async function upsertGoogleUser(p: { googleId: string; email: string; name: string; avatarUrl: string | null }) {
  const { rows } = await query<UserRow>(
    `INSERT INTO users (google_id, email, name, avatar_url) VALUES ($1, $2, $3, $4)
     ON CONFLICT (google_id) DO UPDATE SET email = EXCLUDED.email, name = EXCLUDED.name, avatar_url = EXCLUDED.avatar_url, updated_at = now()
     RETURNING *`,
    [p.googleId, p.email, p.name, p.avatarUrl],
  );
  const user = rows[0]!;

  // Give every new user a default Ethereal sender so they can schedule right away.
  if ((await listSenders(user.id)).length === 0) {
    try {
      await createEtherealSender(user.id, user.name);
    } catch (err) {
      logger.warn({ err: (err as Error).message }, 'could not auto-create an Ethereal sender (add one from the Compose screen)');
    }
  }
  return user;
}

export async function getUser(id: string): Promise<UserRow | null> {
  const { rows } = await query<UserRow>('SELECT * FROM users WHERE id = $1', [id]);
  return rows[0] ?? null;
}
