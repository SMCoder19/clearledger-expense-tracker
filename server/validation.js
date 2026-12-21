export const CURRENCY_MINOR_UNITS = {
  INR: 2,
  USD: 2,
  EUR: 2,
  GBP: 2,
  JPY: 0,
  AUD: 2,
  CAD: 2,
  SGD: 2,
  AED: 2,
  CHF: 2,
  CNY: 2,
  HKD: 2,
  NZD: 2,
  SEK: 2,
  NOK: 2,
  DKK: 2,
  MXN: 2,
  BRL: 2,
  ZAR: 2,
  KRW: 0,
  THB: 2,
  MYR: 2,
  IDR: 0,
  PHP: 2,
  PLN: 2,
  TRY: 2,
  SAR: 2,
  ILS: 2,
};

export const PAYMENT_METHODS = new Set(['', 'Cash', 'UPI', 'Card', 'Bank Transfer', 'Other']);
export const RATE_SOURCES = new Set(['identity', 'live', 'cached', 'historical', 'manual']);
export const CADENCES = new Set(['weekly', 'monthly', 'yearly']);

export function isValidCurrency(code) {
  return typeof code === 'string' && Object.prototype.hasOwnProperty.call(CURRENCY_MINOR_UNITS, code.toUpperCase());
}

export function roundForCurrency(value, currencyCode) {
  const minor = CURRENCY_MINOR_UNITS[currencyCode.toUpperCase()] ?? 2;
  const factor = 10 ** minor;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

export function isValidEmail(email) {
  return typeof email === 'string' && email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export function isValidPassword(password) {
  return typeof password === 'string' && password.length >= 8 && password.length <= 128;
}

export function isValidDate(dateStr) {
  if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function isValidMonthKey(monthKey) {
  return typeof monthKey === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(monthKey);
}

export function isValidColorHex(hex) {
  return typeof hex === 'string' && /^#[0-9A-Fa-f]{6}$/.test(hex);
}

export function validatePositiveAmount(value, currencyCode) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return { valid: false, error: 'Amount must be a positive number.' };
  }
  if (value > 999_999_999_999) {
    return { valid: false, error: 'Amount exceeds the maximum supported limit.' };
  }
  const minor = CURRENCY_MINOR_UNITS[currencyCode.toUpperCase()] ?? 2;
  const str = String(value);
  const dec = str.includes('.') ? str.split('.')[1] : '';
  if (dec.length > minor && !str.includes('e')) {
    return {
      valid: false,
      error:
        minor === 0
          ? `${currencyCode} does not allow decimal places.`
          : `Use at most ${minor} decimal places for ${currencyCode}.`,
    };
  }
  return { valid: true, value: roundForCurrency(value, currencyCode) };
}

export function sanitizeString(value, maxLen = 200) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}
