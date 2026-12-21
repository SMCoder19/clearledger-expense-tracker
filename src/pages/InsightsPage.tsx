import { useMemo, useState } from 'react';
import {
  BarChart3,
  ArrowRight,
  TrendingUp,
  TrendingDown,
  Target,
  Lightbulb,
  Info,
  Plus,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { buildMultiMonthSeries } from '../lib/calculations';
import { formatMonthLabel, getMonthBounds } from '../lib/dates';
import { generateInsightsReport } from '../lib/insights';
import { formatMoney } from '../lib/money';
import { Card } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { MonthSelector } from '../components/ui/MonthSelector';
import { CategoryIcon } from '../components/ui/CategoryIcon';

export function InsightsPage() {
  const { user } = useAuth();
  const {
    categories,
    transactions,
    budgets,
    rateBundle,
    selectedMonth,
    setSelectedMonth,
    setActiveTab,
    setQuickAddOpen,
    navigateToFilteredTransactions,
  } = useData();

  const [avgBasis, setAvgBasis] = useState<'elapsed' | 'full'>('elapsed');

  const displayCurrency = user?.preferred_currency || 'USD';
  const timezone = user?.timezone || 'UTC';

  const report = useMemo(
    () =>
      generateInsightsReport({
        transactions,
        categories,
        budgets,
        monthKey: selectedMonth,
        defaultMonthlyBudget: user?.default_monthly_budget ?? null,
        defaultCurrency: user?.default_monthly_budget_currency ?? displayCurrency,
        displayCurrency,
        timezone,
        rateBundle,
      }),
    [
      transactions,
      categories,
      budgets,
      selectedMonth,
      user?.default_monthly_budget,
      user?.default_monthly_budget_currency,
      displayCurrency,
      timezone,
      rateBundle,
    ],
  );

  const trendData = useMemo(
    () => buildMultiMonthSeries(transactions, selectedMonth, 6, displayCurrency, rateBundle),
    [transactions, selectedMonth, displayCurrency, rateBundle],
  );

  const avgDailyValue =
    avgBasis === 'elapsed' ? report.averageDailyElapsed : report.averageDailyFullMonth;
  const avgBasisLabel =
    avgBasis === 'elapsed'
      ? report.elapsedDays > 0
        ? `Based on ${report.elapsedDays} elapsed day(s)`
        : 'Month has not started'
      : `Based on ${report.daysInMonth} calendar day(s)`;

  const handleObservationClick = (filter?: {
    type?: 'expense' | 'income';
    categoryId?: string;
    monthKey?: string;
  }) => {
    if (!filter) return;
    const bounds = filter.monthKey ? getMonthBounds(filter.monthKey) : undefined;
    navigateToFilteredTransactions({
      type: filter.type ?? 'all',
      categoryId: filter.categoryId ?? '',
      dateFrom: bounds?.start ?? '',
      dateTo: bounds?.end ?? '',
    });
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Top Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <MonthSelector
          monthKey={selectedMonth}
          timezone={timezone}
          onChange={setSelectedMonth}
        />

        <div className="flex items-center gap-2 text-xs text-text-secondary">
          {report.isPartialMonth && (
            <Badge tone="accent">
              <Info className="h-3 w-3" />
              Partial month (Day {report.elapsedDays} of {report.daysInMonth})
            </Badge>
          )}
        </div>
      </div>

      {/* Insight Metric Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {/* Highest Spending Category */}
        <Card>
          <p className="text-xs font-medium text-text-secondary">Highest Spending Category</p>
          {report.highestCategory ? (
            <>
              <div className="mt-3 flex items-center gap-2.5">
                <CategoryIcon
                  iconKey={report.highestCategory.iconKey}
                  colorHex={report.highestCategory.colorHex}
                  size="sm"
                />
                <p className="truncate text-base font-semibold text-text-primary">
                  {report.highestCategory.name}
                </p>
              </div>
              <p className="mt-1.5 text-xs tabular-nums text-text-secondary">
                <strong className="text-text-primary">
                  {formatMoney(report.highestCategory.amount, displayCurrency)}
                </strong>{' '}
                · {report.highestCategory.sharePercent.toFixed(1)}% of expenses
              </p>
            </>
          ) : (
            <p className="mt-3 text-sm text-text-muted">No expenses recorded</p>
          )}
        </Card>

        {/* Average Daily Spending */}
        <Card>
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-text-secondary">Average Daily Spending</p>
            <div className="inline-flex rounded-lg border border-border bg-surface-elevated p-0.5 text-[10px]">
              <button
                type="button"
                onClick={() => setAvgBasis('elapsed')}
                className={`rounded px-1.5 py-0.5 font-medium ${
                  avgBasis === 'elapsed'
                    ? 'bg-surface text-text-primary'
                    : 'text-text-muted hover:text-text-primary'
                }`}
              >
                Elapsed
              </button>
              <button
                type="button"
                onClick={() => setAvgBasis('full')}
                className={`rounded px-1.5 py-0.5 font-medium ${
                  avgBasis === 'full'
                    ? 'bg-surface text-text-primary'
                    : 'text-text-muted hover:text-text-primary'
                }`}
              >
                Full
              </button>
            </div>
          </div>
          <p className="mt-3 text-2xl font-bold tabular-nums text-text-primary">
            {formatMoney(avgDailyValue, displayCurrency)}
          </p>
          <p className="mt-1 text-xs text-text-muted">{avgBasisLabel}</p>
        </Card>

        {/* Budget Performance */}
        <Card
          className="cursor-pointer transition-colors hover:border-border-strong"
          onClick={() => setActiveTab('budget')}
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-text-secondary">Budget Performance</p>
            <Target className="h-4 w-4 text-accent" />
          </div>
          {report.budgetSummary.hasBudget ? (
            <>
              <p
                className={`mt-3 text-2xl font-bold tabular-nums ${
                  report.budgetSummary.status === 'over_budget'
                    ? 'text-danger'
                    : report.budgetSummary.status === 'near_limit'
                      ? 'text-warning'
                      : 'text-income'
                }`}
              >
                {Math.round(report.budgetSummary.utilizationPercent ?? 0)}% used
              </p>
              <p className="mt-1 text-xs text-text-secondary tabular-nums">
                {formatMoney(report.budgetSummary.spent, displayCurrency)} /{' '}
                {formatMoney(report.budgetSummary.budgetAmount ?? 0, displayCurrency)}
              </p>
            </>
          ) : (
            <>
              <p className="mt-3 text-sm font-medium text-text-primary">Not configured</p>
              <p className="mt-1 text-xs text-accent">Set a budget to monitor →</p>
            </>
          )}
        </Card>

        {/* Month-over-Month Comparison */}
        <Card>
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-text-secondary">
              vs {formatMonthLabel(report.previousMonthKey, 'short')}
            </p>
            {report.totalExpenseChangePercent !== null &&
              (report.totalExpenseChangePercent > 0 ? (
                <TrendingUp className="h-4 w-4 text-expense" />
              ) : (
                <TrendingDown className="h-4 w-4 text-income" />
              ))}
          </div>
          {report.isFuture ? (
            <p className="mt-3 text-sm text-text-muted">Future month</p>
          ) : report.previousComparableExpenses === 0 ? (
            <>
              <p className="mt-3 text-lg font-bold text-text-primary tabular-nums">
                {report.summary.expenses > 0 ? 'Started from 0' : 'No spending'}
              </p>
              <p className="mt-1 text-xs text-text-muted">
                No prior baseline for % comparison
              </p>
            </>
          ) : (
            <>
              <p
                className={`mt-3 text-2xl font-bold tabular-nums ${
                  (report.totalExpenseChangePercent ?? 0) > 0 ? 'text-expense' : 'text-income'
                }`}
              >
                {(report.totalExpenseChangePercent ?? 0) > 0 ? '+' : ''}
                {(report.totalExpenseChangePercent ?? 0).toFixed(1)}%
              </p>
              <p className="mt-1 text-xs text-text-muted tabular-nums">
                {report.isPartialMonth ? `Days 1–${report.elapsedDays}: ` : ''}
                {formatMoney(report.previousComparableExpenses, displayCurrency)} prior
              </p>
            </>
          )}
        </Card>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {/* Category Breakdown Donut */}
        <Card className="flex flex-col">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-text-primary">Expense Breakdown</h2>
            <p className="text-xs text-text-secondary">
              {formatMonthLabel(selectedMonth)} · Total{' '}
              <span className="font-semibold tabular-nums text-text-primary">
                {formatMoney(report.summary.expenses, displayCurrency)}
              </span>
            </p>
          </div>

          {report.categoryBreakdown.length === 0 ? (
            <EmptyState
              icon={<BarChart3 className="h-5 w-5" />}
              title="No expense breakdown yet"
              description="Record expenses in this month to see how spending is distributed across categories."
              action={
                <Button size="sm" icon={<Plus className="h-4 w-4" />} onClick={() => setQuickAddOpen(true)}>
                  Add Expense
                </Button>
              }
            />
          ) : (
            <div className="grid grid-cols-1 items-center gap-5 sm:grid-cols-2">
              <div className="h-56 w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={report.categoryBreakdown}
                      dataKey="amount"
                      nameKey="name"
                      innerRadius={56}
                      outerRadius={86}
                      paddingAngle={2}
                      stroke="none"
                    >
                      {report.categoryBreakdown.map((entry) => (
                        <Cell key={entry.categoryId} fill={entry.colorHex} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#222B3C',
                        borderColor: '#404E69',
                        borderRadius: '12px',
                        color: '#F4F6FA',
                        fontSize: '12px',
                      }}
                      formatter={(val: number) => formatMoney(val, displayCurrency)}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              {/* Accessible Legend & Table Alternative */}
              <div className="max-h-60 space-y-2 overflow-y-auto pr-1">
                {report.categoryBreakdown.map((item) => (
                  <button
                    key={item.categoryId}
                    type="button"
                    onClick={() =>
                      handleObservationClick({
                        type: 'expense',
                        categoryId: item.categoryId,
                        monthKey: selectedMonth,
                      })
                    }
                    className="flex w-full items-center justify-between gap-2 rounded-xl border border-transparent px-2.5 py-2 text-left text-xs transition-colors hover:border-border hover:bg-surface-elevated"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: item.colorHex }}
                      />
                      <span className="truncate font-medium text-text-primary">
                        {item.name}
                      </span>
                    </span>
                    <span className="shrink-0 text-right tabular-nums">
                      <span className="font-semibold text-text-primary">
                        {formatMoney(item.amount, displayCurrency)}
                      </span>{' '}
                      <span className="text-text-muted">({item.sharePercent.toFixed(1)}%)</span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </Card>

        {/* 6-Month Income vs Expense Trend */}
        <Card className="flex flex-col">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-text-primary">6-Month Income vs Expense</h2>
            <p className="text-xs text-text-secondary">
              Monthly totals ending in {formatMonthLabel(selectedMonth, 'short')}
            </p>
          </div>
          <div className="h-64 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={trendData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="rgba(165, 175, 191, 0.12)"
                  vertical={false}
                />
                <XAxis
                  dataKey="label"
                  tick={{ fill: '#A5AFBF', fontSize: 11 }}
                  axisLine={{ stroke: 'rgba(165, 175, 191, 0.2)' }}
                  tickLine={false}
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
                />
                <Bar dataKey="income" fill="#34D399" radius={[4, 4, 0, 0]} maxBarSize={28} />
                <Bar dataKey="expense" fill="#F87171" radius={[4, 4, 0, 0]} maxBarSize={28} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-3 flex items-center gap-4 border-t border-border pt-3 text-xs text-text-secondary">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-income" /> Income
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-expense" /> Expenses
            </span>
          </div>
        </Card>
      </div>

      {/* Automatic Factual Observations */}
      <Card>
        <div className="mb-4 flex items-center gap-2">
          <Lightbulb className="h-4 w-4 text-accent" />
          <h2 className="text-sm font-semibold text-text-primary">Observations</h2>
        </div>

        {report.observations.length === 0 ? (
          <p className="text-xs text-text-secondary">
            Add transactions for {formatMonthLabel(selectedMonth)} to generate factual observations.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {report.observations.map((obs) => {
              const clickable = Boolean(obs.filter);
              return (
                <button
                  key={obs.id}
                  type="button"
                  disabled={!clickable}
                  onClick={() => handleObservationClick(obs.filter)}
                  className={`flex flex-col justify-between gap-2 rounded-2xl border p-4 text-left transition-colors ${
                    obs.tone === 'caution'
                      ? 'border-warning/30 bg-warning/5'
                      : obs.tone === 'positive'
                        ? 'border-income/25 bg-income/5'
                        : 'border-border bg-surface-elevated/70'
                  } ${clickable ? 'cursor-pointer hover:border-border-strong' : 'cursor-default'}`}
                >
                  <p className="text-sm font-medium leading-snug text-text-primary">{obs.text}</p>
                  <div className="flex items-end justify-between gap-2 text-[11px] text-text-muted">
                    <span>{obs.basis}</span>
                    {clickable && (
                      <span className="inline-flex shrink-0 items-center gap-1 font-medium text-accent">
                        View <ArrowRight className="h-3 w-3" />
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </Card>

      {/* Category Comparison Table */}
      {report.categoryComparisons.length > 0 && !report.isFuture && (
        <Card padding="none" className="overflow-hidden">
          <div className="border-b border-border px-5 py-4">
            <h2 className="text-sm font-semibold text-text-primary">
              Category Comparison vs {formatMonthLabel(report.previousMonthKey, 'short')}
            </h2>
            <p className="text-xs text-text-secondary">
              {report.isPartialMonth
                ? `Comparing days 1–${report.elapsedDays} of both months for a fair baseline.`
                : 'Comparing full calendar months.'}
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="border-b border-border bg-surface-elevated/40 text-xs font-medium text-text-muted">
                <tr>
                  <th className="px-5 py-3">Category</th>
                  <th className="px-5 py-3 text-right">
                    {formatMonthLabel(selectedMonth, 'short')}
                  </th>
                  <th className="px-5 py-3 text-right">
                    {formatMonthLabel(report.previousMonthKey, 'short')}
                  </th>
                  <th className="px-5 py-3 text-right">Change</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {report.categoryComparisons.map((row) => (
                  <tr key={row.categoryId} className="hover:bg-surface-elevated/50">
                    <td className="px-5 py-3 font-medium text-text-primary">
                      <span className="inline-flex items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: row.colorHex }}
                        />
                        {row.name}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-right tabular-nums text-text-primary">
                      {formatMoney(row.currentAmount, displayCurrency)}
                    </td>
                    <td className="px-5 py-3 text-right tabular-nums text-text-secondary">
                      {formatMoney(row.previousAmount, displayCurrency)}
                    </td>
                    <td className="px-5 py-3 text-right whitespace-nowrap tabular-nums">
                      {row.percentChange === null ? (
                        <span className="text-xs text-text-muted">New from 0</span>
                      ) : (
                        <span
                          className={
                            row.percentChange > 0
                              ? 'text-expense'
                              : row.percentChange < 0
                                ? 'text-income'
                                : 'text-text-secondary'
                          }
                        >
                          {row.percentChange > 0 ? '+' : ''}
                          {row.percentChange.toFixed(1)}%
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
