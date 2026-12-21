import { ArrowDownLeft, ArrowUpRight, Edit2, Trash2 } from 'lucide-react';
import { formatShortDate } from '../../lib/dates';
import { formatMoney, getTransactionDisplayAmount } from '../../lib/money';
import { CategoryIcon } from '../ui/CategoryIcon';
import type { Category, ExchangeRateBundle, Transaction } from '../../types';

export function TransactionListItem({
  transaction,
  category,
  displayCurrency,
  rateBundle,
  onSelect,
  onEdit,
  onDelete,
}: {
  transaction: Transaction;
  category?: Category;
  displayCurrency: string;
  rateBundle?: ExchangeRateBundle | null;
  onSelect?: (tx: Transaction) => void;
  onEdit?: (tx: Transaction) => void;
  onDelete?: (tx: Transaction) => void;
}) {
  const isIncome = transaction.transaction_type === 'income';
  const display = getTransactionDisplayAmount(transaction, displayCurrency, rateBundle);
  const showOrig = transaction.currency_original.toUpperCase() !== display.currency.toUpperCase();

  return (
    <div
      className={`group flex items-center gap-3 rounded-xl border border-transparent px-2.5 py-2.5 transition-colors hover:border-border hover:bg-surface-elevated ${
        onSelect ? 'cursor-pointer' : ''
      }`}
      onClick={onSelect ? () => onSelect(transaction) : undefined}
    >
      <CategoryIcon
        iconKey={category?.icon_key ?? 'tag'}
        colorHex={category?.color_hex ?? '#94A3B8'}
      />

      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-text-primary">{transaction.title}</p>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-text-secondary">
          <span className="truncate">
            {category?.name ?? 'Uncategorized'}
            {category?.is_archived ? ' (archived)' : ''}
          </span>
          <span aria-hidden="true">·</span>
          <span>{formatShortDate(transaction.transaction_date)}</span>
          {transaction.payment_method && (
            <>
              <span aria-hidden="true" className="hidden sm:inline">
                ·
              </span>
              <span className="hidden sm:inline">{transaction.payment_method}</span>
            </>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <div className="text-right">
          <p
            className={`inline-flex items-center gap-1 text-sm font-semibold tabular-nums ${
              isIncome ? 'text-income' : 'text-expense'
            }`}
          >
            {isIncome ? (
              <ArrowDownLeft className="h-3.5 w-3.5" aria-label="Income" />
            ) : (
              <ArrowUpRight className="h-3.5 w-3.5" aria-label="Expense" />
            )}
            {formatMoney(display.amount, display.currency)}
          </p>
          {showOrig && (
            <p className="text-[11px] tabular-nums text-text-muted">
              {formatMoney(transaction.amount_original, transaction.currency_original)}
            </p>
          )}
        </div>

        {(onEdit || onDelete) && (
          <div
            className="hidden items-center gap-1 sm:flex sm:opacity-0 sm:group-hover:opacity-100 transition-opacity"
            onClick={(e) => e.stopPropagation()}
          >
            {onEdit && (
              <button
                type="button"
                aria-label={`Edit ${transaction.title}`}
                onClick={() => onEdit(transaction)}
                className="rounded-lg p-1.5 text-text-muted hover:bg-surface-hover hover:text-text-primary"
              >
                <Edit2 className="h-3.5 w-3.5" />
              </button>
            )}
            {onDelete && (
              <button
                type="button"
                aria-label={`Delete ${transaction.title}`}
                onClick={() => onDelete(transaction)}
                className="rounded-lg p-1.5 text-text-muted hover:bg-danger/15 hover:text-danger"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
