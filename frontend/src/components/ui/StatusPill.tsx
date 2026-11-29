import { AlertTriangle, Clock, Hourglass, Loader2 } from 'lucide-react';
import type { EmailListItem } from '../../api/types';
import { formatPillTime } from '../../lib/format';

const base = 'inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap';

/** The coloured pill shown in each list row, as in the Figma. */
export function StatusPill({ email }: { email: Pick<EmailListItem, 'status' | 'scheduledAt' | 'sentAt'> }) {
  switch (email.status) {
    case 'scheduled':
      return (
        <span className={`${base} border border-pill-orange-text/30 bg-pill-orange-bg text-pill-orange-text`} title="Scheduled">
          <Clock className="size-3" />
          {formatPillTime(email.scheduledAt)}
        </span>
      );
    case 'rate_limited':
      return (
        <span className={`${base} border border-amber-300 bg-amber-50 text-amber-700`} title="Hourly limit reached: moved to the next window">
          <Hourglass className="size-3" />
          {formatPillTime(email.scheduledAt)}
        </span>
      );
    case 'sending':
      return (
        <span className={`${base} bg-sky-50 text-sky-700`}>
          <Loader2 className="size-3 animate-spin" />
          Sending
        </span>
      );
    case 'sent':
      return <span className={`${base} bg-field text-ink/70`}>Sent</span>;
    case 'failed':
      return (
        <span className={`${base} bg-red-50 text-red-600`}>
          <AlertTriangle className="size-3" />
          Failed
        </span>
      );
  }
}
