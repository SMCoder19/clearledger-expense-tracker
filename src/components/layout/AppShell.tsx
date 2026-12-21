import { useState, type ReactNode } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { useToast } from '../../context/ToastContext';
import { Sidebar } from './Sidebar';
import { Header } from './Header';
import { MobileNav } from './MobileNav';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { TransactionModal } from '../transactions/TransactionModal';

export function AppShell({ children }: { children: ReactNode }) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [signOutOpen, setSignOutOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const { signOut } = useAuth();
  const { quickAddOpen, setQuickAddOpen } = useData();
  const { showToast } = useToast();

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await signOut();
      setSignOutOpen(false);
      showToast({ title: 'Signed out', type: 'info' });
    } catch (err) {
      showToast({
        title: 'Sign-out failed',
        description: err instanceof Error ? err.message : 'Please try again.',
        type: 'error',
      });
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <div className="flex min-h-screen w-full bg-bg text-text-primary">
      <Sidebar
        collapsed={sidebarCollapsed}
        onRequestSignOut={() => setSignOutOpen(true)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <Header onToggleSidebar={() => setSidebarCollapsed((c) => !c)} />
        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-5 pb-24 md:px-6 md:pb-8">
          {children}
        </main>
      </div>

      <MobileNav />

      {/* Quick-add Transaction Modal */}
      <TransactionModal
        open={quickAddOpen}
        onClose={() => setQuickAddOpen(false)}
      />

      <ConfirmDialog
        open={signOutOpen}
        title="Sign out of ClearLedger?"
        description="Your session will be cleared on this device. All saved transactions and budgets remain safely stored in your account."
        confirmLabel="Sign Out"
        variant="danger"
        loading={signingOut}
        onConfirm={handleSignOut}
        onCancel={() => setSignOutOpen(false)}
      />
    </div>
  );
}
