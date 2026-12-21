import { useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Calendar, CreditCard, Edit2, FileText, Trash2, RefreshCw } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { useToast } from '../../context/ToastContext';
import { formatShortDate } from '../../lib/dates';
import { formatMoney, getTransactionDisplayAmount } from '../../lib/money';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { CategoryIcon } from '../ui/CategoryIcon';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { TransactionModal } from './TransactionModal';
import type { Transaction } from '../../types';

export function TransactionDetailModal({
  transaction,
  onClose,
}: {
  transaction: Transaction | null;
  onClose: () => void;
}) {
  const { user } = useAuth();
  const { categories, rateBundle, deleteTransaction } = useData();
  const { showToast } = useToast();

  const [editOpen, setEditOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  if (!transaction) return null;

  const displayCurrency = user?.preferred_currency || 'USD';
  const cat = categories.find((c) => c.id === transaction.category_id);
  const display = getTransactionDisplayAmount(transaction, displayCurrency, rateBundle);
  const isIncome = transaction.transaction_type === 'income';
  const isConverted = transaction.currency_original.toUpperCase() !== display.currency.toUpperCase();

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await deleteTransaction(transaction.id);
      showToast({
        title: 'Transaction deleted',
        description: transaction.title,
        type: 'info',
      });
      setConfirmDelete(false);
      onClose();
    } catch (err) {
      showToast({
        title: 'Delete failed',
        description: err instanceof Error ? err.message : 'Please try again.',
        type: 'error',
      });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <Modal
        open={Boolean(transaction) && !editOpen}
        onClose={onClose}
        title="Transaction Details"
        size="sm"
      >
        <div className="space-y-5">
          <div className="flex items-center gap-3.5">
            <CategoryIcon
              iconKey={cat?.icon_key ?? 'tag'}
              colorHex={cat?.color_hex ?? '#94A3B8'}
              size="lg"
            />
            <div className="min-w-0 flex-1">
              <h3 className="truncate text-base font-semibold text-text-primary">
                {transaction.title}
              </h3>
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                <Badge tone={isIncome ? 'income' : 'expense'}>
                  {isIncome ? (
                    <ArrowDownLeft className="h-3 w-3" />
                  ) : (
                    <ArrowUpRight className="h-3 w-3" />
                  )}
                  {isIncome ? 'Income' : 'Expense'}
                </Badge>
                <Badge tone="neutral">
                  {cat?.name ?? 'Uncategorized'}
                  {cat?.is_archived ? ' (Archived)' : ''}
                </Badge>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-border bg-surface-elevated p-4 text-center">
            <p className="text-xs text-text-muted">Amount</p>
            <p
              className={`mt-1 text-2xl font-bold tabular-nums ${
                isIncome ? 'text-income' : 'text-expense'
              }`}
            >
              {isIncome ? '+' : '-'}
              {formatMoney(display.amount, display.currency)}
            </p>
            {isConverted && (
              <p className="mt-1 flex items-center justify-center gap-1 text-xs text-text-secondary">
                <RefreshCw className="h-3 w-3" />
                Original: {formatMoney(transaction.amount_original, transaction.currency_original)} (
                rate {display.rate.toFixed(4)} · {display.source})
              </p>
            )}
          </div>

          <dl className="space-y-2.5 text-sm">
            <div className="flex items-center justify-between gap-3 border-b border-border/60 pb-2">
              <dt className="flex items-center gap-2 text-text-secondary">
                <Calendar className="h-4 w-4 text-text-muted" />
                Date
              </dt>
              <dd className="font-medium text-text-primary">
                {formatShortDate(transaction.transaction_date)}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3 border-b border-border/60 pb-2">
              <dt className="flex items-center gap-2 text-text-secondary">
                <CreditCard className="h-4 w-4 text-text-muted" />
                Payment Method
              </dt>
              <dd className="font-medium text-text-primary">
                {transaction.payment_method || 'Not specified'}
              </dd>
            </div>
            {transaction.notes && (
              <div className="space-y-1 pt-1">
                <dt className="flex items-center gap-2 text-text-secondary">
                  <FileText className="h-4 w-4 text-text-muted" />
                  Notes
                </dt>
                <dd className="rounded-xl bg-surface-elevated p-3 text-xs leading-relaxed text-text-primary">
                  {transaction.notes}
                </dd>
              </div>
            )}
          </dl>

          <div className="flex items-center justify-between gap-2 border-t border-border pt-4">
            <Button
              variant="danger"
              size="sm"
              icon={<Trash2 className="h-4 w-4" />}
              onClick={() => setConfirmDelete(true)}
            >
              Delete
            </Button>
            <Button
              variant="primary"
              size="sm"
              icon={<Edit2 className="h-4 w-4" />}
              onClick={() => setEditOpen(true)}
            >
              Edit Transaction
            </Button>
          </div>
        </div>
      </Modal>

      <TransactionModal
        open={editOpen}
        onClose={() => {
          setEditOpen(false);
          onClose();
        }}
        transaction={transaction}
      />

      <ConfirmDialog
        open={confirmDelete}
        title="Delete transaction?"
        description={`This will permanently remove "${transaction.title}" (${formatMoney(
          transaction.amount_original,
          transaction.currency_original,
        )}) and recalculate your totals, budget, and insights.`}
        confirmLabel="Delete"
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setConfirmDelete(false)}
      />
    </>
  );
}
