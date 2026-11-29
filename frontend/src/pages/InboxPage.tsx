import { Clock, PenSquare, Send } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import type { EmailListItem, EmailStatus, EmailTab } from '../api/types';
import { EmailList } from '../components/emails/EmailList';
import { ListToolbar, type StatusOption } from '../components/emails/ListToolbar';
import { useDashboard } from '../components/layout/DashboardLayout';
import { Button } from '../components/ui/Button';
import { useAsync } from '../hooks/useAsync';
import { useDebounce } from '../hooks/useDebounce';

const STATUS_OPTIONS: Record<EmailTab, StatusOption[]> = {
  scheduled: [
    { value: 'scheduled', label: 'Scheduled' },
    { value: 'rate_limited', label: 'Waiting (hourly limit)' },
    { value: 'sending', label: 'Sending' },
  ],
  sent: [
    { value: 'sent', label: 'Sent' },
    { value: 'failed', label: 'Failed' },
  ],
};

/** Scheduled + Sent tabs share this page; only the tab and copy differ. */
export function InboxPage({ tab }: { tab: EmailTab }) {
  const navigate = useNavigate();
  const { refreshStats } = useDashboard();
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<EmailStatus[]>([]);
  const q = useDebounce(query.trim(), 300);

  useEffect(() => {
    setQuery('');
    setStatusFilter([]);
  }, [tab]);

  // Plain list polls every 5s so statuses move live (scheduled → sending → sent);
  // a search query goes through Elasticsearch.
  const list = useAsync<{ items: EmailListItem[] }>(() => (q ? api.searchEmails(q, tab) : api.listEmails(tab, 200)), [tab, q], { pollMs: q ? undefined : 5000 });

  const items = useMemo(
    () => (statusFilter.length ? list.data?.items.filter((e) => statusFilter.includes(e.status)) : list.data?.items),
    [list.data, statusFilter],
  );

  const empty =
    q || statusFilter.length
      ? { icon: Clock, title: 'No matching emails', description: 'Try a different search term or clear the filter.' }
      : tab === 'scheduled'
        ? {
            icon: Clock,
            title: 'No scheduled emails',
            description: 'Emails you schedule will wait here until it is time to send them.',
            action: (
              <Button variant="outline" size="sm" rounded="full" icon={<PenSquare className="size-3.5" />} onClick={() => navigate('/compose')}>
                Compose new email
              </Button>
            ),
          }
        : { icon: Send, title: 'No sent emails yet', description: 'Once a scheduled email goes out, it shows up here with its delivery status.' };

  return (
    <div className="flex h-full flex-col">
      <ListToolbar
        query={query}
        onQueryChange={setQuery}
        refreshing={list.refreshing}
        onRefresh={() => {
          void list.reload();
          void refreshStats();
        }}
        statusOptions={STATUS_OPTIONS[tab]}
        statusFilter={statusFilter}
        onStatusFilterChange={setStatusFilter}
      />
      <div className="px-0 md:px-0">
        <EmailList items={items} loading={list.loading} error={list.error} onRetry={() => void list.reload()} empty={empty} />
      </div>
    </div>
  );
}
