/**
 * Teacher timetable helpers.
 *
 * A timetable entry answers one question: given a weekday and a period, which
 * class and subject is this teacher in? The period register uses it to
 * auto-select the register a teacher should be marking right now, and the
 * admin timetable page uses the same shapes to build the weekly grid.
 */

export interface TimetableEntry {
  id: string;
  teacher_id: string;
  period_id: string;
  class_id: string;
  subject_id: string;
  /** 1 = Monday ... 7 = Sunday. */
  weekday: number;
}

/**
 * Weekday of a "yyyy-MM-dd" school date as 1..7 with Monday = 1 (7 = Sunday).
 *
 * Parsed from the date parts rather than through `new Date(str)` so the
 * weekday can never shift with the machine's timezone: "2026-11-14" is a
 * Saturday no matter where the device is.
 */
export function weekdayOfDate(date: string): number {
  const m = date.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) {
    const day = new Date().getDay();
    return day === 0 ? 7 : day;
  }
  const day = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))).getUTCDay();
  return day === 0 ? 7 : day;
}

/** The teacher's lesson for a weekday+period, if they have one timetabled. */
export function findTimetableEntry(
  entries: TimetableEntry[],
  weekday: number,
  periodId: string,
): TimetableEntry | undefined {
  return entries.find((e) => e.weekday === weekday && e.period_id === periodId);
}

/** The school week as shown in the timetable editor. */
export const WEEKDAYS = [
  { value: 1, short: "Mon", long: "Monday" },
  { value: 2, short: "Tue", long: "Tuesday" },
  { value: 3, short: "Wed", long: "Wednesday" },
  { value: 4, short: "Thu", long: "Thursday" },
  { value: 5, short: "Fri", long: "Friday" },
] as const;
