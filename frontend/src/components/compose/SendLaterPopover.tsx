import { useState } from 'react';
import { toLocalInput } from '../../lib/format';
import { Button } from '../ui/Button';
import { Popover } from '../ui/Popover';

function tomorrowAt(hour?: number): Date {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  if (hour === undefined) {
    d.setSeconds(0, 0);
    return d; // same time tomorrow
  }
  d.setHours(hour, 0, 0, 0);
  return d;
}

const PRESETS: { label: string; at: () => Date }[] = [
  { label: 'Tomorrow', at: () => tomorrowAt() },
  { label: 'Tomorrow, 10:00 AM', at: () => tomorrowAt(10) },
  { label: 'Tomorrow, 11:00 AM', at: () => tomorrowAt(11) },
  { label: 'Tomorrow, 3:00 PM', at: () => tomorrowAt(15) },
];

interface Props {
  open: boolean;
  onClose: () => void;
  value: Date | null;
  onDone: (d: Date | null) => void;
}

/** The "Send Later" panel from the Figma: date-time picker + quick presets. */
export function SendLaterPopover({ open, onClose, value, onDone }: Props) {
  const [local, setLocal] = useState(value ? toLocalInput(value) : '');
  const [error, setError] = useState('');

  const done = () => {
    if (!local) {
      onDone(null);
      return onClose();
    }
    const d = new Date(local);
    if (Number.isNaN(d.getTime())) return setError('Pick a valid date & time');
    if (d.getTime() < Date.now() - 60_000) return setError('That time is in the past');
    onDone(d);
    onClose();
  };

  return (
    <Popover open={open} onClose={onClose} className="top-full right-0 mt-2 w-72 p-4">
      <p className="mb-3 text-sm font-semibold text-ink">Send Later</p>
      <input
        type="datetime-local"
        aria-label="Pick date & time"
        value={local}
        min={toLocalInput(new Date())}
        onChange={(e) => {
          setLocal(e.target.value);
          setError('');
        }}
        className="w-full border-b border-line pb-2 text-xs text-ink focus:border-brand-500 focus:outline-none"
      />
      {error && <p className="mt-1 text-xs text-red-500">{error}</p>}
      <ul className="mt-3 flex flex-col">
        {PRESETS.map((p) => (
          <li key={p.label}>
            <button
              type="button"
              onClick={() => setLocal(toLocalInput(p.at()))}
              className={`w-full rounded-md px-1 py-2 text-left text-xs hover:bg-field ${local === toLocalInput(p.at()) ? 'font-semibold text-brand-700' : 'text-ink'}`}
            >
              {p.label}
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex items-center justify-end gap-3">
        <Button variant="ghost" size="sm" onClick={onClose}>
          Cancel
        </Button>
        <Button variant="outline" size="sm" rounded="full" onClick={done}>
          Done
        </Button>
      </div>
    </Popover>
  );
}
