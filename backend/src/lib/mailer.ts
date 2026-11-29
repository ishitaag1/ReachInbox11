import nodemailer, { type Transporter } from 'nodemailer';
import type { SenderRow } from '../types.js';

/**
 * One pooled SMTP transporter per sender, reused across jobs. Safe under
 * worker concurrency: nodemailer's pool queues messages internally.
 */
const transporters = new Map<string, Transporter>();

export function getTransporter(sender: SenderRow): Transporter {
  const cacheKey = `${sender.id}:${sender.smtp_user}`;
  let t = transporters.get(cacheKey);
  if (!t) {
    t = nodemailer.createTransport({
      host: sender.smtp_host,
      port: sender.smtp_port,
      secure: sender.smtp_secure,
      auth: { user: sender.smtp_user, pass: sender.smtp_pass },
      pool: true,
      maxConnections: 2,
    });
    transporters.set(cacheKey, t);
  }
  return t;
}

export interface SentInfo {
  messageId: string;
  previewUrl: string | null;
}

export async function sendMail(
  sender: SenderRow,
  msg: { to: string; subject: string; html: string; emailId: string },
): Promise<SentInfo> {
  const info = await getTransporter(sender).sendMail({
    from: `"${sender.name}" <${sender.email}>`,
    to: msg.to,
    subject: msg.subject,
    html: msg.html,
    // Stable Message-ID derived from our row id: a retried send of the same row is
    // recognisable as the same message by any downstream system.
    messageId: `<${msg.emailId}@reachinbox.local>`,
    headers: { 'X-ReachInbox-Email-Id': msg.emailId },
  });
  const preview = nodemailer.getTestMessageUrl(info);
  return { messageId: info.messageId, previewUrl: typeof preview === 'string' ? preview : null };
}

/** Creates a brand-new Ethereal inbox (https://ethereal.email). Requires internet access. */
export async function createEtherealAccount() {
  const acc = await nodemailer.createTestAccount();
  return {
    email: acc.user,
    smtp_user: acc.user,
    smtp_pass: acc.pass,
    smtp_host: acc.smtp.host,
    smtp_port: acc.smtp.port,
    smtp_secure: acc.smtp.secure,
  };
}

export async function closeTransporters() {
  for (const t of transporters.values()) t.close();
  transporters.clear();
}
