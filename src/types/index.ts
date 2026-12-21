export type TransactionType = 'expense' | 'income';

export type PaymentMethod = '' | 'Cash' | 'UPI' | 'Card' | 'Bank Transfer' | 'Other';

export type ExchangeRateSource = 'identity' | 'live' | 'cached' | 'historical' | 'manual';

export type RecurringCadence = 'none' | 'weekly' | 'monthly' | 'yearly';

export type ThemeMode = 'dark' | 'light';

export type NavTab =
  | 'dashboard'
  | 'daily-log'
  | 'transactions'
  | 'insights'
  | 'budget'
  | 'settings';

export type BackendMode = 'supabase' | 'local';

export interface UserProfile {
  id: string;
  display_name: string;
  email: string;
  avatar_url: string | null;
  auth_provider: 'email' | 'google' | string;
  preferred_currency: string;
  timezone: string;
  opening_balance: number;
  opening_balance_currency: string;
  default_monthly_budget: number | null;
  default_monthly_budget_currency: string;
  budget_alert_thresholds: number[];
  budget_alerts_enabled: boolean;
  theme: ThemeMode;
  onboarding_completed: boolean;
  created_at: string;
  updated_at: string;
}

export interface Category {
  id: string;
  user_id: string;
  name: string;
  transaction_type: TransactionType;
  icon_key: string;
  color_hex: string;
  is_archived: boolean;
  created_at: string;
  updated_at: string;
}

export interface Transaction {
  id: string;
  user_id: string;
  title: string;
  transaction_type: TransactionType;
  category_id: string;
  amount_original: number;
  currency_original: string;
  amount_base: number;
  base_currency: string;
  exchange_rate: number;
  exchange_rate_date: string | null;
  exchange_rate_source: ExchangeRateSource;
  payment_method: PaymentMethod;
  transaction_date: string; // YYYY-MM-DD
  notes: string;
  recurring_rule_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface Budget {
  id: string;
  user_id: string;
  month_key: string; // YYYY-MM
  category_id: string | null;
  amount: number;
  currency_code: string;
  is_default: boolean;
  created_at: string;
  updated_at: string;
}

export interface RecurringRule {
  id: string;
  user_id: string;
  title: string;
  transaction_type: TransactionType;
  category_id: string;
  amount: number;
  currency_code: string;
  cadence: 'weekly' | 'monthly' | 'yearly';
  next_due_date: string;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface ExchangeRateBundle {
  base_currency: string;
  rates: Record<string, number>; // quote -> units per 1 base
  rate_date: string;
  source: 'live' | 'cached' | 'fallback';
  provider: string;
  fetched_at: string;
}

export interface TransactionInput {
  title: string;
  transaction_type: TransactionType;
  category_id: string;
  amount_original: number;
  currency_original: string;
  exchange_rate?: number;
  exchange_rate_date?: string | null;
  exchange_rate_source?: ExchangeRateSource;
  payment_method: PaymentMethod;
  transaction_date: string;
  notes: string;
  recurring_cadence?: RecurringCadence;
}

export interface CategoryInput {
  name: string;
  transaction_type: TransactionType;
  icon_key: string;
  color_hex: string;
  is_archived?: boolean;
}

export interface BudgetInput {
  month_key: string;
  amount: number;
  currency_code: string;
  is_default?: boolean;
  category_id?: string | null;
}

export interface ProfileUpdateInput {
  display_name?: string;
  avatar_url?: string | null;
  preferred_currency?: string;
  timezone?: string;
  opening_balance?: number;
  opening_balance_currency?: string;
  default_monthly_budget?: number | null;
  default_monthly_budget_currency?: string;
  budget_alert_thresholds?: number[];
  budget_alerts_enabled?: boolean;
  theme?: ThemeMode;
  onboarding_completed?: boolean;
}

export interface TransactionFilters {
  search: string;
  type: 'all' | TransactionType;
  categoryId: string; // '' or id
  paymentMethod: '' | PaymentMethod;
  dateFrom: string;
  dateTo: string;
  sortBy: 'newest' | 'oldest' | 'highest' | 'lowest' | 'category' | 'title';
  groupBy: 'none' | 'date' | 'month';
}
