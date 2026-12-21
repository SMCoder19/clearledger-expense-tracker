import { isSupabaseConfigured, getSupabaseClient } from './supabase';
import { STARTER_CATEGORIES } from './starterCategories';
import { getBrowserTimezone, nextRecurringDate } from './dates';
import { roundMoney, getConversionRate } from './money';
import type {
  BackendMode,
  Budget,
  BudgetInput,
  Category,
  CategoryInput,
  ExchangeRateBundle,
  ProfileUpdateInput,
  RecurringRule,
  Transaction,
  TransactionInput,
  UserProfile,
} from '../types';

export interface AuthSession {
  user: UserProfile;
}

export interface DataProvider {
  mode: BackendMode;
  getCurrentSession(): Promise<AuthSession | null>;
  signUpWithEmail(email: string, password: string, displayName: string): Promise<AuthSession>;
  signInWithEmail(email: string, password: string): Promise<AuthSession>;
  signInWithGoogle(): Promise<void>;
  requestPasswordReset(email: string): Promise<{ message: string }>;
  changePassword(currentPassword: string, newPassword: string): Promise<void>;
  signOut(): Promise<void>;
  deleteAccount(confirmation: string): Promise<void>;

  updateProfile(patch: ProfileUpdateInput): Promise<UserProfile>;

  listCategories(): Promise<Category[]>;
  createCategory(input: CategoryInput): Promise<Category>;
  updateCategory(id: string, patch: Partial<CategoryInput>): Promise<Category>;
  deleteCategory(id: string): Promise<void>;

  listTransactions(): Promise<Transaction[]>;
  createTransaction(
    input: TransactionInput,
    profile: UserProfile,
    rateBundle: ExchangeRateBundle | null,
  ): Promise<{ transaction: Transaction; recurringRule?: RecurringRule }>;
  updateTransaction(
    id: string,
    input: Partial<TransactionInput>,
    existing: Transaction,
    profile: UserProfile,
    rateBundle: ExchangeRateBundle | null,
  ): Promise<Transaction>;
  deleteTransaction(id: string): Promise<void>;

  listBudgets(): Promise<Budget[]>;
  upsertBudget(input: BudgetInput): Promise<Budget>;
  deleteBudget(id: string): Promise<void>;

  listRecurringRules(): Promise<RecurringRule[]>;
  deleteRecurringRule(id: string): Promise<void>;

  getExchangeRates(baseCurrency: string, refresh?: boolean): Promise<ExchangeRateBundle>;
}

async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
    ...init,
  });

  if (res.status === 204) {
    return undefined as T;
  }

  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    // non-JSON response
  }

  if (!res.ok) {
    const msg =
      data && typeof data === 'object' && 'error' in data && typeof data.error === 'string'
        ? data.error
        : `Request failed (${res.status})`;
    const err = new Error(msg) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }

  return data as T;
}

class LocalApiProvider implements DataProvider {
  mode: BackendMode = 'local';

  async getCurrentSession(): Promise<AuthSession | null> {
    try {
      const data = await apiFetch<{ user: UserProfile }>('/api/auth/me');
      return { user: data.user };
    } catch (err) {
      if ((err as { status?: number }).status === 401) {
        return null;
      }
      throw err;
    }
  }

