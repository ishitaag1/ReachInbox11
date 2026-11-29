import { Filter, RotateCw, Search, X } from 'lucide-react';
import { useState } from 'react';
import type { EmailStatus } from '../../api/types';
import { IconButton } from '../ui/Button';
import { Popover } from '../ui/Popover';

export interface StatusOption {
  value: EmailStatus;
  label: string;
}

interface Props {
  query: string;
  onQueryChange: (q: string) => void;
  onRefresh: () => void;
  refreshing: boolean;
  statusOptions: StatusOption[];
  statusFilter: EmailStatus[];
  onStatusFilterChange: (s: EmailStatus[]) => void;
}

/** Search bar + filter + refresh row from the Figma. */
export function ListToolbar({ query, onQueryChange, onRefresh, refreshing, statusOptions, statusFilter, onStatusFilterChange }: Props) {
  const [filterOpen, setFilterOpen] = useState(false);
  const toggle = (s: EmailStatus) =>
    onStatusFilterChange(statusFilter.includes(s) ? statusFilter.filter((x) => x !== s) : [...statusFilter, s]);

  return (
    <div className="flex items-center gap-2 px-4 pt-4 pb-2">
      <label className="flex h-9 flex-1 items-center gap-2 rounded-full bg-field px-3.5 text-sm md:max-w-[60%]">
        <Search className="size-4 text-muted" />
        <input
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder="Search"
          className="w-full bg-transparent placeholder:text-muted focus:outline-none"
          aria-label="Search emails"
        />
        {query && (
          <button onClick={() => onQueryChange('')} aria-label="Clear search" className="text-muted hover:text-ink">
            <X className="size-4" />
          </button>
        )}
      </label>

      <div className="relative">
        <IconButton label="Filter by status" onClick={() => setFilterOpen((o) => !o)} className={statusFilter.length ? 'text-brand-600' : ''}>
          <Filter className="size-4" />
        </IconButton>
        <Popover open={filterOpen} onClose={() => setFilterOpen(false)} className="top-full right-0 mt-1 w-48 p-2 md:right-auto md:left-0">
          <p className="px-2 pb-1 text-[11px] font-semibold tracking-wide text-muted uppercase">Status</p>
          {statusOptions.map((o) => (
            <label key={o.value} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-field">
              <input type="checkbox" className="accent-brand-500" checked={statusFilter.includes(o.value)} onChange={() => toggle(o.value)} />
              {o.label}
            </label>
          ))}
          {statusFilter.length > 0 && (
            <button className="mt-1 w-full rounded-lg px-2 py-1 text-left text-xs text-brand-600 hover:bg-field" onClick={() => onStatusFilterChange([])}>
              Clear filter
            </button>
          )}
        </Popover>
      </div>

      <IconButton label="Refresh" onClick={onRefresh}>
        <RotateCw className={`size-4 ${refreshing ? 'animate-spin' : ''}`} />
      </IconButton>
    </div>
  );
}
