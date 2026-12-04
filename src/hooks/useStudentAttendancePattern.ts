import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { format, subDays, getDay } from "date-fns";

export interface PatternEvent {
  date: string;
  status: "absent" | "late";
}

export interface WeekdayStat {
  day: number;
  label: string;
  marked: number;
  absences: number;
  rate: number;
}

export interface StudentPattern {
  events: PatternEvent[];
  weekdayStats: WeekdayStat[];
  markedDays: number;
  absences: number;
  lates: number;
  absenceRate: number;
  prevAbsences: number;
  dominantDay: number | null;
  windowLabel: string;
}

const WINDOW_DAYS = 56;

const WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

interface RawRecord {
  date: string;
  status: string;
}

function buildPattern(
  records: RawRecord[],
  lateSet: Set<string>,
): Omit<StudentPattern, "windowLabel"> {
  const mid = format(subDays(new Date(), WINDOW_DAYS), "yyyy-MM-dd");

  const events: PatternEvent[] = [];
  const markedByDay = new Map<number, number>();
  const absentByDay = new Map<number, number>();
  let markedDays = 0;
  let absences = 0;
  let lates = 0;
  let prevAbsences = 0;

  for (const r of records) {
    const isLatePair = lateSet.has(r.date);
    if (r.date < mid) {
      if (r.status === "absent" && !isLatePair) prevAbsences += 1;
      continue;
    }

    const wd = getDay(new Date(r.date + "T00:00:00"));
    if (wd === 0 || wd === 6) continue;

    markedDays += 1;
    markedByDay.set(wd, (markedByDay.get(wd) ?? 0) + 1);

    if (r.status === "late") {
      lates += 1;
      events.push({ date: r.date, status: "late" });
    } else if (r.status === "absent") {
      if (isLatePair) {
        lates += 1;
        events.push({ date: r.date, status: "late" });
      } else {
        absences += 1;
        absentByDay.set(wd, (absentByDay.get(wd) ?? 0) + 1);
        events.push({ date: r.date, status: "absent" });
      }
    }
  }

  const weekdayStats: WeekdayStat[] = [1, 2, 3, 4, 5].map((day) => {
    const marked = markedByDay.get(day) ?? 0;
    const abs = absentByDay.get(day) ?? 0;
    return {
      day,
      label: WEEKDAY_LABELS[day],
      marked,
      absences: abs,
      rate: marked > 0 ? abs / marked : 0,
    };
  });

  let dominantDay: number | null = null;
  let bestRate = 0;
  for (const ws of weekdayStats) {
    if (ws.marked >= 2 && ws.absences >= 2 && ws.rate > bestRate && ws.rate >= 0.3) {
      bestRate = ws.rate;
      dominantDay = ws.day;
    }
  }

  events.sort((a, b) => b.date.localeCompare(a.date));

  return {
    events,
    weekdayStats,
    markedDays,
    absences,
    lates,
    absenceRate: markedDays > 0 ? absences / markedDays : 0,
    dominantDay,
    prevAbsences,
  };
}

export async function fetchStudentPattern(studentId: string): Promise<StudentPattern | null> {
  const today = new Date();
  const startDate = format(subDays(today, WINDOW_DAYS * 2), "yyyy-MM-dd");
  const endDate = format(today, "yyyy-MM-dd");
  const windowStart = format(subDays(today, WINDOW_DAYS), "yyyy-MM-dd");

  const { data: periods } = await supabase.from("periods").select("id, name");
  const regPeriod = periods?.find((p) => p.name.toLowerCase().includes("registration"));
  if (!regPeriod) return null;

  const [{ data: records }, { data: lateRows }] = await Promise.all([
    supabase
      .from("attendance_records")
      .select("date, status")
      .eq("student_id", studentId)
      .eq("period_id", regPeriod.id)
      .gte("date", startDate)
      .lte("date", endDate),
    supabase
      .from("late_comers")
      .select("incident_date")
      .eq("student_id", studentId)
      .gte("incident_date", startDate)
      .lte("incident_date", endDate),
  ]);

  const lateSet = new Set((lateRows ?? []).map((r) => r.incident_date));
  return {
    ...buildPattern(records ?? [], lateSet),
    windowLabel: `${format(new Date(windowStart + "T00:00:00"), "dd MMM")} – ${format(today, "dd MMM yyyy")}`,
  };
}

export function useStudentAttendancePattern(studentId: string | null): {
  pattern: StudentPattern | null;
  loading: boolean;
} {
  const [pattern, setPattern] = useState<StudentPattern | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!studentId) {
      setPattern(null);
      return;
    }

    let cancelled = false;
    async function load() {
      setLoading(true);
      setPattern(null);
      const result = await fetchStudentPattern(studentId!);
      if (cancelled) return;
      if (result) setPattern(result);
      setLoading(false);
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [studentId]);

  return { pattern, loading };
}
