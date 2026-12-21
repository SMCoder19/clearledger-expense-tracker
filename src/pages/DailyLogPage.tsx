import { useMemo, useState } from 'react';
import { Calendar, Repeat, Trash2, ArrowDownLeft, ArrowUpRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { useToast } from '../context/ToastContext';
import { formatDayLabel, getTodayDateString } from '../lib/dates';
import { formatMoney, getTransactionDisplayAmount, sumMoney } from '../lib/money';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { TransactionForm } from '../components/transactions/TransactionForm';
import { TransactionListItem } from '../components/transactions/TransactionRow';
import { TransactionModal } from '../components/transactions/TransactionModal';
import { TransactionDetailModal } from '../components/transactions/TransactionDetailModal';
import type { Transaction } from '../types';

export function DailyLogPage() {
  const { user } = useAuth();
  const {
    categories,
    transactions,
    recurringRules,
    rateBundle,
    deleteTransaction,
    deleteRecurringRule,
  } = useData();
  const { showToast } = useToast();

  const today = getTodayDateString(user?.timezone);
  const [logDate, setLogDate] = useState(today);
  const [selectedTx, setSelectedTx] = useState<Transaction | null>(null);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [deletingTx, setDeletingTx] = useState<Transaction | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  const displayCurrency = user?.preferred_currency || 'USD';
  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const dayTransactions = useMemo(
    () => transactions.filter((t) => t.transaction_date === logDate),
    [transactions, logDate],
  );

  const dayTotals = useMemo(() => {
    const inc: number[] = [];
    const exp: number[] = [];
    for (const tx of dayTransactions) {
      const { amount } = getTransactionDisplayAmount(tx, displayCurrency, rateBundle);
      if (tx.transaction_type === 'income') inc.push(amount);
      else exp.push(amount);
    }
    return {
      income: sumMoney(inc, displayCurrency),
      expenses: sumMoney(exp, displayCurrency),
    };
  }, [dayTransactions, displayCurrency, rateBundle]);

  const recentEntries = useMemo(() => transactions.slice(0, 6), [transactions]);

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

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-12 animate-fade-in">
      {/* Entry Form */}
      <Card className="xl:col-span-7" padding="lg">
        <div className="mb-5">
          <h2 className="text-base font-semibold text-text-primary">New Entry</h2>
          <p className="mt-0.5 text-xs text-text-secondary">
            Fast, validated logging for both expenses and income. Supports past dates and multiple
            currencies.
          </p>
        </div>
        <TransactionForm
          key={`daily-log-${logDate}`}
          defaultDate={logDate}
          onSuccess={(saved) => {
            if (saved.transaction_date !== logDate) {
              setLogDate(saved.transaction_date);
            }
          }}
        />
      </Card>

      {/* Side Summary & Recent Entries */}
      <div className="space-y-5 xl:col-span-5">
        <Card>
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-text-primary">Day Snapshot</h3>
              <p className="text-xs text-text-secondary">{formatDayLabel(logDate)}</p>
            </div>
            <input
              type="date"
              value={logDate}
              onChange={(e) => setLogDate(e.target.value || today)}
              aria-label="Filter day snapshot date"
              className="h-9 rounded-xl border border-border bg-surface-elevated px-2.5 text-xs text-text-primary"
            />
          </div>

          <div className="grid grid-cols-2 gap-3 mb-4">
            <div className="rounded-xl border border-border bg-surface-elevated p-3">
              <p className="flex items-center gap-1 text-[11px] font-medium text-income">
                <ArrowDownLeft className="h-3.5 w-3.5" /> Income
              </p>
              <p className="mt-1 text-lg font-bold tabular-nums text-text-primary">
                {formatMoney(dayTotals.income, displayCurrency)}
              </p>
            </div>
            <div className="rounded-xl border border-border bg-surface-elevated p-3">
              <p className="flex items-center gap-1 text-[11px] font-medium text-expense">
                <ArrowUpRight className="h-3.5 w-3.5" /> Expenses
              </p>
              <p className="mt-1 text-lg font-bold tabular-nums text-text-primary">
                {formatMoney(dayTotals.expenses, displayCurrency)}
              </p>
            </div>
          </div>

          {dayTransactions.length === 0 ? (
            <EmptyState
              icon={<Calendar className="h-5 w-5" />}
              title="No entries for this day"
              description="Submit the form to log an entry on this date."
              className="py-7"
            />
          ) : (
            <div className="divide-y divide-border/50">
              {dayTransactions.map((tx) => (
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

        {/* Recent entries */}
        {recentEntries.length > 0 && (
          <Card>
            <h3 className="mb-2 text-sm font-semibold text-text-primary">Latest Logged</h3>
            <div className="divide-y divide-border/50">
              {recentEntries.map((tx) => (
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
          </Card>
        )}

        {/* Active Recurring Rules */}
        {recurringRules.length > 0 && (
          <Card>
            <div className="mb-3 flex items-center gap-2">
              <Repeat className="h-4 w-4 text-accent" />
              <h3 className="text-sm font-semibold text-text-primary">Saved Recurring Schedules</h3>
            </div>
            <p className="mb-3 text-xs text-text-muted">
              Reference schedules only — entries are never duplicated automatically.
            </p>
            <div className="space-y-2">
              {recurringRules.map((rule) => (
                <div
                  key={rule.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium text-text-primary">{rule.title}</p>
                    <p className="text-text-muted capitalize">
                      {rule.cadence} · Next: {rule.next_due_date}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-semibold tabular-nums text-text-primary">
                      {formatMoney(rule.amount, rule.currency_code)}
                    </span>
                    <button
                      type="button"
                      aria-label={`Remove recurring rule ${rule.title}`}
                      onClick={async () => {
                        await deleteRecurringRule(rule.id);
                        showToast({ title: 'Recurring schedule removed', type: 'info' });
                      }}
                      className="rounded-lg p-1 text-text-muted hover:bg-danger/15 hover:text-danger"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        )}
      </div>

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
              )})?`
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
