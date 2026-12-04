export interface PeriodWithTime {
  id: string;
  name: string;
  sort_order?: number;
  is_roll_call?: boolean;
  start_time?: string | null;
  end_time?: string | null;
}

/**
 * Return the period whose configured time window contains the current device
 * local time (school operates on local time, e.g. UTC+2/SAST). Comparison is
 * done on HH:MM:SS wall-clock values. If multiple periods match (overlap),
 * the one with the earliest start_time wins; if none match, returns null.
 */
export function getCurrentPeriodId<T extends PeriodWithTime>(
  periods: T[],
  now: Date = new Date(),
): string | null {
  const pad = (n: number) => String(n).padStart(2, "0");
  const current = `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;

  const matches = periods.filter((p) => {
    if (!p.start_time || !p.end_time) return false;
    const start = normalizeTime(p.start_time);
    const end = normalizeTime(p.end_time);
    if (!start || !end) return false;
    return current >= start && current < end;
  });

  if (matches.length === 0) return null;
  matches.sort((a, b) => normalizeTime(a.start_time!)!.localeCompare(normalizeTime(b.start_time!)!));
  return matches[0].id;
}

export function normalizeTime(value: string): string | null {
  if (!value) return null;
  // Accept "HH:MM", "HH:MM:SS", or "HH:MM:SS.sss..."
  const m = value.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return null;
  const hh = String(Number(m[1])).padStart(2, "0");
  const mm = m[2];
  const ss = m[3] ?? "00";
  return `${hh}:${mm}:${ss}`;
}

export function formatTimeRange(start?: string | null, end?: string | null): string {
  if (!start || !end) return "No time set";
  const fmt = (v: string) => {
    const n = normalizeTime(v);
    if (!n) return v;
    return n.slice(0, 5); // HH:MM
  };
  return `${fmt(start)} – ${fmt(end)}`;
}
