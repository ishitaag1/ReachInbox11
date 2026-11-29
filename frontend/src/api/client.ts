import type {
  ApiErrorBody,
  EmailDetail,
  EmailListResponse,
  EmailStats,
  EmailTab,
  ScheduleRequest,
  ScheduleResponse,
  SearchResponse,
  Sender,
  SlackStatus,
  User,
} from './types';

const BASE = import.meta.env.VITE_API_URL ?? '';

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public details?: ApiErrorBody['details'],
  ) {
    super(message);
  }
}

async function request<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, headers, ...rest } = init;
  const res = await fetch(`${BASE}${path}`, {
    credentials: 'include',
    ...rest,
    headers: { ...(json !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: json !== undefined ? JSON.stringify(json) : rest.body,
  });
  const data = res.headers.get('content-type')?.includes('json') ? await res.json() : null;
  if (!res.ok) {
    const body = data as ApiErrorBody | null;
    const detail = body?.details?.[0]?.message;
    throw new ApiError(res.status, detail ?? body?.error ?? `Request failed (${res.status})`, body?.details);
  }
  return data as T;
}

export const api = {
  me: () => request<{ user: User }>('/auth/me'),
  logout: () => request<{ ok: true }>('/auth/logout', { method: 'POST' }),
  googleLoginUrl: `${BASE}/auth/google`,
  slackConnectUrl: `${BASE}/auth/slack`,
  bullBoardUrl: `${BASE}/admin/queues`,

  listEmails: (tab: EmailTab, limit = 100, offset = 0) =>
    request<EmailListResponse>(`/api/emails?tab=${tab}&limit=${limit}&offset=${offset}`),
  searchEmails: (q: string, tab?: EmailTab) =>
    request<SearchResponse>(`/api/emails/search?q=${encodeURIComponent(q)}${tab ? `&tab=${tab}` : ''}`),
  stats: () => request<EmailStats>('/api/emails/stats'),
  getEmail: (id: string) => request<EmailDetail>(`/api/emails/${id}`),
  schedule: (body: ScheduleRequest, idempotencyKey: string) =>
    request<ScheduleResponse>('/api/emails/schedule', { method: 'POST', json: body, headers: { 'Idempotency-Key': idempotencyKey } }),

  senders: () => request<{ senders: Sender[] }>('/api/senders'),
  createEtherealSender: (name?: string) => request<{ sender: Sender }>('/api/senders', { method: 'POST', json: { mode: 'ethereal', name } }),

  slackStatus: () => request<SlackStatus>('/api/slack'),
  slackTest: () => request<{ ok: true }>('/api/slack/test', { method: 'POST' }),
  slackDisconnect: () => request<{ ok: true }>('/api/slack', { method: 'DELETE' }),
};
