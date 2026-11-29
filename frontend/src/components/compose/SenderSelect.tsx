import { ChevronDown, Plus } from 'lucide-react';
import { useState } from 'react';
import type { Sender } from '../../api/types';
import { Popover } from '../ui/Popover';
import { Spinner } from '../ui/Spinner';

interface Props {
  senders: Sender[];
  value: string;
  onChange: (id: string) => void;
  onCreate: () => Promise<void>;
  loading: boolean;
}

/** "From" pill dropdown. Users can add more Ethereal senders on the fly (multi-sender support). */
export function SenderSelect({ senders, value, onChange, onCreate, loading }: Props) {
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const selected = senders.find((s) => s.id === value);

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="inline-flex h-8 items-center gap-1.5 rounded-md bg-field px-2.5 text-sm text-ink hover:bg-line"
        aria-haspopup="listbox"
      >
        {loading ? <Spinner className="size-3.5" /> : (selected?.email ?? 'Select a sender')}
        <ChevronDown className="size-3.5 text-muted" />
      </button>
      <Popover open={open} onClose={() => setOpen(false)} className="top-full left-0 mt-1 w-72 p-1.5">
        <ul role="listbox">
          {senders.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                role="option"
                aria-selected={s.id === value}
                onClick={() => {
                  onChange(s.id);
                  setOpen(false);
                }}
                className={`w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-field ${s.id === value ? 'bg-brand-50' : ''}`}
              >
                <span className="block truncate">{s.email}</span>
                <span className="block text-[11px] text-muted">{s.name}</span>
              </button>
            </li>
          ))}
        </ul>
        <div className="my-1 border-t border-line" />
        <button
          type="button"
          disabled={creating}
          onClick={async () => {
            setCreating(true);
            try {
              await onCreate();
              setOpen(false);
            } finally {
              setCreating(false);
            }
          }}
          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-brand-600 hover:bg-field disabled:opacity-60"
        >
          {creating ? <Spinner className="size-4" /> : <Plus className="size-4" />}
          New Ethereal sender
        </button>
      </Popover>
    </div>
  );
}
