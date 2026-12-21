import {
  LayoutDashboard,
  PlusCircle,
  ListOrdered,
  BarChart3,
  Settings,
  Target,
  LogOut,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import type { NavTab } from '../../types';

interface NavItem {
  id: NavTab;
  label: string;
  icon: typeof LayoutDashboard;
}

export const PRIMARY_NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'daily-log', label: 'Daily Log', icon: PlusCircle },
  { id: 'transactions', label: 'Transactions', icon: ListOrdered },
  { id: 'insights', label: 'Insights', icon: BarChart3 },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function Sidebar({
  collapsed = false,
  onRequestSignOut,
}: {
  collapsed?: boolean;
  onRequestSignOut: () => void;
}) {
  const { activeTab, setActiveTab } = useData();
  const { user, mode } = useAuth();

  const initials = (user?.display_name || user?.email || 'U')
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);

  return (
    <aside
      className={`hidden md:flex shrink-0 flex-col border-r border-border bg-surface/95 transition-all duration-200 ${
        collapsed ? 'w-[74px]' : 'w-60'
      }`}
    >
      {/* Brand */}
      <div className="flex h-16 items-center gap-2.5 border-b border-border px-4">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-accent to-accent-violet text-white shadow-sm">
          <Wallet className="h-5 w-5" />
        </div>
        {!collapsed && (
          <div className="min-w-0">
            <p className="truncate text-sm font-bold tracking-tight text-text-primary">
              ClearLedger
            </p>
            <p className="truncate text-[11px] text-text-muted">Personal Finance</p>
          </div>
        )}
      </div>

      {/* Main 5 Tabs */}
      <nav className="flex-1 space-y-1 p-3" aria-label="Primary navigation">
        {!collapsed && (
          <p className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-text-muted">
            Menu
          </p>
        )}
        {PRIMARY_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              title={collapsed ? item.label : undefined}
              aria-current={active ? 'page' : undefined}
              className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                collapsed ? 'justify-center px-0' : ''
              } ${
                active
                  ? 'bg-accent/15 text-accent'
                  : 'text-text-secondary hover:bg-surface-elevated hover:text-text-primary'
              }`}
            >
              <Icon className="h-[18px] w-[18px] shrink-0" />
              {!collapsed && <span className="truncate">{item.label}</span>}
            </button>
          );
        })}

        {/* Dedicated Budget Page destination */}
        <div className="pt-4">
          {!collapsed && (
            <p className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-text-muted">
              Planning
            </p>
          )}
          <button
            type="button"
            onClick={() => setActiveTab('budget')}
            title={collapsed ? 'Budget' : undefined}
            aria-current={activeTab === 'budget' ? 'page' : undefined}
            className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
              collapsed ? 'justify-center px-0' : ''
            } ${
              activeTab === 'budget'
                ? 'bg-accent/15 text-accent'
                : 'text-text-secondary hover:bg-surface-elevated hover:text-text-primary'
            }`}
          >
            <Target className="h-[18px] w-[18px] shrink-0" />
            {!collapsed && <span className="truncate">Budget</span>}
          </button>
        </div>
      </nav>

      {/* Bottom Profile + Sign Out */}
      <div className="border-t border-border p-3 space-y-2">
        {!collapsed && (
          <div className="flex items-center justify-between px-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-elevated px-2 py-0.5 text-[10px] font-medium text-text-secondary">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  mode === 'supabase' ? 'bg-income' : 'bg-accent'
                }`}
              />
              {mode === 'supabase' ? 'Supabase Cloud' : 'Local SQLite'}
            </span>
            <span className="text-[10px] font-semibold text-text-muted">
              {user?.preferred_currency}
            </span>
          </div>
        )}
        <div
          className={`flex items-center gap-2.5 rounded-xl bg-surface-elevated/70 p-2 ${
            collapsed ? 'justify-center' : ''
          }`}
        >
          {user?.avatar_url ? (
            <img
              src={user.avatar_url}
              alt={user.display_name}
              className="h-8 w-8 shrink-0 rounded-full object-cover"
            />
          ) : (
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent/20 text-xs font-semibold text-accent">
              {initials}
            </div>
          )}
          {!collapsed && (
            <>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-text-primary">
                  {user?.display_name || 'User'}
                </p>
                <p className="truncate text-[11px] text-text-muted">{user?.email}</p>
              </div>
              <button
                type="button"
                onClick={onRequestSignOut}
                title="Sign out"
                aria-label="Sign out"
                className="rounded-lg p-1.5 text-text-muted hover:bg-surface-hover hover:text-danger transition-colors"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </>
          )}
        </div>
      </div>
    </aside>
  );
}
