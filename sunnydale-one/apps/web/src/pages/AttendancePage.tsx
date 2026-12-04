import { useEffect, useMemo, useState } from 'react';
import { attendanceDayLine, groupPeriodsByDate, periodChipLabel } from '@sunnydaleone/shared';
import type { Attendance, AttendanceRecord, Class, ParentStudent, Student } from '@sunnydaleone/shared';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/lib/supabase';
import { Card, Empty, Field, PageHeader, inputClass } from '@/components/ui';

export function AttendancePage() {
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
          const list = data ?? [];
          setClasses(list);
          if (list[0]) setClassId(list[0].id);
        });
    }
    if (role === 'parent') {
      void (async () => {
        const { data: links } = await supabase
          .from('parent_students')
          .select('student_id')
          .eq('parent_id', profile!.id);
        const ids = (links ?? []).map((l: Pick<ParentStudent, 'student_id'>) => l.student_id);
        if (ids.length === 0) return setMyStudents([]);
        const { data } = await supabase.from('students').select('*').in('id', ids).order('full_name');
        setMyStudents(data ?? []);
      })();
    }
  }, [role]);

  useEffect(() => {
    if (!isStaff || !classId) return;
    void (async () => {
      const [{ data: stu }, { data: rec }] = await Promise.all([
        supabase.from('students').select('*').eq('class_id', classId).order('full_name'),
        supabase.from('attendance').select('*').eq('class_id', classId).eq('attendance_date', date),
      ]);
      setStudents(stu ?? []);
      setRecords(rec ?? []);
    })();
  }, [classId, date]);

  // The whole history, not a page of it. The summary below is a term summary,
  // and a term is a few hundred days at most — well within what the view returns
  // for one learner. Truncating to 30 would make the percentage and the run
  // length describe the last month rather than the term.
  //
  // The per-period rows ride along in the same round trip: the view says what
  // the day was, these say which lessons it rests on. The base table's column
  // is `date`, and the periods embed arrives as `periods`.
  async function loadParentHistory(studentId: string) {
    const [{ data: history }, { data: records }] = await Promise.all([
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
    return {
      history: (history ?? []) as Attendance[],
      // `as unknown` because this client carries no generated DB types, so
      // supabase-js guesses every embed is to-many. period_id → periods is
      // to-one and PostgREST returns an object — verified against the live
      // REST API, shape matches AttendanceRecord.
      records: (records ?? []) as unknown as AttendanceRecord[],
    };
  }

  if (role === 'parent') {
    return <ParentAttendance students={myStudents} loader={loadParentHistory} />;
  }

  return (
    <div>
      <PageHeader title="Attendance" />
      <Card>
        <p className="mb-3 text-xs text-slate-400">
          Read-only view — attendance is recorded in the School Register app.
        </p>
        <div className="mb-4 flex flex-wrap gap-3">
          <Field label="Class">
            <select className={inputClass} value={classId} onChange={(e) => setClassId(e.target.value)}>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Date">
            <input
              className={inputClass}
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </Field>
        </div>
        {students.length === 0 ? (
          <Empty message="No students in this class." />
        ) : (
          // Horizontally scrollable rather than squeezed: on a phone a table
          // that does not fit gets a swipe, not squashed columns.
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-400">
                  <th className="py-2">Learner</th>
                  <th className="py-2">Status</th>
                </tr>
              </thead>
              <tbody>
                {students.map((s) => {
                  const rec = records.find((r) => r.student_id === s.id);
                  return (
                    <tr key={s.id} className="border-b border-slate-100">
                      <td className="py-2 font-medium text-slate-700">{s.full_name}</td>
                      <td className="py-2 whitespace-nowrap">
                        {rec ? (
                          <span
                            className={`rounded-full px-3 py-1 text-xs capitalize ${
                              rec.status === 'present'
                                ? 'bg-green-50 text-green-700'
                                : rec.status === 'absent'
                                  ? 'bg-red-50 text-red-700'
                                  : 'bg-amber-50 text-amber-700'
                            }`}
                          >
                            {rec.status}
                          </span>
                        ) : (
                          <span className="text-xs text-slate-400">not recorded</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

/**
 * A term summary for one learner, computed from their full daily history.
 *
 * The list below answers "what happened on a Tuesday". This answers the question
 * a parent is actually asking when they open the page: is my child in trouble?
 * A percentage and a count of absences is the difference between "they were
 * away twice" and "they are slipping", and the run length is the number that
 * tells those two apart — two absences in a term is very different from four in
 * a row.
 */
interface AttendanceSummary {
  total: number;
  present: number;
  late: number;
  absent: number;
  /** Percentage of days present or late. Null when there is no history. */
  pct: number | null;
  /** Longest run of consecutive absent days. */
  longestRun: number;
  /** The period missed most often across the term, if any. */
  mostMissedPeriod: string | null;
}

function summarizeAttendance(rows: Attendance[]): AttendanceSummary {
  const total = rows.length;
  const present = rows.filter((r) => r.status === 'present').length;
  const late = rows.filter((r) => r.status === 'late').length;
  const absent = rows.filter((r) => r.status === 'absent').length;
  const pct = total > 0 ? Math.round(((present + late) / total) * 100) : null;

  // Longest run of consecutive absent days. Rows arrive newest-first, so walk
  // them oldest-first to count a run in calendar order.
  const byDate = [...rows].sort((a, b) => a.attendance_date.localeCompare(b.attendance_date));
  let longestRun = 0;
  let run = 0;
  for (const r of byDate) {
    if (r.status === 'absent') {
      run += 1;
      longestRun = Math.max(longestRun, run);
    } else {
      run = 0;
    }
  }

  // The period missed most often, counted across every day of the term.
  const counts = new Map<string, number>();
  for (const r of rows) {
    if (!r.missed_periods) continue;
    for (const p of r.missed_periods.split(',').map((s) => s.trim()).filter(Boolean)) {
      counts.set(p, (counts.get(p) ?? 0) + 1);
    }
  }
  let mostMissedPeriod: string | null = null;
  let mostMissedCount = 0;
  for (const [period, count] of counts) {
    if (count > mostMissedCount) {
      mostMissedPeriod = period;
      mostMissedCount = count;
    }
  }

  return { total, present, late, absent, pct, longestRun, mostMissedPeriod };
}

/** Same three tones as the day pill: green present, red missed, amber late. */
function periodChipClasses(status: string): string {
  if (status === 'absent') return 'border-red-200 bg-red-50 text-red-700';
  if (status === 'late') return 'border-amber-200 bg-amber-50 text-amber-700';
  return 'border-green-200 bg-green-50 text-green-700';
}

function ParentAttendance({
  students,
  loader,
}: {
  students: Student[];
  loader: (id: string) => Promise<{ history: Attendance[]; records: AttendanceRecord[] }>;
}) {
  const [studentId, setStudentId] = useState('');
  const [history, setHistory] = useState<Attendance[]>([]);
  const [records, setRecords] = useState<AttendanceRecord[]>([]);

  useEffect(() => {
    if (students[0] && !studentId) setStudentId(students[0].id);
  }, [students]);

  // History and records land together, so a fast switch of child can never
  // show one child's verdict over another child's periods.
  useEffect(() => {
    if (!studentId) return;
    void loader(studentId).then((loaded) => {
      setHistory(loaded.history);
      setRecords(loaded.records);
    });
  }, [studentId]);

  const summary = useMemo(() => summarizeAttendance(history), [history]);
  const byDate = useMemo(() => groupPeriodsByDate(records), [records]);
  // The summary covers the whole term; the list is the recent fortnight, which
  // is what a parent scans day by day.
  const recent = history.slice(0, 14);

  return (
    <div>
      <PageHeader title="Attendance" />
      <Card>
        <div className="mb-4 max-w-xs">
          <Field label="Learner">
            <select className={inputClass} value={studentId} onChange={(e) => setStudentId(e.target.value)}>
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.full_name}
                </option>
              ))}
            </select>
          </Field>
        </div>
        {history.length === 0 ? (
          <Empty message="No attendance recorded yet." />
        ) : (
          <>
            <AttendanceSummaryCard summary={summary} />
            <ul className="mt-4 divide-y divide-slate-100">
              {recent.map((h) => (
                <li key={h.id} className="py-2 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600">
                      {new Date(h.attendance_date).toLocaleDateString(undefined, {
                        weekday: 'short',
                        day: 'numeric',
                        month: 'short',
                      })}
                    </span>
                    <span
                      className={`rounded-full px-3 py-1 text-xs capitalize ${
                        h.status === 'present'
                          ? 'bg-green-50 text-green-700'
                          : h.status === 'absent'
                            ? 'bg-red-50 text-red-700'
                            : 'bg-amber-50 text-amber-700'
                      }`}
                    >
                      {h.status}
                    </span>
                  </div>
                  {/* Said on every day, not only when something is wrong: a
                      bare "present" was a verdict without its evidence, and the
                      line under a partially-missed day is what tells a parent
                      their child came to school and then bunked a lesson. The
                      school texts a parent when a child misses roll call, so the
                      words here read the same as that text. */}
                  <p className="mt-1 text-xs text-slate-500">{attendanceDayLine(h)}</p>
                  {/* One chip per lesson the register actually recorded, in
                      timetable order — green present, red missed, amber late. */}
                  {byDate[h.attendance_date]?.length ? (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {byDate[h.attendance_date].map((p) => (
                        <span
                          key={p.name}
                          className={`rounded-full border px-2 py-0.5 text-xs ${periodChipClasses(p.status)}`}
                        >
                          {periodChipLabel(p)}
                        </span>
                      ))}
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>
    </div>
  );
}

function AttendanceSummaryCard({ summary }: { summary: AttendanceSummary }) {
  return (
    <div className="rounded border border-slate-200 bg-slate-50 p-3">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <SummaryStat label="Attendance" value={summary.pct === null ? '—' : `${summary.pct}%`} />
        <SummaryStat label="Absent" value={String(summary.absent)} />
        <SummaryStat label="Late" value={String(summary.late)} />
        <SummaryStat label="Longest absence run" value={`${summary.longestRun} days`} />
      </div>
      {summary.mostMissedPeriod && (
        <p className="mt-2 text-xs text-slate-500">
          Missed most often: <span className="font-medium text-slate-700">{summary.mostMissedPeriod}</span>
        </p>
      )}
    </div>
  );
}

function SummaryStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded bg-white px-2 py-2 text-center">
      <div className="text-lg font-semibold text-slate-900">{value}</div>
      <div className="text-xs text-slate-500">{label}</div>
    </div>
  );
}
