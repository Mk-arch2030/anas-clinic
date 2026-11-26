import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  onIdTokenChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import AlertTriangle from 'lucide-react/dist/esm/icons/triangle-alert.js';
import LogOut from 'lucide-react/dist/esm/icons/log-out.js';
import ShieldCheck from 'lucide-react/dist/esm/icons/shield-check.js';
import Stethoscope from 'lucide-react/dist/esm/icons/stethoscope.js';
import { auth, googleAuthProvider } from '../lib/firebase';
import { ClinicApplication } from '../ClinicApplication';
import { CloudSqlClinicBoundary } from '../integration/cloudsql-clinic-boundary';
import type { ClinicState } from '../services/clinicStore';

export function CloudSqlClinicGate() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [boundary, setBoundary] = useState<CloudSqlClinicBoundary | null>(null);
  const [loadingClinic, setLoadingClinic] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [language, setLanguage] = useState<'ar' | 'en'>('ar');

  // Keep Firebase ID token in memory only (never in localStorage).
  const tokenRef = useRef<string | null>(null);

  const getToken = useCallback(async (): Promise<string | null> => {
    const currentUser = auth.currentUser;
    if (!currentUser) {
      tokenRef.current = null;
      return null;
    }
    const freshToken = await currentUser.getIdToken();
    tokenRef.current = freshToken;
    return freshToken;
  }, []);

  const loadClinicState = useCallback(
    async (activeUser: User) => {
      setLoadingClinic(true);
      setLoadError(null);
      try {
        const token = await activeUser.getIdToken();
        tokenRef.current = token;
        const response = await fetch('/api/clinic-state', {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });
        const data = await response.json().catch(() => null);
        if (!response.ok || !data) {
          const msg =
            data && typeof data === 'object' && 'error' in data && typeof data.error === 'string'
              ? data.error
              : 'Unable to load clinic records.';
          throw new Error(msg);
        }
        setBoundary(new CloudSqlClinicBoundary(data as ClinicState, getToken));
      } catch (err) {
        setBoundary(null);
        setLoadError(err instanceof Error ? err.message : 'Unable to load clinic records.');
      } finally {
        setLoadingClinic(false);
      }
    },
    [getToken]
  );

  useEffect(() => {
    const unsubscribe = onIdTokenChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        tokenRef.current = null;
        setBoundary(null);
        setLoadError(null);
        return;
      }
      const freshToken = await nextUser.getIdToken().catch(() => null);
      tokenRef.current = freshToken;
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!user) return;
    void loadClinicState(user);
  }, [user, loadClinicState]);

  const handleGoogleSignIn = async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      const credential = await signInWithPopup(auth, googleAuthProvider);
      tokenRef.current = await credential.user.getIdToken();
    } catch (err) {
      setAuthError(
        err instanceof Error
          ? err.message
          : 'Google sign-in could not be completed.'
      );
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    setAuthBusy(true);
    try {
      tokenRef.current = null;
      setBoundary(null);
      await signOut(auth);
    } finally {
      setAuthBusy(false);
    }
  };

  const ar = language === 'ar';
  const tr = (a: string, e: string) => (ar ? a : e);

  if (!authReady) {
    return (
      <main
        dir={ar ? 'rtl' : 'ltr'}
        className="min-h-screen theme-canvas theme-text-primary flex items-center justify-center px-4"
      >
        <p role="status" className="text-sm theme-text-secondary">
          {tr('جار التحقق من جلسة الدخول…', 'Checking sign-in session…')}
        </p>
      </main>
    );
  }

  if (!user) {
    return (
      <main
        dir={ar ? 'rtl' : 'ltr'}
        className="min-h-screen theme-canvas theme-text-primary flex items-center justify-center px-4 py-10"
      >
        <div className="w-full max-w-md">
          <header className="text-center mb-8">
            <div className="mx-auto w-16 h-16 rounded-2xl theme-surface border theme-border flex items-center justify-center mb-5">
              <Stethoscope className="w-8 h-8" aria-hidden="true" />
            </div>
            <p className="text-xs tracking-widest theme-text-muted font-mono">
              DR. ANAS CLINIC · EMR
            </p>
            <h1 className="text-3xl font-bold mt-3">{tr('عيادة د. انس', 'Dr. Anas Clinic')}</h1>
            <p className="theme-text-secondary mt-2 text-sm">
              {tr(
                'نظام السجلات الطبية ومتابعة الحالات والزيارات',
                'Clinical EMR & Longitudinal Practice System'
              )}
            </p>
          </header>

          <section className="theme-surface border theme-border rounded-2xl p-6 sm:p-8 shadow-lg space-y-5">
            <div className="flex items-center gap-3">
              <ShieldCheck className="w-6 h-6 text-[color:var(--theme-authority)]" aria-hidden="true" />
              <div>
                <h2 className="font-bold text-base">{tr('تسجيل الدخول إلى العيادة', 'Clinic Sign In')}</h2>
                <p className="text-xs theme-text-secondary">
                  {tr('قم بتسجيل الدخول بحساب Google للمتابعة', 'Sign in with your Google account to continue')}
                </p>
              </div>
            </div>

            {authError && (
              <div role="alert" className="theme-status-danger text-xs flex items-center gap-2 p-3 rounded-lg border border-[color:var(--theme-status-danger)]/30 bg-[color:var(--theme-status-danger)]/10">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{authError}</span>
              </div>
            )}

            <button
              type="button"
              disabled={authBusy}
              onClick={handleGoogleSignIn}
              className="w-full theme-action-primary text-white rounded-lg py-3 px-4 font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-50 transition-opacity"
            >
              <span>
                {authBusy
                  ? tr('جار تسجيل الدخول…', 'Signing in…')
                  : tr('الدخول باستخدام Google', 'Sign in with Google')}
              </span>
            </button>
          </section>

          <div className="flex justify-center mt-5 text-xs theme-text-muted">
            <button
              type="button"
              className="underline"
              onClick={() => setLanguage((prev) => (prev === 'ar' ? 'en' : 'ar'))}
            >
              {ar ? 'English' : 'العربية'}
            </button>
          </div>
        </div>
      </main>
    );
  }

  if (loadingClinic || !boundary) {
    return (
      <main
        dir={ar ? 'rtl' : 'ltr'}
        className="min-h-screen theme-canvas theme-text-primary flex items-center justify-center px-4 py-10"
      >
        <div className="w-full max-w-md theme-surface border theme-border rounded-2xl p-6 text-center space-y-4">
          {loadError ? (
            <>
              <div role="alert" className="theme-status-danger flex items-center justify-center gap-2 text-sm">
                <AlertTriangle className="w-5 h-5" />
                <span>{loadError}</span>
              </div>
              <div className="flex items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => void loadClinicState(user)}
                  className="theme-action-primary text-white rounded-lg px-4 py-2 text-xs font-semibold"
                >
                  {tr('إعادة المحاولة', 'Retry')}
                </button>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="theme-surface-nested border theme-border rounded-lg px-4 py-2 text-xs font-semibold"
                >
                  {tr('تسجيل الخروج', 'Sign Out')}
                </button>
              </div>
            </>
          ) : (
            <p role="status" className="text-sm theme-text-secondary">
              {tr('جار تحميل سجلات العيادة…', 'Loading clinic records…')}
            </p>
          )}
        </div>
      </main>
    );
  }

  return (
    <div>
      <div
        dir={ar ? 'rtl' : 'ltr'}
        className="no-print theme-surface border-b theme-border px-4 py-2 flex flex-wrap items-center justify-between gap-3 text-xs"
      >
        <div className="flex items-center gap-2 theme-text-secondary">
          <ShieldCheck className="w-4 h-4 text-[color:var(--theme-authority)]" />
          <span className="font-medium theme-text-primary">
            {user.displayName || user.email}
          </span>
          {user.displayName && user.email && (
            <span className="theme-text-muted font-mono">({user.email})</span>
          )}
        </div>
        <button
          type="button"
          disabled={authBusy}
          onClick={handleSignOut}
          className="theme-surface-nested hover:bg-[color:var(--theme-border)]/60 border theme-border rounded-lg px-3 py-1.5 flex items-center gap-1.5 font-medium transition-colors disabled:opacity-50"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>{tr('تسجيل الخروج', 'Sign Out')}</span>
        </button>
      </div>
      <ClinicApplication boundary={boundary} cloudMode={true} />
    </div>
  );
}