  async signUpWithEmail(email: string, password: string, displayName: string): Promise<AuthSession> {
    const data = await apiFetch<{ user: UserProfile }>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({
        email,
        password,
        display_name: displayName,
        timezone: getBrowserTimezone(),
      }),
    });
    return { user: data.user };
  }

  async signInWithEmail(email: string, password: string): Promise<AuthSession> {
    const data = await apiFetch<{ user: UserProfile }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    return { user: data.user };
  }

  async signInWithGoogle(): Promise<void> {
    throw new Error(
      'Google OAuth requires Supabase credentials (VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY) in .env.local. Use email/password in local mode or configure Supabase to enable Google sign-in.',
    );
  }

  async requestPasswordReset(email: string): Promise<{ message: string }> {
    return apiFetch<{ message: string }>('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  }

  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    await apiFetch('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
    });
  }

  async signOut(): Promise<void> {
    await apiFetch('/api/auth/logout', { method: 'POST' });
  }

  async deleteAccount(confirmation: string): Promise<void> {
    await apiFetch('/api/account', {
      method: 'DELETE',
      body: JSON.stringify({ confirmation }),
    });
  }

  async updateProfile(patch: ProfileUpdateInput): Promise<UserProfile> {
    const data = await apiFetch<{ user: UserProfile }>('/api/profile', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    return data.user;
  }

  async listCategories(): Promise<Category[]> {
    const data = await apiFetch<{ categories: Category[] }>('/api/categories');
    return data.categories;
  }

  async createCategory(input: CategoryInput): Promise<Category> {
    const data = await apiFetch<{ category: Category }>('/api/categories', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return data.category;
  }

  async updateCategory(id: string, patch: Partial<CategoryInput>): Promise<Category> {
    const data = await apiFetch<{ category: Category }>(`/api/categories/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    return data.category;
  }

  async deleteCategory(id: string): Promise<void> {
    await apiFetch(`/api/categories/${encodeURIComponent(id)}`, { method: 'DELETE' });
  }

  async listTransactions(): Promise<Transaction[]> {
    const data = await apiFetch<{ transactions: Transaction[] }>('/api/transactions');
    return data.transactions;
  }

  async createTransaction(
    input: TransactionInput,
  ): Promise<{ transaction: Transaction; recurringRule?: RecurringRule }> {
    return apiFetch<{ transaction: Transaction; recurringRule?: RecurringRule }>('/api/transactions', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  async updateTransaction(id: string, input: Partial<TransactionInput>): Promise<Transaction> {
    const data = await apiFetch<{ transaction: Transaction }>(
      `/api/transactions/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(input),
      },
    );
    return data.transaction;
  }

  async deleteTransaction(id: string): Promise<void> {
    await apiFetch(`/api/transactions/${encodeURIComponent(id)}`, { method: 'DELETE' });
  }

  async listBudgets(): Promise<Budget[]> {
    const data = await apiFetch<{ budgets: Budget[] }>('/api/budgets');
    return data.budgets;
  }

  async upsertBudget(input: BudgetInput): Promise<Budget> {
    const data = await apiFetch<{ budget: Budget }>('/api/budgets', {
      method: 'PUT',
      body: JSON.stringify(input),
    });
    return data.budget;
  }

  async deleteBudget(id: string): Promise<void> {
    await apiFetch(`/api/budgets/${encodeURIComponent(id)}`, { method: 'DELETE' });
  }

  async listRecurringRules(): Promise<RecurringRule[]> {
    const data = await apiFetch<{ rules: RecurringRule[] }>('/api/recurring-rules');
    return data.rules;
  }

  async deleteRecurringRule(id: string): Promise<void> {
    await apiFetch(`/api/recurring-rules/${encodeURIComponent(id)}`, { method: 'DELETE' });
  }

  async getExchangeRates(baseCurrency: string, refresh = false): Promise<ExchangeRateBundle> {
    const qs = new URLSearchParams({ base: baseCurrency.toUpperCase() });
    if (refresh) qs.set('refresh', '1');
    return apiFetch<ExchangeRateBundle>(`/api/rates?${qs.toString()}`);
  }
}

class SupabaseProvider implements DataProvider {
  mode: BackendMode = 'supabase';

  private get client() {
    const c = getSupabaseClient();
    if (!c) throw new Error('Supabase client is not configured.');
    return c;
  }

  private async ensureProfileAndStarters(authUser: {
    id: string;
    email?: string;
    user_metadata?: Record<string, unknown>;
    app_metadata?: Record<string, unknown>;
  }): Promise<UserProfile> {
    const { data: existing, error } = await this.client
      .from('profiles')
      .select('*')
      .eq('id', authUser.id)
      .maybeSingle();

    if (error) throw error;
    let profile = existing as UserProfile | null;

    if (!profile) {
      const displayName =
        (typeof authUser.user_metadata?.full_name === 'string' && authUser.user_metadata.full_name) ||
        (typeof authUser.user_metadata?.name === 'string' && authUser.user_metadata.name) ||
        (authUser.email ? authUser.email.split('@')[0] : 'User');
      const { data: inserted, error: insertErr } = await this.client
        .from('profiles')
        .insert({
          id: authUser.id,
          email: authUser.email || '',
          display_name: displayName,
          avatar_url:
            typeof authUser.user_metadata?.avatar_url === 'string'
              ? authUser.user_metadata.avatar_url
              : null,
          auth_provider:
            typeof authUser.app_metadata?.provider === 'string'
              ? authUser.app_metadata.provider
              : 'email',
          timezone: getBrowserTimezone(),
        })
        .select('*')
        .single();
      if (insertErr) throw insertErr;
      profile = inserted as UserProfile;
    }

    // Seed starter categories if user has none
    const { count } = await this.client
      .from('categories')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', authUser.id);

    if (!count || count === 0) {
      await this.client.from('categories').insert(
        STARTER_CATEGORIES.map((c) => ({
          ...c,
          user_id: authUser.id,
          is_archived: false,
        })),
      );
    }

    return {
      ...profile,
      opening_balance: Number(profile.opening_balance ?? 0),
      default_monthly_budget:
        profile.default_monthly_budget === null ? null : Number(profile.default_monthly_budget),
    };
  }

