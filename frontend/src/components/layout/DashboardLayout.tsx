import { useEffect } from 'react';
import { Outlet, useOutletContext, useSearchParams } from 'react-router-dom';
import { api } from '../../api/client';
import type { EmailStats } from '../../api/types';
import { useToast } from '../../context/ToastContext';
import { useAsync } from '../../hooks/useAsync';
import { Sidebar } from './Sidebar';

export interface DashboardContext {
  stats?: EmailStats;
  refreshStats: () => Promise<void>;
}

const SLACK_MESSAGES: Record<string, [kind: 'success' | 'error', text: string]> = {
  connected: ['success', 'Slack connected. You will be notified when a sender hits its hourly limit.'],
  not_configured: ['error', 'Slack is not configured on the server (SLACK_CLIENT_ID / SECRET / REDIRECT_URI).'],
  invalid_state: ['error', 'Slack connection expired. Please try again.'],
  access_denied: ['error', 'Slack connection was cancelled.'],
  error: ['error', 'Could not connect Slack. Please try again.'],
};

export function DashboardLayout() {
  const stats = useAsync(() => api.stats(), [], { pollMs: 5000 });
  const toast = useToast();
  const [params, setParams] = useSearchParams();

  // Result of the Slack OAuth round-trip comes back as ?slack=...
  useEffect(() => {
    const s = params.get('slack');
    if (!s) return;
    const [kind, text] = SLACK_MESSAGES[s] ?? ['error', `Slack: ${s}`];
    toast[kind](text);
    params.delete('slack');
    setParams(params, { replace: true });
  }, [params, setParams, toast]);

  return (
    <div className="flex h-full flex-col md:flex-row">
      <Sidebar stats={stats.data} />
      <main className="min-w-0 flex-1 overflow-y-auto">
        <Outlet context={{ stats: stats.data, refreshStats: stats.reload } satisfies DashboardContext} />
      </main>
    </div>
  );
}

export const useDashboard = () => useOutletContext<DashboardContext>();
