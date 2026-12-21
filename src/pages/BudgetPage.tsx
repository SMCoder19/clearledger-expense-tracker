import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Copy,
  Target,
  Trash2,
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
  buildMultiMonthSeries,
  computeBudgetSummary,
  computeMonthlySummary,
  getTriggeredBudgetThresholds,
  resolveMonthBudget,
} from '../lib/calculations';
import { getCurrencyInfo } from '../lib/currencies';
import { formatMonthLabel, shiftMonthKey } from '../lib/dates';
import { formatMoney, parsePositiveAmountInput } from '../lib/money';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { Input } from '../components/ui/Input';
import { MonthSelector } from '../components/ui/MonthSelector';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';

const THRESHOLD_OPTIONS = [75, 90, 100];

export function BudgetPage() {
  const { user, updateProfile } = useAuth();
  const {
    transactions,
    budgets,
    rateBundle,
    selectedMonth,
    setSelectedMonth,
    upsertBudget,
    deleteBudget,
  } = useData();
  const { showToast } = useToast();

  const displayCurrency = user?.preferred_currency || 'USD';
  const currInfo = getCurrencyInfo(displayCurrency);

  const monthSummary = useMemo(
    () => computeMonthlySummary(transactions, selectedMonth, displayCurrency, rateBundle),
    [transactions, selectedMonth, displayCurrency, rateBundle],
  );

  const budgetSummary = useMemo(
    () =>
      computeBudgetSummary(
        budgets,
        selectedMonth,
        monthSummary.expenses,
        user?.default_monthly_budget ?? null,
        user?.default_monthly_budget_currency ?? displayCurrency,
        displayCurrency,
        rateBundle,
      ),
    [
      budgets,
      selectedMonth,
      monthSummary.expenses,
      user?.default_monthly_budget,
      user?.default_monthly_budget_currency,
      displayCurrency,
      rateBundle,
    ],
  );

  const exactBudgetRecord = useMemo(
    () => budgets.find((b) => b.month_key === selectedMonth && !b.category_id) ?? null,
    [budgets, selectedMonth],
  );

  const prevMonthKey = shiftMonthKey(selectedMonth, -1);
  const prevMonthBudget = useMemo(
    () =>
      resolveMonthBudget(
        budgets,
        prevMonthKey,
        user?.default_monthly_budget ?? null,
        user?.default_monthly_budget_currency ?? displayCurrency,
        displayCurrency,
        rateBundle,
      ),
    [
      budgets,
      prevMonthKey,
      user?.default_monthly_budget,
      user?.default_monthly_budget_currency,
      displayCurrency,
      rateBundle,
    ],
  );

  const historyData = useMemo(
    () =>
      buildMultiMonthSeries(
        transactions,
        selectedMonth,
        6,
        displayCurrency,
        rateBundle,
        budgets,
        user?.default_monthly_budget ?? null,
        user?.default_monthly_budget_currency ?? displayCurrency,
      ),
    [
      transactions,
      selectedMonth,
      displayCurrency,
      rateBundle,
      budgets,
      user?.default_monthly_budget,
      user?.default_monthly_budget_currency,
    ],
  );

  const [amountRaw, setAmountRaw] = useState('');
  const [saveAsDefault, setSaveAsDefault] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);

  useEffect(() => {
    if (budgetSummary.hasBudget && budgetSummary.budgetAmount !== null) {
      setAmountRaw(String(budgetSummary.budgetAmount));
    } else {
      setAmountRaw('');
    }
    setSaveAsDefault(Boolean(exactBudgetRecord?.is_default));
    setError(null);
  }, [selectedMonth, budgetSummary.budgetAmount, budgetSummary.hasBudget, exactBudgetRecord?.is_default]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    const parsed = parsePositiveAmountInput(amountRaw, displayCurrency);
    if (!parsed.valid || parsed.value === null) {
      setError(parsed.error || 'Enter a valid budget amount.');
      return;
    }
    setError(null);
    setSaving(true);
    try {
      await upsertBudget({
        month_key: selectedMonth,
        amount: parsed.value,
        currency_code: displayCurrency,
        is_default: saveAsDefault,
      });
      if (saveAsDefault) {
        await updateProfile({
          default_monthly_budget: parsed.value,
          default_monthly_budget_currency: displayCurrency,
        });
      }
      showToast({
        title: 'Budget saved',
        description: `${formatMonthLabel(selectedMonth)}: ${formatMoney(parsed.value, displayCurrency)}`,
        type: 'success',
      });
    } catch (err) {
      showToast({
        title: 'Could not save budget',
        description: err instanceof Error ? err.message : 'Please try again.',
        type: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleCopyLastMonth = async () => {
    if (!prevMonthBudget.amount) return;
    setAmountRaw(String(prevMonthBudget.amount));
    try {
      await upsertBudget({
        month_key: selectedMonth,
        amount: prevMonthBudget.amount,
        currency_code: displayCurrency,
        is_default: false,
      });
      showToast({
        title: 'Copied previous month budget',
        description: `${formatMoney(prevMonthBudget.amount, displayCurrency)} applied to ${formatMonthLabel(selectedMonth)}.`,
        type: 'success',
      });
    } catch (err) {
      showToast({
        title: 'Copy failed',
        description: err instanceof Error ? err.message : 'Please try again.',
        type: 'error',
      });
    }
  };

  const handleRemoveBudget = async () => {
    if (!exactBudgetRecord) return;
    try {
      await deleteBudget(exactBudgetRecord.id);
      setConfirmRemove(false);
      showToast({ title: 'Monthly budget removed', type: 'info' });
    } catch (err) {
      showToast({
        title: 'Could not remove budget',
        description: err instanceof Error ? err.message : 'Please try again.',
        type: 'error',
      });
    }
  };

  const toggleAlertsEnabled = async () => {
    try {
      await updateProfile({ budget_alerts_enabled: !user?.budget_alerts_enabled });
      showToast({
        title: !user?.budget_alerts_enabled
          ? 'Threshold alerts enabled'
          : 'Threshold alerts disabled',
        type: 'info',
      });
    } catch (err) {
      showToast({
        title: 'Update failed',
        description: err instanceof Error ? err.message : 'Please try again.',
        type: 'error',
      });
    }
  };

  const toggleThreshold = async (threshold: number) => {
    const current = user?.budget_alert_thresholds ?? [75, 90, 100];
    const next = current.includes(threshold)
      ? current.filter((t) => t !== threshold)
      : [...current, threshold].sort((a, b) => a - b);
    try {
      await updateProfile({ budget_alert_thresholds: next });
    } catch (err) {
      showToast({
        title: 'Update failed',
        description: err instanceof Error ? err.message : 'Please try again.',
        type: 'error',
      });
    }
  };

  const pctCapped = Math.min(Math.max(budgetSummary.utilizationPercent ?? 0, 0), 100);
  const barColor =
    budgetSummary.status === 'over_budget'
      ? 'bg-danger'
      : budgetSummary.status === 'near_limit'
        ? 'bg-warning'
        : 'bg-income';

  const triggeredThresholds = user?.budget_alerts_enabled
    ? getTriggeredBudgetThresholds(
        budgetSummary.utilizationPercent,
        user?.budget_alert_thresholds ?? [75, 90, 100],
      )
    : [];

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <MonthSelector
          monthKey={selectedMonth}
          timezone={user?.timezone}
          onChange={setSelectedMonth}
        />

        {prevMonthBudget.amount !== null && (
          <Button
            variant="secondary"
            size="sm"
            icon={<Copy className="h-3.5 w-3.5" />}
            onClick={handleCopyLastMonth}
          >
            Copy {formatMonthLabel(prevMonthKey, 'short')} (
            {formatMoney(prevMonthBudget.amount, displayCurrency, { compact: true })})
          </Button>
        )}
      </div>

      {/* Active opt-in threshold alert */}
      {triggeredThresholds.length > 0 && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-warning/35 bg-warning/10 px-4 py-3 text-xs text-warning"
        >
          <Bell className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Budget alert threshold reached:{' '}
            <strong>{Math.max(...triggeredThresholds)}%</strong> (current usage:{' '}
            <strong>{Math.round(budgetSummary.utilizationPercent ?? 0)}%</strong> of{' '}
            {formatMonthLabel(selectedMonth)} budget).
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Status & Overview */}
        <Card className="xl:col-span-7 space-y-5" padding="lg">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-text-primary">
                {formatMonthLabel(selectedMonth)} Budget
              </h2>
              <p className="mt-0.5 text-xs text-text-secondary">
                {budgetSummary.source === 'monthly' && 'Custom budget set for this month.'}
                {budgetSummary.source === 'default' && 'Inherited from your default recurring budget.'}
                {budgetSummary.source === 'unset' && 'No monthly spending limit configured yet.'}
              </p>
            </div>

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
                    <AlertTriangle className="h-3.5 w-3.5" /> Over Budget
                  </>
                )}
                {budgetSummary.status === 'near_limit' && (
                  <>
                    <AlertTriangle className="h-3.5 w-3.5" /> Near Limit
                  </>
                )}
                {budgetSummary.status === 'on_track' && (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5" /> On Track
                  </>
                )}
              </Badge>
            )}
          </div>

          {!budgetSummary.hasBudget ? (
            <div className="rounded-2xl border border-dashed border-border-strong bg-surface-elevated/40 p-8 text-center">
              <Target className="mx-auto mb-3 h-10 w-10 text-accent" />
              <h3 className="text-sm font-semibold text-text-primary">Set your monthly budget</h3>
              <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-text-secondary">
                A budget is never treated as zero silently. Enter a spending target on the right to
                track remaining funds across Dashboard, Budget, and Insights.
              </p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-2xl border border-border bg-surface-elevated p-4">
                  <p className="text-xs text-text-muted">Monthly Limit</p>
                  <p className="mt-1 text-xl font-bold tabular-nums text-text-primary">
                    {formatMoney(budgetSummary.budgetAmount ?? 0, displayCurrency)}
                  </p>
                </div>
                <div className="rounded-2xl border border-border bg-surface-elevated p-4">
                  <p className="text-xs text-text-muted">Spent</p>
                  <p className="mt-1 text-xl font-bold tabular-nums text-expense">
                    {formatMoney(budgetSummary.spent, displayCurrency)}
                  </p>
                </div>
                <div className="rounded-2xl border border-border bg-surface-elevated p-4">
                  <p className="text-xs text-text-muted">
                    {(budgetSummary.remaining ?? 0) < 0 ? 'Over Limit By' : 'Remaining'}
                  </p>
                  <p
                    className={`mt-1 text-xl font-bold tabular-nums ${
                      (budgetSummary.remaining ?? 0) < 0 ? 'text-danger' : 'text-income'
                    }`}
                  >
                    {formatMoney(Math.abs(budgetSummary.remaining ?? 0), displayCurrency)}
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-text-secondary">Utilization</span>
                  <span className="font-semibold tabular-nums text-text-primary">
                    {(budgetSummary.utilizationPercent ?? 0).toFixed(1)}%
                  </span>
                </div>
                <div
                  className="h-4 w-full overflow-hidden rounded-full bg-surface-elevated"
                  role="progressbar"
                  aria-valuenow={Math.round(budgetSummary.utilizationPercent ?? 0)}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                    style={{ width: `${pctCapped}%` }}
                  />
                </div>
              </div>
            </>
          )}
        </Card>

        {/* Budget Editor Form */}
        <Card className="xl:col-span-5 space-y-5" padding="lg">
          <div>
            <h2 className="text-base font-semibold text-text-primary">
              {exactBudgetRecord ? 'Edit Monthly Limit' : 'Set Monthly Limit'}
            </h2>
            <p className="mt-0.5 text-xs text-text-secondary">
              Applies to {formatMonthLabel(selectedMonth)}. Category-specific budgets are supported
              by the schema for future expansion.
            </p>
          </div>

          <form onSubmit={handleSave} className="space-y-4" noValidate>
            <Input
              label={`Budget Amount (${displayCurrency})`}
              type="text"
              inputMode="decimal"
              placeholder={currInfo.minorUnits === 0 ? 'e.g. 100000' : 'e.g. 2500.00'}
              value={amountRaw}
              onChange={(e) => setAmountRaw(e.target.value)}
              error={error ?? undefined}
              leftIcon={<span className="text-xs font-semibold">{currInfo.symbol}</span>}
              required
            />

            <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-border bg-surface-elevated px-3 py-2.5 text-xs text-text-secondary">
              <input
                type="checkbox"
                checked={saveAsDefault}
                onChange={(e) => setSaveAsDefault(e.target.checked)}
                className="h-4 w-4 rounded accent-accent"
              />
              <span>Set as default recurring budget for future months</span>
            </label>

            <div className="flex items-center gap-2">
              <Button type="submit" loading={saving} className="flex-1">
                {exactBudgetRecord ? 'Update Budget' : 'Save Budget'}
              </Button>
              {exactBudgetRecord && (
                <Button
                  type="button"
                  variant="danger"
                  size="icon"
                  aria-label="Remove this month's override budget"
                  onClick={() => setConfirmRemove(true)}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              )}
            </div>
          </form>

          {/* Opt-in Threshold Notifications */}
          <div className="border-t border-border pt-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-text-primary">Notification Thresholds</p>
                <p className="text-[11px] text-text-muted">Opt-in alerts shown when spending crosses limits</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={Boolean(user?.budget_alerts_enabled)}
                onClick={toggleAlertsEnabled}
                className={`relative h-6 w-11 rounded-full transition-colors ${
                  user?.budget_alerts_enabled ? 'bg-accent' : 'bg-surface-elevated border border-border-strong'
                }`}
              >
                <span
                  className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
                    user?.budget_alerts_enabled ? 'left-[22px]' : 'left-0.5'
                  }`}
                />
              </button>
            </div>

            {user?.budget_alerts_enabled && (
              <div className="flex flex-wrap gap-2">
                {THRESHOLD_OPTIONS.map((t) => {
                  const active = (user?.budget_alert_thresholds ?? [75, 90, 100]).includes(t);
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => toggleThreshold(t)}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                        active
                          ? 'border-accent bg-accent/15 text-accent'
                          : 'border-border bg-surface-elevated text-text-secondary hover:text-text-primary'
                      }`}
                    >
                      {t}%
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </Card>
      </div>

      {/* 6-Month Budget vs Actual Chart */}
      <Card>
        <div className="mb-4">
          <h2 className="text-sm font-semibold text-text-primary">6-Month Budget vs Actual</h2>
          <p className="text-xs text-text-secondary">
            Compare planned limits against recorded spending over the past six months
          </p>
        </div>
        <div className="h-64 w-full min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={historyData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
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
                formatter={(val: number, name: string) => [
                  formatMoney(val, displayCurrency),
                  name === 'budget' ? 'Budget' : 'Actual Spending',
                ]}
              />
              <Bar dataKey="budget" fill="#5B8CFF" radius={[4, 4, 0, 0]} maxBarSize={28} />
              <Bar dataKey="expense" fill="#F87171" radius={[4, 4, 0, 0]} maxBarSize={28} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="mt-3 flex items-center gap-4 border-t border-border pt-3 text-xs text-text-secondary">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-accent" /> Budget
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-expense" /> Actual Spending
          </span>
        </div>
      </Card>

      <ConfirmDialog
        open={confirmRemove}
        title="Remove monthly budget override?"
        description={`This deletes the custom budget for ${formatMonthLabel(selectedMonth)}. If a default recurring budget is set, it will apply instead.`}
        confirmLabel="Remove"
        onConfirm={handleRemoveBudget}
        onCancel={() => setConfirmRemove(false)}
      />
    </div>
  );
}
