import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { SCHOOL } from '@sunnydaleone/shared';
import { Button, Card, ErrorNote, Field, inputClass } from '@/components/ui';

/**
 * Shown automatically after the user clicks a password-recovery link.
 * The Supabase client trades the recovery code for a temporary session and
 * fires `PASSWORD_RECOVERY`; App renders this page until the password is set.
 */
export function ResetPasswordPage() {
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    setError(null);
    const { error: updateError } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (updateError) {
      setError(updateError.message);
      return;
    }
    setDone(true);
    await supabase.auth.signOut();
    navigate('/login');
  }

  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-8">
      <Card>
        {/* w-full max-w-80: the card fits a narrow phone instead of overflowing it. */}
        <form onSubmit={onSubmit} className="w-full max-w-80 space-y-4">
          <div>
            <h1 className="text-lg font-semibold text-slate-800">Choose a new password</h1>
            <p className="text-sm text-slate-500">For your {SCHOOL.brandName} account.</p>
          </div>
          {error && <ErrorNote message={error} />}
          {done && (
            <p className="rounded-none bg-green-50 px-3 py-2 text-sm text-green-700">
              Password updated — sign in again.
            </p>
          )}
          <Field label="New password">
            <input
              className={inputClass}
              type="password"
              required
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </Field>
          <Field label="Confirm new password">
            <input
              className={inputClass}
              type="password"
              required
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
            />
          </Field>
          <Button type="submit" disabled={busy}>
            {busy ? 'Saving…' : 'Update password'}
          </Button>
        </form>
      </Card>
    </div>
  );
}