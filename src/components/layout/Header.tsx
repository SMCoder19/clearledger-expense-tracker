import { Plus, PanelLeft, Settings, Target } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { Button } from '../ui/Button';
import type { NavTab } from '../../types';

const PAGE_TITLES: Record<NavTab, { title: string; subtitle: string }> = {
  dashboard: {
    title: 'Dashboard',
    subtitle: 'Your monthly snapshot and overall balance',
  },
  'daily-log': {
    title: 'Daily Log',
    subtitle: 'Record income and expense entries quickly',
  },
  transactions: {
    title: 'Transactions',
    subtitle: 'Search, filter, sort, and manage your history',
  },
  insights: {
    title: 'Insights',
    subtitle: 'Spending trends, breakdown, and observations',
  },
  budget: {
    title: 'Budget',
    subtitle: 'Set monthly spending limits and track utilization',
  },
  settings: {
    title: 'Settings',
    subtitle: 'Profile, currency, categories, data, and account',
  },
};

export function Header({
  onToggleSidebar,
}: {
  onToggleSidebar: () => void;
}) {
  const { activeTab, setActiveTab, setQuickAddOpen } = useData();
  const { user } = useAuth();
  const info = PAGE_TITLES[activeTab];

  const initials = (user?.display_name || user?.email || 'U')
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);

  return (
    <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-border bg-bg/90 px-4 backdrop-blur-md md:px-6">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onToggleSidebar}
          aria-label="Toggle sidebar"
          className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border bg-surface text-text-secondary hover:bg-surface-elevated hover:text-text-primary transition-colors md:inline-flex"
        >
          <PanelLeft className="h-4 w-4" />
        </button>
        <div className="min-w-0">
          <h1 className="truncate text-base font-semibold tracking-tight text-text-primary sm:text-lg">
            {info.title}
          </h1>
          <p className="hidden truncate text-xs text-text-muted sm:block">{info.subtitle}</p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {/* Quick Budget shortcut on mobile */}
        <button
          type="button"
          onClick={() => setActiveTab('budget')}
          aria-label="Open Budget page"
          title="Budget Page"
          className={`inline-flex h-9 w-9 items-center justify-center rounded-xl border transition-colors md:hidden ${
            activeTab === 'budget'
              ? 'border-accent/40 bg-accent/15 text-accent'
              : 'border-border bg-surface text-text-secondary hover:text-text-primary'
          }`}
        >
          <Target className="h-4 w-4" />
        </button>

        <Button
          size="sm"
          icon={<Plus className="h-4 w-4" />}
          onClick={() => setQuickAddOpen(true)}
        >
          <span className="hidden sm:inline">Add Transaction</span>
          <span className="sm:hidden">Add</span>
        </Button>

        <button
          type="button"
          onClick={() => setActiveTab('settings')}
          aria-label="Open profile and settings"
          className="flex h-9 items-center gap-2 rounded-xl border border-border bg-surface px-1.5 pr-2.5 text-xs font-medium text-text-primary hover:bg-surface-elevated transition-colors"
        >
          {user?.avatar_url ? (
            <img
              src={user.avatar_url}
              alt={user.display_name}
              className="h-6 w-6 rounded-full object-cover"
            />
          ) : (
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-accent/20 text-[11px] font-semibold text-accent">
              {initials}
            </span>
          )}
          <span className="hidden max-w-[6.5rem] truncate sm:inline">
            {user?.display_name || 'Account'}
          </span>
          <Settings className="hidden h-3.5 w-3.5 text-text-muted sm:inline" />
        </button>
      </div>
    </header>
  );
}
