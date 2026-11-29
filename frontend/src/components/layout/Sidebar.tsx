import { Clock, Send } from 'lucide-react';
import type { ComponentType } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import type { EmailStats } from '../../api/types';
import { Button } from '../ui/Button';
import { Logo } from './Logo';
import { UserMenu } from './UserMenu';

interface NavItem {
  to: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  count?: number;
}

export function Sidebar({ stats }: { stats?: EmailStats }) {
  const navigate = useNavigate();
  const items: NavItem[] = [
    { to: '/scheduled', label: 'Scheduled', icon: Clock, count: stats?.scheduled },
    { to: '/sent', label: 'Sent', icon: Send, count: stats?.sent },
  ];

  return (
    <aside className="flex w-full shrink-0 flex-col gap-4 border-line px-4 py-4 md:h-full md:w-60 md:border-r">
      <Logo className="px-1" />
      <UserMenu />
      <Button variant="outline" rounded="full" className="w-full" onClick={() => navigate('/compose')}>
        Compose
      </Button>
      <nav className="flex flex-col gap-1">
        <p className="px-2 pt-1 text-[10px] font-semibold tracking-wider text-muted uppercase">Core</p>
        {items.map(({ to, label, icon: Icon, count }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              `flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition-colors ${
                isActive ? 'bg-brand-50 font-semibold text-ink' : 'text-ink/80 hover:bg-field'
              }`
            }
          >
            <Icon className="size-4" />
            <span className="flex-1">{label}</span>
            {count !== undefined && <span className="text-xs font-normal text-muted">{count}</span>}
          </NavLink>
        ))}
      </nav>
    </aside>
  );
}
