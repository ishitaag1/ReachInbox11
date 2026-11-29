import { AlertCircle, ArrowLeft, ExternalLink, Star } from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../api/client';
import { Avatar } from '../components/ui/Avatar';
import { Button, IconButton } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { PageSpinner } from '../components/ui/Spinner';
import { StatusPill } from '../components/ui/StatusPill';
import { useAuth } from '../context/AuthContext';
import { useAsync } from '../hooks/useAsync';
import { formatFull } from '../lib/format';
import { sanitizeHtml } from '../lib/sanitize';

export function EmailDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const email = useAsync(() => api.getEmail(id), [id], { pollMs: 5000 });
  const back = () => (window.history.length > 1 ? navigate(-1) : navigate('/'));

  if (email.loading) return <PageSpinner />;
  if (!email.data)
    return (
      <EmptyState
        icon={<AlertCircle className="size-5" />}
        title="Email not found"
        description={email.error?.message}
        action={
          <Button variant="outline" size="sm" onClick={back}>
            Go back
          </Button>
        }
      />
    );

  const e = email.data;
  const when = e.sentAt ?? e.scheduledAt;

  return (
    <article className="flex min-h-full flex-col">
      <header className="flex items-center gap-3 border-b border-line px-4 py-3">
        <IconButton label="Back" onClick={back}>
          <ArrowLeft className="size-5 text-ink" />
        </IconButton>
        <h1 className="min-w-0 flex-1 truncate text-lg font-medium text-ink">{e.subject}</h1>
        <StatusPill email={e} />
        <IconButton label="Star">
          <Star className="size-4" />
        </IconButton>
        {user && <Avatar name={user.name} src={user.avatarUrl} size="sm" />}
      </header>

      <div className="mx-auto w-full max-w-3xl px-4 py-6 md:px-8">
        <div className="flex items-start gap-3">
          <Avatar name={e.fromName || e.from} size="md" />
          <div className="min-w-0 flex-1">
            <p className="text-sm">
              <span className="font-semibold text-ink">{e.fromName}</span> <span className="text-xs text-muted">&lt;{e.from}&gt;</span>
            </p>
            <p className="text-xs text-muted">to {e.to}</p>
          </div>
          <p className="shrink-0 text-xs text-muted">
            {e.sentAt ? 'Sent ' : e.status === 'failed' ? 'Failed ' : 'Scheduled for '}
            {formatFull(when)}
          </p>
        </div>

        {e.status === 'rate_limited' && (
          <p className="mt-4 rounded-lg border-l-4 border-amber-400 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            This sender reached its hourly limit, so this email was moved to the next hour window. Nothing was dropped.
          </p>
        )}
        {e.status === 'failed' && e.error && (
          <p className="mt-4 rounded-lg border-l-4 border-red-400 bg-red-50 px-3 py-2 text-xs text-red-700">
            Delivery failed after {e.attempts} attempt(s): {e.error}
          </p>
        )}

        <div className="email-body mt-6 pl-0 text-sm leading-relaxed text-ink md:pl-11" dangerouslySetInnerHTML={{ __html: sanitizeHtml(e.body) }} />

        {e.previewUrl && (
          <a
            href={e.previewUrl}
            target="_blank"
            rel="noreferrer"
            className="mt-8 inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-xs font-medium text-brand-600 hover:bg-brand-50 md:ml-11"
          >
            View delivered message on Ethereal <ExternalLink className="size-3.5" />
          </a>
        )}
      </div>
    </article>
  );
}
