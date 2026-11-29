export type EmailStatus = 'scheduled' | 'rate_limited' | 'sending' | 'sent' | 'failed';

export interface UserRow {
  id: string;
  google_id: string;
  email: string;
  name: string;
  avatar_url: string | null;
}

export interface SenderRow {
  id: string;
  user_id: string;
  name: string;
  email: string;
  smtp_host: string;
  smtp_port: number;
  smtp_secure: boolean;
  smtp_user: string;
  smtp_pass: string;
}

export interface EmailRow {
  id: string;
  batch_id: string;
  user_id: string;
  sender_id: string;
  to_email: string;
  subject: string;
  body: string;
  scheduled_at: Date;
  status: EmailStatus;
  attempts: number;
  locked_at: Date | null;
  sent_at: Date | null;
  failed_at: Date | null;
  error: string | null;
  message_id: string | null;
  preview_url: string | null;
  created_at: Date;
  updated_at: Date;
}

/** Payload stored in each BullMQ job. Kept tiny: the DB row is the source of truth. */
export interface SendEmailJobData {
  emailId: string;
  senderId: string;
  userId: string;
  /** Per-batch hourly limit chosen in the Compose screen (capped by the global env limit). */
  hourlyLimit: number;
}

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
}
