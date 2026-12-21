import type { Budget, Category, ExchangeRateBundle, Transaction } from '../types';
import {
  addMoney,
  convertAmount,
  getTransactionDisplayAmount,
  roundMoney,
  subtractMoney,
  sumMoney,
} from './money';
import { getDaysInMonth, getMonthBounds, getRecentMonthKeys } from './dates';

export type BudgetStatus = 'unset' | 'on_track' | 'near_limit' | 'over_budget';

export interface MonthlySummary {
  monthKey: string;
  income: number;
  expenses: number;
  netCashFlow: number;
  transactionCount: number;
}

export interface BudgetSummary {
  hasBudget: boolean;
  budgetAmount: number | null;
  spent: number;
  remaining: number | null;
  utilizationPercent: number | null;
  status: BudgetStatus;
  source: 'monthly' | 'default' | 'unset';
  currency: string;
}

export interface CategoryBreakdownItem {
  categoryId: string;
  name: string;
  colorHex: string;
  iconKey: string;
  isArchived: boolean;
  amount: number;
  sharePercent: number;
  count: number;
}

export interface PeriodBarPoint {
  label: string;
  income: number;
  expense: number;
  net: number;
}

export function getMonthTransactions(transactions: Transaction[], monthKey: string): Transaction[] {
  const { start, end } = getMonthBounds(monthKey);
  return transactions.filter((t) => t.transaction_date >= start && t.transaction_date <= end);
}

export function computeMonthlySummary(
  transactions: Transaction[],
  monthKey: string,
  displayCurrency: string,
  rateBundle?: ExchangeRateBundle | null,
): MonthlySummary {
  const monthTx = getMonthTransactions(transactions, monthKey);
  const incomeItems: number[] = [];
  const expenseItems: number[] = [];

  for (const tx of monthTx) {
    const { amount } = getTransactionDisplayAmount(tx, displayCurrency, rateBundle);
    if (tx.transaction_type === 'income') {
      incomeItems.push(amount);
    } else {
      expenseItems.push(amount);
    }
  }

  const income = sumMoney(incomeItems, displayCurrency);
  const expenses = sumMoney(expenseItems, displayCurrency);
  const netCashFlow = subtractMoney(income, expenses, displayCurrency);

  return {
    monthKey,
    income,
    expenses,
    netCashFlow,
    transactionCount: monthTx.length,
  };
}

/**
 * Total balance = opening balance (converted to displayCurrency)
 *               + cumulative all-time income
 *               - cumulative all-time expenses.
 */
export function computeTotalBalance(
  transactions: Transaction[],
  openingBalance: number,
  openingBalanceCurrency: string,
  displayCurrency: string,
  rateBundle?: ExchangeRateBundle | null,
): {
  openingConverted: number;
  cumulativeIncome: number;
  cumulativeExpenses: number;
  totalBalance: number;
} {
  const openingConverted = convertAmount(
    openingBalance || 0,
    openingBalanceCurrency || displayCurrency,
    displayCurrency,
    rateBundle,
  ).converted;

  const incomeItems: number[] = [];
  const expenseItems: number[] = [];

  for (const tx of transactions) {
    const { amount } = getTransactionDisplayAmount(tx, displayCurrency, rateBundle);
    if (tx.transaction_type === 'income') {
      incomeItems.push(amount);
    } else {
      expenseItems.push(amount);
    }
  }

  const cumulativeIncome = sumMoney(incomeItems, displayCurrency);
  const cumulativeExpenses = sumMoney(expenseItems, displayCurrency);
  const net = subtractMoney(cumulativeIncome, cumulativeExpenses, displayCurrency);
  const totalBalance = addMoney(openingConverted, net, displayCurrency);

  return {
    openingConverted,
    cumulativeIncome,
    cumulativeExpenses,
    totalBalance,
  };
}

/**
 * Shared budget lookup & calculation used consistently on Dashboard, Budget Page, and Insights.
 */
