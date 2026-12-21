import { describe, it, expect } from 'vitest';
import { buildTransactionsCsv } from '../src/lib/csv';
import type { Category, Transaction } from '../src/types';

describe('CSV export', () => {
  it('escapes formula injection prefixes and preserves original + display currencies', () => {
    const cats: Category[] = [
      {
        id: 'c1',
        user_id: 'u1',
        name: 'Food',
        transaction_type: 'expense',
        icon_key: 'utensils',
        color_hex: '#F97316',
        is_archived: false,
        created_at: '',
        updated_at: '',
      },
    ];
    const txs: Transaction[] = [
      {
        id: 't1',
        user_id: 'u1',
        title: '=SUM(A1:A2)',
        transaction_type: 'expense',
        category_id: 'c1',
        amount_original: 12.5,
        currency_original: 'USD',
        amount_base: 1050,
        base_currency: 'INR',
        exchange_rate: 84,
        exchange_rate_date: '2026-12-19',
        exchange_rate_source: 'cached',
        payment_method: 'Card',
        transaction_date: '2026-12-10',
        notes: 'Note, with "quotes"',
        recurring_rule_id: null,
        created_at: '',
        updated_at: '',
      },
    ];

    const csv = buildTransactionsCsv(txs, cats, 'INR');
    expect(csv).toContain("'=SUM(A1:A2)");
    expect(csv).toContain('"Note, with ""quotes"""');
    expect(csv).toContain('12.5,USD,1050,INR');
  });
});
