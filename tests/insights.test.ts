import { describe, it, expect } from 'vitest';
import { generateInsightsReport } from '../src/lib/insights';
import type { Category, Transaction } from '../src/types';

const categories: Category[] = [
  {
    id: 'c-food',
    user_id: 'u1',
    name: 'Food & Dining',
    transaction_type: 'expense',
    icon_key: 'utensils',
    color_hex: '#F97316',
    is_archived: false,
    created_at: '',
    updated_at: '',
  },
];

function tx(date: string, amount: number): Transaction {
  return {
    id: `${date}-${amount}`,
    user_id: 'u1',
    title: 'Lunch',
    transaction_type: 'expense',
    category_id: 'c-food',
    amount_original: amount,
    currency_original: 'USD',
    amount_base: amount,
    base_currency: 'USD',
    exchange_rate: 1,
    exchange_rate_date: null,
    exchange_rate_source: 'identity',
    payment_method: '',
    transaction_date: date,
    notes: '',
    recurring_rule_id: null,
    created_at: '',
    updated_at: '',
  };
}

describe('insights report & observation rules', () => {
  it('omits percentage change when previous period baseline is zero', () => {
    const report = generateInsightsReport({
      transactions: [tx('2026-12-05', 200)],
      categories,
      budgets: [],
      monthKey: '2026-12',
      defaultMonthlyBudget: null,
      defaultCurrency: 'USD',
      displayCurrency: 'USD',
      timezone: 'UTC',
      now: new Date('2026-12-10T12:00:00Z'),
    });

    expect(report.totalExpenseChangePercent).toBeNull();
    const zeroObs = report.observations.find((o) => o.id === 'total-from-zero');
    expect(zeroObs).toBeDefined();
    expect(zeroObs?.text.toLowerCase()).toContain('started from zero');
    expect(zeroObs?.text).not.toContain('%');
  });

  it('compares equivalent elapsed days during a partial month', () => {
    const report = generateInsightsReport({
      transactions: [
        tx('2026-12-03', 100), // within days 1-10
        tx('2026-11-05', 200), // within days 1-10
        tx('2026-11-25', 900), // after day 10 — must NOT skew partial-month baseline
      ],
      categories,
      budgets: [],
      monthKey: '2026-12',
      defaultMonthlyBudget: 500,
      defaultCurrency: 'USD',
      displayCurrency: 'USD',
      timezone: 'UTC',
      now: new Date('2026-12-10T12:00:00Z'),
    });

    expect(report.isPartialMonth).toBe(true);
    expect(report.elapsedDays).toBe(10);
    expect(report.previousComparableExpenses).toBe(200);
    expect(report.totalExpenseChangePercent).toBe(-50);
    expect(report.averageDailyElapsed).toBe(10);
  });
});
