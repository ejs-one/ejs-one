import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { addDays, format, getDay, subDays } from "date-fns";

export interface ForecastRow {
  studentId: string;
  firstName: string;
  lastName: string;
  studentNumber: string;
  className: string;
  classId: string;
  parentPhone: string | null;
  probability: number;
  markedOnDay: number;
  absencesOnDay: number;
}

export interface AbsenceForecast {
  targetDate: string;
  targetLabel: string;
  rows: ForecastRow[];
  expectedTotal: number;
  typicalCount: number | null;
}

const WINDOW_DAYS = 56;
const TYPICAL_WINDOW_DAYS = 28;
const MIN_PROBABILITY = 0.3;

/** Laplace-smoothed probability with a ~20% prior. */
function smoothedRate(absences: number, marked: number): number {
  return (absences + 1) / (marked + 5);
}

function nextSchoolDay(from: Date): Date {
  let d = addDays(from, 1);
  while (getDay(d) === 0 || getDay(d) === 6) d = addDays(d, 1);
  return d;
}

interface RawRecord {
  student_id: string;
  date: string;
  status: string;
  class_id: string;
}

export function useAbsenceForecast(enabled: boolean): {
  forecast: AbsenceForecast | null;
  loading: boolean;
  reload: () => void;
} {
  const [forecast, setForecast] = useState<AbsenceForecast | null>(null);
  const [loading, setLoading] = useState(false);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!enabled) return;

    let cancelled = false;
    async function load() {
      setLoading(true);

      const today = new Date();
      const start = subDays(today, WINDOW_DAYS);
      const startStr = format(start, "yyyy-MM-dd");
      const endStr = format(today, "yyyy-MM-dd");

      const { data: periods } = await supabase.from("periods").select("id, name");
      const regPeriod = periods?.find((p) => p.name.toLowerCase().includes("registration"));
      if (!regPeriod) {
        if (!cancelled) {
          setForecast(null);
          setLoading(false);
        }
        return;
      }

      const target = nextSchoolDay(today);
      const targetWd = getDay(target);

      const [{ data: records }, { data: lateRows }] = await Promise.all([
        supabase
          .from("attendance_records")
          .select("student_id, date, status, class_id")
          .eq("period_id", regPeriod.id)
          .gte("date", startStr)
          .lte("date", endStr),
        supabase
          .from("late_comers")
          .select("student_id, incident_date")
          .gte("incident_date", startStr)
          .lte("incident_date", endStr),
      ]);

      if (cancelled) return;

      const lateSet = new Set(
        (lateRows ?? []).map((r) => `${r.student_id}|${r.incident_date}`),
      );

      // Per-student stats on the target weekday + overall activity
      const dayMarked = new Map<string, number>();
      const dayAbsent = new Map<string, number>();
      const classByStudent = new Map<string, string>();
      const absentCountByDate = new Map<string, number>();

      for (const r of records ?? []) {
        classByStudent.set(r.student_id, r.class_id);

        const isAbsent = r.status === "absent" && !lateSet.has(`${r.student_id}|${r.date}`);
        if (isAbsent) {
          const n = (absentCountByDate.get(r.date) ?? 0) + 1;
          absentCountByDate.set(r.date, n);
        }

        const d = getDay(new Date(r.date + "T00:00:00"));
        if (d !== targetWd) continue;

        dayMarked.set(r.student_id, (dayMarked.get(r.student_id) ?? 0) + 1);
        if (isAbsent) {
          dayAbsent.set(r.student_id, (dayAbsent.get(r.student_id) ?? 0) + 1);
        }
      }

      const activeIds = Array.from(dayMarked.keys());
      if (activeIds.length === 0) {
        if (!cancelled) {
          setForecast({
            targetDate: format(target, "yyyy-MM-dd"),
            targetLabel: format(target, "EEEE dd MMMM yyyy"),
            rows: [],
            expectedTotal: 0,
            typicalCount: null,
          });
          setLoading(false);
        }
        return;
      }

      const [{ data: students }, { data: classes }] = await Promise.all([
        supabase
          .from("students")
          .select("id, first_name, last_name, student_number, parent_phone, class_id")
          .in("id", activeIds),
        supabase.from("classes").select("id, name"),
      ]);
      if (cancelled) return;

      const classMap = new Map((classes ?? []).map((c) => [c.id, c.name]));

      const allRows: ForecastRow[] = (students ?? []).map((s) => {
        const marked = dayMarked.get(s.id) ?? 0;
        const abs = dayAbsent.get(s.id) ?? 0;
        return {
          studentId: s.id,
          firstName: s.first_name,
          lastName: s.last_name,
          studentNumber: s.student_number,
          className: classMap.get(s.class_id) ?? "Unknown",
          classId: s.class_id,
          parentPhone: s.parent_phone,
          probability: smoothedRate(abs, marked),
          markedOnDay: marked,
          absencesOnDay: abs,
        };
      });

      const flagged = allRows
        .filter((r) => r.probability >= MIN_PROBABILITY)
        .sort(
          (a, b) =>
            b.probability - a.probability ||
            b.absencesOnDay - a.absencesOnDay ||
            (a.lastName + a.firstName).localeCompare(b.lastName + b.firstName),
        )
        .slice(0, 25);

      const expectedTotal = Math.round(allRows.reduce((sum, r) => sum + r.probability, 0));

      // Typical absentee count on this weekday over the last 4 weeks
      const typicalStart = format(subDays(today, TYPICAL_WINDOW_DAYS), "yyyy-MM-dd");
      const sameWeekdayDates: number[] = [];
      for (const [date, count] of absentCountByDate) {
        const dObj = new Date(date + "T00:00:00");
        if (getDay(dObj) === targetWd && date >= typicalStart && date < endStr) {
          sameWeekdayDates.push(count);
        }
      }
      const typicalCount =
        sameWeekdayDates.length > 0
          ? Math.round(
              sameWeekdayDates.reduce((a, b) => a + b, 0) / sameWeekdayDates.length,
            )
          : null;

      if (!cancelled) {
        setForecast({
          targetDate: format(target, "yyyy-MM-dd"),
          targetLabel: format(target, "EEEE dd MMMM yyyy"),
          rows: flagged,
          expectedTotal,
          typicalCount,
        });
        setLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [enabled, nonce]);

  return { forecast, loading, reload: () => setNonce((n) => n + 1) };
}
