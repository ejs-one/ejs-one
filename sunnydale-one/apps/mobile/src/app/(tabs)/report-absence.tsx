import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { AbsenceReport, Student } from '@sunnydaleone/shared';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/lib/supabase';
import { formatShortDate, todaySAST } from '@/lib/attendance';
import {
  Btn,
  Card,
  Empty,
  ErrorNote,
  Field,
  Input,
  Meta,
  Note,
  Pill,
  Screen,
  SectionTitle,
  SelectChips,
  TextArea,
} from '@/components/ui';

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

/**
 * Ask for the confirmation text to the number on file.
 *
 * Fire-and-forget by design. The report is already recorded by the time this
 * runs, so an SMS API having a bad morning must never turn a successful report
 * into a visible failure. The phone number is deliberately not sent: the edge
 * function looks up the learner's number in the register, so nothing here can
 * text a number the caller made up. Returns true only when the function
 * confirms an actual send, which is the only claim the banner may make.
 */
async function sendConfirmation(reportId: string | null): Promise<boolean> {
  if (!reportId) return false;
  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const jwt = sessionData.session?.access_token;
    if (!jwt) return false;
    const res = await fetch(
      `${process.env.EXPO_PUBLIC_SUPABASE_URL}/functions/v1/absence-report-confirm`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${jwt}`,
          apikey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '',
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

const WAITING_TONE = { bg: '#fef3e2', fg: '#f59f0a' };
const NOTED_TONE = { bg: '#e6f7ee', fg: '#16a249' };

export default function ReportAbsenceScreen() {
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
  // True only when the confirmation text is confirmed sent. The banner must
  // never claim a text went out when it did not.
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
      setChildren((data as Student[]) ?? []);
    } else {
      setChildren([]);
    }
    setReports((repRes.data ?? []) as AbsenceReport[]);
    setLoading(false);
  }, [profile]);

  useEffect(() => {
    void (async () => {
      await load();
    })();
  }, [load]);

  // The first child, unless one was picked: derived rather than set in an
  // effect, so a parent with one child lands ready to send.
  const effectiveId = studentId || children[0]?.id || '';

  async function submit() {
    setError(null);
    setJustSent(false);
    if (!effectiveId) {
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
      p_student_id: effectiveId,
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
    return (
      <Screen>
        <Card>
          <Empty message="This screen is for parent accounts." />
        </Card>
      </Screen>
    );
  }

  const pending = reports.filter((r) => r.status === 'pending');

  return (
    <Screen>
      <SectionTitle>Report an absence</SectionTitle>

      {error ? <ErrorNote message={error} /> : null}
      {justSent ? (
        <Note
          tone="good"
          message={
            'Sent. The school office will see this. It does not change the attendance record — it ' +
            'tells them why your child was away. When your child comes back to school they must ' +
            'bring a signed note from you.' +
            (texted ? ' A confirmation has also been texted to the number on file.' : '')
          }
        />
      ) : null}

      <Card>
        <SectionTitle>What happened</SectionTitle>
        {loading ? (
          <Meta>Loading…</Meta>
        ) : children.length === 0 ? (
          <Empty message="No learners are linked to your account yet, so there is nothing to report about." />
        ) : (
          <>
            <SelectChips
              label="Learner"
              value={effectiveId}
              onChange={setStudentId}
              options={children.map((c) => ({ value: c.id, label: c.full_name }))}
            />
            <Field label="Which day is this about?">
              <Input
                value={reportDate}
                onChangeText={setReportDate}
                placeholder="YYYY-MM-DD"
                autoCapitalize="none"
                autoCorrect={false}
              />
            </Field>
            <Field label="What happened?">
              <TextArea
                value={reason}
                onChangeText={setReason}
                placeholder="e.g. Sick, doctor's note to follow. Collected early for a family funeral."
              />
            </Field>
            <Btn
              label={submitting ? 'Sending…' : 'Send to the office'}
              onPress={() => void submit()}
              disabled={submitting}
            />
          </>
        )}
      </Card>

      {reports.length > 0 && (
        <Card>
          <SectionTitle>Your reports</SectionTitle>
          {reports.map((r) => {
            const child = children.find((c) => c.id === r.student_id);
            return (
              <View key={r.id} style={styles.reportRow}>
                <View style={styles.reportMain}>
                  <Text style={styles.reportWho}>
                    {child?.full_name ?? 'A learner'}{' '}
                    <Meta>{formatShortDate(r.report_date)}</Meta>
                  </Text>
                  <Meta>{r.reason}</Meta>
                </View>
                <View style={styles.reportSide}>
                  <Pill
                    tone={r.status === 'pending' ? WAITING_TONE : NOTED_TONE}
                    label={r.status === 'pending' ? 'waiting' : 'noted'}
                  />
                  {r.status === 'pending' && (
                    <Btn label="Withdraw" variant="secondary" onPress={() => void withdraw(r.id)} />
                  )}
                </View>
              </View>
            );
          })}
        </Card>
      )}

      {pending.length > 0 ? (
        <Meta>
          {pending.length} report{pending.length === 1 ? '' : 's'} still waiting for the office.
        </Meta>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  reportRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
    paddingVertical: 8,
  },
  reportMain: { flex: 1, gap: 2, minWidth: 160 },
  reportWho: { fontSize: 14, fontWeight: '600', color: '#0f172a' },
  reportSide: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
