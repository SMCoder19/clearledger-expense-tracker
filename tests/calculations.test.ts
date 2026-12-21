import { describe, it, expect } from 'vitest';
import {
  buildDailySeries,
  buildWeeklySeries,
  computeBudgetSummary,
  computeCategoryBreakdown,
  computeMonthlySummary,
  computeTotalBalance,
} from '../src/lib/calculations';
import type { Budget, Category, Transaction } from '../src/types';

function makeTx(overrides: Partial<Transaction>): Transaction {
  return {
    id: crypto.randomUUID(),
    user_id: 'u1',
    title: 'Item',
    transaction_type: 'expense',
    category_id: 'c-food',
    amount_original: 100,
    currency_original: 'USD',
    amount_base: 100,
    base_currency: 'USD',
    exchange_rate: 1,
    exchange_rate_date: null,
    exchange_rate_source: 'identity',
    payment_method: 'Card',
    transaction_date: '2026-12-10',
    notes: '',
    recurring_rule_id: null,
    created_at: '2026-12-10T10:00:00Z',
    updated_at: '2026-12-10T10:00:00Z',
    ...overrides,
  };
}

const categories: Category[] = [
  {
    id: 'c-food',
    user_id: 'u1',
    name: 'Food',
    transaction_type: 'expense',
    icon_key: 'utensils',
    color_hex: '#F97316',
    is_archived: false,
    created_at: '',
    updated_at: '',
  },
  {
    id: 'c-rent',
    user_id: 'u1',
    name: 'Rent',
    transaction_type: 'expense',
    icon_key: 'home',
    color_hex: '#38BDF8',
    is_archived: false,
    created_at: '',
    updated_at: '',
  },
  {
    id: 'c-sal',
    user_id: 'u1',
    name: 'Salary',
    transaction_type: 'income',
    icon_key: 'briefcase',
    color_hex: '#34D399',
    is_archived: false,
    created_at: '',
    updated_at: '',
  },
];

describe('financial calculations', () => {
  const txs: Transaction[] = [
    makeTx({ transaction_type: 'income', category_id: 'c-sal', amount_original: 3000, amount_base: 3000, transaction_date: '2026-12-01' }),
    makeTx({ transaction_type: 'expense', category_id: 'c-rent', amount_original: 1200, amount_base: 1200, transaction_date: '2026-12-02' }),
    makeTx({ transaction_type: 'expense', category_id: 'c-food', amount_original: 300, amount_base: 300, transaction_date: '2026-12-09' }),
    // Previous month transaction
    makeTx({ transaction_type: 'income', category_id: 'c-sal', amount_original: 2000, amount_base: 2000, transaction_date: '2026-11-01' }),
    makeTx({ transaction_type: 'expense', category_id: 'c-food', amount_original: 500, amount_base: 500, transaction_date: '2026-11-15' }),
  ];

  it('computes monthly income, expenses, and net cash flow accurately', () => {
    const dec = computeMonthlySummary(txs, '2026-12', 'USD');
    expect(dec.income).toBe(3000);
    expect(dec.expenses).toBe(1500);
    expect(dec.netCashFlow).toBe(1500);
    expect(dec.transactionCount).toBe(3);
  });

  it('computes all-time total balance using opening balance rule', () => {
    const bal = computeTotalBalance(txs, 1000, 'USD', 'USD');
    expect(bal.cumulativeIncome).toBe(5000);
    expect(bal.cumulativeExpenses).toBe(2000);
    expect(bal.totalBalance).toBe(4000);
  });

  it('supports negative budget remaining and accurate status states', () => {
    const budgets: Budget[] = [
      {
        id: 'b1',
        user_id: 'u1',
        month_key: '2026-12',
        category_id: null,
        amount: 1000,
        currency_code: 'USD',
        is_default: false,
        created_at: '',
        updated_at: '',
      },
    ];
    const over = computeBudgetSummary(budgets, '2026-12', 1500, null, 'USD', 'USD');
    expect(over.hasBudget).toBe(true);
    expect(over.remaining).toBe(-500);
    expect(over.status).toBe('over_budget');
    expect(over.utilizationPercent).toBe(150);

    const near = computeBudgetSummary(budgets, '2026-12', 850, null, 'USD', 'USD');
    expect(near.status).toBe('near_limit');

    const ok = computeBudgetSummary(budgets, '2026-12', 500, null, 'USD', 'USD');
    expect(ok.status).toBe('on_track');

    const unset = computeBudgetSummary([], '2026-12', 500, null, 'USD', 'USD');
    expect(unset.hasBudget).toBe(false);
    expect(unset.status).toBe('unset');
  });

  it('computes category breakdown and avoids divide-by-zero', () => {
    const breakdown = computeCategoryBreakdown(txs, categories, '2026-12', 'expense', 'USD');
    expect(breakdown[0].name).toBe('Rent');
    expect(breakdown[0].sharePercent).toBe(80);
    expect(breakdown[1].name).toBe('Food');
    expect(breakdown[1].sharePercent).toBe(20);

    const empty = computeCategoryBreakdown([], categories, '2026-12', 'expense', 'USD');
    expect(empty).toEqual([]);
  });

  it('builds daily and weekly series accurately', () => {
    const daily = buildDailySeries(txs, '2026-12', 'USD');
    expect(daily.length).toBe(31);
    expect(daily[0].income).toBe(3000);
    expect(daily[1].expense).toBe(1200);

    const weekly = buildWeeklySeries(txs, '2026-12', 'USD');
    expect(weekly[0].income).toBe(3000);
    expect(weekly[0].expense).toBe(1200);
    expect(weekly[1].expense).toBe(300);
  });
});
