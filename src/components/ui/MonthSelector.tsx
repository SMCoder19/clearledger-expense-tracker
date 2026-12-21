import { ChevronLeft, ChevronRight, Calendar } from 'lucide-react';
import {
  formatMonthLabel,
  getCurrentMonthKey,
  isFutureMonth,
  shiftMonthKey,
} from '../../lib/dates';

export function MonthSelector({
  monthKey,
  timezone,
  onChange,
}: {
  monthKey: string;
  timezone?: string;
  onChange: (nextMonthKey: string) => void;
}) {
  const isFuture = isFutureMonth(monthKey, timezone);
  const currentKey = getCurrentMonthKey(timezone);
  const isCurrent = monthKey === currentKey;

  return (
    <div className="inline-flex items-center gap-1 rounded-xl border border-border bg-surface p-1">
      <button
        type="button"
        onClick={() => onChange(shiftMonthKey(monthKey, -1))}
        aria-label="Previous month"
        className="flex h-8 w-8 items-center justify-center rounded-lg text-text-secondary hover:bg-surface-elevated hover:text-text-primary transition-colors"
      >
        <ChevronLeft className="h-4 w-4" />
      </button>

      <button
        type="button"
        onClick={() => onChange(currentKey)}
        title={isCurrent ? 'Current month' : 'Jump to current month'}
        className="flex h-8 min-w-[9.5rem] items-center justify-center gap-2 rounded-lg px-2.5 text-sm font-medium text-text-primary hover:bg-surface-elevated transition-colors"
      >
        <Calendar className="h-3.5 w-3.5 text-accent shrink-0" />
        <span className="truncate">{formatMonthLabel(monthKey)}</span>
        {isFuture && (
          <span className="rounded bg-warning/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-warning">
            Future
          </span>
        )}
      </button>

      <button
        type="button"
        onClick={() => onChange(shiftMonthKey(monthKey, 1))}
        aria-label="Next month"
        className="flex h-8 w-8 items-center justify-center rounded-lg text-text-secondary hover:bg-surface-elevated hover:text-text-primary transition-colors"
      >
        <ChevronRight className="h-4 w-4" />
      </button>
    </div>
  );
}
