import { AlertCircle, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import type { EmailListItem } from '../../api/types';
import { Button } from '../ui/Button';
import { EmptyState } from '../ui/EmptyState';
import { EmailRow } from './EmailRow';

interface Props {
  items?: EmailListItem[];
  loading: boolean;
  error?: Error;
  onRetry: () => void;
  empty: { icon: LucideIcon; title: string; description: string; action?: ReactNode };
}

function SkeletonRows() {
  return (
    <ul aria-busy="true" aria-label="Loading emails">
      {Array.from({ length: 6 }, (_, i) => (
        <li key={i} className="flex items-center gap-4 border-b border-line px-4 py-4">
          <span className="h-3 w-32 animate-pulse rounded bg-field" />
          <span className="h-4 w-24 animate-pulse rounded-full bg-field" />
          <span className="h-3 flex-1 animate-pulse rounded bg-field" />
        </li>
      ))}
    </ul>
  );
}

/** Shared table/list for the Scheduled and Sent tabs: loading, error, empty and data states. */
export function EmailList({ items, loading, error, onRetry, empty }: Props) {
  if (loading && !items) return <SkeletonRows />;
  if (error && !items)
    return (
      <EmptyState
        icon={<AlertCircle className="size-5" />}
        title="Couldn't load emails"
        description={error.message}
        action={
          <Button variant="outline" size="sm" onClick={onRetry}>
            Try again
          </Button>
        }
      />
    );
  if (!items?.length) {
    const Icon = empty.icon;
    return <EmptyState icon={<Icon className="size-5" />} title={empty.title} description={empty.description} action={empty.action} />;
  }
  return (
    <ul>
      {items.map((e) => (
        <EmailRow key={e.id} email={e} />
      ))}
    </ul>
  );
}
