import { query } from '../db/pool.js';
import { createEtherealAccount } from '../lib/mailer.js';
import type { SenderRow } from '../types.js';

export type PublicSender = Pick<SenderRow, 'id' | 'name' | 'email'>;

export const toPublicSender = (s: SenderRow): PublicSender => ({ id: s.id, name: s.name, email: s.email });

export async function listSenders(userId: string): Promise<SenderRow[]> {
  const { rows } = await query<SenderRow>('SELECT * FROM senders WHERE user_id = $1 ORDER BY created_at', [userId]);
  return rows;
}

export async function getSender(id: string): Promise<SenderRow | null> {
  const { rows } = await query<SenderRow>('SELECT * FROM senders WHERE id = $1', [id]);
  return rows[0] ?? null;
}

export async function getUserSender(userId: string, id: string): Promise<SenderRow | null> {
  const { rows } = await query<SenderRow>('SELECT * FROM senders WHERE id = $1 AND user_id = $2', [id, userId]);
  return rows[0] ?? null;
}

interface SmtpCreds {
  email: string;
  smtp_user: string;
  smtp_pass: string;
  smtp_host?: string;
  smtp_port?: number;
  smtp_secure?: boolean;
}

export async function addSender(userId: string, name: string, creds: SmtpCreds): Promise<SenderRow> {
  const { rows } = await query<SenderRow>(
    `INSERT INTO senders (user_id, name, email, smtp_host, smtp_port, smtp_secure, smtp_user, smtp_pass)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     ON CONFLICT (user_id, email) DO UPDATE SET name = EXCLUDED.name, smtp_user = EXCLUDED.smtp_user, smtp_pass = EXCLUDED.smtp_pass
     RETURNING *`,
    [
      userId,
      name,
      creds.email,
      creds.smtp_host ?? 'smtp.ethereal.email',
      creds.smtp_port ?? 587,
      creds.smtp_secure ?? false,
      creds.smtp_user,
      creds.smtp_pass,
    ],
  );
  return rows[0]!;
}

/** Spins up a fresh Ethereal mailbox and stores it as a sender for this user. */
export async function createEtherealSender(userId: string, name: string): Promise<SenderRow> {
  const acc = await createEtherealAccount();
  return addSender(userId, name, acc);
}
