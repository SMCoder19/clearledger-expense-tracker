import { useState, type FormEvent } from 'react';
import { ArrowRight, CheckCircle2, Wallet } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { useToast } from '../context/ToastContext';
import { getCurrentMonthKey } from '../lib/dates';
import { parseOptionalSignedAmount, parsePositiveAmountInput } from '../lib/money';
import { getCurrencyInfo } from '../lib/currencies';
import { Button } from '../components/ui/Button';
import { CurrencySelect } from '../components/ui/CurrencySelect';
import { Input } from '../components/ui/Input';

export function OnboardingPage() {
  const { user, updateProfile } = useAuth();
  const { upsertBudget, refreshRates } = useData();
  const { showToast } = useToast();

  const [currency, setCurrency] = useState(user?.preferred_currency || 'INR');
  const [openingRaw, setOpeningRaw] = useState('');
  const [budgetRaw, setBudgetRaw] = useState('');
  const [errors, setErrors] = useState<{ opening?: string; budget?: string }>({});
  const [saving, setSaving] = useState(false);

  const currInfo = getCurrencyInfo(currency);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const nextErrors: { opening?: string; budget?: string } = {};

    const openingParsed = parseOptionalSignedAmount(openingRaw, currency);
    if (!openingParsed.valid) nextErrors.opening = openingParsed.error;

    let budgetValue: number | null = null;
    if (budgetRaw.trim()) {
      const budgetParsed = parsePositiveAmountInput(budgetRaw, currency);
      if (!budgetParsed.valid) {
        nextErrors.budget = budgetParsed.error;
      } else {
        budgetValue = budgetParsed.value;
      }
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setErrors({});
    setSaving(true);
    try {
      await updateProfile({
        preferred_currency: currency,
        opening_balance: openingParsed.value,
        opening_balance_currency: currency,
        default_monthly_budget: budgetValue,
        default_monthly_budget_currency: currency,
        onboarding_completed: true,
      });

      if (budgetValue !== null) {
        await upsertBudget({
          month_key: getCurrentMonthKey(user?.timezone),
          amount: budgetValue,
          currency_code: currency,
          is_default: true,
        });
      }

      await refreshRates(currency);
      showToast({
        title: 'Setup complete',
        description: `Your ledger is ready in ${currency}.`,
        type: 'success',
      });
    } catch (err) {
      showToast({
        title: 'Could not save preferences',
        description: err instanceof Error ? err.message : 'Please try again.',
        type: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-bg px-4 py-10">
      <div className="w-full max-w-lg space-y-6 animate-fade-in">
        <div className="flex flex-col items-center text-center">
          <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-accent to-accent-violet text-white shadow-card">
            <Wallet className="h-6 w-6" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-text-primary">
            Welcome{user?.display_name ? `, ${user.display_name}` : ''}
          </h1>
          <p className="mt-1 max-w-sm text-sm text-text-secondary">
            Pick your display currency and optional starting preferences. You can change any of
            these anytime in Settings.
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="space-y-5 rounded-3xl border border-border bg-surface p-6 shadow-card sm:p-7"
          noValidate
        >
          <CurrencySelect
            label="1. Preferred Display Currency (Required)"
            value={currency}
            onChange={setCurrency}
            hint="Used for reporting, totals, and budgets. You can still record entries in other currencies."
          />

          <div className="h-px bg-border" />

          <div className="space-y-4">
            <div>
              <p className="text-xs font-medium text-text-secondary">
                2. Optional Starting Setup
              </p>
              <p className="mt-0.5 text-xs text-text-muted">
                Leave blank if you prefer to configure these later.
              </p>
            </div>

            <Input
              label={`Starting / Opening Balance (${currency}) — Optional`}
              type="text"
              inputMode="decimal"
              placeholder={currInfo.minorUnits === 0 ? 'e.g. 25000' : 'e.g. 1500.00'}
              value={openingRaw}
              onChange={(e) => setOpeningRaw(e.target.value)}
              error={errors.opening}
              leftIcon={<span className="text-xs font-semibold">{currInfo.symbol}</span>}
              hint="Included in your all-time Total Balance alongside income and expenses."
            />

            <Input
              label={`Monthly Spending Budget (${currency}) — Optional`}
              type="text"
              inputMode="decimal"
              placeholder={currInfo.minorUnits === 0 ? 'e.g. 100000' : 'e.g. 2000.00'}
              value={budgetRaw}
              onChange={(e) => setBudgetRaw(e.target.value)}
              error={errors.budget}
              leftIcon={<span className="text-xs font-semibold">{currInfo.symbol}</span>}
              hint="Applies as your default monthly target. Override any month from the Budget page."
            />
          </div>

          <div className="rounded-xl border border-border bg-surface-elevated p-3 text-xs text-text-secondary">
            <div className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-income" />
              <span>
                We’ve added starter Expense and Income categories so you can start logging right
                away. Customize or archive them anytime in Settings.
              </span>
            </div>
          </div>

          <Button
            type="submit"
            size="lg"
            loading={saving}
            className="w-full"
            icon={<ArrowRight className="h-4 w-4" />}
          >
            Open Dashboard
          </Button>
        </form>
      </div>
    </div>
  );
}
