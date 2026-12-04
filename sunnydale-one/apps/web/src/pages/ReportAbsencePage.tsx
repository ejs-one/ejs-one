import { useCallback, useEffect, useState } from 'react';
import type { AbsenceReport, Student } from '@sunnydaleone/shared';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/lib/supabase';
import { Button, Card, Empty, ErrorNote, Field, PageHeader, inputClass } from '@/components/ui';

/**
 * A parent explaining an absence.
 *
 * The register records a child as absent and texts the family. Until now the
 * family had no way to answer — the reason for an absence was usually never
 * recorded at all. This is that answer: the parent says what happened, for a
 * specific day, and the office sees it.
 *
 * What this is not: a change to attendance. A report is information for a human
 * to act on, not a request that mutates the register. Whether an absence gets
 * excused is a separate decision, made by the office, that this screen does not
 * make. The copy says so rather than implying the absence is already explained
 * away.
 */

/** SAST is UTC+2; the register's dates are local, not UTC. */
function todaySAST(): string {
  return new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/**
 * Ask for the confirmation text to the number on file.
 *
 * Fire-and-forget by design. The report is already recorded by the time this
 * runs, so a function that is not deployed yet — or an SMS API that is having
 * a bad morning — must never turn a successful report into a visible failure.
 * The phone number is deliberately not sent: the edge function looks up the
 * learner's number in the register, so nothing here can text a number the
 * caller made up. Returns true only when the function confirms an actual send,
 * which is the only claim the banner is allowed to make.
 */
async function sendConfirmation(reportId: string | null): Promise<boolean> {
  if (!reportId) return false;
  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const jwt = sessionData.session?.access_token;
    if (!jwt) return false;
    const res = await fetch(
      `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/absence-report-confirm`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${jwt}`,
          apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
        },
        body: JSON.stringify({ report_id: reportId }),
      },
    );
    if (!res.ok) return false;
    const body: unknown = await res.json().catch(() => null);
    return (body as { sent?: boolean } | null)?.sent === true;
  } catch {
    return false;
  }
}

export function ReportAbsencePage() {
  const { profile, role } = useAuth();

  const [children, setChildren] = useState<Student[]>([]);
  const [reports, setReports] = useState<AbsenceReport[]>([]);
  const [loading, setLoading] = useState(true);

  const [studentId, setStudentId] = useState('');
  const [reportDate, setReportDate] = useState(todaySAST());
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [justSent, setJustSent] = useState(false);
  // True only when the confirmation text is confirmed sent. False while that
  // edge function is not deployed and false whenever it fails: the report is
  // already recorded either way, so the banner must never claim a text went
  // out when it did not.
  const [texted, setTexted] = useState(false);

  const load = useCallback(async () => {
    if (!profile) return;
    const [linksRes, repRes] = await Promise.all([
      supabase.from('parent_students').select('student_id').eq('parent_id', profile.id),
      supabase
        .from('absence_reports')
        .select('*')
        .eq('parent_id', profile.id)
        .order('created_at', { ascending: false }),
    ]);

    const ids = (linksRes.data ?? []).map((l: { student_id: string }) => l.student_id);
    if (ids.length > 0) {
      const { data } = await supabase.from('students').select('*').in('id', ids).order('full_name');
      setChildren(data ?? []);
    } else {
      setChildren([]);
    }
    setReports((repRes.data ?? []) as AbsenceReport[]);
    setLoading(false);
  }, [profile]);

  useEffect(() => {
    void load();
  }, [load]);

  // Default to the first child once they are known.
  useEffect(() => {
    if (children[0] && !studentId) setStudentId(children[0].id);
  }, [children, studentId]);

  async function submit() {
    setError(null);
    setJustSent(false);
    if (!studentId) {
      setError('Choose a learner first.');
      return;
    }
    if (!reportDate) {
      setError('Choose the day this is about.');
      return;
    }
    if (!reason.trim()) {
      setError('Please say what happened. The office reads this, so a sentence helps.');
      return;
    }

    setSubmitting(true);
    // The database verifies the link and the account-approval gate, so a refusal
    // comes back as an error message rather than a silent no-op. It also notifies
    // the reporter in-app and marks the day so the daily batch skips this family.
    const { data: created, error: err } = await supabase.rpc('report_absence', {
      p_student_id: studentId,
      p_report_date: reportDate,
      p_reason: reason.trim(),
    });
    setSubmitting(false);

    if (err) {
      setError(err.message);
      return;
    }
    setReason('');
    setJustSent(true);
    const createdId = (created as { id?: string } | null)?.id ?? null;
    setTexted(await sendConfirmation(createdId));
    void load();
  }

  async function withdraw(id: string) {
    setError(null);
    const { error: err } = await supabase.from('absence_reports').delete().eq('id', id);
    if (err) setError(err.message);
    else void load();
  }

  if (role !== 'parent') {
    return <Empty message="This page is for parent accounts." />;
  }

  const pending = reports.filter((r) => r.status === 'pending');

  return (
    <div>
      <PageHeader title="Report an absence" />
      <div className="space-y-4">
        {error && <ErrorNote message={error} />}
        {justSent && (
          <p className="rounded border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800">
            Sent. The school office will see this. It does not change the attendance record — it
            tells them why your child was away. When your child comes back to school they must
            bring a signed note from you.
            {texted && ' A confirmation has also been texted to the number on file.'}
          </p>
        )}

        <Card>
          <h2 className="mb-3 text-sm font-semibold text-slate-700">What happened</h2>
          {loading ? (
            <p className="text-sm text-slate-400">Loading…</p>
          ) : children.length === 0 ? (
            <Empty message="No learners are linked to your account yet, so there is nothing to report about." />
          ) : (
            <div className="space-y-3">
              <Field label="Learner">
                <select
                  className={inputClass}
                  value={studentId}
                  onChange={(e) => setStudentId(e.target.value)}
                >
                  {children.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.full_name}
                    </option>
                  ))}
                </select>
              </Field>

              <Field label="Which day is this about?">
                <input
                  className={inputClass}
                  type="date"
                  value={reportDate}
                  onChange={(e) => setReportDate(e.target.value)}
                />
              </Field>

              <Field label="What happened?">
                <textarea
                  className={inputClass}
                  rows={3}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="e.g. Sick, doctor's note to follow. Collected early for a family funeral."
                />
              </Field>

              <Button onClick={() => void submit()} disabled={submitting}>
                {submitting ? 'Sending…' : 'Send to the office'}
              </Button>
            </div>
          )}
        </Card>

        {reports.length > 0 && (
          <Card>
            <h2 className="mb-2 text-sm font-semibold text-slate-700">Your reports</h2>
            <ul className="divide-y divide-slate-100">
              {reports.map((r) => {
                const child = children.find((c) => c.id === r.student_id);
                return (
                  // flex-wrap: on a 320px screen the chip and Withdraw drop to
                  // their own line rather than crushing the report text.
                  <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                    <div>
                      <span className="font-medium text-slate-700">{child?.full_name ?? 'A learner'}</span>
                      <span className="ml-2 text-xs text-slate-400">
                        {new Date(r.report_date).toLocaleDateString(undefined, {
                          day: 'numeric',
                          month: 'short',
                        })}
                      </span>
                      <span className="mt-0.5 block text-xs text-slate-500">{r.reason}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      {r.status === 'pending' ? (
                        <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs text-amber-700">
                          waiting
                        </span>
                      ) : (
                        <span className="rounded-full bg-green-50 px-2 py-0.5 text-xs text-green-700">
                          noted
                        </span>
                      )}
                      {r.status === 'pending' && (
                        <Button variant="secondary" onClick={() => void withdraw(r.id)}>
                          Withdraw
                        </Button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </Card>
        )}

        {pending.length > 0 && (
          <p className="text-xs text-slate-400">
            {pending.length} report{pending.length === 1 ? '' : 's'} still waiting for the office.
          </p>
        )}
      </div>
    </div>
  );
}
