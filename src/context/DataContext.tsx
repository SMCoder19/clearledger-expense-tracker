import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { dataProvider } from '../lib/dataProvider';
import { getCurrentMonthKey } from '../lib/dates';
import { useAuth } from './AuthContext';
import type {
  Budget,
  BudgetInput,
  Category,
  CategoryInput,
  ExchangeRateBundle,
  NavTab,
  RecurringRule,
  Transaction,
  TransactionFilters,
  TransactionInput,
} from '../types';

export const DEFAULT_FILTERS: TransactionFilters = {
  search: '',
  type: 'all',
  categoryId: '',
  paymentMethod: '',
  dateFrom: '',
  dateTo: '',
  sortBy: 'newest',
  groupBy: 'none',
};

interface DataContextValue {
  categories: Category[];
  transactions: Transaction[];
  budgets: Budget[];
  recurringRules: RecurringRule[];
  rateBundle: ExchangeRateBundle | null;
  loading: boolean;
  error: string | null;
  ratesLoading: boolean;

  selectedMonth: string;
  setSelectedMonth: (monthKey: string) => void;

  activeTab: NavTab;
  setActiveTab: (tab: NavTab) => void;

  transactionFilters: TransactionFilters;
  setTransactionFilters: (next: TransactionFilters | ((prev: TransactionFilters) => TransactionFilters)) => void;
  navigateToFilteredTransactions: (partial: Partial<TransactionFilters>) => void;

  quickAddOpen: boolean;
  setQuickAddOpen: (open: boolean) => void;

  refreshAll: () => Promise<void>;
  refreshRates: (baseCurrency?: string, force?: boolean) => Promise<void>;

  createTransaction: (input: TransactionInput) => Promise<Transaction>;
  updateTransaction: (id: string, input: Partial<TransactionInput>) => Promise<Transaction>;
  deleteTransaction: (id: string) => Promise<void>;

  createCategory: (input: CategoryInput) => Promise<Category>;
  updateCategory: (id: string, patch: Partial<CategoryInput>) => Promise<Category>;
  deleteCategory: (id: string) => Promise<void>;

  upsertBudget: (input: BudgetInput) => Promise<Budget>;
  deleteBudget: (id: string) => Promise<void>;

  deleteRecurringRule: (id: string) => Promise<void>;
}

const DataContext = createContext<DataContextValue | null>(null);

