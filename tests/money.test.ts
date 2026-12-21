import { describe, it, expect } from 'vitest';
import {
  addMoney,
  convertAmount,
  getTransactionDisplayAmount,
  parseOptionalSignedAmount,
  parsePositiveAmountInput,
  subtractMoney,
  sumMoney,
} from '../src/lib/money';
import type { ExchangeRateBundle, Transaction } from '../src/types';

const sampleRates: ExchangeRateBundle = {
  base_currency: 'USD',
  rates: { USD: 1, INR: 84, EUR: 0.92, JPY: 150 },
  rate_date: '2026-12-19',
  source: 'cached',
  provider: 'test',
  fetched_at: '2026-12-19T00:00:00Z',
};

describe('money helpers', () => {
  it('avoids floating-point drift on additions and sums', () => {
    expect(addMoney(0.1, 0.2, 'USD')).toBe(0.3);
    expect(sumMoney([0.1, 0.2, 0.3], 'USD')).toBe(0.6);
    expect(subtractMoney(100, 33.33, 'USD')).toBe(66.67);
  });

  it('validates positive amounts and currency decimal precision', () => {
    expect(parsePositiveAmountInput('125.50', 'USD').valid).toBe(true);
    expect(parsePositiveAmountInput('0', 'USD').valid).toBe(false);
    expect(parsePositiveAmountInput('-10', 'USD').valid).toBe(false);
    expect(parsePositiveAmountInput('abc', 'USD').valid).toBe(false);
    expect(parsePositiveAmountInput('10.123', 'USD').valid).toBe(false);
    // Zero-decimal currency JPY
    expect(parsePositiveAmountInput('1500', 'JPY').valid).toBe(true);
    expect(parsePositiveAmountInput('1500.5', 'JPY').valid).toBe(false);
  });

  it('allows zero or negative optional opening balance', () => {
    expect(parseOptionalSignedAmount('', 'USD')).toEqual({ valid: true, value: 0 });
    expect(parseOptionalSignedAmount('-250.5', 'USD')).toEqual({ valid: true, value: -250.5 });
  });

  it('converts currencies consistently via rate bundle', () => {
    const res = convertAmount(10, 'USD', 'INR', sampleRates);
    expect(res.usedConversion).toBe(true);
    expect(res.converted).toBe(840);
    expect(res.rate).toBe(84);

    const eurToInr = convertAmount(92, 'EUR', 'INR', sampleRates);
    expect(eurToInr.converted).toBeCloseTo(8400, 0);
  });

  it('never alters original transaction values when display currency changes', () => {
    const tx: Transaction = {
      id: 't1',
      user_id: 'u1',
      title: 'Hotel',
      transaction_type: 'expense',
      category_id: 'c1',
      amount_original: 100,
      currency_original: 'USD',
      amount_base: 8400,
      base_currency: 'INR',
      exchange_rate: 84,
      exchange_rate_date: '2026-12-19',
      exchange_rate_source: 'cached',
      payment_method: 'Card',
      transaction_date: '2026-12-10',
      notes: '',
      recurring_rule_id: null,
      created_at: '2026-12-10T10:00:00Z',
      updated_at: '2026-12-10T10:00:00Z',
    };

    expect(getTransactionDisplayAmount(tx, 'USD', sampleRates).amount).toBe(100);
    expect(getTransactionDisplayAmount(tx, 'INR', sampleRates).amount).toBe(8400);
    expect(getTransactionDisplayAmount(tx, 'EUR', sampleRates).amount).toBe(92);
    expect(tx.amount_original).toBe(100);
    expect(tx.currency_original).toBe('USD');
  });
});
