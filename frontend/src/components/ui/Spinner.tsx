import { Loader2 } from 'lucide-react';

export function Spinner({ className = 'size-5' }: { className?: string }) {
  return <Loader2 className={`animate-spin ${className}`} aria-hidden />;
}

export function PageSpinner({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="flex h-full min-h-40 flex-col items-center justify-center gap-2 text-sm text-muted" role="status">
      <Spinner className="size-6 text-brand-500" />
      {label}
    </div>
  );
}
