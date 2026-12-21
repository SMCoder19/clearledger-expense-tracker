import { parsePositiveAmountInput } from './money';
import { isSupportedCurrency } from './currencies';
import type { PaymentMethod, TransactionType } from '../types';

export const ALLOWED_PAYMENT_METHODS: PaymentMethod[] = [
  '',
  'Cash',
  'UPI',
  'Card',
  'Bank Transfer',
  'Other',
];

export interface TransactionValidationErrors {
  title?: string;
  amount?: string;
  category_id?: string;
  transaction_date?: string;
  currency_original?: string;
  exchange_rate?: string;
  payment_method?: string;
  notes?: string;
}

export function validateTransactionForm(input: {
  title: string;
  transaction_type: TransactionType;
  amountRaw: string;
  category_id: string;
  transaction_date: string;
  currency_original: string;
  manualRateRaw?: string;
  useManualRate?: boolean;
  payment_method: PaymentMethod;
  notes: string;
}): {
  valid: boolean;
  amountValue: number | null;
  manualRateValue: number | null;
  errors: TransactionValidationErrors;
} {
  const errors: TransactionValidationErrors = {};
  const title = input.title.trim();

  if (!title) {
    errors.title = 'Title is required.';
  } else if (title.length > 140) {
    errors.title = 'Title must be 140 characters or fewer.';
  }

  const currency = input.currency_original.toUpperCase();
  if (!isSupportedCurrency(currency)) {
    errors.currency_original = 'Select a supported ISO 4217 currency.';
  }

  const amountParsed = parsePositiveAmountInput(input.amountRaw, currency);
  if (!amountParsed.valid) {
    errors.amount = amountParsed.error;
  }

  if (!input.category_id) {
    errors.category_id = 'Select a category.';
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.transaction_date)) {
    errors.transaction_date = 'Enter a valid date.';
  }

  let manualRateValue: number | null = null;
  if (input.useManualRate) {
    const raw = (input.manualRateRaw || '').trim();
    if (!/^\d+(\.\d+)?$/.test(raw)) {
      errors.exchange_rate = 'Enter a valid positive exchange rate.';
    } else {
      const r = Number(raw);
      if (!Number.isFinite(r) || r <= 0 || r > 1_000_000) {
        errors.exchange_rate = 'Exchange rate must be greater than zero.';
      } else {
        manualRateValue = r;
      }
    }
  }

  if (!ALLOWED_PAYMENT_METHODS.includes(input.payment_method)) {
    errors.payment_method = 'Select a valid payment method.';
  }

  if (input.notes.length > 1000) {
    errors.notes = 'Notes must be 1,000 characters or fewer.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    amountValue: amountParsed.value,
    manualRateValue,
    errors,
  };
}

export function validateEmail(email: string): string | null {
  const trimmed = email.trim();
  if (!trimmed) return 'Email is required.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return 'Enter a valid email address.';
  return null;
}

export function validatePassword(password: string): string | null {
  if (!password) return 'Password is required.';
  if (password.length < 8) return 'Password must be at least 8 characters.';
  if (password.length > 128) return 'Password is too long.';
  return null;
}

export function validateCategoryName(name: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return 'Category name is required.';
  if (trimmed.length > 60) return 'Category name must be 60 characters or fewer.';
  return null;
}
