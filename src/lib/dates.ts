/**
 * Timezone-aware date helpers to prevent off-by-one month boundary bugs.
 */

export function getBrowserTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

/**
 * Returns today's date string in YYYY-MM-DD format within the given timezone.
 */
export function getTodayDateString(timeZone?: string, now: Date = new Date()): string {
  const tz = timeZone || getBrowserTimezone();
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(now);
    const y = parts.find((p) => p.type === 'year')?.value ?? String(now.getFullYear());
    const m = parts.find((p) => p.type === 'month')?.value ?? String(now.getMonth() + 1).padStart(2, '0');
    const d = parts.find((p) => p.type === 'day')?.value ?? String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  } catch {
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
}

export function getCurrentMonthKey(timeZone?: string, now: Date = new Date()): string {
  return getTodayDateString(timeZone, now).slice(0, 7);
}

export function getMonthKeyFromDate(dateStr: string): string {
  return dateStr.slice(0, 7);
}

export function getDaysInMonth(monthKey: string): number {
  const [yearStr, monthStr] = monthKey.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function getMonthBounds(monthKey: string): { start: string; end: string } {
  const days = getDaysInMonth(monthKey);
  return {
    start: `${monthKey}-01`,
    end: `${monthKey}-${String(days).padStart(2, '0')}`,
  };
}

export function shiftMonthKey(monthKey: string, delta: number): string {
  const [yearStr, monthStr] = monthKey.split('-');
  const total = Number(yearStr) * 12 + (Number(monthStr) - 1) + delta;
  const newYear = Math.floor(total / 12);
  const newMonth = ((total % 12) + 12) % 12;
  return `${String(newYear).padStart(4, '0')}-${String(newMonth + 1).padStart(2, '0')}`;
}

export function formatMonthLabel(monthKey: string, style: 'long' | 'short' = 'long'): string {
  const [yearStr, monthStr] = monthKey.split('-');
  const date = new Date(Date.UTC(Number(yearStr), Number(monthStr) - 1, 15));
  return new Intl.DateTimeFormat('en-US', {
    month: style,
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

export function formatShortDate(dateStr: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
  const [y, m, d] = dateStr.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d, 12));
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

export function formatDayLabel(dateStr: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
  const [y, m, d] = dateStr.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d, 12));
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

export function isFutureMonth(monthKey: string, timeZone?: string, now: Date = new Date()): boolean {
  return monthKey > getCurrentMonthKey(timeZone, now);
}

export function isCurrentMonth(monthKey: string, timeZone?: string, now: Date = new Date()): boolean {
  return monthKey === getCurrentMonthKey(timeZone, now);
}

/**
 * Returns elapsed days in `monthKey` relative to today in `timeZone`.
 * - Past month: full days in month
 * - Current month: day-of-month (including today)
 * - Future month: 0
 */
export function getElapsedDaysInMonth(
  monthKey: string,
  timeZone?: string,
  now: Date = new Date(),
): number {
  const today = getTodayDateString(timeZone, now);
  const currentMonth = today.slice(0, 7);
  if (monthKey < currentMonth) return getDaysInMonth(monthKey);
  if (monthKey > currentMonth) return 0;
  return Number(today.slice(8, 10));
}

export function getRecentMonthKeys(endMonthKey: string, count: number): string[] {
  const keys: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    keys.push(shiftMonthKey(endMonthKey, -i));
  }
  return keys;
}

export function isDateInRange(dateStr: string, from?: string, to?: string): boolean {
  if (from && dateStr < from) return false;
  if (to && dateStr > to) return false;
  return true;
}

export function nextRecurringDate(dateStr: string, cadence: 'weekly' | 'monthly' | 'yearly'): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12));
  if (cadence === 'weekly') {
    dt.setUTCDate(dt.getUTCDate() + 7);
  } else if (cadence === 'monthly') {
    const targetMonth = dt.getUTCMonth() + 1;
    dt.setUTCMonth(targetMonth);
    // Avoid rollover (e.g., Jan 31 -> Mar 3)
    if (dt.getUTCMonth() !== targetMonth % 12) {
      dt.setUTCDate(0);
    }
  } else {
    dt.setUTCFullYear(dt.getUTCFullYear() + 1);
  }
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}