export function DataProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();

  const [categories, setCategories] = useState<Category[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [recurringRules, setRecurringRules] = useState<RecurringRule[]>([]);
  const [rateBundle, setRateBundle] = useState<ExchangeRateBundle | null>(null);
  const [loading, setLoading] = useState(false);
  const [ratesLoading, setRatesLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedMonth, setSelectedMonth] = useState(() =>
    getCurrentMonthKey(user?.timezone),
  );
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [transactionFilters, setTransactionFilters] = useState<TransactionFilters>(DEFAULT_FILTERS);
  const [quickAddOpen, setQuickAddOpen] = useState(false);

  const refreshRates = useCallback(
    async (baseCurrency?: string, force = false) => {
      const targetBase = (baseCurrency || user?.preferred_currency || 'USD').toUpperCase();
      setRatesLoading(true);
      try {
        const bundle = await dataProvider.getExchangeRates(targetBase, force);
        setRateBundle(bundle);
      } catch {
        // Keep existing bundle if refresh fails
      } finally {
        setRatesLoading(false);
      }
    },
    [user?.preferred_currency],
  );

  const refreshAll = useCallback(async () => {
    if (!user) {
      setCategories([]);
      setTransactions([]);
      setBudgets([]);
      setRecurringRules([]);
      setRateBundle(null);
      setError(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [cats, txs, buds, rules, rates] = await Promise.all([
        dataProvider.listCategories(),
        dataProvider.listTransactions(),
        dataProvider.listBudgets(),
        dataProvider.listRecurringRules(),
        dataProvider.getExchangeRates(user.preferred_currency || 'USD'),
      ]);
      setCategories(cats);
      setTransactions(txs);
      setBudgets(buds);
      setRecurringRules(rules);
      setRateBundle(rates);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load financial data.');
    } finally {
      setLoading(false);
    }
  }, [user?.id, user?.preferred_currency]);

  useEffect(() => {
    if (user) {
      refreshAll();
    } else {
      setCategories([]);
      setTransactions([]);
      setBudgets([]);
      setRecurringRules([]);
      setRateBundle(null);
    }
  }, [user?.id, refreshAll]);

  useEffect(() => {
    if (user?.timezone) {
      setSelectedMonth((prev) => prev || getCurrentMonthKey(user.timezone));
    }
  }, [user?.timezone]);

  const navigateToFilteredTransactions = useCallback((partial: Partial<TransactionFilters>) => {
    setTransactionFilters({ ...DEFAULT_FILTERS, ...partial });
    setActiveTab('transactions');
  }, []);

  const createTransaction = useCallback(
    async (input: TransactionInput) => {
      if (!user) throw new Error('Not authenticated.');
      const res = await dataProvider.createTransaction(input, user, rateBundle);
      setTransactions((prev) => {
        const next = [res.transaction, ...prev];
        next.sort((a, b) =>
          b.transaction_date === a.transaction_date
            ? b.created_at.localeCompare(a.created_at)
            : b.transaction_date.localeCompare(a.transaction_date),
        );
        return next;
      });
      if (res.recurringRule) {
        setRecurringRules((prev) => [res.recurringRule!, ...prev]);
      }
      return res.transaction;
    },
    [user, rateBundle],
  );

  const updateTransaction = useCallback(
    async (id: string, input: Partial<TransactionInput>) => {
      if (!user) throw new Error('Not authenticated.');
      const existing = transactions.find((t) => t.id === id);
      if (!existing) throw new Error('Transaction not found.');
      const updated = await dataProvider.updateTransaction(id, input, existing, user, rateBundle);
      setTransactions((prev) => {
        const next = prev.map((t) => (t.id === id ? updated : t));
        next.sort((a, b) =>
          b.transaction_date === a.transaction_date
            ? b.created_at.localeCompare(a.created_at)
            : b.transaction_date.localeCompare(a.transaction_date),
        );
        return next;
      });
      return updated;
    },
    [user, transactions, rateBundle],
  );

  const deleteTransaction = useCallback(async (id: string) => {
    await dataProvider.deleteTransaction(id);
    setTransactions((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const createCategory = useCallback(async (input: CategoryInput) => {
    const created = await dataProvider.createCategory(input);
    setCategories((prev) => [...prev, created]);
    return created;
  }, []);

  const updateCategory = useCallback(async (id: string, patch: Partial<CategoryInput>) => {
    const updated = await dataProvider.updateCategory(id, patch);
    setCategories((prev) => prev.map((c) => (c.id === id ? updated : c)));
    return updated;
  }, []);

  const deleteCategory = useCallback(async (id: string) => {
    await dataProvider.deleteCategory(id);
    setCategories((prev) => prev.filter((c) => c.id !== id));
  }, []);

  const upsertBudget = useCallback(async (input: BudgetInput) => {
    const saved = await dataProvider.upsertBudget(input);
    setBudgets((prev) => {
      const idx = prev.findIndex((b) => b.month_key === saved.month_key && !b.category_id);
      if (idx === -1) return [saved, ...prev];
      const next = [...prev];
      next[idx] = saved;
      return next;
    });
    return saved;
  }, []);

  const deleteBudget = useCallback(async (id: string) => {
    await dataProvider.deleteBudget(id);
    setBudgets((prev) => prev.filter((b) => b.id !== id));
  }, []);

  const deleteRecurringRule = useCallback(async (id: string) => {
    await dataProvider.deleteRecurringRule(id);
    setRecurringRules((prev) => prev.filter((r) => r.id !== id));
  }, []);

  return (
    <DataContext.Provider
      value={{
        categories,
        transactions,
        budgets,
        recurringRules,
        rateBundle,
        loading,
        error,
        ratesLoading,
        selectedMonth,
        setSelectedMonth,
        activeTab,
        setActiveTab,
        transactionFilters,
        setTransactionFilters,
        navigateToFilteredTransactions,
        quickAddOpen,
        setQuickAddOpen,
        refreshAll,
        refreshRates,
        createTransaction,
        updateTransaction,
        deleteTransaction,
        createCategory,
        updateCategory,
        deleteCategory,
        upsertBudget,
        deleteBudget,
        deleteRecurringRule,
      }}
    >
      {children}
    </DataContext.Provider>
  );
}

export function useData() {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error('useData must be used within DataProvider');
  return ctx;
}