  async getCurrentSession(): Promise<AuthSession | null> {
    const { data, error } = await this.client.auth.getSession();
    if (error || !data.session?.user) return null;
    const user = await this.ensureProfileAndStarters(data.session.user);
    return { user };
  }

  async signUpWithEmail(email: string, password: string, displayName: string): Promise<AuthSession> {
    const { data, error } = await this.client.auth.signUp({
      email,
      password,
      options: { data: { full_name: displayName } },
    });
    if (error) throw error;
    if (!data.user) throw new Error('Account created. Check your email to confirm your account.');
    if (!data.session) {
      throw new Error('Check your email to confirm your account before signing in.');
    }
    const user = await this.ensureProfileAndStarters(data.user);
    return { user };
  }

  async signInWithEmail(email: string, password: string): Promise<AuthSession> {
    const { data, error } = await this.client.auth.signInWithPassword({ email, password });
    if (error) throw error;
    if (!data.user) throw new Error('Unable to sign in.');
    const user = await this.ensureProfileAndStarters(data.user);
    return { user };
  }

  async signInWithGoogle(): Promise<void> {
    const { error } = await this.client.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    });
    if (error) throw error;
  }

  async requestPasswordReset(email: string): Promise<{ message: string }> {
    const { error } = await this.client.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}`,
    });
    if (error) throw error;
    return { message: 'Password reset link sent to your email address.' };
  }

  async changePassword(_currentPassword: string, newPassword: string): Promise<void> {
    const { error } = await this.client.auth.updateUser({ password: newPassword });
    if (error) throw error;
  }

  async signOut(): Promise<void> {
    const { error } = await this.client.auth.signOut();
    if (error) throw error;
  }

  async deleteAccount(confirmation: string): Promise<void> {
    if (confirmation !== 'DELETE') throw new Error('Type DELETE to confirm account deletion.');
    const { error } = await this.client.rpc('delete_own_account');
    if (error) throw error;
    await this.client.auth.signOut();
  }

  async updateProfile(patch: ProfileUpdateInput): Promise<UserProfile> {
    const { data: userData } = await this.client.auth.getUser();
    if (!userData.user) throw new Error('Not authenticated.');
    const { data, error } = await this.client
      .from('profiles')
      .update(patch)
      .eq('id', userData.user.id)
      .select('*')
      .single();
    if (error) throw error;
    return {
      ...(data as UserProfile),
      opening_balance: Number(data.opening_balance ?? 0),
      default_monthly_budget:
        data.default_monthly_budget === null ? null : Number(data.default_monthly_budget),
    };
  }

  async listCategories(): Promise<Category[]> {
    const { data, error } = await this.client
      .from('categories')
      .select('*')
      .order('transaction_type')
      .order('name');
    if (error) throw error;
    return (data ?? []) as Category[];
  }

  async createCategory(input: CategoryInput): Promise<Category> {
    const { data: userData } = await this.client.auth.getUser();
    if (!userData.user) throw new Error('Not authenticated.');
    const { data, error } = await this.client
      .from('categories')
      .insert({ ...input, user_id: userData.user.id, is_archived: input.is_archived ?? false })
      .select('*')
      .single();
    if (error) throw error;
    return data as Category;
  }

  async updateCategory(id: string, patch: Partial<CategoryInput>): Promise<Category> {
    const { data, error } = await this.client
      .from('categories')
      .update(patch)
      .eq('id', id)
      .select('*')
      .single();
    if (error) throw error;
    return data as Category;
  }

  async deleteCategory(id: string): Promise<void> {
    const { error } = await this.client.from('categories').delete().eq('id', id);
    if (error) throw error;
  }

  async listTransactions(): Promise<Transaction[]> {
    const { data, error } = await this.client
      .from('transactions')
      .select('*')
      .order('transaction_date', { ascending: false })
      .order('created_at', { ascending: false });
    if (error) throw error;
    return (data ?? []).map((t) => ({
      ...(t as Transaction),
      amount_original: Number(t.amount_original),
      amount_base: Number(t.amount_base),
      exchange_rate: Number(t.exchange_rate),
    }));
  }

  async createTransaction(
    input: TransactionInput,
    profile: UserProfile,
    rateBundle: ExchangeRateBundle | null,
  ): Promise<{ transaction: Transaction; recurringRule?: RecurringRule }> {
    const baseCurrency = profile.preferred_currency.toUpperCase();
    const origCurrency = input.currency_original.toUpperCase();
    let rate = 1;
    let source = input.exchange_rate_source ?? 'identity';
    let rateDate: string | null = input.exchange_rate_date ?? null;

    if (origCurrency !== baseCurrency) {
      if (input.exchange_rate && input.exchange_rate > 0) {
        rate = input.exchange_rate;
        source = input.exchange_rate_source ?? 'manual';
      } else {
        const fetched = getConversionRate(origCurrency, baseCurrency, rateBundle);
        if (fetched === null) {
          throw new Error(`No exchange rate available for ${origCurrency} to ${baseCurrency}.`);
        }
        rate = fetched;
        source = rateBundle?.source === 'live' ? 'live' : 'cached';
        rateDate = rateBundle?.rate_date ?? null;
      }
    }

    const amountBase = roundMoney(input.amount_original * rate, baseCurrency);

    let recurringRule: RecurringRule | undefined;
    if (input.recurring_cadence && input.recurring_cadence !== 'none') {
      const nextDue = nextRecurringDate(input.transaction_date, input.recurring_cadence);
      const { data: ruleData, error: ruleErr } = await this.client
        .from('recurring_rules')
        .insert({
          user_id: profile.id,
          title: input.title.trim(),
          transaction_type: input.transaction_type,
          category_id: input.category_id,
          amount: input.amount_original,
          currency_code: origCurrency,
          cadence: input.recurring_cadence,
          next_due_date: nextDue,
          active: true,
        })
        .select('*')
        .single();
      if (ruleErr) throw ruleErr;
      recurringRule = { ...(ruleData as RecurringRule), amount: Number(ruleData.amount) };
    }

    const { data, error } = await this.client
      .from('transactions')
      .insert({
        user_id: profile.id,
        title: input.title.trim(),
        transaction_type: input.transaction_type,
        category_id: input.category_id,
        amount_original: input.amount_original,
        currency_original: origCurrency,
        amount_base: amountBase,
        base_currency: baseCurrency,
        exchange_rate: rate,
        exchange_rate_date: rateDate,
        exchange_rate_source: source,
        payment_method: input.payment_method,
        transaction_date: input.transaction_date,
        notes: input.notes,
        recurring_rule_id: recurringRule?.id ?? null,
      })
      .select('*')
      .single();
    if (error) throw error;

    return {
      transaction: {
        ...(data as Transaction),
        amount_original: Number(data.amount_original),
        amount_base: Number(data.amount_base),
        exchange_rate: Number(data.exchange_rate),
      },
      recurringRule,
    };
  }

  async updateTransaction(
    id: string,
    input: Partial<TransactionInput>,
    existing: Transaction,
    profile: UserProfile,
    rateBundle: ExchangeRateBundle | null,
  ): Promise<Transaction> {
    const origCurrency = (input.currency_original ?? existing.currency_original).toUpperCase();
    const baseCurrency = profile.preferred_currency.toUpperCase();
    const amountOrig = input.amount_original ?? existing.amount_original;

    let rate = existing.exchange_rate;
    let source = existing.exchange_rate_source;
    let rateDate = existing.exchange_rate_date;

    if (origCurrency === baseCurrency) {
      rate = 1;
      source = 'identity';
      rateDate = null;
    } else if (input.exchange_rate && input.exchange_rate > 0) {
      rate = input.exchange_rate;
      source = input.exchange_rate_source ?? 'manual';
      rateDate = input.exchange_rate_date ?? null;
    } else if (origCurrency !== existing.currency_original) {
      const fetched = getConversionRate(origCurrency, baseCurrency, rateBundle);
      if (fetched !== null) {
        rate = fetched;
        source = rateBundle?.source === 'live' ? 'live' : 'cached';
        rateDate = rateBundle?.rate_date ?? null;
      }
    }

    const { data, error } = await this.client
      .from('transactions')
      .update({
        ...(input.title !== undefined ? { title: input.title.trim() } : {}),
        ...(input.transaction_type !== undefined ? { transaction_type: input.transaction_type } : {}),
        ...(input.category_id !== undefined ? { category_id: input.category_id } : {}),
        amount_original: amountOrig,
        currency_original: origCurrency,
        amount_base: roundMoney(amountOrig * rate, baseCurrency),
        base_currency: baseCurrency,
        exchange_rate: rate,
        exchange_rate_source: source,
        exchange_rate_date: rateDate,
        ...(input.payment_method !== undefined ? { payment_method: input.payment_method } : {}),
        ...(input.transaction_date !== undefined ? { transaction_date: input.transaction_date } : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
      })
      .eq('id', id)
      .select('*')
      .single();
    if (error) throw error;
    return {
      ...(data as Transaction),
      amount_original: Number(data.amount_original),
      amount_base: Number(data.amount_base),
      exchange_rate: Number(data.exchange_rate),
    };
  }

  async deleteTransaction(id: string): Promise<void> {
    const { error } = await this.client.from('transactions').delete().eq('id', id);
    if (error) throw error;
  }

  async listBudgets(): Promise<Budget[]> {
    const { data, error } = await this.client
      .from('budgets')
      .select('*')
      .order('month_key', { ascending: false });
    if (error) throw error;
    return (data ?? []).map((b) => ({ ...(b as Budget), amount: Number(b.amount) }));
  }

  async upsertBudget(input: BudgetInput): Promise<Budget> {
    const { data: userData } = await this.client.auth.getUser();
    if (!userData.user) throw new Error('Not authenticated.');

    const { data: existing } = await this.client
      .from('budgets')
      .select('id')
      .eq('user_id', userData.user.id)
      .eq('month_key', input.month_key)
      .is('category_id', null)
      .maybeSingle();

    if (existing) {
      const { data, error } = await this.client
        .from('budgets')
        .update({
          amount: input.amount,
          currency_code: input.currency_code,
          is_default: input.is_default ?? false,
        })
        .eq('id', existing.id)
        .select('*')
        .single();
      if (error) throw error;
      return { ...(data as Budget), amount: Number(data.amount) };
    }

    const { data, error } = await this.client
      .from('budgets')
      .insert({
        user_id: userData.user.id,
        month_key: input.month_key,
        category_id: input.category_id ?? null,
        amount: input.amount,
        currency_code: input.currency_code,
        is_default: input.is_default ?? false,
      })
      .select('*')
      .single();
    if (error) throw error;
    return { ...(data as Budget), amount: Number(data.amount) };
  }

  async deleteBudget(id: string): Promise<void> {
    const { error } = await this.client.from('budgets').delete().eq('id', id);
    if (error) throw error;
  }

  async listRecurringRules(): Promise<RecurringRule[]> {
    const { data, error } = await this.client
      .from('recurring_rules')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) throw error;
    return (data ?? []).map((r) => ({ ...(r as RecurringRule), amount: Number(r.amount) }));
  }

  async deleteRecurringRule(id: string): Promise<void> {
    const { error } = await this.client.from('recurring_rules').delete().eq('id', id);
    if (error) throw error;
  }

  async getExchangeRates(baseCurrency: string): Promise<ExchangeRateBundle> {
    const base = baseCurrency.toUpperCase();
    try {
      const res = await fetch(`https://api.frankfurter.app/latest?from=${encodeURIComponent(base)}`);
      if (res.ok) {
        const json = await res.json();
        return {
          base_currency: base,
          rates: { ...(json.rates ?? {}), [base]: 1 },
          rate_date: json.date ?? new Date().toISOString().slice(0, 10),
          source: 'live',
          provider: 'frankfurter (ECB)',
          fetched_at: new Date().toISOString(),
        };
      }
    } catch {
      // fall through
    }
    return {
      base_currency: base,
      rates: { [base]: 1 },
      rate_date: 'unavailable',
      source: 'fallback',
      provider: 'unavailable',
      fetched_at: new Date().toISOString(),
    };
  }
}

export const dataProvider: DataProvider = isSupabaseConfigured
  ? new SupabaseProvider()
  : new LocalApiProvider();
