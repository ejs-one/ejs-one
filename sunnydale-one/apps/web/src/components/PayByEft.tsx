import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { Card, ErrorNote } from '@/components/ui';

/**
 * How to pay by EFT.
 *
 * Most South African families pay school fees by bank transfer rather than card,
 * and an EFT costs the school nothing while a card payment gives up roughly 3%
 * of every fee. So this is the whole payment journey for now: the details, and
 * the reference that makes the money identifiable when it arrives.
 *
 * Each child is listed separately with their own fee account number. That is
 * the reference the parent quotes, and it is what lets the office match an
 * incoming transfer to a learner instead of guessing.
 */

interface Reference {
  student_id: string;
  name: string;
  account_no: string;
  balance: number | null;
  grade: string | null;
}

interface Instructions {
  published: boolean | null;
  bank_name: string | null;
  account_name: string | null;
  account_number: string | null;
  branch_code: string | null;
  account_type: string | null;
  swift: string | null;
  instructions: string | null;
  references: Reference[];
}

const rand = (n: number) =>
  n.toLocaleString('en-ZA', { style: 'currency', currency: 'ZAR', minimumFractionDigits: 2 });

function Detail({ label, value }: { label: string; value: string | null }) {
  if (!value) return null;
  return (
    <div className="flex justify-between gap-4 border-b border-slate-100 py-1.5 last:border-0">
      <span className="text-sm text-slate-500">{label}</span>
      <span className="text-sm font-medium text-slate-900">{value}</span>
    </div>
  );
}

export function PayByEft({ children }: { children: React.ReactNode }) {
  const [data, setData] = useState<Instructions | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    supabase
      .rpc('parent_fee_instructions')
      .then(({ data: res, error: err }) => {
        if (err) setError(err.message);
        else setData(res as Instructions);
      });
  }, []);

  if (error) return <ErrorNote message={error} />;
  if (!data || !data.published) return <>{children}</>;

  return (
    <div className="space-y-4">
      {children}

      <Card>
        <p className="text-sm font-semibold text-slate-900">Paying by EFT</p>
        <p className="mt-1 text-sm text-slate-500">
          Transfer the amount to the account below, then send proof of payment to the office. There
          is no charge for paying this way.
        </p>

        <div className="mt-3">
          <Detail label="Bank" value={data.bank_name} />
          <Detail label="Account name" value={data.account_name} />
          <Detail label="Account number" value={data.account_number} />
          <Detail label="Branch code" value={data.branch_code} />
          <Detail label="Account type" value={data.account_type ? data.account_type[0].toUpperCase() + data.account_type.slice(1) : null} />
          <Detail label="SWIFT (abroad only)" value={data.swift} />
        </div>

        {data.instructions && (
          <p className="mt-3 whitespace-pre-line border-t border-slate-100 pt-3 text-sm text-slate-600">
            {data.instructions}
          </p>
        )}
      </Card>

      {data.references.length > 0 && (
        <Card>
          <p className="text-sm font-semibold text-slate-900">Use your child&apos;s account number as the reference</p>
          <p className="mt-1 text-sm text-slate-500">
            This is how we know which learner the money is for. Quote one reference per payment.
          </p>
          <ul className="mt-3 space-y-2">
            {data.references.map((r) => (
              <li key={r.student_id} className="flex items-center justify-between gap-4 border border-slate-200 px-3 py-2">
                <div>
                  <p className="text-sm font-medium text-slate-900">{r.name}</p>
                  {r.grade && <p className="text-xs text-slate-500">Class {r.grade}</p>}
                </div>
                <div className="text-right">
                  <p className="font-mono text-sm font-semibold text-slate-900">{r.account_no}</p>
                  {r.balance != null && (
                    <p className="text-xs text-slate-500">{rand(r.balance)} outstanding</p>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}