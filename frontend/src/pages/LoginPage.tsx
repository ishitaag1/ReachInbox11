import { useEffect, useState, type FormEvent } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { api } from '../api/client';
import { Button } from '../components/ui/Button';
import { PageSpinner } from '../components/ui/Spinner';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

const ERRORS: Record<string, string> = {
  google_not_configured: 'Google login is not configured on the server (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET).',
  invalid_state: 'Your login attempt expired. Please try again.',
  access_denied: 'Google sign-in was cancelled.',
};

function GoogleIcon() {
  return (
    <svg viewBox="0 0 48 48" className="size-4" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.3 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.3 0-9.7-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

const inputCls = 'h-11 w-full rounded-lg bg-field px-4 text-sm placeholder:text-muted focus:ring-2 focus:ring-brand-500/40 focus:outline-none';

export function LoginPage() {
  const { user, loading } = useAuth();
  const toast = useToast();
  const [params] = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  useEffect(() => {
    const err = params.get('error');
    if (err) toast.error(ERRORS[err] ?? `Login failed: ${err}`);
  }, [params, toast]);

  if (loading) return <PageSpinner />;
  if (user) return <Navigate to="/" replace />;

  // The assignment requires real Google OAuth; the email/password form is kept to match the Figma.
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    toast.info('Email/password sign-in is not enabled. Please continue with Google.');
  };

  return (
    <div className="flex min-h-full items-center justify-center bg-white px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-line bg-white px-6 py-10 shadow-[0_1px_2px_rgba(0,0,0,0.04)] sm:px-10">
        <h1 className="text-center text-3xl font-bold text-ink">Login</h1>

        <a
          href={api.googleLoginUrl}
          className="mt-6 flex h-11 w-full items-center justify-center gap-2.5 rounded-lg bg-brand-50 text-sm font-medium text-ink transition-colors hover:bg-brand-100"
        >
          <GoogleIcon />
          Login with Google
        </a>

        <div className="my-6 flex items-center gap-3 text-xs text-muted">
          <span className="h-px flex-1 bg-line" />
          or sign up through email
          <span className="h-px flex-1 bg-line" />
        </div>

        <form onSubmit={onSubmit} className="flex flex-col gap-3">
          <input className={inputCls} type="email" placeholder="Email ID" value={email} onChange={(e) => setEmail(e.target.value)} aria-label="Email ID" />
          <input
            className={inputCls}
            type="password"
            placeholder="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            aria-label="Password"
          />
          <Button type="submit" className="mt-3 h-11 w-full">
            Login
          </Button>
        </form>
      </div>
    </div>
  );
}
