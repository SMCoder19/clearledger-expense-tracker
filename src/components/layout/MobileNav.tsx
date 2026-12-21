import { useData } from '../../context/DataContext';
import { PRIMARY_NAV_ITEMS } from './Sidebar';

export function MobileNav() {
  const { activeTab, setActiveTab } = useData();

  return (
    <nav
      aria-label="Mobile navigation"
      className="fixed bottom-0 left-0 right-0 z-40 border-t border-border bg-surface/95 backdrop-blur-md pb-safe md:hidden"
    >
      <div className="grid grid-cols-5">
        {PRIMARY_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`flex flex-col items-center justify-center gap-0.5 py-2.5 text-[10px] font-medium transition-colors ${
                active ? 'text-accent' : 'text-text-muted hover:text-text-primary'
              }`}
            >
              <Icon className="h-5 w-5" />
              <span className="truncate">{item.id === 'daily-log' ? 'Log' : item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
