import {
  AlignCenter,
  AlignLeft,
  Bold,
  Indent,
  Italic,
  List,
  ListOrdered,
  Outdent,
  Quote,
  Redo2,
  Strikethrough,
  Type,
  Underline,
  Undo2,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useRef } from 'react';

type Cmd = { icon: LucideIcon; label: string; run: () => void };

/* execCommand is deprecated but still universally supported and is the
   lightest way to get a real formatting toolbar without a heavy editor dependency. */
const exec = (command: string, value?: string) => document.execCommand(command, false, value);

const GROUPS: Cmd[][] = [
  [
    { icon: Undo2, label: 'Undo', run: () => exec('undo') },
    { icon: Redo2, label: 'Redo', run: () => exec('redo') },
  ],
  [{ icon: Type, label: 'Text size', run: () => exec('fontSize', '5') }],
  [
    { icon: Bold, label: 'Bold', run: () => exec('bold') },
    { icon: Italic, label: 'Italic', run: () => exec('italic') },
    { icon: Underline, label: 'Underline', run: () => exec('underline') },
  ],
  [
    { icon: AlignLeft, label: 'Align left', run: () => exec('justifyLeft') },
    { icon: AlignCenter, label: 'Align center', run: () => exec('justifyCenter') },
  ],
  [
    { icon: ListOrdered, label: 'Numbered list', run: () => exec('insertOrderedList') },
    { icon: List, label: 'Bulleted list', run: () => exec('insertUnorderedList') },
    { icon: Indent, label: 'Indent', run: () => exec('indent') },
    { icon: Outdent, label: 'Outdent', run: () => exec('outdent') },
    { icon: Quote, label: 'Quote', run: () => exec('formatBlock', 'blockquote') },
  ],
  [{ icon: Strikethrough, label: 'Strikethrough', run: () => exec('strikeThrough') }],
];

/** Grey editor box with the formatting toolbar from the Figma. Emits HTML. */
export function RichTextEditor({ value, onChange }: { value: string; onChange: (html: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);

  // Only push external value into the DOM when it differs (e.g. form reset) to keep the caret stable.
  useEffect(() => {
    if (ref.current && ref.current.innerHTML !== value) ref.current.innerHTML = value;
  }, [value]);

  const emit = () => onChange(ref.current?.innerHTML === '<br>' ? '' : (ref.current?.innerHTML ?? ''));

  return (
    <div className="flex min-h-80 flex-1 flex-col rounded-lg bg-field p-4">
      <p className="mb-3 text-sm text-muted">Type Your Reply...</p>
      <div className="mb-3 flex flex-wrap items-center gap-1 rounded-lg bg-white px-2 py-1">
        {GROUPS.map((group, gi) => (
          <div key={gi} className="flex items-center gap-0.5 border-line pr-1.5 not-last:border-r">
            {group.map(({ icon: Icon, label, run }) => (
              <button
                key={label}
                type="button"
                title={label}
                aria-label={label}
                onMouseDown={(e) => e.preventDefault()} // keep the selection in the editor
                onClick={() => {
                  run();
                  emit();
                }}
                className="inline-flex size-7 items-center justify-center rounded text-ink/70 hover:bg-field hover:text-ink"
              >
                <Icon className="size-4" />
              </button>
            ))}
          </div>
        ))}
      </div>
      <div
        ref={ref}
        contentEditable
        role="textbox"
        aria-multiline="true"
        aria-label="Email body"
        data-placeholder="Write your email…"
        onInput={emit}
        className="editor-content min-h-48 flex-1 text-sm leading-relaxed text-ink focus:outline-none"
      />
    </div>
  );
}
