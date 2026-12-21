import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { ArrowDownLeft, ArrowUpRight, RefreshCw, Repeat } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { useToast } from '../../context/ToastContext';
import { getTodayDateString } from '../../lib/dates';
import { getConversionRate, formatMoney, roundMoney } from '../../lib/money';
import { getCurrencyInfo } from '../../lib/currencies';
import { ALLOWED_PAYMENT_METHODS, validateTransactionForm, type TransactionValidationErrors } from '../../lib/validation';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Select } from '../ui/Select';
import { CurrencySelect } from '../ui/CurrencySelect';
import { CategoryIcon } from '../ui/CategoryIcon';
import type {
  PaymentMethod,
  RecurringCadence,
  Transaction,
  TransactionType,
} from '../../types';

export interface TransactionFormProps {
  initialTransaction?: Transaction | null;
  defaultDate?: string;
  onSuccess?: (tx: Transaction) => void;
  onCancel?: () => void;
  showRecurring?: boolean;
}

export function TransactionForm({
  initialTransaction,
  defaultDate,
  onSuccess,
  onCancel,
  showRecurring = true,
}: TransactionFormProps) {
  const { user } = useAuth();
  const { categories, rateBundle, createTransaction, updateTransaction } = useData();
  const { showToast } = useToast();

  const isEdit = Boolean(initialTransaction);
  const profileCurrency = user?.preferred_currency || 'USD';
  const todayStr = getTodayDateString(user?.timezone);

  const [type, setType] = useState<TransactionType>(
    initialTransaction?.transaction_type ?? 'expense',
  );
  const [title, setTitle] = useState(initialTransaction?.title ?? '');
  const [amountRaw, setAmountRaw] = useState(
    initialTransaction ? String(initialTransaction.amount_original) : '',
  );
  const [currency, setCurrency] = useState(
    initialTransaction?.currency_original ?? profileCurrency,
  );
  const [categoryId, setCategoryId] = useState(initialTransaction?.category_id ?? '');
  const [date, setDate] = useState(
    initialTransaction?.transaction_date ?? defaultDate ?? todayStr,
  );
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(
    initialTransaction?.payment_method ?? '',
  );
  const [notes, setNotes] = useState(initialTransaction?.notes ?? '');
  const [recurring, setRecurring] = useState<RecurringCadence>('none');

  const [useManualRate, setUseManualRate] = useState(
    initialTransaction?.exchange_rate_source === 'manual',
  );
  const [manualRateRaw, setManualRateRaw] = useState(
    initialTransaction && initialTransaction.currency_original !== profileCurrency
      ? String(initialTransaction.exchange_rate)
      : '',
  );

  const [errors, setErrors] = useState<TransactionValidationErrors>({});
  const [submitting, setSubmitting] = useState(false);

  const filteredCategories = useMemo(() => {
    return categories.filter((c) => {
      if (c.transaction_type !== type) return false;
      // Keep archived category visible only if editing a transaction that already uses it
      if (c.is_archived && c.id !== initialTransaction?.category_id) return false;
      return true;
    });
  }, [categories, type, initialTransaction?.category_id]);

  // Ensure category stays aligned with transaction type
  useEffect(() => {
    if (!filteredCategories.some((c) => c.id === categoryId)) {
      setCategoryId(filteredCategories[0]?.id ?? '');
    }
  }, [filteredCategories, categoryId]);

  const isForeignCurrency = currency.toUpperCase() !== profileCurrency.toUpperCase();
  const autoRate = useMemo(
    () => (isForeignCurrency ? getConversionRate(currency, profileCurrency, rateBundle) : 1),
    [isForeignCurrency, currency, profileCurrency, rateBundle],
  );

  const effectiveRate = useManualRate
    ? Number(manualRateRaw) > 0
      ? Number(manualRateRaw)
      : null
    : autoRate;

  const previewConverted = useMemo(() => {
    const num = Number(amountRaw.replace(/,/g, ''));
    if (!isForeignCurrency || !Number.isFinite(num) || num <= 0 || !effectiveRate) return null;
    return roundMoney(num * effectiveRate, profileCurrency);
  }, [amountRaw, isForeignCurrency, effectiveRate, profileCurrency]);

  const handleClear = () => {
    setTitle('');
    setAmountRaw('');
    setCurrency(profileCurrency);
    setDate(defaultDate ?? todayStr);
    setPaymentMethod('');
    setNotes('');
    setRecurring('none');
    setUseManualRate(false);
    setManualRateRaw('');
    setErrors({});
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const check = validateTransactionForm({
      title,
      transaction_type: type,
      amountRaw,
      category_id: categoryId,
      transaction_date: date,
      currency_original: currency,
      manualRateRaw,
      useManualRate: isForeignCurrency && useManualRate,
      payment_method: paymentMethod,
      notes,
    });

    if (!check.valid || check.amountValue === null) {
      setErrors(check.errors);
      return;
    }

    if (isForeignCurrency && !effectiveRate) {
      setErrors({
        ...check.errors,
        exchange_rate: 'No exchange rate available. Enter a manual rate to proceed.',
      });
      return;
    }

    setErrors({});
    setSubmitting(true);

    try {
      const payload = {
        title: title.trim(),
        transaction_type: type,
        category_id: categoryId,
        amount_original: check.amountValue,
        currency_original: currency.toUpperCase(),
        payment_method: paymentMethod,
        transaction_date: date,
        notes: notes.trim(),
        ...(isForeignCurrency
          ? {
              exchange_rate: useManualRate ? check.manualRateValue! : autoRate!,
              exchange_rate_source: useManualRate
                ? ('manual' as const)
                : rateBundle?.source === 'live'
                  ? ('live' as const)
                  : ('cached' as const),
              exchange_rate_date: useManualRate
                ? todayStr
                : rateBundle?.rate_date === 'reference'
                  ? todayStr
                  : rateBundle?.rate_date ?? null,
            }
          : {
              exchange_rate: 1,
              exchange_rate_source: 'identity' as const,
              exchange_rate_date: null,
            }),
        ...(!isEdit && showRecurring && recurring !== 'none'
          ? { recurring_cadence: recurring }
          : {}),
      };

      const saved = isEdit && initialTransaction
        ? await updateTransaction(initialTransaction.id, payload)
        : await createTransaction(payload);

      showToast({
        title: isEdit ? 'Transaction updated' : 'Transaction recorded',
        description: `${saved.title} · ${formatMoney(saved.amount_original, saved.currency_original)}`,
        type: 'success',
      });

      if (!isEdit) handleClear();
      onSuccess?.(saved);
    } catch (err) {
      showToast({
        title: isEdit ? 'Update failed' : 'Could not save transaction',
        description: err instanceof Error ? err.message : 'Please try again.',
        type: 'error',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const currInfo = getCurrencyInfo(currency);

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      {/* Type Toggle */}
      <div>
        <span className="mb-1.5 block text-xs font-medium text-text-secondary">Type</span>
        <div className="grid grid-cols-2 gap-2 rounded-xl border border-border bg-surface-elevated p-1">
          <button
            type="button"
            onClick={() => setType('expense')}
            className={`flex h-9 items-center justify-center gap-2 rounded-lg text-sm font-medium transition-colors ${
              type === 'expense'
                ? 'bg-expense/20 text-expense shadow-sm border border-expense/35'
                : 'text-text-secondary hover:text-text-primary'
            }`}
          >
            <ArrowUpRight className="h-4 w-4" />
            Expense
          </button>
          <button
            type="button"
            onClick={() => setType('income')}
            className={`flex h-9 items-center justify-center gap-2 rounded-lg text-sm font-medium transition-colors ${
              type === 'income'
                ? 'bg-income/20 text-income shadow-sm border border-income/35'
                : 'text-text-secondary hover:text-text-primary'
            }`}
          >
            <ArrowDownLeft className="h-4 w-4" />
            Income
          </button>
        </div>
      </div>

      {/* Title */}
      <Input
        label="Title"
        placeholder={type === 'expense' ? 'e.g. Grocery run, Metro pass' : 'e.g. Monthly salary, Client invoice'}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        error={errors.title}
        maxLength={140}
        required
      />

      {/* Amount & Original Currency */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Input
          label={`Amount (${currency})`}
          type="text"
          inputMode="decimal"
          placeholder={currInfo.minorUnits === 0 ? '0' : '0.00'}
          value={amountRaw}
          onChange={(e) => setAmountRaw(e.target.value)}
          error={errors.amount}
          leftIcon={<span className="text-xs font-semibold">{currInfo.symbol}</span>}
          required
        />
        <CurrencySelect
          label="Currency"
          value={currency}
          onChange={(code) => {
            setCurrency(code);
            setUseManualRate(false);
            setManualRateRaw('');
          }}
          error={errors.currency_original}
        />
      </div>

      {/* Foreign currency conversion details */}
      {isForeignCurrency && (
        <div className="rounded-xl border border-accent/25 bg-accent/5 p-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="flex items-center gap-1.5 font-medium text-text-primary">
              <RefreshCw className="h-3.5 w-3.5 text-accent" />
              Converts to {profileCurrency}
            </span>
            <span className="text-text-secondary">
              {autoRate && !useManualRate ? (
                <>
                  1 {currency} = {autoRate.toFixed(4)} {profileCurrency} (
                  {rateBundle?.source ?? 'cached'}
                  {rateBundle?.rate_date ? ` · ${rateBundle.rate_date}` : ''})
                </>
              ) : useManualRate ? (
                'Manual rate override'
              ) : (
                'No automatic rate available'
              )}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-text-secondary">
              <input
                type="checkbox"
                checked={useManualRate}
                onChange={(e) => {
                  setUseManualRate(e.target.checked);
                  if (e.target.checked && !manualRateRaw && autoRate) {
                    setManualRateRaw(String(Number(autoRate.toFixed(6))));
                  }
                }}
                className="h-4 w-4 rounded border-border-strong bg-surface accent-accent"
              />
              Use custom exchange rate
            </label>
            {previewConverted !== null && (
              <span className="text-xs font-semibold tabular-nums text-accent">
                ≈ {formatMoney(previewConverted, profileCurrency)}
              </span>
            )}
          </div>

          {useManualRate && (
            <Input
              label={`1 ${currency} in ${profileCurrency}`}
              type="text"
              inputMode="decimal"
              placeholder="e.g. 84.50"
              value={manualRateRaw}
              onChange={(e) => setManualRateRaw(e.target.value)}
              error={errors.exchange_rate}
            />
          )}
        </div>
      )}

      {/* Category Picker */}
      <div className="space-y-1.5">
        <label className="block text-xs font-medium text-text-secondary">Category</label>
        {filteredCategories.length === 0 ? (
          <p className="rounded-xl border border-warning/30 bg-warning/10 p-3 text-xs text-warning">
            No active {type} categories available. Add or restore one in Settings.
          </p>
        ) : (
          <div className="grid max-h-44 grid-cols-2 gap-1.5 overflow-y-auto pr-0.5 sm:grid-cols-3">
            {filteredCategories.map((cat) => {
              const selected = cat.id === categoryId;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategoryId(cat.id)}
                  className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 text-left text-xs font-medium transition-colors ${
                    selected
                      ? 'border-accent bg-accent/12 text-text-primary'
                      : 'border-border bg-surface-elevated text-text-secondary hover:border-border-strong hover:text-text-primary'
                  }`}
                >
                  <CategoryIcon iconKey={cat.icon_key} colorHex={cat.color_hex} size="sm" />
                  <span className="truncate">{cat.name}</span>
                </button>
              );
            })}
          </div>
        )}
        {errors.category_id && <p className="text-xs text-danger">{errors.category_id}</p>}
      </div>

      {/* Date & Payment Method */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Input
          label="Date"
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          error={errors.transaction_date}
          required
        />
        <Select
          label="Payment Method (optional)"
          value={paymentMethod}
          onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
          error={errors.payment_method}
        >
          {ALLOWED_PAYMENT_METHODS.map((pm) => (
            <option key={pm || 'none'} value={pm}>
              {pm || 'Not specified'}
            </option>
          ))}
        </Select>
      </div>

      {/* Optional Recurring rule */}
      {!isEdit && showRecurring && (
        <Select
          label="Recurring Schedule (optional)"
          value={recurring}
          onChange={(e) => setRecurring(e.target.value as RecurringCadence)}
          hint={
            recurring !== 'none'
              ? 'Saves a reminder rule in your account without creating duplicate entries silently.'
              : undefined
          }
        >
          <option value="none">One-time entry</option>
          <option value="weekly">Weekly</option>
          <option value="monthly">Monthly</option>
          <option value="yearly">Yearly</option>
        </Select>
      )}
      {!isEdit && showRecurring && recurring !== 'none' && (
        <div className="flex items-center gap-2 rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs text-text-secondary">
          <Repeat className="h-3.5 w-3.5 text-accent shrink-0" />
          <span>
            A {recurring} recurring rule will be tracked in your account for future reminders.
          </span>
        </div>
      )}

      {/* Notes */}
      <div className="space-y-1.5">
        <label htmlFor="tx-notes" className="block text-xs font-medium text-text-secondary">
          Notes (optional)
        </label>
        <textarea
          id="tx-notes"
          rows={2}
          maxLength={1000}
          placeholder="Add context, vendor, or receipt note..."
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          className="w-full resize-none rounded-xl border border-border bg-surface-elevated px-3 py-2 text-sm text-text-primary placeholder:text-text-muted transition-colors hover:border-border-strong focus:border-accent"
        />
        {errors.notes && <p className="text-xs text-danger">{errors.notes}</p>}
      </div>

      {/* Actions */}
      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-4">
        {!isEdit && (
          <Button type="button" variant="ghost" onClick={handleClear} disabled={submitting}>
            Clear
          </Button>
        )}
        {onCancel && (
          <Button type="button" variant="secondary" onClick={onCancel} disabled={submitting}>
            Cancel
          </Button>
        )}
        <Button type="submit" loading={submitting} disabled={filteredCategories.length === 0}>
          {isEdit ? 'Save Changes' : 'Save Transaction'}
        </Button>
      </div>
    </form>
  );
}