export function resolveMonthBudget(
  budgets: Budget[],
  monthKey: string,
  defaultMonthlyBudget: number | null,
  defaultCurrency: string,
  displayCurrency: string,
  rateBundle?: ExchangeRateBundle | null,
): { amount: number | null; source: 'monthly' | 'default' | 'unset'; record: Budget | null } {
  const exact = budgets.find((b) => b.month_key === monthKey && !b.category_id) ?? null;
  if (exact && exact.amount > 0) {
    const conv = convertAmount(exact.amount, exact.currency_code, displayCurrency, rateBundle);
    return { amount: conv.converted, source: 'monthly', record: exact };
  }
  if (defaultMonthlyBudget !== null && defaultMonthlyBudget > 0) {
    const conv = convertAmount(defaultMonthlyBudget, defaultCurrency, displayCurrency, rateBundle);
    return { amount: conv.converted, source: 'default', record: null };
  }
  return { amount: null, source: 'unset', record: null };
}

export function computeBudgetSummary(
  budgets: Budget[],
  monthKey: string,
  monthlyExpenses: number,
  defaultMonthlyBudget: number | null,
  defaultCurrency: string,
  displayCurrency: string,
  rateBundle?: ExchangeRateBundle | null,
): BudgetSummary {
  const resolved = resolveMonthBudget(
    budgets,
    monthKey,
    defaultMonthlyBudget,
    defaultCurrency,
    displayCurrency,
    rateBundle,
  );

  if (resolved.amount === null) {
    return {
      hasBudget: false,
      budgetAmount: null,
      spent: monthlyExpenses,
      remaining: null,
      utilizationPercent: null,
      status: 'unset',
      source: 'unset',
      currency: displayCurrency,
    };
  }

  const remaining = subtractMoney(resolved.amount, monthlyExpenses, displayCurrency);
  const utilizationPercent =
    resolved.amount > 0 ? roundMoney((monthlyExpenses / resolved.amount) * 100, 'USD') : 0;

  let status: BudgetStatus = 'on_track';
  if (monthlyExpenses > resolved.amount) {
    status = 'over_budget';
  } else if (utilizationPercent >= 80) {
    status = 'near_limit';
  }

  return {
    hasBudget: true,
    budgetAmount: resolved.amount,
    spent: monthlyExpenses,
    remaining,
    utilizationPercent,
    status,
    source: resolved.source,
    currency: displayCurrency,
  };
}

export function computeCategoryBreakdown(
  transactions: Transaction[],
  categories: Category[],
  monthKey: string,
  type: 'expense' | 'income',
  displayCurrency: string,
  rateBundle?: ExchangeRateBundle | null,
): CategoryBreakdownItem[] {
  const catMap = new Map(categories.map((c) => [c.id, c]));
  const monthTx = getMonthTransactions(transactions, monthKey).filter(
    (t) => t.transaction_type === type,
  );

  const buckets = new Map<string, { amounts: number[]; count: number }>();
  const allAmounts: number[] = [];

  for (const tx of monthTx) {
    const { amount } = getTransactionDisplayAmount(tx, displayCurrency, rateBundle);
    allAmounts.push(amount);
    const entry = buckets.get(tx.category_id) ?? { amounts: [], count: 0 };
    entry.amounts.push(amount);
    entry.count += 1;
    buckets.set(tx.category_id, entry);
  }

  const total = sumMoney(allAmounts, displayCurrency);
  const items: CategoryBreakdownItem[] = [];

  for (const [categoryId, entry] of buckets.entries()) {
    const cat = catMap.get(categoryId);
    const amount = sumMoney(entry.amounts, displayCurrency);
    // Avoid divide by zero
    const sharePercent = total > 0 ? Math.round((amount / total) * 1000) / 10 : 0;
    items.push({
      categoryId,
      name: cat?.name ?? 'Uncategorized',
      colorHex: cat?.color_hex ?? '#94A3B8',
      iconKey: cat?.icon_key ?? 'tag',
      isArchived: cat?.is_archived ?? false,
      amount,
      sharePercent,
      count: entry.count,
    });
  }

  items.sort((a, b) => b.amount - a.amount);
  return items;
}

