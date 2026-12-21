import type { Budget, Category, ExchangeRateBundle, Transaction } from '../types';
import {
  computeBudgetSummary,
  computeCategoryBreakdown,
  computeMonthlySummary,
  type BudgetSummary,
  type CategoryBreakdownItem,
  type MonthlySummary,
} from './calculations';
import {
  getDaysInMonth,
  getElapsedDaysInMonth,
  isCurrentMonth,
  isFutureMonth,
  shiftMonthKey,
  formatMonthLabel,
} from './dates';
import { formatMoney, getTransactionDisplayAmount, roundMoney, sumMoney } from './money';

export interface Observation {
  id: string;
  text: string;
  basis: string;
  tone: 'neutral' | 'positive' | 'caution';
  filter?: {
    type?: 'expense' | 'income';
    categoryId?: string;
    monthKey?: string;
  };
}

export interface CategoryComparisonItem {
  categoryId: string;
  name: string;
  colorHex: string;
  currentAmount: number;
  previousAmount: number;
  diff: number;
  percentChange: number | null; // null when previous baseline is 0
}

export interface InsightsReport {
  monthKey: string;
  previousMonthKey: string;
  isPartialMonth: boolean;
  isFuture: boolean;
  elapsedDays: number;
  daysInMonth: number;
  summary: MonthlySummary;
  previousSummary: MonthlySummary;
  previousComparableExpenses: number;
  totalExpenseChangePercent: number | null;
  averageDailyElapsed: number;
  averageDailyFullMonth: number;
  highestCategory: CategoryBreakdownItem | null;
  categoryBreakdown: CategoryBreakdownItem[];
  categoryComparisons: CategoryComparisonItem[];
  budgetSummary: BudgetSummary;
  observations: Observation[];
}

