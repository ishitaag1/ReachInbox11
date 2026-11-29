export function Logo({ className = '' }: { className?: string }) {
  return (
    <span className={`font-logo text-2xl leading-none font-bold tracking-tight text-ink ${className}`} aria-label="ReachInbox">
      ONB
    </span>
  );
}
