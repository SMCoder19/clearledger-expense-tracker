import { getCurrencyInfo } from './currencies';
import type { ExchangeRateBundle, Transaction } from '../types';

/**
 * Decimal-safe monetary helpers using integer minor units where practical.
 * Avoids floating-point drift such as 0.1 + 0.2 = 0.30000000000000004.
 */
export function getMinorFactor(currencyCode: string): number {
  const { minorUnits } = getCurrencyInfo(currencyCode);
  return 10 ** minorUnits;
}

export function toMinorUnits(amount: number, currencyCode: string): number {
  const factor = getMinorFactor(currencyCode);
  return Math.round((amount + Number.EPSILON) * factor);
}

export function fromMinorUnits(minor: number, currencyCode: string): number {
  const factor = getMinorFactor(currencyCode);
  return minor / factor;
}

export function roundMoney(amount: number, currencyCode: string): number {
  return fromMinorUnits(toMinorUnits(amount, currencyCode), currencyCode);
}

export function sumMoney(amounts: number[], currencyCode: string): number {
  let totalMinor = 0;
  for (const a of amounts) {
    if (Number.isFinite(a)) {
      totalMinor += toMinorUnits(a, currencyCode);
    }
  }
  return fromMinorUnits(totalMinor, currencyCode);
}

export function subtractMoney(a: number, b: number, currencyCode: string): number {
  return fromMinorUnits(toMinorUnits(a, currencyCode) - toMinorUnits(b, currencyCode), currencyCode);
}

export function addMoney(a: number, b: number, currencyCode: string): number {
  return fromMinorUnits(toMinorUnits(a, currencyCode) + toMinorUnits(b, currencyCode), currencyCode);
}

/**
 * Validate raw string input for a positive monetary amount.
 * Rejects zero, negative, non-numeric, or excessive decimal precision.
 */
export function parsePositiveAmountInput(
  raw: string,
  currencyCode: string,
): { valid: boolean; value: number | null; error?: string } {
  const cleaned = raw.trim().replace(/,/g, '');
  if (!cleaned) {
    return { valid: false, value: null, error: 'Amount is required.' };
  }
  if (cleaned.startsWith('-')) {
    return { valid: false, value: null, error: 'Amount must be greater than zero.' };
  }
  if (!/^\d+(\.\d+)?$/.test(cleaned)) {
    return { valid: false, value: null, error: 'Enter a valid positive number.' };
  }
  const { minorUnits } = getCurrencyInfo(currencyCode);
  const parts = cleaned.split('.');
  if (parts[1] && parts[1].length > minorUnits) {
    return {
      valid: false,
      value: null,
      error:
        minorUnits === 0
          ? `${currencyCode} does not allow decimal places.`
          : `Use at most ${minorUnits} decimal places for ${currencyCode}.`,
    };
  }
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num <= 0) {
    return { valid: false, value: null, error: 'Amount must be greater than zero.' };
  }
  if (num > 999_999_999_999) {
    return { valid: false, value: null, error: 'Amount exceeds the maximum supported limit.' };
  }
  return { valid: true, value: roundMoney(num, currencyCode) };
}

/**
 * Parse an optional signed amount (e.g. opening balance, which can be 0 or negative).
 */
export function parseOptionalSignedAmount(
  raw: string,
  currencyCode: string,
): { valid: boolean; value: number; error?: string } {
  const cleaned = raw.trim().replace(/,/g, '');
  if (!cleaned) {
    return { valid: true, value: 0 };
  }
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) {
    return { valid: false, value: 0, error: 'Enter a valid number.' };
  }
  const { minorUnits } = getCurrencyInfo(currencyCode);
  const parts = cleaned.replace('-', '').split('.');
  if (parts[1] && parts[1].length > minorUnits) {
    return {
      valid: false,
      value: 0,
      error:
        minorUnits === 0
          ? `${currencyCode} does not allow decimal places.`
          : `Use at most ${minorUnits} decimal places for ${currencyCode}.`,
    };
  }
  const num = Number(cleaned);
  if (!Number.isFinite(num)) {
    return { valid: false, value: 0, error: 'Enter a valid number.' };
  }
  return { valid: true, value: roundMoney(num, currencyCode) };
}

/**
 * Convert an amount from `fromCurrency` to `toCurrency` using a rate bundle
 * where `bundle.rates[code]` = units of `code` per 1 `bundle.base_currency`.
 */
