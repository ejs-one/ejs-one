import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { fetchMyRoles, readActiveRole } from '@/lib/roles';
import { resolveLanding, SCHOOL } from '@sunnydaleone/shared';
import { Button, Card, ErrorNote, Field, inputClass } from '@/components/ui';

export function LoginPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const next = searchParams.get('next');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [resetSent, setResetSent] = useState(false);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      setBusy(false);
      setError(error.message);
      return;
    }
    // One account, one decision: send them where their roles actually take them,
    // rather than dumping everyone on the parent portal.
    const roles = data.user ? await fetchMyRoles(data.user.id) : [];
    const landing = resolveLanding(roles, { next, activeRole: readActiveRole() });
    if (landing.kind === 'register') {
      // Same origin, different app. A router navigation here would be swallowed by
      // this app's catch-all route and bounced back to the portal.
      window.location.replace(landing.path);
      return;
    }
    setBusy(false);
    navigate(landing.path, { replace: true });
  }

  async function onForgotPassword() {
    setError(null);
    if (!email) {
      setError('Enter your email address above first.');
      return;
    }
    setBusy(true);
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/login`,
    });
    setBusy(false);
    if (error) {
      setError(error.message);
      return;
    }
    setResetSent(true);
  }

  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-8">
      {/* w-full max-w-80: 320px cap on wide screens, but shrinks instead of
          forcing a horizontal scroll on a 320-360px phone. */}
      <div className="w-full max-w-80 space-y-4">
        <Card>
          <form onSubmit={onSubmit} className="space-y-4">
            <div>
              <h1 className="text-lg font-semibold text-slate-800">{SCHOOL.appName}</h1>
              <p className="text-sm text-slate-500">Sign in to your school account</p>
            </div>
            {error && <ErrorNote message={error} />}
            {resetSent && (
              <p className="rounded-none bg-green-50 px-3 py-2 text-sm text-green-700">
                Check {email} for a password-reset link.
              </p>
            )}
            <Field label="Email">
              <input
                className={inputClass}
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setResetSent(false);
                }}
              />
            </Field>
            <Field label="Password">
              <input
                className={inputClass}
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </Field>
            <Button type="submit" disabled={busy}>
              {busy ? 'Please wait…' : 'Sign in'}
            </Button>
            <div className="flex items-center justify-between text-sm">
              <Link className="text-brand-600 hover:underline" to="/signup">
                Create an account
              </Link>
              <button
                type="button"
                onClick={() => void onForgotPassword()}
                disabled={busy}
                className="text-slate-500 underline-offset-2 hover:text-brand-700 hover:underline disabled:opacity-50"
              >
                Forgot password?
              </button>
            </div>
          </form>
        </Card>
        <div className="rounded-none border border-slate-300 bg-white p-4 text-center text-sm text-slate-500 shadow-sm">
          <p className="font-medium text-slate-700">One {SCHOOL.brandName} account, everywhere.</p>
          <p className="mt-1">
            Sign in once and the same account works everywhere: parents land on this portal, and
            staff choose between here and the register on every sign-in. No second login either
            way.
          </p>
          {/*
            The download link sits on the sign-in page rather than only on
            /download, because /download is somewhere nobody lands by accident. A
            parent told "there's an app for the school" opens this page to do
            something else entirely, and the app has to be offered here or the
            message that prompted them goes nowhere.
          */}
          <Link
            className="mt-3 inline-block font-semibold text-brand-600 underline underline-offset-2 hover:text-brand-700"
            to="/download"
          >
            Get the app on your phone
          </Link>
        </div>
      </div>
    </div>
  );
}