import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { dataProvider } from '../lib/dataProvider';
import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabase';
import { useTheme } from './ThemeContext';
import type { BackendMode, ProfileUpdateInput, UserProfile } from '../types';

interface AuthContextValue {
  user: UserProfile | null;
  loading: boolean;
  mode: BackendMode;
  error: string | null;
  refreshSession: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (email: string, password: string, displayName: string) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  requestPasswordReset: (email: string) => Promise<{ message: string }>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  signOut: () => Promise<void>;
  deleteAccount: (confirmation: string) => Promise<void>;
  updateProfile: (patch: ProfileUpdateInput) => Promise<UserProfile>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { setTheme } = useTheme();

  const applyProfileTheme = useCallback(
    (profile: UserProfile | null) => {
      if (profile?.theme === 'light' || profile?.theme === 'dark') {
        setTheme(profile.theme);
      }
    },
    [setTheme],
  );

  const refreshSession = useCallback(async () => {
    try {
      setError(null);
      const session = await dataProvider.getCurrentSession();
      const profile = session?.user ?? null;
      setUser(profile);
      applyProfileTheme(profile);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach authentication service.');
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, [applyProfileTheme]);

  useEffect(() => {
    refreshSession();

    if (isSupabaseConfigured) {
      const client = getSupabaseClient();
      if (client) {
        const { data } = client.auth.onAuthStateChange((event) => {
          if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
            refreshSession();
          } else if (event === 'SIGNED_OUT') {
            setUser(null);
          }
        });
        return () => data.subscription.unsubscribe();
      }
    }
  }, [refreshSession]);

  const signInWithEmail = useCallback(
    async (email: string, password: string) => {
      const session = await dataProvider.signInWithEmail(email, password);
      setUser(session.user);
      applyProfileTheme(session.user);
    },
    [applyProfileTheme],
  );

  const signUpWithEmail = useCallback(
    async (email: string, password: string, displayName: string) => {
      const session = await dataProvider.signUpWithEmail(email, password, displayName);
      setUser(session.user);
      applyProfileTheme(session.user);
    },
    [applyProfileTheme],
  );

  const signInWithGoogle = useCallback(async () => {
    await dataProvider.signInWithGoogle();
  }, []);

  const requestPasswordReset = useCallback(async (email: string) => {
    return dataProvider.requestPasswordReset(email);
  }, []);

  const changePassword = useCallback(async (currentPassword: string, newPassword: string) => {
    await dataProvider.changePassword(currentPassword, newPassword);
  }, []);

  const signOut = useCallback(async () => {
    await dataProvider.signOut();
    setUser(null);
  }, []);

  const deleteAccount = useCallback(async (confirmation: string) => {
    await dataProvider.deleteAccount(confirmation);
    setUser(null);
  }, []);

  const updateProfile = useCallback(
    async (patch: ProfileUpdateInput) => {
      const updated = await dataProvider.updateProfile(patch);
      setUser(updated);
      applyProfileTheme(updated);
      return updated;
    },
    [applyProfileTheme],
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        mode: dataProvider.mode,
        error,
        refreshSession,
        signInWithEmail,
        signUpWithEmail,
        signInWithGoogle,
        requestPasswordReset,
        changePassword,
        signOut,
        deleteAccount,
        updateProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
