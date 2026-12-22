import { useEffect, useState } from 'react';
import { AlertCircle, FileSearch, Loader2, Mail, ShieldCheck } from 'lucide-react';
import {
  login,
  registerAccount,
  resendVerification,
  requestPasswordReset,
  resetPassword,
  verifyEmail,
} from '../api/authApi';

const MODE_TITLES = {
  login: 'Welcome back',
  'admin-login': 'Administrator sign in',
  register: 'Create your account',
  verify: 'Verify your email',
  forgot: 'Reset your password',
  reset: 'Choose a new password',
  resend: 'Verify your email',
};

export function AuthScreen({ health, initialError, onAuthenticated }) {
  const [mode, setMode] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return params.has('reset') ? 'reset' : 'login';
  });
  const [resetToken] = useState(() => new URLSearchParams(window.location.search).get('reset'));
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [verificationCode, setVerificationCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(initialError || '');
  const [notice, setNotice] = useState('');
  const [requiresVerification, setRequiresVerification] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (!params.has('verify') && !params.has('reset')) return;
    params.delete('verify');
    params.delete('reset');
    const query = params.toString();
    window.history.replaceState({}, '', `${window.location.pathname}${query ? `?${query}` : ''}`);
  }, []);

  const switchMode = (nextMode) => {
    setMode(nextMode);
    setError('');
    setNotice('');
    setRequiresVerification(false);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    setRequiresVerification(false);
    try {
      if (mode === 'login' || mode === 'admin-login') {
        const { user } = await login({
          email,
          password,
          adminLogin: mode === 'admin-login',
        });
        onAuthenticated(user);
      } else if (mode === 'register') {
        const result = await registerAccount({ name, email, password });
        setNotice(result.message);
        setVerificationCode('');
        setMode('verify');
      } else if (mode === 'verify') {
        const { user } = await verifyEmail(email, verificationCode);
        onAuthenticated(user);
      } else if (mode === 'forgot') {
        const result = await requestPasswordReset(email);
        setNotice(result.message);
      } else if (mode === 'reset') {
        const result = await resetPassword(resetToken || '', password);
        setNotice(result.message);
        setPassword('');
        setMode('login');
      } else if (mode === 'resend') {
        const result = await resendVerification(email);
        setNotice(result.message);
        setVerificationCode('');
        setMode('verify');
      }
    } catch (err) {
      setError(err.message);
      setRequiresVerification(Boolean(err.requiresVerification));
    } finally {
      setBusy(false);
    }
  };

  const isRegistering = mode === 'register';
  const isLoggingIn = mode === 'login' || mode === 'admin-login';
  const needsPassword = isLoggingIn || mode === 'register' || mode === 'reset';
  const backendUpdateRequired = Boolean(health && !health.auth);

  return (
    <main className="mx-auto flex min-h-[calc(100vh-5rem)] max-w-md items-center px-4 py-10">
      <section className="w-full rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900 sm:p-8">
        <div className="mb-6 flex items-center gap-3">
          <div className="accent-bg flex h-11 w-11 items-center justify-center rounded-xl">
            <FileSearch className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">ResumeIQ</p>
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">{MODE_TITLES[mode]}</h1>
          </div>
        </div>

        {backendUpdateRequired ? (
          <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">
            <div className="flex items-center gap-1.5 font-semibold">
              <ShieldCheck className="h-4 w-4" />
              Backend update required
            </div>
            <p className="mt-1">
              The running backend does not expose the account API. Rebuild/restart it, then refresh this page.
            </p>
          </div>
        ) : health?.auth && (!health.auth.jwtConfigured || !health.auth.emailConfigured) ? (
          <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">
            <div className="flex items-center gap-1.5 font-semibold">
              <ShieldCheck className="h-4 w-4" />
              Authentication setup required
            </div>
            <p className="mt-1">
              Configure JWT_SECRET, SMTP settings, and APP_URL in the backend environment before registration and email flows can work.
            </p>
          </div>
        ) : null}

        {error && !backendUpdateRequired && (
          <div className="mb-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        {notice && (
          <div className="mb-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
            <Mail className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        {mode === 'admin-login' && (
          <p className="mb-4 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
            Administrator sign-in is available only to verified accounts granted admin access.
          </p>
        )}
        {mode === 'verify' && (
          <p className="mb-4 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
            Enter the 6-digit code sent to your email. The code expires in 10 minutes.
          </p>
        )}

        <form className="space-y-4" onSubmit={handleSubmit}>
          {isRegistering && (
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">
              Name
              <input
                autoComplete="name"
                required
                maxLength={100}
                value={name}
                onChange={(event) => setName(event.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[var(--accent-500)] focus:ring-2 focus:ring-[var(--accent-glow)] focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </label>
          )}

          {(mode !== 'reset') && (
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">
              Email address
              <input
                type="email"
                autoComplete="email"
                required
                maxLength={254}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[var(--accent-500)] focus:ring-2 focus:ring-[var(--accent-glow)] focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </label>
          )}

          {mode === 'verify' && (
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">
              Verification code
              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                required
                maxLength={6}
                value={verificationCode}
                onChange={(event) => setVerificationCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-center text-lg tracking-[0.35em] text-slate-900 focus:border-[var(--accent-500)] focus:ring-2 focus:ring-[var(--accent-glow)] focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </label>
          )}

          {needsPassword && (
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">
              {mode === 'reset' ? 'New password' : 'Password'}
              <input
                type="password"
                autoComplete={mode === 'reset' || isRegistering ? 'new-password' : 'current-password'}
                required
                minLength={12}
                maxLength={72}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[var(--accent-500)] focus:ring-2 focus:ring-[var(--accent-glow)] focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
              {(isRegistering || mode === 'reset') && (
                <span className="mt-1 block text-xs font-normal text-slate-500">
                  Use 12–72 characters.
                </span>
              )}
            </label>
          )}

          <button
            type="submit"
            disabled={busy}
            className="accent-bg flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold shadow-sm transition disabled:cursor-not-allowed disabled:opacity-60"
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            {busy ? 'Please wait…' : mode === 'login' ? 'Log in' : mode === 'admin-login' ? 'Admin log in' : mode === 'register' ? 'Create account' : mode === 'verify' ? 'Verify email' : mode === 'forgot' ? 'Send reset link' : mode === 'reset' ? 'Update password' : 'Send new code'}
          </button>
        </form>

        <div className="mt-5 flex flex-wrap justify-center gap-x-4 gap-y-2 text-sm">
          {isLoggingIn ? (
            <>
              {mode === 'login' ? (
                <>
                  <button type="button" onClick={() => switchMode('register')} className="accent-text font-semibold">
                    Create account
                  </button>
                  <button type="button" onClick={() => switchMode('forgot')} className="text-slate-500 hover:text-slate-800 dark:hover:text-slate-200">
                    Forgot password?
                  </button>
                  <button type="button" onClick={() => switchMode('admin-login')} className="inline-flex items-center gap-1 accent-text font-semibold">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Admin login
                  </button>
                </>
              ) : (
                <button type="button" onClick={() => switchMode('login')} className="accent-text font-semibold">
                  User login
                </button>
              )}
              {requiresVerification && (
                <button type="button" onClick={() => switchMode('verify')} className="accent-text font-semibold">
                  Enter verification code
                </button>
              )}
            </>
          ) : (
            <>
              {mode === 'verify' && (
                <button type="button" onClick={() => switchMode('resend')} className="accent-text font-semibold">
                  Resend code
                </button>
              )}
              <button type="button" onClick={() => switchMode('login')} className="accent-text font-semibold">
                Back to log in
              </button>
            </>
          )}
        </div>
      </section>
    </main>
  );
}
