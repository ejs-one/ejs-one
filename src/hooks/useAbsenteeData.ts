import { useEffect, useState, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import {
  format,
  startOfWeek,
  endOfWeek,
  startOfMonth,
  endOfMonth,
  eachDayOfInterval,
  isWeekend,
  subDays,
  subWeeks,
  subMonths,
} from "date-fns";

export interface AbsenteeRecord {
  studentId: string;
  firstName: string;
  lastName: string;
  studentNumber: string;
  parentPhone: string | null;
  className: string;
  classId: string;
  absentDates: string[];
  totalAbsences: number;
}

export type ViewMode = "daily" | "weekly" | "monthly" | "custom";

export function useAbsenteeData() {
  const [records, setRecords] = useState<AbsenteeRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<ViewMode>("weekly");
  const [selectedDay, setSelectedDay] = useState(0); // 0 = today, -1 = yesterday, etc.
  const [selectedWeek, setSelectedWeek] = useState(0); // 0 = current, -1 = last week, etc.
  const [selectedMonth, setSelectedMonth] = useState(0); // 0 = current, -1 = last month
  const defaultCustomStart = format(subDays(new Date(), 13), "yyyy-MM-dd");
  const defaultCustomEnd = format(new Date(), "yyyy-MM-dd");
  const [customStart, setCustomStart] = useState(defaultCustomStart);
  const [customEnd, setCustomEnd] = useState(defaultCustomEnd);
  const [classFilter, setClassFilter] = useState("all");
  const [classes, setClasses] = useState<{ id: string; name: string }[]>([]);
  const [minAbsences, setMinAbsences] = useState(1);

  const getDateRange = useCallback(() => {
    const today = new Date();
    if (viewMode === "daily") {
      const ref = subDays(today, Math.abs(selectedDay));
      return { start: ref, end: ref };
    } else if (viewMode === "custom") {
      let s = new Date(customStart + "T00:00:00");
      let e = new Date(customEnd + "T00:00:00");
      if (isNaN(s.getTime())) s = subDays(today, 13);
      if (isNaN(e.getTime())) e = today;
      if (e < s) e = s;
      return { start: s, end: e };
    } else if (viewMode === "weekly") {
      const ref = subWeeks(today, Math.abs(selectedWeek));
      const ws = startOfWeek(ref, { weekStartsOn: 1 });
      const we = endOfWeek(ref, { weekStartsOn: 1 });
      const end = selectedWeek === 0 && today < we ? today : we;
      return { start: ws, end };
    } else {
      const ref = subMonths(today, Math.abs(selectedMonth));
      const ms = startOfMonth(ref);
      const me = endOfMonth(ref);
      const end = selectedMonth === 0 && today < me ? today : me;
      return { start: ms, end };
    }
  }, [viewMode, selectedDay, selectedWeek, selectedMonth, customStart, customEnd]);

  // Supabase caps a single request at 1000 rows — page through everything.
  const fetchAllPages = async <T,>(
    build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
  ): Promise<T[]> => {
    const pageSize = 1000;
    const all: T[] = [];
    for (let from = 0; ; from += pageSize) {
      const { data, error } = await build(from, from + pageSize - 1);
      if (error || !data) break;
      all.push(...data);
      if (data.length < pageSize) break;
    }
    return all;
  };

  const load = useCallback(async () => {
    setLoading(true);

    const { start, end } = getDateRange();
    const weekDays = eachDayOfInterval({ start, end })
      .filter((d) => !isWeekend(d))
      .map((d) => format(d, "yyyy-MM-dd"));

    if (weekDays.length === 0) {
      setRecords([]);
      setLoading(false);
      return;
    }

    // Get registration period
    const { data: periods } = await supabase.from("periods").select("id, name");
    const regPeriod = periods?.find((p) => p.name.toLowerCase().includes("registration"));
    if (!regPeriod) {
      setRecords([]);
      setLoading(false);
      return;
    }

    // Fetch every absent record in range (paged — a single request caps at 1000 rows)
    const rawRecords = await fetchAllPages<{ student_id: string; date: string; status: string; class_id: string }>(
      (from, to) =>
        supabase
          .from("attendance_records")
          .select("student_id, date, status, class_id")
          .eq("period_id", regPeriod.id)
          .eq("status", "absent")
          .gte("date", weekDays[0])
          .lte("date", weekDays[weekDays.length - 1])
          .order("date", { ascending: true })
          .order("student_id", { ascending: true })
          .range(from, to),
    );

    if (rawRecords.length === 0) {
      setRecords([]);
      setLoading(false);
      return;
    }

    // Exclude (student, date) pairs that exist in late_comers — late, not absent
    const lateRows = await fetchAllPages<{ student_id: string; incident_date: string }>((from, to) =>
      supabase
        .from("late_comers")
        .select("student_id, incident_date")
        .gte("incident_date", weekDays[0])
        .lte("incident_date", weekDays[weekDays.length - 1])
        .order("incident_date", { ascending: true })
        .order("student_id", { ascending: true })
        .range(from, to),
    );
    const lateSet = new Set(lateRows.map((r) => `${r.student_id}|${r.incident_date}`));

    // Group by student, skipping dates where the student was logged as late
    const byStudent: Record<string, { dates: string[]; classId: string }> = {};
    rawRecords.forEach((r) => {
      if (lateSet.has(`${r.student_id}|${r.date}`)) return;
      if (!byStudent[r.student_id]) byStudent[r.student_id] = { dates: [], classId: r.class_id };
      if (!byStudent[r.student_id].dates.includes(r.date)) {
        byStudent[r.student_id].dates.push(r.date);
      }
    });

    // Filter by minimum absences
    const threshold = viewMode === "weekly" ? minAbsences : minAbsences;
    const flaggedIds = Object.entries(byStudent)
      .filter(([, v]) => v.dates.length >= threshold)
      .map(([id]) => id);

    if (flaggedIds.length === 0) {
      setRecords([]);
      setLoading(false);
      return;
    }

    // Fetch student details in id chunks (avoids oversized requests and row caps)
    const students: {
      id: string;
      first_name: string;
      last_name: string;
      student_number: string;
      parent_phone: string | null;
      class_id: string;
    }[] = [];
    for (let i = 0; i < flaggedIds.length; i += 200) {
      const chunk = flaggedIds.slice(i, i + 200);
      const { data } = await supabase
        .from("students")
        .select("id, first_name, last_name, student_number, parent_phone, class_id")
        .in("id", chunk);
      if (data) students.push(...data);
    }

    // Fetch all classes (paged) so the class filter always lists every class
    const classData = await fetchAllPages<{ id: string; name: string; sort_order: number }>((from, to) =>
      supabase
        .from("classes")
        .select("id, name, sort_order")
        .order("sort_order", { ascending: true })
        .order("name", { ascending: true })
        .range(from, to),
    );
    const classMap: Record<string, string> = {};
    classData.forEach((c) => { classMap[c.id] = c.name; });
    setClasses(classData.map((c) => ({ id: c.id, name: c.name })));

    const result: AbsenteeRecord[] = (students ?? []).map((s) => ({
      studentId: s.id,
      firstName: s.first_name,
      lastName: s.last_name,
      studentNumber: s.student_number,
      parentPhone: s.parent_phone,
      className: classMap[s.class_id] ?? "Unknown",
      classId: s.class_id,
      absentDates: byStudent[s.id]?.dates.sort() ?? [],
      totalAbsences: byStudent[s.id]?.dates.length ?? 0,
    })).sort((a, b) => b.totalAbsences - a.totalAbsences);

    setRecords(result);
    setLoading(false);
  }, [getDateRange, minAbsences, viewMode]);

  useEffect(() => { load(); }, [load]);

  const filteredRecords = classFilter === "all"
    ? records
    : records.filter((r) => r.classId === classFilter);

  const dateRange = getDateRange();
  const rangeLabel = viewMode === "daily"
    ? format(dateRange.start, "EEEE, dd MMM yyyy")
    : viewMode === "custom"
    ? `${format(dateRange.start, "dd MMM")} – ${format(dateRange.end, "dd MMM yyyy")}`
    : viewMode === "weekly"
    ? `${format(dateRange.start, "dd MMM")} – ${format(dateRange.end, "dd MMM yyyy")}`
    : format(dateRange.start, "MMMM yyyy");

  return {
    records: filteredRecords,
    allRecords: records,
    loading,
    viewMode,
    setViewMode,
    selectedDay,
    setSelectedDay,
    selectedWeek,
    setSelectedWeek,
    selectedMonth,
    setSelectedMonth,
    customStart,
    setCustomStart,
    customEnd,
    setCustomEnd,
    classFilter,
    setClassFilter,
    classes,
    minAbsences,
    setMinAbsences,
    rangeLabel,
    dateRange,
    reload: load,
  };
}
