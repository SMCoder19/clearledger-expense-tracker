import { useState, type FormEvent } from 'react';
import {
  Archive,
  ArchiveRestore,
  Download,
  Edit2,
  FileJson,
  Lock,
  LogOut,
  Moon,
  Plus,
  RefreshCw,
  Sun,
  Target,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';
import { exportJsonBackup, exportTransactionsCsv } from '../lib/csv';
import { ICON_OPTIONS } from '../lib/icons';
import { parseOptionalSignedAmount, parsePositiveAmountInput } from '../lib/money';
import { CATEGORY_COLOR_PALETTE } from '../lib/starterCategories';
import { validateCategoryName, validatePassword } from '../lib/validation';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { Input } from '../components/ui/Input';
import { CurrencySelect } from '../components/ui/CurrencySelect';
import { CategoryIcon } from '../components/ui/CategoryIcon';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { Modal } from '../components/ui/Modal';
import type { Category, TransactionType } from '../types';

export function SettingsPage() {
  const {
    user,
    mode,
    updateProfile,
    changePassword,
    signOut,
    deleteAccount,
  } = useAuth();
  const {
    categories,
    transactions,
    budgets,
    rateBundle,
    ratesLoading,
    refreshRates,
    setActiveTab,
    createCategory,
    updateCategory,
    deleteCategory,
  } = useData();
  const { theme, setTheme } = useTheme();
  const { showToast } = useToast();

  // Profile form state
  const [displayName, setDisplayName] = useState(user?.display_name ?? '');
  const [avatarUrl, setAvatarUrl] = useState(user?.avatar_url ?? '');
  const [timezone, setTimezone] = useState(user?.timezone ?? 'UTC');
  const [openingRaw, setOpeningRaw] = useState(String(user?.opening_balance ?? 0));
  const [profileSaving, setProfileSaving] = useState(false);

  // Currency
  const [selectedCurrency, setSelectedCurrency] = useState(user?.preferred_currency ?? 'USD');
  const [currencySaving, setCurrencySaving] = useState(false);

  // Default Budget
  const [defaultBudgetRaw, setDefaultBudgetRaw] = useState(
    user?.default_monthly_budget !== null && user?.default_monthly_budget !== undefined
      ? String(user.default_monthly_budget)
      : '',
  );
  const [budgetSaving, setBudgetSaving] = useState(false);

  // Categories manager
  const [catTab, setCatTab] = useState<TransactionType>('expense');
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editingCat, setEditingCat] = useState<Category | null>(null);
  const [catName, setCatName] = useState('');
  const [catIcon, setCatIcon] = useState('tag');
  const [catColor, setCatColor] = useState(CATEGORY_COLOR_PALETTE[0]);
  const [catError, setCatError] = useState<string | null>(null);
  const [catSaving, setCatSaving] = useState(false);

  // Password change
  const [currPass, setCurrPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [passSaving, setPassSaving] = useState(false);

  // Sign out / delete account
  const [signOutConfirm, setSignOutConfirm] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);

  const displayCurrency = user?.preferred_currency || 'USD';

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    const parsedBal = parseOptionalSignedAmount(openingRaw, displayCurrency);
    if (!parsedBal.valid) {
      showToast({ title: 'Invalid opening balance', description: parsedBal.error, type: 'error' });
      return;
    }
    setProfileSaving(true);
    try {
      await updateProfile({
        display_name: displayName.trim() || user?.display_name,
        avatar_url: avatarUrl.trim() || null,
        timezone: timezone.trim() || 'UTC',
        opening_balance: parsedBal.value,
        opening_balance_currency: displayCurrency,
      });
      showToast({ title: 'Profile updated', type: 'success' });
    } catch (err) {
      showToast({
        title: 'Could not update profile',
        description: err instanceof Error ? err.message : 'Please try again.',
        type: 'error',
      });
    } finally {
      setProfileSaving(false);
    }
  };

  const handleSaveCurrency = async () => {
    setCurrencySaving(true);
    try {
      await updateProfile({ preferred_currency: selectedCurrency });
      await refreshRates(selectedCurrency, true);
      showToast({
        title: 'Display currency updated',
        description: `Reporting values now convert cleanly to ${selectedCurrency} without altering original entries.`,
        type: 'success',
      });
    } catch (err) {
      showToast({
        title: 'Could not change currency',
        description: err instanceof Error ? err.message : 'Please try again.',
        type: 'error',
      });
    } finally {
      setCurrencySaving(false);
    }
  };

  const handleSaveDefaultBudget = async (e: FormEvent) => {
    e.preventDefault();
    let value: number | null = null;
    if (defaultBudgetRaw.trim()) {
      const parsed = parsePositiveAmountInput(defaultBudgetRaw, displayCurrency);
      if (!parsed.valid) {
        showToast({ title: 'Invalid budget', description: parsed.error, type: 'error' });
        return;
      }
      value = parsed.value;
    }
    setBudgetSaving(true);
    try {
      await updateProfile({
        default_monthly_budget: value,
        default_monthly_budget_currency: displayCurrency,
      });
      showToast({ title: 'Default monthly budget saved', type: 'success' });
    } catch (err) {
      showToast({
        title: 'Save failed',
        description: err instanceof Error ? err.message : 'Please try again.',
        type: 'error',
      });
    } finally {
      setBudgetSaving(false);
    }
  };

  const openAddCategory = () => {
    setEditingCat(null);
    setCatName('');
    setCatIcon(catTab === 'expense' ? 'tag' : 'wallet');
    setCatColor(CATEGORY_COLOR_PALETTE[catTab === 'expense' ? 0 : 4]);
    setCatError(null);
    setCatModalOpen(true);
  };

  const openEditCategory = (cat: Category) => {
    setEditingCat(cat);
    setCatName(cat.name);
    setCatIcon(cat.icon_key);
    setCatColor(cat.color_hex);
    setCatError(null);
    setCatModalOpen(true);
  };

  const handleSaveCategory = async (e: FormEvent) => {
    e.preventDefault();
    const err = validateCategoryName(catName);
    if (err) {
      setCatError(err);
      return;
    }
    setCatSaving(true);
    setCatError(null);
    try {
      if (editingCat) {
        await updateCategory(editingCat.id, {
          name: catName.trim(),
          icon_key: catIcon,
          color_hex: catColor,
        });
        showToast({ title: 'Category updated', type: 'success' });
      } else {
        await createCategory({
          name: catName.trim(),
          transaction_type: catTab,
          icon_key: catIcon,
          color_hex: catColor,
        });
        showToast({ title: 'Category added', type: 'success' });
      }
      setCatModalOpen(false);
    } catch (saveErr) {
      setCatError(saveErr instanceof Error ? saveErr.message : 'Could not save category.');
    } finally {
      setCatSaving(false);
    }
  };

  const handleToggleArchive = async (cat: Category) => {
    try {
      await updateCategory(cat.id, { is_archived: !cat.is_archived });
      showToast({
        title: cat.is_archived ? 'Category restored' : 'Category archived',
        description: cat.name,
        type: 'info',
      });
    } catch (err) {
      showToast({
        title: 'Action failed',
        description: err instanceof Error ? err.message : 'Please try again.',
        type: 'error',
      });
    }
  };

  const handleDeleteCategory = async (cat: Category) => {
    try {
      await deleteCategory(cat.id);
      showToast({ title: 'Category deleted', description: cat.name, type: 'info' });
    } catch (err) {
      showToast({
        title: 'Cannot delete category',
        description: err instanceof Error ? err.message : 'Archive it instead.',
        type: 'warning',
      });
    }
  };

  const handleThemeSwitch = async (next: 'dark' | 'light') => {
    setTheme(next);
    try {
      await updateProfile({ theme: next });
    } catch {
      // Theme still applied locally
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    const err = validatePassword(newPass);
    if (err) {
      showToast({ title: 'Invalid password', description: err, type: 'error' });
      return;
    }
    setPassSaving(true);
    try {
      await changePassword(currPass, newPass);
      setCurrPass('');
      setNewPass('');
      showToast({ title: 'Password updated', type: 'success' });
    } catch (err2) {
      showToast({
        title: 'Password change failed',
        description: err2 instanceof Error ? err2.message : 'Please try again.',
        type: 'error',
      });
    } finally {
      setPassSaving(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (deleteConfirmText !== 'DELETE') return;
    setDeletingAccount(true);
    try {
      await deleteAccount('DELETE');
      showToast({ title: 'Account deleted', type: 'info' });
    } catch (err) {
      showToast({
        title: 'Account deletion failed',
        description: err instanceof Error ? err.message : 'Please try again.',
        type: 'error',
      });
    } finally {
      setDeletingAccount(false);
    }
  };

  const tabCategories = categories.filter((c) => c.transaction_type === catTab);

  return (
    <div className="mx-auto max-w-4xl space-y-6 animate-fade-in">
      {/* 1. Profile */}
      <Card padding="lg" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-text-primary">Profile</h2>
            <p className="text-xs text-text-secondary">
              Manage your account identity, timezone, and opening balance.
            </p>
          </div>
          <Badge tone="accent">
            Auth: {user?.auth_provider === 'google' ? 'Google OAuth' : 'Email / Password'} ·{' '}
            {mode === 'supabase' ? 'Supabase' : 'Local SQLite'}
          </Badge>
        </div>

        <form onSubmit={handleSaveProfile} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input
            label="Display Name"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            required
          />
          <Input label="Email" value={user?.email ?? ''} disabled hint="Managed by authentication" />
          <Input
            label="Avatar URL (optional)"
            placeholder="https://..."
            value={avatarUrl}
            onChange={(e) => setAvatarUrl(e.target.value)}
          />
          <Input
            label="Timezone"
            value={timezone}
            onChange={(e) => setTimezone(e.target.value)}
            hint="Used for accurate month boundaries (e.g. Asia/Kolkata, America/New_York)"
          />
          <Input
            label={`Opening Balance (${user?.opening_balance_currency || displayCurrency})`}
            type="text"
            inputMode="decimal"
            value={openingRaw}
            onChange={(e) => setOpeningRaw(e.target.value)}
            hint="Starting balance included in all-time Total Balance. Saving updates its currency to your current reporting currency."
          />
          <div className="flex items-end">
            <Button type="submit" loading={profileSaving}>
              Save Profile
            </Button>
          </div>
        </form>
      </Card>

      {/* 2. Currency */}
      <Card padding="lg" className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-text-primary">Currency & Conversion</h2>
            <p className="text-xs text-text-secondary">
              Changing your preferred currency converts totals for display without modifying
              original transaction values.
            </p>
          </div>
          <Button
            size="sm"
            variant="secondary"
            loading={ratesLoading}
            icon={<RefreshCw className="h-3.5 w-3.5" />}
            onClick={async () => {
              await refreshRates(displayCurrency, true);
              showToast({ title: 'Exchange rates refreshed', type: 'info' });
            }}
          >
            Refresh Rates
          </Button>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1">
            <CurrencySelect
              label="Preferred Reporting Currency"
              value={selectedCurrency}
              onChange={setSelectedCurrency}
            />
          </div>
          <Button
            onClick={handleSaveCurrency}
            loading={currencySaving}
            disabled={selectedCurrency === user?.preferred_currency}
          >
            Apply Currency
          </Button>
        </div>

        {rateBundle && (
          <div className="rounded-xl border border-border bg-surface-elevated p-3 text-xs text-text-secondary">
            Rate source: <strong className="text-text-primary">{rateBundle.provider}</strong> (
            <span className="capitalize">{rateBundle.source}</span>) · Date:{' '}
            <strong className="text-text-primary">{rateBundle.rate_date}</strong>
          </div>
        )}
      </Card>

      {/* 3. Budget Shortcut & Default */}
      <Card padding="lg" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-text-primary">Budget Preferences</h2>
            <p className="text-xs text-text-secondary">
              Set a default recurring monthly budget or manage month-specific overrides.
            </p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            icon={<Target className="h-4 w-4" />}
            onClick={() => setActiveTab('budget')}
          >
            Open Budget Page
          </Button>
        </div>

        <form onSubmit={handleSaveDefaultBudget} className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1">
            <Input
              label={`Default Monthly Budget (${user?.default_monthly_budget_currency || displayCurrency})`}
              type="text"
              inputMode="decimal"
              placeholder="Leave blank to disable default"
              value={defaultBudgetRaw}
              onChange={(e) => setDefaultBudgetRaw(e.target.value)}
            />
          </div>
          <Button type="submit" loading={budgetSaving}>
            Save Default
          </Button>
        </form>
      </Card>

      {/* 4. Categories Manager */}
      <Card padding="lg" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-text-primary">Categories</h2>
            <p className="text-xs text-text-secondary">
              Add, rename, recolor, or archive categories. Archived categories remain visible on
              historical transactions.
            </p>
          </div>
          <Button size="sm" icon={<Plus className="h-4 w-4" />} onClick={openAddCategory}>
            Add Category
          </Button>
        </div>

        <div className="inline-flex rounded-xl border border-border bg-surface-elevated p-1">
          <button
            type="button"
            onClick={() => setCatTab('expense')}
            className={`rounded-lg px-4 py-1.5 text-xs font-medium transition-colors ${
              catTab === 'expense'
                ? 'bg-surface text-text-primary shadow-sm border border-border-strong'
                : 'text-text-secondary hover:text-text-primary'
            }`}
          >
            Expense ({categories.filter((c) => c.transaction_type === 'expense').length})
          </button>
          <button
            type="button"
            onClick={() => setCatTab('income')}
            className={`rounded-lg px-4 py-1.5 text-xs font-medium transition-colors ${
              catTab === 'income'
                ? 'bg-surface text-text-primary shadow-sm border border-border-strong'
                : 'text-text-secondary hover:text-text-primary'
            }`}
          >
            Income ({categories.filter((c) => c.transaction_type === 'income').length})
          </button>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {tabCategories.map((cat) => (
            <div
              key={cat.id}
              className={`flex items-center justify-between gap-2 rounded-xl border p-2.5 ${
                cat.is_archived
                  ? 'border-border/50 bg-surface/50 opacity-70'
                  : 'border-border bg-surface-elevated'
              }`}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <CategoryIcon iconKey={cat.icon_key} colorHex={cat.color_hex} size="sm" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-text-primary">{cat.name}</p>
                  {cat.is_archived && (
                    <p className="text-[10px] uppercase tracking-wider text-text-muted">Archived</p>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  title="Edit category"
                  aria-label={`Edit ${cat.name}`}
                  onClick={() => openEditCategory(cat)}
                  className="rounded-lg p-1.5 text-text-muted hover:bg-surface-hover hover:text-text-primary"
                >
                  <Edit2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  title={cat.is_archived ? 'Restore category' : 'Archive category'}
                  aria-label={cat.is_archived ? `Restore ${cat.name}` : `Archive ${cat.name}`}
                  onClick={() => handleToggleArchive(cat)}
                  className="rounded-lg p-1.5 text-text-muted hover:bg-surface-hover hover:text-warning"
                >
                  {cat.is_archived ? (
                    <ArchiveRestore className="h-3.5 w-3.5" />
                  ) : (
                    <Archive className="h-3.5 w-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  title="Delete category"
                  aria-label={`Delete ${cat.name}`}
                  onClick={() => handleDeleteCategory(cat)}
                  className="rounded-lg p-1.5 text-text-muted hover:bg-danger/15 hover:text-danger"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </Card>

      {/* 5. Appearance */}
      <Card padding="lg" className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-text-primary">Appearance</h2>
          <p className="text-xs text-text-secondary">
            Dark dashboard is the default theme. Switch to light mode if preferred.
          </p>
        </div>
        <div className="inline-flex rounded-xl border border-border bg-surface-elevated p-1">
          <button
            type="button"
            onClick={() => handleThemeSwitch('dark')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors ${
              theme === 'dark'
                ? 'bg-surface text-text-primary shadow-sm border border-border-strong'
                : 'text-text-secondary hover:text-text-primary'
            }`}
          >
            <Moon className="h-3.5 w-3.5" /> Dark
          </button>
          <button
            type="button"
            onClick={() => handleThemeSwitch('light')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors ${
              theme === 'light'
                ? 'bg-surface text-text-primary shadow-sm border border-border-strong'
                : 'text-text-secondary hover:text-text-primary'
            }`}
          >
            <Sun className="h-3.5 w-3.5" /> Light
          </button>
        </div>
      </Card>

      {/* 6. Data Export */}
      <Card padding="lg" className="space-y-4">
        <div>
          <h2 className="text-base font-semibold text-text-primary">Data & Export</h2>
          <p className="text-xs text-text-secondary">
            Exports include all {transactions.length} transactions in your account (with original
            amounts and converted {displayCurrency} display values).
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Button
            variant="secondary"
            icon={<Download className="h-4 w-4" />}
            disabled={transactions.length === 0}
            onClick={() => {
              exportTransactionsCsv(transactions, categories, displayCurrency, 'all', rateBundle);
              showToast({ title: 'All transactions exported as CSV', type: 'success' });
            }}
          >
            Export All CSV
          </Button>
          <Button
            variant="secondary"
            icon={<FileJson className="h-4 w-4" />}
            onClick={() => {
              exportJsonBackup({
                profile: user,
                categories,
                transactions,
                budgets,
              });
              showToast({ title: 'Full JSON backup downloaded', type: 'success' });
            }}
          >
            Download JSON Backup
          </Button>
        </div>
      </Card>

      {/* 7. Account & Security */}
      <Card padding="lg" className="space-y-5">
        <div>
          <h2 className="text-base font-semibold text-text-primary">Account & Security</h2>
          <p className="text-xs text-text-secondary">
            Change password, sign out of this device, or permanently remove your account.
          </p>
        </div>

        {user?.auth_provider !== 'google' && (
          <form
            onSubmit={handleChangePassword}
            className="grid grid-cols-1 gap-3 border-b border-border pb-5 sm:grid-cols-3 sm:items-end"
          >
            {mode === 'local' && (
              <Input
                label="Current Password"
                type="password"
                autoComplete="current-password"
                value={currPass}
                onChange={(e) => setCurrPass(e.target.value)}
                leftIcon={<Lock className="h-4 w-4" />}
                required
              />
            )}
            <Input
              label="New Password"
              type="password"
              autoComplete="new-password"
              placeholder="At least 8 characters"
              value={newPass}
              onChange={(e) => setNewPass(e.target.value)}
              leftIcon={<Lock className="h-4 w-4" />}
              required
            />
            <Button type="submit" variant="secondary" loading={passSaving}>
              Update Password
            </Button>
          </form>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button
            variant="secondary"
            icon={<LogOut className="h-4 w-4" />}
            onClick={() => setSignOutConfirm(true)}
          >
            Sign Out
          </Button>
          <Button
            variant="danger"
            icon={<Trash2 className="h-4 w-4" />}
            onClick={() => {
              setDeleteConfirmText('');
              setDeleteModalOpen(true);
            }}
          >
            Delete Account
          </Button>
        </div>
      </Card>

      {/* Add / Edit Category Modal */}
      <Modal
        open={catModalOpen}
        onClose={() => setCatModalOpen(false)}
        title={editingCat ? 'Edit Category' : `New ${catTab === 'expense' ? 'Expense' : 'Income'} Category`}
        size="md"
      >
        <form onSubmit={handleSaveCategory} className="space-y-4">
          <Input
            label="Category Name"
            placeholder="e.g. Subscriptions, Bonus"
            value={catName}
            onChange={(e) => setCatName(e.target.value)}
            error={catError ?? undefined}
            maxLength={60}
            required
          />

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-text-secondary">Icon</label>
            <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-8">
              {ICON_OPTIONS.map(({ key, label, Icon }) => {
                const selected = key === catIcon;
                return (
                  <button
                    key={key}
                    type="button"
                    title={label}
                    aria-label={label}
                    onClick={() => setCatIcon(key)}
                    className={`flex h-10 items-center justify-center rounded-xl border transition-colors ${
                      selected
                        ? 'border-accent bg-accent/15 text-accent'
                        : 'border-border bg-surface-elevated text-text-secondary hover:text-text-primary'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-text-secondary">Color</label>
            <div className="flex flex-wrap gap-2">
              {CATEGORY_COLOR_PALETTE.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  aria-label={`Select color ${hex}`}
                  onClick={() => setCatColor(hex)}
                  className={`h-7 w-7 rounded-full border-2 transition-transform ${
                    catColor === hex ? 'scale-110 border-white' : 'border-transparent'
                  }`}
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-border pt-4">
            <div className="flex items-center gap-2 text-xs text-text-secondary">
              <CategoryIcon iconKey={catIcon} colorHex={catColor} size="sm" />
              <span>{catName.trim() || 'Preview'}</span>
            </div>
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => setCatModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={catSaving}>
                {editingCat ? 'Save' : 'Create'}
              </Button>
            </div>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={signOutConfirm}
        title="Sign out?"
        description="Your local session will be cleared and you will return to the login screen."
        confirmLabel="Sign Out"
        onConfirm={async () => {
          await signOut();
          setSignOutConfirm(false);
        }}
        onCancel={() => setSignOutConfirm(false)}
      />

      <Modal
        open={deleteModalOpen}
        onClose={() => setDeleteModalOpen(false)}
        title="Permanently delete account?"
        description="This action cannot be undone. All your transactions, categories, budgets, and profile data will be erased."
        size="sm"
      >
        <div className="space-y-4">
          <Input
            label='Type "DELETE" to confirm'
            placeholder="DELETE"
            value={deleteConfirmText}
            onChange={(e) => setDeleteConfirmText(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setDeleteModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              loading={deletingAccount}
              disabled={deleteConfirmText !== 'DELETE'}
              onClick={handleDeleteAccount}
            >
              Delete Forever
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
