import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Download,
  Filter,
  Plus,
  Search,
  Trash2,
  Edit2,
  X,
  ListOrdered,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { DEFAULT_FILTERS, useData } from '../context/DataContext';
import { useToast } from '../context/ToastContext';
import { exportTransactionsCsv } from '../lib/csv';
import { formatDayLabel, formatMonthLabel, formatShortDate, isDateInRange } from '../lib/dates';
import { formatMoney, getTransactionDisplayAmount, sumMoney } from '../lib/money';
import { ALLOWED_PAYMENT_METHODS } from '../lib/validation';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { Input } from '../components/ui/Input';
import { Select } from '../components/ui/Select';
import { CategoryIcon } from '../components/ui/CategoryIcon';
import { EmptyState } from '../components/ui/EmptyState';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { TransactionModal } from '../components/transactions/TransactionModal';
import { TransactionDetailModal } from '../components/transactions/TransactionDetailModal';
import type { PaymentMethod, Transaction, TransactionFilters } from '../types';

const PAGE_SIZE = 25;

export function TransactionsPage() {
  const { user } = useAuth();
  const {
    categories,
    transactions,
    rateBundle,
    transactionFilters,
    setTransactionFilters,
    setQuickAddOpen,
    deleteTransaction,
  } = useData();
  const { showToast } = useToast();

  const [searchInput, setSearchInput] = useState(transactionFilters.search);
  const [showFilters, setShowFilters] = useState(true);
  const [page, setPage] = useState(1);

  const [selectedTx, setSelectedTx] = useState<Transaction | null>(null);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [deletingTx, setDeletingTx] = useState<Transaction | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  const displayCurrency = user?.preferred_currency || 'USD';
  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  // Sync external search filter resets
  useEffect(() => {
    setSearchInput(transactionFilters.search);
  }, [transactionFilters.search]);

  // Short debounce (250ms) for search input
  useEffect(() => {
    const timer = setTimeout(() => {
      setTransactionFilters((prev) =>
        prev.search === searchInput ? prev : { ...prev, search: searchInput },
      );
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput, setTransactionFilters]);

  const filtered = useMemo(() => {
    const q = transactionFilters.search.trim().toLowerCase();
    const list = transactions.filter((tx) => {
      if (transactionFilters.type !== 'all' && tx.transaction_type !== transactionFilters.type) {
        return false;
      }
      if (transactionFilters.categoryId && tx.category_id !== transactionFilters.categoryId) {
        return false;
      }
      if (
        transactionFilters.paymentMethod &&
        tx.payment_method !== transactionFilters.paymentMethod
      ) {
        return false;
      }
      if (
        !isDateInRange(tx.transaction_date, transactionFilters.dateFrom, transactionFilters.dateTo)
      ) {
        return false;
      }
      if (q) {
        const catName = catMap.get(tx.category_id)?.name ?? '';
        const haystack = `${tx.title} ${tx.notes} ${catName} ${tx.payment_method}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      switch (transactionFilters.sortBy) {
        case 'oldest':
          return a.transaction_date === b.transaction_date
            ? a.created_at.localeCompare(b.created_at)
            : a.transaction_date.localeCompare(b.transaction_date);
        case 'highest': {
          const aa = getTransactionDisplayAmount(a, displayCurrency, rateBundle).amount;
          const bb = getTransactionDisplayAmount(b, displayCurrency, rateBundle).amount;
          return bb - aa;
        }
        case 'lowest': {
          const aa = getTransactionDisplayAmount(a, displayCurrency, rateBundle).amount;
          const bb = getTransactionDisplayAmount(b, displayCurrency, rateBundle).amount;
          return aa - bb;
        }
        case 'category': {
          const ca = catMap.get(a.category_id)?.name ?? '';
          const cb = catMap.get(b.category_id)?.name ?? '';
          return ca.localeCompare(cb);
        }
        case 'title':
          return a.title.localeCompare(b.title);
        case 'newest':
        default:
          return b.transaction_date === a.transaction_date
            ? b.created_at.localeCompare(a.created_at)
            : b.transaction_date.localeCompare(a.transaction_date);
      }
    });

    return sorted;
  }, [transactions, transactionFilters, catMap, displayCurrency, rateBundle]);

  const filteredTotals = useMemo(() => {
    const inc: number[] = [];
    const exp: number[] = [];
    for (const tx of filtered) {
      const { amount } = getTransactionDisplayAmount(tx, displayCurrency, rateBundle);
      if (tx.transaction_type === 'income') inc.push(amount);
      else exp.push(amount);
    }
    return {
      income: sumMoney(inc, displayCurrency),
      expenses: sumMoney(exp, displayCurrency),
    };
  }, [filtered, displayCurrency, rateBundle]);

  const hasActiveFilters = Boolean(
    transactionFilters.search.trim() ||
      transactionFilters.type !== 'all' ||
      transactionFilters.categoryId ||
      transactionFilters.paymentMethod ||
      transactionFilters.dateFrom ||
      transactionFilters.dateTo,
  );

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const paginated = useMemo(
    () => filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE),
    [filtered, currentPage],
  );

  const grouped = useMemo(() => {
    if (transactionFilters.groupBy === 'none') {
      return [{ key: 'all', label: '', items: paginated }];
    }
    const groups = new Map<string, Transaction[]>();
    for (const tx of paginated) {
      const key =
        transactionFilters.groupBy === 'month'
          ? tx.transaction_date.slice(0, 7)
          : tx.transaction_date;
      const arr = groups.get(key) ?? [];
      arr.push(tx);
      groups.set(key, arr);
    }
    return Array.from(groups.entries()).map(([key, items]) => ({
      key,
      label:
        transactionFilters.groupBy === 'month' ? formatMonthLabel(key) : formatDayLabel(key),
      items,
    }));
  }, [paginated, transactionFilters.groupBy]);

  const clearFilters = () => {
    setSearchInput('');
    setTransactionFilters(DEFAULT_FILTERS);
    setPage(1);
  };

  const handleExport = () => {
    exportTransactionsCsv(
      filtered,
      categories,
      displayCurrency,
      hasActiveFilters ? 'filtered' : 'all',
      rateBundle,
    );
    showToast({
      title: 'CSV exported',
      description: `Exported ${filtered.length} ${hasActiveFilters ? 'filtered' : 'total'} transaction(s).`,
      type: 'success',
    });
  };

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

  const updateFilter = <K extends keyof TransactionFilters>(
    key: K,
    value: TransactionFilters[K],
  ) => {
    setTransactionFilters((prev) => ({ ...prev, [key]: value }));
    setPage(1);
  };

  return (
    <div className="space-y-5 animate-fade-in">
      {/* Search & Action Bar */}
      <Card padding="sm">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="min-w-[14rem] flex-1">
            <Input
              placeholder="Search title, notes, category..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              leftIcon={<Search className="h-4 w-4" />}
              rightSlot={
                searchInput && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => setSearchInput('')}
                    className="rounded p-1 text-text-muted hover:text-text-primary"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )
              }
            />
          </div>

          <Button
            variant="secondary"
            size="md"
            icon={<Filter className="h-4 w-4" />}
            onClick={() => setShowFilters((s) => !s)}
          >
            Filters
          </Button>

          <Button
            variant="secondary"
            size="md"
            icon={<Download className="h-4 w-4" />}
            onClick={handleExport}
            disabled={filtered.length === 0}
          >
            Export {hasActiveFilters ? 'Filtered' : 'All'} CSV
          </Button>
        </div>

        {/* Filter Controls */}
        {showFilters && (
          <div className="mt-4 grid grid-cols-1 gap-3 border-t border-border pt-4 sm:grid-cols-2 lg:grid-cols-6">
            <Select
              label="Type"
              value={transactionFilters.type}
              onChange={(e) => updateFilter('type', e.target.value as TransactionFilters['type'])}
            >
              <option value="all">All Types</option>
              <option value="expense">Expenses</option>
              <option value="income">Income</option>
            </Select>

            <Select
              label="Category"
              value={transactionFilters.categoryId}
              onChange={(e) => updateFilter('categoryId', e.target.value)}
            >
              <option value="">All Categories</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                  {cat.is_archived ? ' (Archived)' : ''}
                </option>
              ))}
            </Select>

            <Select
              label="Payment Method"
              value={transactionFilters.paymentMethod}
              onChange={(e) => updateFilter('paymentMethod', e.target.value as PaymentMethod)}
            >
              <option value="">All Methods</option>
              {ALLOWED_PAYMENT_METHODS.filter(Boolean).map((pm) => (
                <option key={pm} value={pm}>
                  {pm}
                </option>
              ))}
            </Select>

            <Input
              label="From Date"
              type="date"
              value={transactionFilters.dateFrom}
              onChange={(e) => updateFilter('dateFrom', e.target.value)}
            />

            <Input
              label="To Date"
              type="date"
              value={transactionFilters.dateTo}
              onChange={(e) => updateFilter('dateTo', e.target.value)}
            />

            <div className="grid grid-cols-2 gap-2">
              <Select
                label="Sort"
                value={transactionFilters.sortBy}
                onChange={(e) =>
                  updateFilter('sortBy', e.target.value as TransactionFilters['sortBy'])
                }
              >
                <option value="newest">Newest</option>
                <option value="oldest">Oldest</option>
                <option value="highest">Highest</option>
                <option value="lowest">Lowest</option>
                <option value="category">Category</option>
                <option value="title">Title</option>
              </Select>
              <Select
                label="Group"
                value={transactionFilters.groupBy}
                onChange={(e) =>
                  updateFilter('groupBy', e.target.value as TransactionFilters['groupBy'])
                }
              >
                <option value="none">None</option>
                <option value="date">Day</option>
                <option value="month">Month</option>
              </Select>
            </div>
          </div>
        )}

        {/* Active Filter Chips */}
        {hasActiveFilters && (
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border/60 pt-3">
            <span className="text-[11px] font-medium text-text-muted">Active filters:</span>
            {transactionFilters.search && (
              <Badge tone="accent">
                Search: “{transactionFilters.search}”
                <button
                  type="button"
                  onClick={() => setSearchInput('')}
                  aria-label="Remove search filter"
                >
                  <X className="h-3 w-3" />
                </button>
              </Badge>
            )}
            {transactionFilters.type !== 'all' && (
              <Badge tone="accent">
                {transactionFilters.type === 'income' ? 'Income' : 'Expense'}
                <button
                  type="button"
                  onClick={() => updateFilter('type', 'all')}
                  aria-label="Remove type filter"
                >
                  <X className="h-3 w-3" />
                </button>
              </Badge>
            )}
            {transactionFilters.categoryId && (
              <Badge tone="accent">
                {catMap.get(transactionFilters.categoryId)?.name ?? 'Category'}
                <button
                  type="button"
                  onClick={() => updateFilter('categoryId', '')}
                  aria-label="Remove category filter"
                >
                  <X className="h-3 w-3" />
                </button>
              </Badge>
            )}
            {transactionFilters.paymentMethod && (
              <Badge tone="accent">
                {transactionFilters.paymentMethod}
                <button
                  type="button"
                  onClick={() => updateFilter('paymentMethod', '')}
                  aria-label="Remove payment filter"
                >
                  <X className="h-3 w-3" />
                </button>
              </Badge>
            )}
            {(transactionFilters.dateFrom || transactionFilters.dateTo) && (
              <Badge tone="accent">
                {transactionFilters.dateFrom || 'Any'} → {transactionFilters.dateTo || 'Any'}
                <button
                  type="button"
                  onClick={() => {
                    updateFilter('dateFrom', '');
                    updateFilter('dateTo', '');
                  }}
                  aria-label="Remove date range filter"
                >
                  <X className="h-3 w-3" />
                </button>
              </Badge>
            )}
            <button
              type="button"
              onClick={clearFilters}
              className="ml-auto text-xs font-medium text-accent hover:underline"
            >
              Clear Filters
            </button>
          </div>
        )}
      </Card>

      {/* Summary Strip */}
      {filtered.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-1 text-xs text-text-secondary">
          <span>
            Showing <strong className="text-text-primary">{filtered.length}</strong>{' '}
            {hasActiveFilters ? 'matching' : 'total'} transaction(s)
          </span>
          <div className="flex flex-wrap items-center gap-4 tabular-nums">
            <span className="text-income">
              Income: <strong>{formatMoney(filteredTotals.income, displayCurrency)}</strong>
            </span>
            <span className="text-expense">
              Expenses: <strong>{formatMoney(filteredTotals.expenses, displayCurrency)}</strong>
            </span>
          </div>
        </div>
      )}

      {/* Results */}
      {transactions.length === 0 ? (
        <EmptyState
          icon={<ListOrdered className="h-6 w-6" />}
          title="No transactions recorded yet"
          description="Add your first transaction to build a searchable, filterable history."
          action={
            <Button icon={<Plus className="h-4 w-4" />} onClick={() => setQuickAddOpen(true)}>
              Add First Transaction
            </Button>
          }
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Search className="h-6 w-6" />}
          title="No matching transactions"
          description="Try broadening your search query or clearing one of the active filters."
          action={
            <Button variant="secondary" onClick={clearFilters}>
              Clear Filters
            </Button>
          }
        />
      ) : (
        <Card padding="none" className="overflow-hidden">
          {grouped.map((group) => (
            <div key={group.key}>
              {group.label && (
                <div className="border-y border-border bg-surface-elevated/80 px-4 py-2 text-xs font-semibold text-text-secondary first:border-t-0">
                  {group.label}
                </div>
              )}

              {/* Desktop Table */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full text-left text-sm">
                  {group.key === grouped[0].key && (
                    <thead className="border-b border-border bg-surface-elevated/40 text-xs font-medium text-text-muted">
                      <tr>
                        <th className="px-4 py-3">Transaction</th>
                        <th className="px-4 py-3">Category</th>
                        <th className="px-4 py-3">Date</th>
                        <th className="px-4 py-3">Type</th>
                        <th className="px-4 py-3">Method</th>
                        <th className="px-4 py-3 text-right">Amount</th>
                        <th className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                  )}
                  <tbody className="divide-y divide-border/50">
                    {group.items.map((tx) => {
                      const cat = catMap.get(tx.category_id);
                      const isIncome = tx.transaction_type === 'income';
                      const disp = getTransactionDisplayAmount(tx, displayCurrency, rateBundle);
                      const showOrig =
                        tx.currency_original.toUpperCase() !== disp.currency.toUpperCase();
                      return (
                        <tr
                          key={tx.id}
                          onClick={() => setSelectedTx(tx)}
                          className="cursor-pointer transition-colors hover:bg-surface-elevated/70"
                        >
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-3">
                              <CategoryIcon
                                iconKey={cat?.icon_key ?? 'tag'}
                                colorHex={cat?.color_hex ?? '#94A3B8'}
                                size="sm"
                              />
                              <div className="min-w-0">
                                <p className="truncate font-medium text-text-primary">{tx.title}</p>
                                {tx.notes && (
                                  <p className="max-w-[16rem] truncate text-xs text-text-muted">
                                    {tx.notes}
                                  </p>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-xs text-text-secondary">
                            {cat?.name ?? 'Uncategorized'}
                            {cat?.is_archived ? ' (Archived)' : ''}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap text-xs text-text-secondary">
                            {formatShortDate(tx.transaction_date)}
                          </td>
                          <td className="px-4 py-3">
                            <Badge tone={isIncome ? 'income' : 'expense'}>
                              {isIncome ? (
                                <ArrowDownLeft className="h-3 w-3" />
                              ) : (
                                <ArrowUpRight className="h-3 w-3" />
                              )}
                              {isIncome ? 'Income' : 'Expense'}
                            </Badge>
                          </td>
                          <td className="px-4 py-3 text-xs text-text-secondary">
                            {tx.payment_method || '—'}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <p
                              className={`font-semibold tabular-nums ${
                                isIncome ? 'text-income' : 'text-expense'
                              }`}
                            >
                              {isIncome ? '+' : '-'}
                              {formatMoney(disp.amount, disp.currency)}
                            </p>
                            {showOrig && (
                              <p className="text-[11px] tabular-nums text-text-muted">
                                {formatMoney(tx.amount_original, tx.currency_original)}
                              </p>
                            )}
                          </td>
                          <td
                            className="px-4 py-3 text-right"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                aria-label={`Edit ${tx.title}`}
                                onClick={() => setEditingTx(tx)}
                                className="rounded-lg p-1.5 text-text-muted hover:bg-surface-hover hover:text-text-primary"
                              >
                                <Edit2 className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                aria-label={`Delete ${tx.title}`}
                                onClick={() => setDeletingTx(tx)}
                                className="rounded-lg p-1.5 text-text-muted hover:bg-danger/15 hover:text-danger"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Stacked Cards */}
              <div className="divide-y divide-border/50 md:hidden">
                {group.items.map((tx) => {
                  const cat = catMap.get(tx.category_id);
                  const isIncome = tx.transaction_type === 'income';
                  const disp = getTransactionDisplayAmount(tx, displayCurrency, rateBundle);
                  const showOrig =
                    tx.currency_original.toUpperCase() !== disp.currency.toUpperCase();
                  return (
                    <div
                      key={tx.id}
                      onClick={() => setSelectedTx(tx)}
                      className="flex cursor-pointer items-center gap-3 p-3.5 active:bg-surface-elevated"
                    >
                      <CategoryIcon
                        iconKey={cat?.icon_key ?? 'tag'}
                        colorHex={cat?.color_hex ?? '#94A3B8'}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-text-primary">{tx.title}</p>
                        <p className="mt-0.5 truncate text-xs text-text-secondary">
                          {cat?.name ?? 'Uncategorized'} · {formatShortDate(tx.transaction_date)}
                          {tx.payment_method ? ` · ${tx.payment_method}` : ''}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p
                          className={`inline-flex items-center gap-0.5 text-sm font-semibold tabular-nums ${
                            isIncome ? 'text-income' : 'text-expense'
                          }`}
                        >
                          {isIncome ? (
                            <ArrowDownLeft className="h-3.5 w-3.5" />
                          ) : (
                            <ArrowUpRight className="h-3.5 w-3.5" />
                          )}
                          {formatMoney(disp.amount, disp.currency)}
                        </p>
                        {showOrig && (
                          <p className="text-[11px] tabular-nums text-text-muted">
                            {formatMoney(tx.amount_original, tx.currency_original)}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-border px-4 py-3 text-xs text-text-secondary">
              <span>
                Page {currentPage} of {totalPages}
              </span>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={currentPage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={currentPage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </Card>
      )}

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
