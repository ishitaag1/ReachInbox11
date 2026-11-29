import { Star } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { EmailListItem } from '../../api/types';
import { StatusPill } from '../ui/StatusPill';

export function EmailRow({ email }: { email: EmailListItem }) {
  return (
    <li>
      <Link
        to={`/emails/${email.id}`}
        className="group grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 border-b border-line px-4 py-3.5 text-sm transition-colors hover:bg-field/70 md:grid-cols-[minmax(0,200px)_150px_minmax(0,1fr)_auto]"
      >
        <span className="truncate font-medium text-ink">To: {email.to}</span>
        <span className="justify-self-end md:justify-self-start">
          <StatusPill email={email} />
        </span>
        <span className="col-span-2 min-w-0 truncate md:col-span-1">
          <span className="font-semibold text-ink">{email.subject}</span>
          {email.preview && <span className="text-muted"> - {email.preview}</span>}
          {email.status === 'failed' && email.error && <span className="text-red-500"> · {email.error}</span>}
        </span>
        <Star className="hidden size-4 text-line group-hover:text-muted md:block" aria-hidden />
      </Link>
    </li>
  );
}