export function buildDailySeries(
  transactions: Transaction[],
  monthKey: string,
  displayCurrency: string,
  rateBundle?: ExchangeRateBundle | null,
): PeriodBarPoint[] {
  const days = getDaysInMonth(monthKey);
  const monthTx = getMonthTransactions(transactions, monthKey);
  const incomeByDay: number[][] = Array.from({ length: days }, () => []);
  const expenseByDay: number[][] = Array.from({ length: days }, () => []);

  for (const tx of monthTx) {
    const dayIdx = Number(tx.transaction_date.slice(8, 10)) - 1;
    if (dayIdx < 0 || dayIdx >= days) continue;
    const { amount } = getTransactionDisplayAmount(tx, displayCurrency, rateBundle);
    if (tx.transaction_type === 'income') incomeByDay[dayIdx].push(amount);
    else expenseByDay[dayIdx].push(amount);
  }

  return Array.from({ length: days }, (_, i) => {
    const income = sumMoney(incomeByDay[i], displayCurrency);
    const expense = sumMoney(expenseByDay[i], displayCurrency);
    return {
      label: String(i + 1),
      income,
      expense,
      net: subtractMoney(income, expense, displayCurrency),
    };
  });
}

export function buildWeeklySeries(
  transactions: Transaction[],
  monthKey: string,
  displayCurrency: string,
  rateBundle?: ExchangeRateBundle | null,
): PeriodBarPoint[] {
  const days = getDaysInMonth(monthKey);
  const weekCount = Math.ceil(days / 7);
  const monthTx = getMonthTransactions(transactions, monthKey);
  const buckets = Array.from({ length: weekCount }, (_, idx) => {
    const start = idx * 7 + 1;
    const end = Math.min((idx + 1) * 7, days);
    return {
      label: `W${idx + 1} (${start}-${end})`,
      income: [] as number[],
      expense: [] as number[],
    };
  });

  for (const tx of monthTx) {
    const day = Number(tx.transaction_date.slice(8, 10));
    const idx = Math.min(Math.floor((day - 1) / 7), weekCount - 1);
    const { amount } = getTransactionDisplayAmount(tx, displayCurrency, rateBundle);
    if (tx.transaction_type === 'income') buckets[idx].income.push(amount);
    else buckets[idx].expense.push(amount);
  }

  return buckets.map((b) => {
    const income = sumMoney(b.income, displayCurrency);
    const expense = sumMoney(b.expense, displayCurrency);
    return {
      label: b.label,
      income,
      expense,
      net: subtractMoney(income, expense, displayCurrency),
    };
  });
}

export function buildMultiMonthSeries(
  transactions: Transaction[],
  endMonthKey: string,
  monthsCount: number,
  displayCurrency: string,
  rateBundle?: ExchangeRateBundle | null,
  budgets?: Budget[],
  defaultMonthlyBudget?: number | null,
  defaultCurrency?: string,
): Array<PeriodBarPoint & { monthKey: string; budget: number | null }> {
  const keys = getRecentMonthKeys(endMonthKey, monthsCount);
  return keys.map((mk) => {
    const summary = computeMonthlySummary(transactions, mk, displayCurrency, rateBundle);
    const [y, m] = mk.split('-').map(Number);
    const shortLabel = new Intl.DateTimeFormat('en-US', {
      month: 'short',
      timeZone: 'UTC',
    }).format(new Date(Date.UTC(y, m - 1, 15)));
    const resolved = budgets
      ? resolveMonthBudget(
          budgets,
          mk,
          defaultMonthlyBudget ?? null,
          defaultCurrency ?? displayCurrency,
          displayCurrency,
          rateBundle,
        )
      : { amount: null };
    return {
      monthKey: mk,
      label: shortLabel,
      income: summary.income,
      expense: summary.expenses,
      net: summary.netCashFlow,
      budget: resolved.amount,
    };
  });
}

export function getTriggeredBudgetThresholds(
  utilizationPercent: number | null,
  thresholds: number[],
): number[] {
  if (utilizationPercent === null) return [];
  return [...thresholds].sort((a, b) => a - b).filter((t) => utilizationPercent >= t);
}