export function getConversionRate(
  fromCurrency: string,
  toCurrency: string,
  bundle?: ExchangeRateBundle | null,
): number | null {
  const from = fromCurrency.toUpperCase();
  const to = toCurrency.toUpperCase();
  if (from === to) return 1;
  if (!bundle || !bundle.rates) return null;

  const base = bundle.base_currency.toUpperCase();
  const rateFrom = from === base ? 1 : bundle.rates[from];
  const rateTo = to === base ? 1 : bundle.rates[to];
  if (!rateFrom || !rateTo || rateFrom <= 0 || rateTo <= 0) return null;

  return rateTo / rateFrom;
}

export function convertAmount(
  amount: number,
  fromCurrency: string,
  toCurrency: string,
  bundle?: ExchangeRateBundle | null,
): { converted: number; rate: number; usedConversion: boolean } {
  const from = fromCurrency.toUpperCase();
  const to = toCurrency.toUpperCase();
  if (from === to) {
    return { converted: roundMoney(amount, to), rate: 1, usedConversion: false };
  }
  const rate = getConversionRate(from, to, bundle);
  if (rate === null) {
    return { converted: roundMoney(amount, from), rate: 1, usedConversion: false };
  }
  return {
    converted: roundMoney(amount * rate, to),
    rate,
    usedConversion: true,
  };
}

/**
 * Convert a persisted transaction into the user's currently selected display currency.
 * Never overwrites original values.
 * Priority:
 * 1) Same as original currency -> amount_original
 * 2) Same as stored base currency -> amount_base
 * 3) Live/cached bundle rate from original currency -> converted
 * 4) Live/cached bundle rate from stored base currency -> converted
 * 5) Fallback to amount_base (explicitly flagged via `converted: false`)
 */
export function getTransactionDisplayAmount(
  tx: Transaction,
  displayCurrency: string,
  bundle?: ExchangeRateBundle | null,
): { amount: number; currency: string; rate: number; source: string } {
  const target = displayCurrency.toUpperCase();
  const origCurr = tx.currency_original.toUpperCase();
  const baseCurr = tx.base_currency.toUpperCase();

  if (target === origCurr) {
    return {
      amount: roundMoney(tx.amount_original, target),
      currency: target,
      rate: 1,
      source: 'original',
    };
  }
  if (target === baseCurr) {
    return {
      amount: roundMoney(tx.amount_base, target),
      currency: target,
      rate: tx.exchange_rate,
      source: tx.exchange_rate_source,
    };
  }
  const rateFromOrig = getConversionRate(origCurr, target, bundle);
  if (rateFromOrig !== null) {
    return {
      amount: roundMoney(tx.amount_original * rateFromOrig, target),
      currency: target,
      rate: rateFromOrig,
      source: bundle?.source ?? 'cached',
    };
  }
  const rateFromBase = getConversionRate(baseCurr, target, bundle);
  if (rateFromBase !== null) {
    return {
      amount: roundMoney(tx.amount_base * rateFromBase, target),
      currency: target,
      rate: rateFromBase,
      source: bundle?.source ?? 'cached',
    };
  }
  return {
    amount: roundMoney(tx.amount_original, origCurr),
    currency: origCurr,
    rate: 1,
    source: 'unconverted',
  };
}

export function formatMoney(
  amount: number,
  currencyCode: string,
  options?: { compact?: boolean; signed?: boolean },
): string {
  const code = (currencyCode || 'USD').toUpperCase();
  const { minorUnits } = getCurrencyInfo(code);
  const locale = code === 'INR' ? 'en-IN' : 'en-US';
  const absAmount = Math.abs(amount);
  const isNeg = amount < 0 && toMinorUnits(amount, code) !== 0;

  let formatted: string;
  try {
    formatted = new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: code,
      minimumFractionDigits: options?.compact ? 0 : minorUnits,
      maximumFractionDigits: options?.compact ? 1 : minorUnits,
      notation: options?.compact ? 'compact' : 'standard',
    }).format(absAmount);
  } catch {
    formatted = `${code} ${absAmount.toFixed(minorUnits)}`;
  }

  if (isNeg) return `-${formatted}`;
  if (options?.signed && amount > 0) return `+${formatted}`;
  return formatted;
}
