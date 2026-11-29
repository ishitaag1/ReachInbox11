import type { ReactNode } from 'react';

/** "Label  value" row with the thin bottom divider used throughout the Compose screen. */
export function FieldRow({ label, children, divider = true, htmlFor }: { label: string; children: ReactNode; divider?: boolean; htmlFor?: string }) {
  return (
    <div className={`flex min-h-12 items-center gap-4 py-2 ${divider ? 'border-b border-line' : ''}`}>
      <label htmlFor={htmlFor} className="w-14 shrink-0 text-xs font-medium text-ink">
        {label}
      </label>
      <div className="flex min-w-0 flex-1 items-center gap-2">{children}</div>
    </div>
  );
}

/** Small boxed number input ("Delay between 2 emails [00]"). */
export function NumberBox({ id, label, value, onChange, min = 0, suffix }: { id: string; label: string; value: string; onChange: (v: string) => void; min?: number; suffix?: string }) {
  return (
    <div className="flex items-center gap-2">
      <label htmlFor={id} className="text-xs font-medium text-ink">
        {label}
      </label>
      <input
        id={id}
        type="number"
        inputMode="numeric"
        min={min}
        value={value}
        placeholder="00"
        onChange={(e) => onChange(e.target.value)}
        className="h-8 w-16 rounded-md border border-line px-2 text-xs focus:border-brand-500 focus:outline-none"
      />
      {suffix && <span className="text-[11px] text-muted">{suffix}</span>}
    </div>
  );
}
