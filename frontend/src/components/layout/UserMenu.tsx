import { ChevronDown, ExternalLink, LayoutDashboard, LogOut, MessageSquare, Send, Unplug } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useAsync } from '../../hooks/useAsync';
import { Avatar } from '../ui/Avatar';
import { Popover } from '../ui/Popover';
import { Spinner } from '../ui/Spinner';

const itemCls = 'flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-ink hover:bg-field';

/** Header user card from the Figma (avatar, name, email) with the account menu. */
export function UserMenu() {
  const { user, logout } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const slack = useAsync(() => api.slackStatus(), [], { enabled: open });

  if (!user) return null;

  const disconnect = async () => {
    try {
      await api.slackDisconnect();
      toast.success('Slack disconnected');
      await slack.reload();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  const test = async () => {
    try {
      await api.slackTest();
      toast.success('Test message sent to Slack');
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-2.5 rounded-xl bg-field px-2.5 py-2 text-left transition-colors hover:bg-line"
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <Avatar name={user.name} src={user.avatarUrl} size="lg" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold text-ink">{user.name}</span>
          <span className="block truncate text-[11px] text-muted">{user.email}</span>
        </span>
        <ChevronDown className={`size-4 shrink-0 text-muted transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      <Popover open={open} onClose={() => setOpen(false)} className="top-full left-0 mt-2 w-64 p-1.5">
        <div className="px-3 pt-2 pb-1 text-[11px] font-semibold tracking-wide text-muted uppercase">Slack alerts</div>
        {slack.loading ? (
          <div className="flex items-center gap-2 px-3 py-2 text-sm text-muted">
            <Spinner className="size-4" /> Checking…
          </div>
        ) : slack.data?.connected ? (
          <>
            <div className="px-3 pb-1 text-xs text-brand-700">
              Connected{slack.data.teamName ? ` to ${slack.data.teamName}` : ''} {slack.data.channel ?? ''}
            </div>
            <button className={itemCls} onClick={test}>
              <Send className="size-4 text-muted" /> Send test message
            </button>
            <button className={itemCls} onClick={disconnect}>
              <Unplug className="size-4 text-muted" /> Disconnect Slack
            </button>
          </>
        ) : (
          <a className={itemCls} href={api.slackConnectUrl}>
            <MessageSquare className="size-4 text-muted" /> Connect Slack
          </a>
        )}
        <div className="my-1 border-t border-line" />
        <a className={itemCls} href={api.bullBoardUrl} target="_blank" rel="noreferrer">
          <LayoutDashboard className="size-4 text-muted" /> Queue dashboard <ExternalLink className="ml-auto size-3 text-muted" />
        </a>
        <button
          className={`${itemCls} text-red-600`}
          onClick={async () => {
            await logout();
            navigate('/login', { replace: true });
          }}
        >
          <LogOut className="size-4" /> Logout
        </button>
      </Popover>
    </div>
  );
}
