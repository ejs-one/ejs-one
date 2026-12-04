import type { Attendance, Class, Student } from '@sunnydaleone/shared';

/**
 * SAST is UTC+2; the register's dates are local, not UTC.
 *
 * The same helper the web app uses, so "today" means the same day on both
 * sides even when the phone's own timezone disagrees.
 */
export function todaySAST(): string {
  return new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** A term roll-up for one learner, computed from their full daily history. */
export interface AttendanceSummary {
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

/**
 * Summarise a learner's full daily history.
 *
 * Ported from the web app verbatim: percentage, counts, the longest run of
 * consecutive absences (the number that separates "away twice" from "slipping"),
 * and the period missed most often. Both apps read the same rows the same way,
 * so the two screens cannot disagree.
 */
export function summarizeAttendance(rows: Attendance[]): AttendanceSummary {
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

/** A parent's per-child attendance summary, shown as a card on the home page. */
export interface ChildSummary {
  child: Student;
  className: string;
  total: number;
  present: number;
  late: number;
  absent: number;
  /** Percentage of days present or late. Null when there is no history yet. */
  pct: number | null;
  /** The most recent day on file. Null when the child has no attendance yet. */
  latest: Attendance | null;
  /** The most recent day absent, if any. */
  lastAbsent: Attendance | null;
}

export function summarizeChildren(
  children: Student[],
  classes: Class[],
  attendance: Attendance[],
): ChildSummary[] {
  const classNames = new Map(classes.map((c) => [c.id, c.name]));
  return children.map((child) => {
    // Newest first, so the first row is the latest day and the first absent
    // row is the most recent absence.
    const rows = attendance.filter((a) => a.student_id === child.id);
    const present = rows.filter((r) => r.status === 'present').length;
    const late = rows.filter((r) => r.status === 'late').length;
    const absent = rows.filter((r) => r.status === 'absent').length;
    const total = rows.length;
    return {
      child,
      className: child.class_id ? classNames.get(child.class_id) ?? '—' : '—',
      total,
      present,
      late,
      absent,
      pct: total > 0 ? Math.round(((present + late) / total) * 100) : null,
      latest: rows[0] ?? null,
      lastAbsent: rows.find((r) => r.status === 'absent') ?? null,
    };
  });
}

/** "30 Sep" style short date, matching the web app's day labels. */
export function formatShortDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}
