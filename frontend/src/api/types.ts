export type EmailStatus = 'scheduled' | 'rate_limited' | 'sending' | 'sent' | 'failed';
export type EmailTab = 'scheduled' | 'sent';

export interface User {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
}

export interface Sender {
  id: string;
  name: string;
  email: string;
}

export interface EmailListItem {
  id: string;
  to: string;
  from: string;
  subject: string;
  preview: string;
  status: EmailStatus;
  scheduledAt: string;
  sentAt: string | null;
  error: string | null;
}

export interface EmailDetail extends EmailListItem {
  body: string;
  fromName: string;
  attempts: number;
  messageId: string | null;
  previewUrl: string | null;
  createdAt: string;
}

export interface EmailListResponse {
  items: EmailListItem[];
  total: number;
}

export interface SearchResponse {
  items: EmailListItem[];
  engine: 'elasticsearch' | 'postgres';
}

export interface EmailStats {
  scheduled: number;
  sent: number;
  byStatus: Partial<Record<EmailStatus, number>>;
}

export interface ScheduleRequest {
  senderId: string;
  subject: string;
  body: string;
  recipients: string[];
  startAt?: string;
  delaySeconds: number;
  hourlyLimit: number;
}

export interface ScheduleResponse {
  batchId: string;
  total: number;
  firstSendAt: string;
  lastSendAt: string;
  duplicate: boolean;
}

export interface SlackStatus {
  configured: boolean;
  connected: boolean;
  teamName: string | null;
  channel: string | null;
}

export interface ApiErrorBody {
  error: string;
  details?: { path: string; message: string }[];
}
