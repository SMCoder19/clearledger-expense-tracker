import { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  AlertTriangle,
  CheckCircle2,
  Plus,
  Target,
  Wallet,
  ArrowRight,
  Info,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { useToast } from '../context/ToastContext';
import {
  buildDailySeries,
  buildWeeklySeries,
  computeBudgetSummary,
  computeMonthlySummary,
  computeTotalBalance,
  getMonthTransactions,
} from '../lib/calculations';
import { formatMonthLabel, isFutureMonth } from '../lib/dates';
import { formatMoney } from '../lib/money';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { EmptyState } from '../components/ui/EmptyState';
import { MonthSelector } from '../components/ui/MonthSelector';
import { DashboardSkeleton } from '../components/ui/Skeleton';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { TransactionListItem } from '../components/transactions/TransactionRow';
import { TransactionDetailModal } from '../components/transactions/TransactionDetailModal';
import { TransactionModal } from '../components/transactions/TransactionModal';
import type { Transaction } from '../types';

export function DashboardPage() {
  const { user } = useAuth();
  const {
    categories,
    transactions,
    budgets,
    rateBundle,
    loading,
    error,
    selectedMonth,
    setSelectedMonth,
    setActiveTab,
    setQuickAddOpen,
    deleteTransaction,
    refreshAll,
  } = useData();
  const { showToast } = useToast();

  const [chartMode, setChartMode] = useState<'daily' | 'weekly'>('daily');
  const [selectedTx, setSelectedTx] = useState<Transaction | null>(null);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [deletingTx, setDeletingTx] = useState<Transaction | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  const displayCurrency = user?.preferred_currency || 'USD';
  const timezone = user?.timezone;
  const isFuture = isFutureMonth(selectedMonth, timezone);

  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const summary = useMemo(
    () => computeMonthlySummary(transactions, selectedMonth, displayCurrency, rateBundle),
    [transactions, selectedMonth, displayCurrency, rateBundle],
  );

  const balance = useMemo(
    () =>
      computeTotalBalance(
        transactions,
        user?.opening_balance ?? 0,
        user?.opening_balance_currency ?? displayCurrency,
        displayCurrency,
        rateBundle,
      ),
    [transactions, user?.opening_balance, user?.opening_balance_currency, displayCurrency, rateBundle],
  );

  const budgetSummary = useMemo(
    () =>
      computeBudgetSummary(
        budgets,
        selectedMonth,
        summary.expenses,
        user?.default_monthly_budget ?? null,
        user?.default_monthly_budget_currency ?? displayCurrency,
        displayCurrency,
        rateBundle,
      ),
    [
      budgets,
      selectedMonth,
      summary.expenses,
      user?.default_monthly_budget,
      user?.default_monthly_budget_currency,
      displayCurrency,
      rateBundle,
    ],
  );

  const chartData = useMemo(
    () =>
      chartMode === 'daily'
        ? buildDailySeries(transactions, selectedMonth, displayCurrency, rateBundle)
        : buildWeeklySeries(transactions, selectedMonth, displayCurrency, rateBundle),
    [transactions, selectedMonth, chartMode, displayCurrency, rateBundle],
  );

  const recentMonthTransactions = useMemo(() => {
    const monthTx = getMonthTransactions(transactions, selectedMonth);
    return monthTx.slice(0, 7);
  }, [transactions, selectedMonth]);

  const handleConfirmDelete = async () => {
    if (!deletingTx) return;
    setDeleteLoading(true);
    try {
      await deleteTransaction(deletingTx.id);
      showToast({ title: 'Transaction deleted', description: deletingTx.title, type: 'info' });
      setDeletingTx(null);
    } catch (err) {
      showToast({
        title: 'Delete failed',
        description: err instanceof Error ? err.message : 'Please try again.',
        type: 'error',
      });
    } finally {
      setDeleteLoading(false);
    }
  };

  if (loading && transactions.length === 0) {
    return <DashboardSkeleton />;
  }

  if (error) {
    return (
      <EmptyState
        icon={<AlertTriangle className="h-6 w-6 text-danger" />}
        title="Could not load dashboard data"
        description={error}
        action={<Button onClick={() => refreshAll()}>Retry</Button>}
      />
    );
  }

  const pctCapped = Math.min(Math.max(budgetSummary.utilizationPercent ?? 0, 0), 100);
  const barColor =
    budgetSummary.status === 'over_budget'
      ? 'bg-danger'
      : budgetSummary.status === 'near_limit'
        ? 'bg-warning'
        : 'bg-accent';

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Top Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <MonthSelector
          monthKey={selectedMonth}
          timezone={timezone}
          onChange={setSelectedMonth}
        />

        <div className="flex items-center gap-2">
          {rateBundle && rateBundle.source !== 'live' && (
            <Badge tone="neutral" className="hidden sm:inline-flex">
              Rates: {rateBundle.source} ({rateBundle.rate_date})
            </Badge>
          )}
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setActiveTab('daily-log')}
          >
            Open Daily Log
          </Button>
        </div>
      </div>

      {/* Future-month banner */}
      {isFuture && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-warning/30 bg-warning/10 px-4 py-3 text-xs text-warning">
          <Info className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            You are viewing a future month ({formatMonthLabel(selectedMonth)}). Totals reflect
            empty actuals unless you have pre-dated entries, and your budget shows its planned
            target.
          </span>
        </div>
      )}

      {/* 4 Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {/* Monthly Income */}
        <Card className="relative overflow-hidden">
          <div className="flex items-start justify-between gap-2">
            <span className="text-xs font-medium text-text-secondary">Monthly Income</span>
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-income/15 text-income">
              <ArrowDownLeft className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 text-2xl font-bold tracking-tight tabular-nums text-text-primary">
            {formatMoney(summary.income, displayCurrency)}
          </p>
          <p className="mt-1.5 flex items-center gap-1 text-xs text-income">
            <span>Income · {formatMonthLabel(selectedMonth, 'short')}</span>
          </p>
        </Card>

        {/* Monthly Expenses */}
        <Card className="relative overflow-hidden">
          <div className="flex items-start justify-between gap-2">
            <span className="text-xs font-medium text-text-secondary">Monthly Expenses</span>
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-expense/15 text-expense">
              <ArrowUpRight className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 text-2xl font-bold tracking-tight tabular-nums text-text-primary">
            {formatMoney(summary.expenses, displayCurrency)}
          </p>
          <p className="mt-1.5 flex items-center gap-1 text-xs text-expense">
            <span>Expenses · {formatMonthLabel(selectedMonth, 'short')}</span>
          </p>
        </Card>

        {/* Budget Remaining (clickable to Budget Page) */}
        <Card
          className="cursor-pointer transition-colors hover:border-border-strong"
          onClick={() => setActiveTab('budget')}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setActiveTab('budget');
            }
          }}
        >
          <div className="flex items-start justify-between gap-2">
            <span className="text-xs font-medium text-text-secondary">Budget Remaining</span>
            <span
              className={`inline-flex h-8 w-8 items-center justify-center rounded-xl ${
                budgetSummary.status === 'over_budget'
                  ? 'bg-danger/15 text-danger'
                  : budgetSummary.status === 'near_limit'
                    ? 'bg-warning/15 text-warning'
                    : 'bg-accent/15 text-accent'
              }`}
            >
              <Target className="h-4 w-4" />
            </span>
          </div>
          <p
            className={`mt-3 text-2xl font-bold tracking-tight tabular-nums ${
              budgetSummary.hasBudget && (budgetSummary.remaining ?? 0) < 0
                ? 'text-danger'
                : 'text-text-primary'
            }`}
          >
            {budgetSummary.hasBudget
              ? formatMoney(budgetSummary.remaining ?? 0, displayCurrency)
              : 'Not set'}
          </p>
          <p className="mt-1.5 flex items-center justify-between text-xs text-text-secondary">
            <span>
              {budgetSummary.hasBudget
                ? `${Math.round(budgetSummary.utilizationPercent ?? 0)}% of ${formatMoney(
                    budgetSummary.budgetAmount ?? 0,
                    displayCurrency,
                    { compact: true },
                  )}`
                : 'Click to set monthly budget'}
            </span>
            <ArrowRight className="h-3.5 w-3.5 text-text-muted" />
          </p>
        </Card>

        {/* Total Balance */}
        <Card>
          <div className="flex items-start justify-between gap-2">
            <span className="text-xs font-medium text-text-secondary">Total Balance</span>
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-accent-violet/15 text-accent-violet">
              <Wallet className="h-4 w-4" />
            </span>
          </div>
          <p
            className={`mt-3 text-2xl font-bold tracking-tight tabular-nums ${
              balance.totalBalance < 0 ? 'text-expense' : 'text-text-primary'
            }`}
          >
            {formatMoney(balance.totalBalance, displayCurrency)}
          </p>
          <p className="mt-1.5 truncate text-xs text-text-secondary">
            All-time · Opening {formatMoney(balance.openingConverted, displayCurrency, { compact: true })}
          </p>
        </Card>
      </div>

      {/* Main Chart + Budget Progress */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        {/* Income vs Expense Bar Chart */}
        <Card className="xl:col-span-2 flex flex-col">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-text-primary">Income vs Expenses</h2>
              <p className="text-xs text-text-secondary">
                {formatMonthLabel(selectedMonth)} · Net cash flow{' '}
                <span
                  className={`font-semibold tabular-nums ${
                    summary.netCashFlow >= 0 ? 'text-income' : 'text-expense'
                  }`}
                >
                  {formatMoney(summary.netCashFlow, displayCurrency, { signed: true })}
                </span>
              </p>
            </div>
            <div className="inline-flex rounded-lg border border-border bg-surface-elevated p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setChartMode('daily')}
                className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                  chartMode === 'daily'
                    ? 'bg-surface text-text-primary shadow-sm'
                    : 'text-text-muted hover:text-text-primary'
                }`}
              >
                Daily
              </button>
              <button
                type="button"
                onClick={() => setChartMode('weekly')}
                className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                  chartMode === 'weekly'
                    ? 'bg-surface text-text-primary shadow-sm'
                    : 'text-text-muted hover:text-text-primary'
                }`}
              >
                Weekly
              </button>
            </div>
          </div>

          {summary.transactionCount === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-border py-12 text-center">
              <p className="text-sm font-medium text-text-secondary">
                No transactions in {formatMonthLabel(selectedMonth)}
              </p>
              <p className="mt-1 text-xs text-text-muted">
                Add an income or expense entry to see this chart populate.
              </p>
              <Button
                size="sm"
                variant="secondary"
                className="mt-3"
                icon={<Plus className="h-3.5 w-3.5" />}
                onClick={() => setQuickAddOpen(true)}
              >
                Add Entry
              </Button>
            </div>
          ) : (
            <div className="h-64 w-full min-w-0 sm:h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(165, 175, 191, 0.12)" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: '#A5AFBF', fontSize: 11 }}
                    axisLine={{ stroke: 'rgba(165, 175, 191, 0.2)' }}
                    tickLine={false}
                    interval={chartMode === 'daily' ? 2 : 0}
                  />
                  <YAxis
                    tick={{ fill: '#A5AFBF', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => formatMoney(Number(v), displayCurrency, { compact: true })}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(91, 140, 255, 0.08)' }}
                    contentStyle={{
                      backgroundColor: '#222B3C',
                      borderColor: '#404E69',
                      borderRadius: '12px',
                      color: '#F4F6FA',
                      fontSize: '12px',
                    }}
                    formatter={(value: number, name: string) => [
                      formatMoney(value, displayCurrency),
                      name === 'income' ? 'Income' : 'Expenses',
                    ]}
                    labelFormatter={(label) =>
                      chartMode === 'daily' ? `Day ${label}` : String(label)
                    }
                  />
                  <Bar dataKey="income" name="income" fill="#34D399" radius={[4, 4, 0, 0]} maxBarSize={24} />
                  <Bar dataKey="expense" name="expense" fill="#F87171" radius={[4, 4, 0, 0]} maxBarSize={24} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}

          {/* Accessible chart legend */}
          <div className="mt-3 flex flex-wrap items-center gap-4 border-t border-border pt-3 text-xs text-text-secondary">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-income" />
              Income: <strong className="tabular-nums text-text-primary">{formatMoney(summary.income, displayCurrency)}</strong>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-expense" />
              Expenses: <strong className="tabular-nums text-text-primary">{formatMoney(summary.expenses, displayCurrency)}</strong>
            </span>
          </div>
        </Card>

        {/* Budget Progress Card */}
        <Card className="flex flex-col justify-between gap-5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-text-primary">Budget Progress</h2>
              {budgetSummary.hasBudget && (
                <Badge
                  tone={
                    budgetSummary.status === 'over_budget'
                      ? 'danger'
                      : budgetSummary.status === 'near_limit'
                        ? 'warning'
                        : 'income'
                  }
                >
                  {budgetSummary.status === 'over_budget' && (
                    <>
                      <AlertTriangle className="h-3 w-3" /> Over Budget
                    </>
                  )}
                  {budgetSummary.status === 'near_limit' && (
                    <>
                      <AlertTriangle className="h-3 w-3" /> Near Limit
                    </>
                  )}
                  {budgetSummary.status === 'on_track' && (
                    <>
                      <CheckCircle2 className="h-3 w-3" /> On Track
                    </>
                  )}
                </Badge>
              )}
            </div>
            <p className="mt-0.5 text-xs text-text-secondary">
              {formatMonthLabel(selectedMonth)}
              {budgetSummary.source === 'default' && ' · Using default budget'}
            </p>
          </div>

          {!budgetSummary.hasBudget ? (
            <div className="rounded-xl border border-dashed border-border-strong bg-surface-elevated/50 p-5 text-center">
              <Target className="mx-auto mb-2 h-8 w-8 text-accent" />
              <p className="text-sm font-medium text-text-primary">No budget set yet</p>
              <p className="mt-1 text-xs leading-relaxed text-text-secondary">
                Set a monthly spending limit to track remaining room and catch overspending early.
              </p>
              <Button
                size="sm"
                className="mt-4"
                onClick={() => setActiveTab('budget')}
              >
                Set Monthly Budget
              </Button>
            </div>
          ) : (
            <div className="space-y-4">
              <div>
                <div className="mb-2 flex items-baseline justify-between gap-2">
                  <span className="text-2xl font-bold tabular-nums text-text-primary">
                    {Math.round(budgetSummary.utilizationPercent ?? 0)}%
                  </span>
                  <span className="text-xs text-text-secondary tabular-nums">
                    {formatMoney(budgetSummary.spent, displayCurrency)} of{' '}
                    {formatMoney(budgetSummary.budgetAmount ?? 0, displayCurrency)}
                  </span>
                </div>
                <div
                  className="h-3 w-full overflow-hidden rounded-full bg-surface-elevated"
                  role="progressbar"
                  aria-valuenow={Math.round(budgetSummary.utilizationPercent ?? 0)}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label="Monthly budget used"
                >
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                    style={{ width: `${pctCapped}%` }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 rounded-xl border border-border bg-surface-elevated p-3 text-xs">
                <div>
                  <p className="text-text-muted">Spent</p>
                  <p className="mt-0.5 text-sm font-semibold tabular-nums text-text-primary">
                    {formatMoney(budgetSummary.spent, displayCurrency)}
                  </p>
                </div>
                <div>
                  <p className="text-text-muted">
                    {(budgetSummary.remaining ?? 0) < 0 ? 'Over by' : 'Remaining'}
                  </p>
                  <p
                    className={`mt-0.5 text-sm font-semibold tabular-nums ${
                      (budgetSummary.remaining ?? 0) < 0 ? 'text-danger' : 'text-income'
                    }`}
                  >
                    {formatMoney(Math.abs(budgetSummary.remaining ?? 0), displayCurrency)}
                  </p>
                </div>
              </div>
            </div>
          )}

          <Button
            variant="secondary"
            size="sm"
            className="w-full"
            onClick={() => setActiveTab('budget')}
          >
            Manage Budget
            <ArrowRight className="h-3.5 w-3.5" />
          </Button>
        </Card>
      </div>

      {/* Recent Transactions */}
      <Card>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-text-primary">Recent Transactions</h2>
            <p className="text-xs text-text-secondary">
              Latest entries for {formatMonthLabel(selectedMonth)}
            </p>
          </div>
          {transactions.length > 0 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setActiveTab('transactions')}
            >
              View All
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>

        {transactions.length === 0 ? (
          <EmptyState
            icon={<Plus className="h-6 w-6" />}
            title="Start tracking your money"
            description="Add your first income or expense transaction to see live monthly totals, spending charts, budget progress, and insights."
            action={
              <Button icon={<Plus className="h-4 w-4" />} onClick={() => setQuickAddOpen(true)}>
                Add First Transaction
              </Button>
            }
          />
        ) : recentMonthTransactions.length === 0 ? (
          <EmptyState
            icon={<Plus className="h-6 w-6" />}
            title={`No transactions in ${formatMonthLabel(selectedMonth)}`}
            description="Switch months above or add an entry dated in this month."
            action={
              <Button
                variant="secondary"
                size="sm"
                icon={<Plus className="h-4 w-4" />}
                onClick={() => setQuickAddOpen(true)}
              >
                Add Transaction
              </Button>
            }
          />
        ) : (
          <div className="divide-y divide-border/50">
            {recentMonthTransactions.map((tx) => (
              <TransactionListItem
                key={tx.id}
                transaction={tx}
                category={catMap.get(tx.category_id)}
                displayCurrency={displayCurrency}
                rateBundle={rateBundle}
                onSelect={setSelectedTx}
                onEdit={setEditingTx}
                onDelete={setDeletingTx}
              />
            ))}
          </div>
        )}
      </Card>

      <TransactionDetailModal transaction={selectedTx} onClose={() => setSelectedTx(null)} />
      <TransactionModal
        open={Boolean(editingTx)}
        onClose={() => setEditingTx(null)}
        transaction={editingTx}
      />
      <ConfirmDialog
        open={Boolean(deletingTx)}
        title="Delete transaction?"
        description={
          deletingTx
            ? `Permanently delete "${deletingTx.title}" (${formatMoney(
                deletingTx.amount_original,
                deletingTx.currency_original,
              )})? Totals and charts will recalculate immediately.`
            : ''
        }
        confirmLabel="Delete"
        loading={deleteLoading}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeletingTx(null)}
      />
    </div>
  );
}
