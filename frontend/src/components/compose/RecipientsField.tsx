import { Upload, X } from 'lucide-react';
import { useRef, useState, type KeyboardEvent } from 'react';
import { extractEmails, isEmail, readEmailsFromFile } from '../../lib/parseEmails';

interface Props {
  value: string[];
  onChange: (emails: string[]) => void;
  onError: (msg: string) => void;
  onFileParsed: (fileName: string, count: number) => void;
}

const VISIBLE_CHIPS = 3;

/** "To" row: recipient chips (+N overflow), free typing/pasting, and the "Upload List" CSV/TXT picker. */
export function RecipientsField({ value, onChange, onError, onFileParsed }: Props) {
  const [draft, setDraft] = useState('');
  const [expanded, setExpanded] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const add = (emails: string[]) => {
    const merged = [...new Set([...value, ...emails.map((e) => e.toLowerCase())])];
    onChange(merged);
  };

  const commitDraft = () => {
    const found = extractEmails(draft);
    if (found.length) add(found);
    else if (draft.trim() && !isEmail(draft)) onError(`"${draft.trim()}" is not a valid email address`);
    setDraft('');
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (['Enter', ',', ' ', 'Tab'].includes(e.key) && draft.trim()) {
      e.preventDefault();
      commitDraft();
    } else if (e.key === 'Backspace' && !draft && value.length) {
      onChange(value.slice(0, -1));
    }
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const emails = await readEmailsFromFile(file);
      if (!emails.length) return onError(`No email addresses found in ${file.name}`);
      add(emails);
      onFileParsed(file.name, emails.length);
    } catch (e) {
      onError((e as Error).message);
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const shown = expanded ? value : value.slice(0, VISIBLE_CHIPS);
  const hidden = value.length - shown.length;

  return (
    <div className="flex min-w-0 flex-1 items-center gap-3">
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
        {shown.map((email) => (
          <span key={email} className="inline-flex items-center gap-1 rounded-full border border-brand-500 bg-brand-50 px-2 py-0.5 text-xs text-ink">
            {email}
            <button type="button" aria-label={`Remove ${email}`} onClick={() => onChange(value.filter((v) => v !== email))} className="text-muted hover:text-ink">
              <X className="size-3" />
            </button>
          </span>
        ))}
        {hidden > 0 && (
          <button type="button" onClick={() => setExpanded(true)} className="rounded-full border border-brand-500 bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-700">
            +{hidden}
          </button>
        )}
        {expanded && value.length > VISIBLE_CHIPS && (
          <button type="button" onClick={() => setExpanded(false)} className="text-xs text-muted hover:text-ink">
            show less
          </button>
        )}
        <input
          id="to"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
          onBlur={() => draft.trim() && commitDraft()}
          onPaste={(e) => {
            const text = e.clipboardData.getData('text');
            const found = extractEmails(text);
            if (found.length > 1) {
              e.preventDefault();
              add(found);
            }
          }}
          placeholder={value.length ? '' : 'recipient@example.com'}
          className="min-w-40 flex-1 bg-transparent text-sm placeholder:text-muted focus:outline-none"
        />
      </div>
      <input ref={fileRef} type="file" accept=".csv,.txt,text/csv,text/plain" className="hidden" onChange={(e) => void onFile(e.target.files?.[0])} />
      <button type="button" onClick={() => fileRef.current?.click()} className="inline-flex shrink-0 items-center gap-1.5 text-xs font-medium text-brand-600 hover:text-brand-700">
        <Upload className="size-3.5" />
        Upload List
      </button>
    </div>
  );
}