export function generateInsightsReport(params: {
  transactions: Transaction[];
  categories: Category[];
  budgets: Budget[];
  monthKey: string;
  defaultMonthlyBudget: number | null;
  defaultCurrency: string;
  displayCurrency: string;
  timezone: string;
  rateBundle?: ExchangeRateBundle | null;
  now?: Date;
}): InsightsReport {
  const {
    transactions,
    categories,
    budgets,
    monthKey,
    defaultMonthlyBudget,
    defaultCurrency,
    displayCurrency,
    timezone,
    rateBundle,
    now = new Date(),
  } = params;

  const previousMonthKey = shiftMonthKey(monthKey, -1);
  const daysInMonth = getDaysInMonth(monthKey);
  const elapsedDays = getElapsedDaysInMonth(monthKey, timezone, now);
  const isPartialMonth = isCurrentMonth(monthKey, timezone, now) && elapsedDays < daysInMonth;
  const isFuture = isFutureMonth(monthKey, timezone, now);

  const summary = computeMonthlySummary(transactions, monthKey, displayCurrency, rateBundle);
  const previousSummary = computeMonthlySummary(
    transactions,
    previousMonthKey,
    displayCurrency,
    rateBundle,
  );

  // For partial current month, compare against equivalent elapsed days in the previous month
  const prevDaysInMonth = getDaysInMonth(previousMonthKey);
  const comparableDayCutoff = isPartialMonth ? Math.min(elapsedDays, prevDaysInMonth) : prevDaysInMonth;
  const prevCutoffDate = `${previousMonthKey}-${String(comparableDayCutoff).padStart(2, '0')}`;
  const prevStartDate = `${previousMonthKey}-01`;

  const comparablePrevExpenseTx = transactions.filter(
    (t) =>
      t.transaction_type === 'expense' &&
      t.transaction_date >= prevStartDate &&
      t.transaction_date <= prevCutoffDate,
  );

  const previousComparableExpenses = sumMoney(
    comparablePrevExpenseTx.map((t) => getTransactionDisplayAmount(t, displayCurrency, rateBundle).amount),
    displayCurrency,
  );

  const totalExpenseChangePercent =
    !isFuture && previousComparableExpenses > 0
      ? Math.round(((summary.expenses - previousComparableExpenses) / previousComparableExpenses) * 1000) /
        10
      : null;

  const averageDailyElapsed =
    elapsedDays > 0 ? roundMoney(summary.expenses / elapsedDays, displayCurrency) : 0;
  const averageDailyFullMonth =
    daysInMonth > 0 ? roundMoney(summary.expenses / daysInMonth, displayCurrency) : 0;

  const categoryBreakdown = computeCategoryBreakdown(
    transactions,
    categories,
    monthKey,
    'expense',
    displayCurrency,
    rateBundle,
  );
  const highestCategory = categoryBreakdown.length > 0 ? categoryBreakdown[0] : null;

  // Category comparisons vs previous month (equivalent elapsed days if partial)
  const prevCatMap = new Map<string, number[]>();
  for (const tx of comparablePrevExpenseTx) {
    const { amount } = getTransactionDisplayAmount(tx, displayCurrency, rateBundle);
    const list = prevCatMap.get(tx.category_id) ?? [];
    list.push(amount);
    prevCatMap.set(tx.category_id, list);
  }

  const catInfoMap = new Map(categories.map((c) => [c.id, c]));
  const allCatIds = new Set<string>([
    ...categoryBreakdown.map((c) => c.categoryId),
    ...prevCatMap.keys(),
  ]);

  const categoryComparisons: CategoryComparisonItem[] = [];
  for (const cid of allCatIds) {
    const cur = categoryBreakdown.find((c) => c.categoryId === cid);
    const currentAmount = cur?.amount ?? 0;
    const previousAmount = sumMoney(prevCatMap.get(cid) ?? [], displayCurrency);
    if (currentAmount === 0 && previousAmount === 0) continue;
    const diff = roundMoney(currentAmount - previousAmount, displayCurrency);
    const percentChange =
      previousAmount > 0 ? Math.round(((currentAmount - previousAmount) / previousAmount) * 1000) / 10 : null;
    const info = catInfoMap.get(cid);
    categoryComparisons.push({
      categoryId: cid,
      name: cur?.name ?? info?.name ?? 'Uncategorized',
      colorHex: cur?.colorHex ?? info?.color_hex ?? '#94A3B8',
      currentAmount,
      previousAmount,
      diff,
      percentChange,
    });
  }
  categoryComparisons.sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff));

  const budgetSummary = computeBudgetSummary(
    budgets,
    monthKey,
    summary.expenses,
    defaultMonthlyBudget,
    defaultCurrency,
    displayCurrency,
    rateBundle,
  );

  // Automatic factual observations following strict spec rules
  const observations: Observation[] = [];
  const monthLabel = formatMonthLabel(monthKey, 'short');
  const prevMonthLabel = formatMonthLabel(previousMonthKey, 'short');
  const comparisonBasis = isPartialMonth
    ? `Partial month comparison: days 1–${elapsedDays} of ${monthLabel} vs days 1–${comparableDayCutoff} of ${prevMonthLabel}.`
    : `Full month comparison: ${monthLabel} vs ${prevMonthLabel}.`;

  if (isFuture) {
    observations.push({
      id: 'future-month',
      text: `${monthLabel} has not started yet. Add planned entries or set a monthly budget in advance.`,
      basis: 'Selected month is in the future relative to your configured timezone.',
      tone: 'neutral',
    });
  } else {
    // 1. Highest category observation
    if (highestCategory && summary.expenses > 0) {
      observations.push({
        id: 'highest-category',
        text: `${highestCategory.name} is your largest expense category this month at ${formatMoney(
          highestCategory.amount,
          displayCurrency,
        )} (${highestCategory.sharePercent.toFixed(1)}% of expenses).`,
        basis: `Calculated from ${monthLabel} expense transactions.`,
        tone: 'neutral',
        filter: { type: 'expense', categoryId: highestCategory.categoryId, monthKey },
      });
    }

    // 2. Budget performance observation
    if (budgetSummary.hasBudget && budgetSummary.utilizationPercent !== null) {
      const pct = Math.round(budgetSummary.utilizationPercent);
      if (budgetSummary.status === 'over_budget') {
        observations.push({
          id: 'budget-over',
          text: `You have used ${pct}% of your monthly budget (${formatMoney(
            Math.abs(budgetSummary.remaining ?? 0),
            displayCurrency,
          )} over the limit).`,
          basis: `Based on ${formatMoney(summary.expenses, displayCurrency)} spent vs ${formatMoney(
            budgetSummary.budgetAmount ?? 0,
            displayCurrency,
          )} budget in ${monthLabel}.`,
          tone: 'caution',
          filter: { type: 'expense', monthKey },
        });
      } else {
        observations.push({
          id: 'budget-used',
          text: `You have used ${pct}% of your monthly budget, with ${formatMoney(
            budgetSummary.remaining ?? 0,
            displayCurrency,
          )} remaining.`,
          basis: `Based on ${monthLabel} expenses against your active monthly budget.`,
          tone: budgetSummary.status === 'near_limit' ? 'caution' : 'positive',
          filter: { type: 'expense', monthKey },
        });
      }
    }

    // 3. Total spending change observation (only with non-zero baseline)
    if (previousComparableExpenses > 0 && totalExpenseChangePercent !== null) {
      const absPct = Math.abs(totalExpenseChangePercent).toFixed(1);
      if (Math.abs(totalExpenseChangePercent) < 0.5) {
        observations.push({
          id: 'total-flat',
          text: `Total spending is roughly unchanged compared to the same point in ${prevMonthLabel}.`,
          basis: comparisonBasis,
          tone: 'neutral',
          filter: { type: 'expense', monthKey },
        });
      } else if (totalExpenseChangePercent > 0) {
        observations.push({
          id: 'total-up',
          text: `Total spending is ${absPct}% higher than ${
            isPartialMonth ? `the first ${comparableDayCutoff} days of ` : ''
          }${prevMonthLabel}.`,
          basis: comparisonBasis,
          tone: 'neutral',
          filter: { type: 'expense', monthKey },
        });
      } else {
        observations.push({
          id: 'total-down',
          text: `Total spending is ${absPct}% lower than ${
            isPartialMonth ? `the first ${comparableDayCutoff} days of ` : ''
          }${prevMonthLabel}.`,
          basis: comparisonBasis,
          tone: 'positive',
          filter: { type: 'expense', monthKey },
        });
      }
    } else if (previousComparableExpenses === 0 && summary.expenses > 0) {
      observations.push({
        id: 'total-from-zero',
        text: `Spending started from zero compared to ${prevMonthLabel}, totaling ${formatMoney(
          summary.expenses,
          displayCurrency,
        )}.`,
        basis: `${comparisonBasis} No percentage change is reported when the prior baseline is zero.`,
        tone: 'neutral',
        filter: { type: 'expense', monthKey },
      });
    }

    // 4. Notable category-level observations (top 2 shifts)
    const notableShifts = categoryComparisons
      .filter((c) => c.currentAmount > 0 && c.previousAmount > 0 && Math.abs(c.percentChange ?? 0) >= 5)
      .slice(0, 2);

    for (const shift of notableShifts) {
      const pct = Math.abs(shift.percentChange ?? 0).toFixed(1);
      const direction = (shift.percentChange ?? 0) > 0 ? 'higher' : 'lower';
      observations.push({
        id: `cat-shift-${shift.categoryId}`,
        text: `${shift.name} spending is ${pct}% ${direction} than ${
          isPartialMonth ? `the same period in ` : ''
        }${prevMonthLabel}.`,
        basis: comparisonBasis,
        tone: direction === 'lower' ? 'positive' : 'neutral',
        filter: { type: 'expense', categoryId: shift.categoryId, monthKey },
      });
    }

    // 5. Category started from zero
    const newFromZero = categoryComparisons
      .filter((c) => c.previousAmount === 0 && c.currentAmount > 0)
      .sort((a, b) => b.currentAmount - a.currentAmount)
      .slice(0, 1);

    for (const item of newFromZero) {
      observations.push({
        id: `cat-zero-${item.categoryId}`,
        text: `${item.name} spending started from zero this month at ${formatMoney(
          item.currentAmount,
          displayCurrency,
        )}.`,
        basis: `${comparisonBasis} Percentage change is omitted because prior spending was zero.`,
        tone: 'neutral',
        filter: { type: 'expense', categoryId: item.categoryId, monthKey },
      });
    }

    // 6. Net cash flow observation
    if (summary.income > 0 || summary.expenses > 0) {
      if (summary.netCashFlow >= 0) {
        observations.push({
          id: 'cash-flow-pos',
          text: `Net cash flow for ${monthLabel} is ${formatMoney(
            summary.netCashFlow,
            displayCurrency,
            { signed: true },
          )}.`,
          basis: `Monthly income minus monthly expenses for ${monthLabel}.`,
          tone: 'positive',
        });
      } else {
        observations.push({
          id: 'cash-flow-neg',
          text: `Expenses exceeded recorded income by ${formatMoney(
            Math.abs(summary.netCashFlow),
            displayCurrency,
          )} in ${monthLabel}.`,
          basis: `Monthly income minus monthly expenses for ${monthLabel}.`,
          tone: 'neutral',
        });
      }
    }
  }

  return {
    monthKey,
    previousMonthKey,
    isPartialMonth,
    isFuture,
    elapsedDays,
    daysInMonth,
    summary,
    previousSummary,
    previousComparableExpenses,
    totalExpenseChangePercent,
    averageDailyElapsed,
    averageDailyFullMonth,
    highestCategory,
    categoryBreakdown,
    categoryComparisons,
    budgetSummary,
    observations,
  };
}
