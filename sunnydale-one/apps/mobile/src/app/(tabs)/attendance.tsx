import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { attendanceDayLine, groupPeriodsByDate, periodChipLabel } from '@sunnydaleone/shared';
import type { Attendance, AttendanceRecord, Class, Student } from '@sunnydaleone/shared';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/lib/supabase';
import { summarizeAttendance, type AttendanceSummary } from '@/lib/attendance';
import { statusTone, type AttendanceStatus } from '@/lib/tones';
import { Card, Empty, Field, Input, Meta, Pill, Screen, SectionTitle, SelectChips } from '@/components/ui';

export default function AttendanceScreen() {
  const { role, profile } = useAuth();
  const [classes, setClasses] = useState<Class[]>([]);
  const [classId, setClassId] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [students, setStudents] = useState<Student[]>([]);
  const [records, setRecords] = useState<Attendance[]>([]);
  const [myStudents, setMyStudents] = useState<Student[]>([]);

  // Attendance is recorded in the School Register app; this is a read-only view.
  const isStaff = role !== 'parent';

  useEffect(() => {
    if (isStaff) {
      supabase
        .from('classes')
        .select('*')
        .order('name')
        .then(({ data }) => {
          const list = (data as Class[]) ?? [];
          setClasses(list);
          if (list[0]) setClassId(list[0].id);
        });
    }
    if (role === 'parent' && profile) {
      void (async () => {
        const { data: links } = await supabase
          .from('parent_students')
          .select('student_id')
          .eq('parent_id', profile.id);
        const ids = (links ?? []).map((l) => l.student_id as string);
        if (ids.length === 0) return setMyStudents([]);
        const { data } = await supabase.from('students').select('*').in('id', ids).order('full_name');
        setMyStudents((data as Student[]) ?? []);
      })();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role, profile?.id]);

  useEffect(() => {
    if (!isStaff || !classId) return;
    void (async () => {
      const [{ data: stu }, { data: rec }] = await Promise.all([
        supabase.from('students').select('*').eq('class_id', classId).order('full_name'),
        supabase.from('attendance').select('*').eq('class_id', classId).eq('attendance_date', date),
      ]);
      setStudents((stu as Student[]) ?? []);
      setRecords((rec as Attendance[]) ?? []);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [classId, date]);

  if (role === 'parent') {
    return <ParentAttendance students={myStudents} />;
  }

  return (
    <Screen>
      <Card>
        <SectionTitle>Attendance</SectionTitle>
        <Text style={styles.readonlyNote}>
          Read-only view — attendance is recorded in the School Register app.
        </Text>
        <SelectChips
          label="Class"
          value={classId}
          onChange={setClassId}
          options={classes.map((c) => ({ value: c.id, label: c.name }))}
        />
        <Field label="Date">
          <Input value={date} onChangeText={setDate} placeholder="YYYY-MM-DD" />
        </Field>
        {students.length === 0 ? (
          <Empty message="No students in this class." />
        ) : (
          students.map((s) => {
            const rec = records.find((r) => r.student_id === s.id);
            return (
              <View key={s.id} style={styles.studentRow}>
                <Text style={styles.studentName}>{s.full_name}</Text>
                <View style={styles.statusRow}>
                  {rec ? (
                    <Pill tone={statusTone(rec.status)} label={rec.status} />
                  ) : (
                    <Text style={styles.notRecorded}>not recorded</Text>
                  )}
                </View>
              </View>
            );
          })
        )}
      </Card>
    </Screen>
  );
}

function ParentAttendance({ students }: { students: Student[] }) {
  const [pickedId, setPickedId] = useState('');
  const [history, setHistory] = useState<Attendance[]>([]);
  const [records, setRecords] = useState<AttendanceRecord[]>([]);

  // Auto-select the first child by deriving it rather than setting state in
  // an effect: a parent with one child lands on their numbers, not on a
  // picker, and a manual pick simply overrides the derivation.
  const studentId = pickedId || students[0]?.id || '';

  // The whole history, not a page of it. The summary below is a term summary,
  // and a term is a few hundred days at most — well within what the view returns
  // for one learner. Truncating to 30 would make the percentage and the run
  // length describe the last month rather than the term.
  //
  // The per-period rows ride along in the same round trip: the view says what
  // the day was, these say which lessons it rests on. History and records land
  // together, so a fast switch of child can never show one child's verdict
  // over another child's periods.
  useEffect(() => {
    if (!studentId) return;
    void (async () => {
      const [{ data }, { data: rec }] = await Promise.all([
        supabase
          .from('attendance')
          .select('*')
          .eq('student_id', studentId)
          .order('attendance_date', { ascending: false }),
        supabase
          .from('attendance_records')
          .select('date, status, period_id, periods(name, sort_order, is_roll_call)')
          .eq('student_id', studentId),
      ]);
      setHistory((data as Attendance[]) ?? []);
      // `as unknown` because this client carries no generated DB types, so
      // supabase-js guesses every embed is to-many. period_id → periods is
      // to-one and PostgREST returns an object — verified against the live
      // REST API, shape matches AttendanceRecord.
      setRecords((rec ?? []) as unknown as AttendanceRecord[]);
    })();
  }, [studentId]);

  const summary = useMemo(() => summarizeAttendance(history), [history]);
  const byDate = useMemo(() => groupPeriodsByDate(records), [records]);
  // The summary covers the whole term; the list is the recent fortnight, which
  // is what a parent scans day by day.
  const recent = history.slice(0, 14);

  return (
    <Screen>
      <Card>
        <SectionTitle>Attendance history</SectionTitle>
        <SelectChips
          label="Learner"
          value={studentId}
          onChange={setPickedId}
          options={students.map((s) => ({ value: s.id, label: s.full_name }))}
        />
        {students.length === 0 ? (
          <Empty message="No learners linked to this account yet." />
        ) : !studentId ? (
          <Empty message="Select a learner to see attendance." />
        ) : history.length === 0 ? (
          <Empty message="No attendance recorded yet." />
        ) : (
          <>
            <TermSummary summary={summary} />
            {recent.map((h) => (
              <View key={h.id} style={styles.historyBlock}>
                <View style={styles.historyRow}>
                  <Text style={styles.historyDate}>
                    {new Date(h.attendance_date).toLocaleDateString(undefined, {
                      weekday: 'short',
                      day: 'numeric',
                      month: 'short',
                    })}
                  </Text>
                  <Pill tone={statusTone(h.status)} label={h.status} />
                </View>
                {/* Said on every day, not only when something is wrong: a bare
                    pill was a verdict without its evidence, and the line under a
                    partially-missed day is what tells a parent their child came
                    to school and then bunked a lesson. The school texts a parent
                    when a child misses roll call, so the words here read the
                    same as that text. */}
                <Meta>{attendanceDayLine(h)}</Meta>
                {/* One chip per lesson the register actually recorded, in
                    timetable order — green present, red missed, amber late. */}
                {byDate[h.attendance_date]?.length ? (
                  <View style={styles.chipRow}>
                    {byDate[h.attendance_date].map((p) => {
                      const tone = statusTone(p.status as AttendanceStatus);
                      return (
                        <View key={p.name} style={[styles.chip, { backgroundColor: tone.bg }]}>
                          <Text style={[styles.chipText, { color: tone.fg }]}>
                            {periodChipLabel(p)}
                          </Text>
                        </View>
                      );
                    })}
                  </View>
                ) : null}
              </View>
            ))}
          </>
        )}
      </Card>
    </Screen>
  );
}

/**
 * The term roll-up for the selected learner: percentage, counts, the longest
 * run of consecutive absences, and the period missed most often.
 */
function TermSummary({ summary }: { summary: AttendanceSummary }) {
  return (
    <View style={styles.summaryCard}>
      <View style={styles.summaryRow}>
        <SummaryStat label="Attendance" value={summary.pct === null ? '—' : `${summary.pct}%`} />
        <SummaryStat label="Absent" value={String(summary.absent)} />
        <SummaryStat label="Late" value={String(summary.late)} />
        <SummaryStat label="Longest run" value={`${summary.longestRun} days`} />
      </View>
      {summary.mostMissedPeriod ? (
        <Meta>
          Missed most often: {summary.mostMissedPeriod}
        </Meta>
      ) : null}
    </View>
  );
}

function SummaryStat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.summaryStat}>
      <Text style={styles.summaryValue}>{value}</Text>
      <Text style={styles.summaryLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  readonlyNote: { fontSize: 12, color: '#94a3b8', marginBottom: 4 },
  notRecorded: { fontSize: 12, color: '#94a3b8' },
  studentRow: {
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
    paddingTop: 8,
    gap: 6,
  },
  studentName: { fontSize: 14, fontWeight: '600', color: '#0f172a' },
  statusRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  summaryCard: {
    backgroundColor: '#f1f5f9',
    borderWidth: 1,
    borderColor: '#c8d3df',
    padding: 10,
    gap: 6,
  },
  summaryRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  summaryStat: {
    flexGrow: 1,
    flexBasis: '45%',
    backgroundColor: '#ffffff',
    paddingVertical: 8,
    paddingHorizontal: 4,
    alignItems: 'center',
    gap: 2,
  },
  summaryValue: { fontSize: 17, fontWeight: '700', color: '#0f172a' },
  summaryLabel: { fontSize: 11, color: '#64748b' },
  historyBlock: {
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
    paddingTop: 8,
    paddingBottom: 2,
    gap: 3,
  },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  historyDate: { fontSize: 14, color: '#334155' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 2 },
  chip: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  chipText: { fontSize: 11, fontWeight: '600' },
});
