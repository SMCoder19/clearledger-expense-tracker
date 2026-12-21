import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, Lock, Mail, User, Wallet, ArrowRight, ShieldCheck, Info } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { validateEmail, validatePassword } from '../lib/validation';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';

type AuthView = 'login' | 'signup' | 'forgot';

export function AuthPage() {
  const {
    mode,
    signInWithEmail,
    signUpWithEmail,
    signInWithGoogle,
    requestPasswordReset,
  } = useAuth();
  const { showToast } = useToast();

  const [view, setView] = useState<AuthView>('login');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  const resetMessages = () => {
    setFormError(null);
    setInfoMessage(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    resetMessages();

    const emailErr = validateEmail(email);
    if (emailErr) {
      setFormError(emailErr);
      return;
    }

    if (view === 'forgot') {
      setSubmitting(true);
      try {
        const res = await requestPasswordReset(email.trim());
        setInfoMessage(res.message);
      } catch (err) {
        setFormError(err instanceof Error ? err.message : 'Unable to process password reset.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    const passErr = validatePassword(password);
    if (passErr) {
      setFormError(passErr);
      return;
    }

    if (view === 'signup' && !displayName.trim()) {
      setFormError('Enter your name to create an account.');
      return;
    }

    setSubmitting(true);
    try {
      if (view === 'signup') {
        await signUpWithEmail(email.trim(), password, displayName.trim());
        showToast({ title: 'Account created', description: 'Let’s finish quick setup.', type: 'success' });
      } else {
        await signInWithEmail(email.trim(), password);
        showToast({ title: 'Welcome back', type: 'success' });
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogle = async () => {
    resetMessages();
    setGoogleLoading(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Google sign-in is not configured in this environment.',
      );
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-bg px-4 py-10">
      <div className="w-full max-w-md space-y-6 animate-fade-in">
        {/* Brand Header */}
        <div className="flex flex-col items-center text-center">
          <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-accent to-accent-violet text-white shadow-card">
            <Wallet className="h-6 w-6" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-text-primary">ClearLedger</h1>
          <p className="mt-1 text-sm text-text-secondary">
            {view === 'login' && 'Sign in to manage your personal finances'}
            {view === 'signup' && 'Create your private personal finance account'}
            {view === 'forgot' && 'Reset access to your account'}
          </p>
        </div>

        {/* Auth Card */}
        <div className="rounded-3xl border border-border bg-surface p-6 shadow-card sm:p-7">
          {/* Mode Tabs */}
          {view !== 'forgot' && (
            <div className="mb-5 grid grid-cols-2 rounded-xl border border-border bg-surface-elevated p-1">
              <button
                type="button"
                onClick={() => {
                  setView('login');
                  resetMessages();
                }}
                className={`h-9 rounded-lg text-sm font-medium transition-colors ${
                  view === 'login'
                    ? 'bg-surface text-text-primary shadow-sm border border-border-strong'
                    : 'text-text-secondary hover:text-text-primary'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setView('signup');
                  resetMessages();
                }}
                className={`h-9 rounded-lg text-sm font-medium transition-colors ${
                  view === 'signup'
                    ? 'bg-surface text-text-primary shadow-sm border border-border-strong'
                    : 'text-text-secondary hover:text-text-primary'
                }`}
              >
                Create Account
              </button>
            </div>
          )}

          {/* Google OAuth Button */}
          {view !== 'forgot' && (
            <>
              <Button
                type="button"
                variant="secondary"
                size="lg"
                loading={googleLoading}
                onClick={handleGoogle}
                className="w-full"
              >
                <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                  />
                </svg>
                Continue with Google
              </Button>
              <div className="my-5 flex items-center gap-3 text-xs text-text-muted">
                <div className="h-px flex-1 bg-border" />
                <span>or with email</span>
                <div className="h-px flex-1 bg-border" />
              </div>
            </>
          )}

          {/* Messages */}
          {formError && (
            <div
              role="alert"
              className="mb-4 rounded-xl border border-danger/35 bg-danger/10 px-3.5 py-2.5 text-xs leading-relaxed text-danger"
            >
              {formError}
            </div>
          )}
          {infoMessage && (
            <div
              role="status"
              className="mb-4 flex items-start gap-2 rounded-xl border border-accent/35 bg-accent/10 px-3.5 py-2.5 text-xs leading-relaxed text-text-primary"
            >
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
              <span>{infoMessage}</span>
            </div>
          )}

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            {view === 'signup' && (
              <Input
                label="Display Name"
                type="text"
                autoComplete="name"
                placeholder="Alex Rivera"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                leftIcon={<User className="h-4 w-4" />}
                required
              />
            )}

            <Input
              label="Email Address"
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              leftIcon={<Mail className="h-4 w-4" />}
              required
            />

            {view !== 'forgot' && (
              <Input
                label="Password"
                type={showPassword ? 'text' : 'password'}
                autoComplete={view === 'signup' ? 'new-password' : 'current-password'}
                placeholder={view === 'signup' ? 'At least 8 characters' : 'Enter your password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                leftIcon={<Lock className="h-4 w-4" />}
                rightSlot={
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="rounded-lg p-1 text-text-muted hover:text-text-primary"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                }
                required
              />
            )}

            {view === 'login' && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setView('forgot');
                    resetMessages();
                  }}
                  className="text-xs font-medium text-accent hover:underline"
                >
                  Forgot password?
                </button>
              </div>
            )}

            <Button
              type="submit"
              size="lg"
              loading={submitting}
              className="w-full"
              icon={<ArrowRight className="h-4 w-4" />}
            >
              {view === 'login' && 'Sign In'}
              {view === 'signup' && 'Create Account'}
              {view === 'forgot' && 'Send Reset Instructions'}
            </Button>

            {view === 'forgot' && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="w-full"
                onClick={() => {
                  setView('login');
                  resetMessages();
                }}
              >
                Back to Sign In
              </Button>
            )}
          </form>
        </div>

        {/* Security & Mode Notice */}
        <div className="flex flex-col items-center gap-2 text-center text-xs text-text-muted">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1">
            <ShieldCheck className="h-3.5 w-3.5 text-income" />
            <span>
              {mode === 'supabase'
                ? 'Supabase Auth & PostgreSQL Row Level Security active'
                : 'Local mode active · SQLite + hashed passwords + HttpOnly sessions'}
            </span>
          </div>
          {mode === 'local' && (
            <p className="max-w-sm text-[11px] leading-relaxed">
              Add <code className="rounded bg-surface-elevated px-1">VITE_SUPABASE_URL</code> and{' '}
              <code className="rounded bg-surface-elevated px-1">VITE_SUPABASE_ANON_KEY</code> to{' '}
              <code className="rounded bg-surface-elevated px-1">.env.local</code> anytime to enable
              Supabase Cloud &amp; Google OAuth.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
