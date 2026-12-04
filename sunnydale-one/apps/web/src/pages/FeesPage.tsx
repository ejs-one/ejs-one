import { useEffect, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/lib/supabase';
import { Card, Empty, ErrorNote, PageHeader } from '@/components/ui';
import { PayByEft } from '@/components/PayByEft';

/**
 * What each of a parent's children owes, from the school fee ledger.
 *
 * The balances live on `learner_balances`, which parents cannot read directly.
 * `parent_fee_balances()` is a security-definer function that returns only the
 * caller's own children, so the portal asks the database rather than pulling
 * every balance and filtering in the browser.
 */

interface FeeBalance {
  student_id: string;
  full_name: string;
  class_name: string | null;
  total_owing: number;
  total_paid: number;
  balance: number;
  as_of_date: string;
}

const money = (n: number) =>
  n.toLocaleString('en-ZA', { style: 'currency', currency: 'ZAR', minimumFractionDigits: 2 });

export function FeesPage() {
  const { profile } = useAuth();
  const [rows, setRows] = useState<FeeBalance[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!profile) return;
    setLoading(true);
    supabase
      .rpc('parent_fee_balances')
      .then(({ data, error: err }) => {
        if (err) setError(err.message);
        else setRows((data as FeeBalance[]) ?? []);
        setLoading(false);
      });
  }, [profile]);

  const totalBalance = rows.reduce((a, r) => a + r.balance, 0);
  const totalOwing = rows.reduce((a, r) => a + r.total_owing, 0);
  const totalPaid = rows.reduce((a, r) => a + r.total_paid, 0);

  return (
    <div className="space-y-4">
      <PageHeader title="School fees" />

      {error && <ErrorNote message={error} />}

      <PayByEft>
      {loading ? (
        <p className="text-sm text-slate-500">Loading…</p>
      ) : rows.length === 0 ? (
        <Empty message="No fee balances for your children yet. The school office updates these from the fee ledger." />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Card>
              <p className="text-xs text-slate-500">Total owing</p>
              <p className="text-lg font-semibold text-slate-900">{money(totalOwing)}</p>
            </Card>
            <Card>
              <p className="text-xs text-slate-500">Total paid</p>
              <p className="text-lg font-semibold text-slate-900">{money(totalPaid)}</p>
            </Card>
            <Card>
              <p className="text-xs text-slate-500">Balance</p>
              <p className={`text-lg font-semibold ${totalBalance > 0 ? 'text-red-700' : 'text-green-700'}`}>
                {money(totalBalance)}
              </p>
            </Card>
          </div>

          <div className="space-y-3">
            {rows.map((r) => (
              <Card key={r.student_id}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-medium text-slate-900">{r.full_name}</p>
                    <p className="text-sm text-slate-500">
                      {r.class_name ? `Class ${r.class_name}` : 'No class'}
                      {' · '}Updated {new Date(r.as_of_date).toLocaleDateString()}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-slate-500">Balance</p>
                    <p className={`text-lg font-semibold ${r.balance > 0 ? 'text-red-700' : 'text-green-700'}`}>
                      {money(r.balance)}
                    </p>
                  </div>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-3 border-t border-slate-200 pt-3 text-sm">
                  <div>
                    <p className="text-xs text-slate-500">Owing</p>
                    <p className="font-medium text-slate-900">{money(r.total_owing)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Paid</p>
                    <p className="font-medium text-slate-900">{money(r.total_paid)}</p>
                  </div>
                </div>
              </Card>
            ))}
          </div>

          <p className="text-xs text-slate-400">
            Balances come from the school fee ledger. If you believe a balance is wrong, message the office.
          </p>
        </>
      )}
      </PayByEft>
    </div>
  );
}
