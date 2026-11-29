import { ArrowLeft, Clock, FileText, Paperclip, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import type { Sender } from '../api/types';
import { FieldRow, NumberBox } from '../components/compose/FieldRow';
import { RecipientsField } from '../components/compose/RecipientsField';
import { RichTextEditor } from '../components/compose/RichTextEditor';
import { SendLaterPopover } from '../components/compose/SendLaterPopover';
import { SenderSelect } from '../components/compose/SenderSelect';
import { useDashboard } from '../components/layout/DashboardLayout';
import { Button, IconButton } from '../components/ui/Button';
import { useToast } from '../context/ToastContext';
import { useAsync } from '../hooks/useAsync';
import { formatFull } from '../lib/format';

const DEFAULT_DELAY_S = 2;
const DEFAULT_HOURLY_LIMIT = 100;

export function ComposePage() {
  const navigate = useNavigate();
  const toast = useToast();
  const { refreshStats } = useDashboard();
  const senders = useAsync(() => api.senders(), []);
  const [extraSenders, setExtraSenders] = useState<Sender[]>([]);

  const [senderId, setSenderId] = useState('');
  const [recipients, setRecipients] = useState<string[]>([]);
  const [uploaded, setUploaded] = useState<{ name: string; count: number } | null>(null);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [delay, setDelay] = useState(String(DEFAULT_DELAY_S));
  const [hourlyLimit, setHourlyLimit] = useState(String(DEFAULT_HOURLY_LIMIT));
  const [startAt, setStartAt] = useState<Date | null>(null);
  const [laterOpen, setLaterOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  // One key per compose session: a double-click / retry can never schedule twice.
  const [idempotencyKey] = useState(() => crypto.randomUUID());

  const allSenders = useMemo(() => [...(senders.data?.senders ?? []), ...extraSenders], [senders.data, extraSenders]);
  useEffect(() => {
    if (!senderId && allSenders[0]) setSenderId(allSenders[0].id);
  }, [allSenders, senderId]);

  const createSender = async () => {
    try {
      const { sender } = await api.createEtherealSender();
      setExtraSenders((s) => [...s, sender]);
      setSenderId(sender.id);
      toast.success(`New Ethereal sender ${sender.email} created`);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const validate = (): string | null => {
    if (!senderId) return 'Pick a sender (or create a new Ethereal sender)';
    if (!recipients.length) return 'Add at least one recipient or upload a lead list';
    if (!subject.trim()) return 'Subject is required';
    if (!body.replace(/<[^>]*>|&nbsp;/g, '').trim()) return 'Email body is empty';
    if (!(Number(delay) >= 0)) return 'Delay must be 0 or more seconds';
    if (!(Number(hourlyLimit) >= 1)) return 'Hourly limit must be at least 1';
    return null;
  };

  const submit = async () => {
    const problem = validate();
    if (problem) return toast.error(problem);
    setSubmitting(true);
    try {
      const res = await api.schedule(
        {
          senderId,
          subject: subject.trim(),
          body,
          recipients,
          startAt: startAt?.toISOString(),
          delaySeconds: Math.round(Number(delay)),
          hourlyLimit: Math.round(Number(hourlyLimit)),
        },
        idempotencyKey,
      );
      toast.success(
        res.total === 1
          ? `Email scheduled for ${formatFull(res.firstSendAt)}`
          : `${res.total} emails scheduled · ${formatFull(res.firstSendAt)} → ${formatFull(res.lastSendAt)}`,
      );
      void refreshStats();
      navigate('/scheduled');
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-full flex-col">
      <header className="flex items-center gap-3 px-4 py-3">
        <IconButton label="Back" onClick={() => navigate(-1)}>
          <ArrowLeft className="size-5 text-ink" />
        </IconButton>
        <h1 className="flex-1 text-lg font-medium text-ink">Compose New Email</h1>
        <IconButton label="Attachments are not supported in this version" disabled>
          <Paperclip className="size-4 text-brand-600" />
        </IconButton>
        <div className="relative">
          <IconButton label="Send later" onClick={() => setLaterOpen((o) => !o)} className={startAt ? 'bg-brand-50' : ''}>
            <Clock className="size-4 text-brand-600" />
          </IconButton>
          <SendLaterPopover open={laterOpen} onClose={() => setLaterOpen(false)} value={startAt} onDone={setStartAt} />
        </div>
        <Button variant="outline" size="sm" rounded="full" loading={submitting} onClick={submit}>
          {startAt ? 'Send Later' : 'Send'}
        </Button>
      </header>

      <form className="mx-auto flex w-full max-w-4xl flex-1 flex-col px-4 pb-8 md:px-10" onSubmit={(e) => (e.preventDefault(), void submit())}>
        <FieldRow label="From" divider={false}>
          <SenderSelect senders={allSenders} value={senderId} onChange={setSenderId} onCreate={createSender} loading={senders.loading} />
          {senders.error && <span className="text-xs text-red-500">Couldn't load senders</span>}
        </FieldRow>

        <FieldRow label="To" htmlFor="to">
          <RecipientsField
            value={recipients}
            onChange={(r) => {
              setRecipients(r);
              if (!r.length) setUploaded(null);
            }}
            onError={toast.error}
            onFileParsed={(name, count) => {
              setUploaded({ name, count });
              toast.info(`${count} email address${count === 1 ? '' : 'es'} detected in ${name}`);
            }}
          />
        </FieldRow>

        {(uploaded || recipients.length > 0) && (
          <div className="flex items-center gap-2 py-2 text-xs text-muted">
            {uploaded && (
              <span className="inline-flex items-center gap-1 rounded-md bg-field px-2 py-1 text-ink">
                <FileText className="size-3.5 text-brand-600" />
                {uploaded.name}: <strong>{uploaded.count}</strong> emails detected
                <button type="button" aria-label="Dismiss" onClick={() => setUploaded(null)} className="ml-1 text-muted hover:text-ink">
                  <X className="size-3" />
                </button>
              </span>
            )}
            <span>
              {recipients.length} recipient{recipients.length === 1 ? '' : 's'} total
            </span>
          </div>
        )}

        <FieldRow label="Subject" htmlFor="subject">
          <input
            id="subject"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Subject"
            className="w-full bg-transparent text-sm placeholder:text-muted focus:outline-none"
          />
        </FieldRow>

        <div className="flex flex-wrap items-center gap-x-8 gap-y-2 py-3">
          <NumberBox id="delay" label="Delay between 2 emails" value={delay} onChange={setDelay} suffix="sec" />
          <NumberBox id="hourly" label="Hourly Limit" value={hourlyLimit} onChange={setHourlyLimit} min={1} />
          <span className="text-xs text-muted">
            {startAt ? (
              <>
                Starts <strong className="text-ink">{formatFull(startAt.toISOString())}</strong>{' '}
                <button type="button" className="text-brand-600 hover:underline" onClick={() => setStartAt(null)}>
                  (send now instead)
                </button>
              </>
            ) : (
              'Starts immediately · use the clock to schedule'
            )}
          </span>
        </div>

        <RichTextEditor value={body} onChange={setBody} />
      </form>
    </div>
  );
}
