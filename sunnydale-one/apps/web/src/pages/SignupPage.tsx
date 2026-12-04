import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { Button, Card, ErrorNote, Field, inputClass } from '@/components/ui';

export function SignupPage() {
  const navigate = useNavigate();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    // No role is sent, because none is honoured: handle_new_user assigns every
    // public sign-up a parent account, and teacher/prefect are granted by the
    // school's own tooling afterwards. Sending one here would only make the form
    // appear to offer a choice it does not have.
    // Name the portal as the confirmation destination: with no explicit
    // redirect, Supabase falls back to the project Site URL — which parents
    // must never be dropped into (the staff/admissions apps).
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { full_name: fullName }, emailRedirectTo: window.location.origin },
    });
    setBusy(false);
    if (error) {
      setError(error.message);
      return;
    }
    navigate('/');
  }

  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-8">
      <Card>
        {/* w-full max-w-80: the card fits a narrow phone instead of overflowing it. */}
        <form onSubmit={onSubmit} className="w-full max-w-80 space-y-4">
          <div>
            <h1 className="text-lg font-semibold text-slate-800">Create your account</h1>
            <p className="text-sm text-slate-500">
              Anyone who signs up here gets a parent account, ready to use straight away. Teacher
              and prefect accounts are set up by the school.
            </p>
          </div>
          {error && <ErrorNote message={error} />}
          <Field label="Full name">
            <input
              className={inputClass}
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />
          </Field>
          <Field label="Email">
            <input
              className={inputClass}
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </Field>
          <Field label="Password">
            <input
              className={inputClass}
              type="password"
              required
              autoComplete="new-password"
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </Field>
          <Button type="submit" disabled={busy}>
            {busy ? 'Creating…' : 'Sign up'}
          </Button>
          <p className="text-sm text-slate-500">
            Already registered?{' '}
            <Link className="text-brand-600 hover:underline" to="/login">
              Sign in
            </Link>
          </p>
          {/*
            Someone creating an account for the first time has just been told the
            school has an app. Offering it before they finish signing up is the
            difference between them having the app by the time they hit the portal
            and having to be told about it again later.
          */}
          <p className="text-sm text-slate-500">
            <Link className="text-brand-600 hover:underline" to="/download">
              Get the app on your phone
            </Link>
          </p>
        </form>
      </Card>
    </div>
  );
}
