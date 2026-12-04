import type { Attendance, AttendanceRecord } from './types';

/**
 * The per-period helpers both apps share.
 *
 * The daily `attendance` view counts what a child missed; these helpers turn
 * the register's per-period rows into what a parent actually reads — the name
 * of every lesson attended, and the name of every lesson that was not. Web and
 * native import the same functions, so the two screens cannot disagree about
 * what a day says.
 */

/** One recorded lesson for one day, ready to render as a chip. */
export interface DayPeriod {
  name: string;
  /** 'present', 'absent' or 'late', exactly as the register wrote it. */
  status: string;
  /** Timetable order, so chips read left to right as the school day ran. */
  sortOrder: number;
}

/**
 * Group a learner's per-period records by day, periods in timetable order.
 *
 * Chips under a day come from these rows rather than from re-deriving the
 * verdict: the view is authoritative for the day, the records are what the
 * day rests on. Rows whose period was deleted afterwards are dropped — a chip
 * with no name would say nothing.
 */
export function groupPeriodsByDate(records: AttendanceRecord[]): Record<string, DayPeriod[]> {
  const byDate: Record<string, DayPeriod[]> = {};
  for (const r of records) {
    if (!r.periods) continue;
    if (!byDate[r.date]) byDate[r.date] = [];
    byDate[r.date].push({
      name: r.periods.name,
      status: r.status,
      sortOrder: r.periods.sort_order,
    });
  }
  for (const day of Object.values(byDate)) {
    day.sort((a, b) => a.sortOrder - b.sortOrder);
  }
  return byDate;
}

/**
 * The sentence shown under every day of a parent's attendance history.
 *
 * It used to appear only when something was wrong, so an ordinary day was a
 * bare pill: it asserted "present" without saying what that rested on, and a
 * day where the child was at roll call but skipped a lesson was the one case
 * a parent most needs spelled out. Now every day gets the sentence — "present"
 * stated outright, or the names of the lessons not attended, with the count
 * behind them.
 *
 * The wording matches the school's own reasoning in
 * migration 20260928170000: roll-call absence decides the day, and the lesson
 * detail explains it rather than contradicting the absence SMS.
 */
export function attendanceDayLine(day: Attendance): string {
  const missed = (day.missed_periods ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const n = day.periods_recorded;
  const unit = n === 1 ? 'period' : 'periods';

  if (missed.length > 0) {
    return `Did not attend: ${missed.join(', ')}. Attended ${day.periods_attended} of ${n} ${unit} recorded.`;
  }
  if (day.status === 'absent') {
    // Every recorded row is absent but none could be named — only possible
    // when a period was deleted after the fact. The count still tells it true.
    return `Did not attend any of the ${n} ${unit} recorded.`;
  }
  if (day.status === 'late') {
    return `Late — attended every period recorded (${n} of ${n}).`;
  }
  return `Present — attended every period recorded (${n} of ${n}).`;
}

/**
 * Chip label for one recorded period: the marker a parent scans, then the
 * lesson it belongs to.
 *
 * The register only writes present/absent/late per period (measured on the
 * live rows: 61,110 / 7,632 / 157 — nothing else), so anything that is not
 * absent or late carries the present marker, the same fallback the status
 * tones use.
 */
export function periodChipLabel(period: DayPeriod): string {
  if (period.status === 'absent') return `✗ ${period.name}`;
  if (period.status === 'late') return `late: ${period.name}`;
  return `✓ ${period.name}`;
}
