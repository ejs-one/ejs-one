import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useTeacherAssignmentsRefresh } from "@/hooks/useTeacherAssignmentsRefresh";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { format } from "date-fns";
import { CheckCircle2, XCircle, MessageSquare, AlertTriangle, Users, CalendarDays, BookOpen, Clock3, ShieldAlert } from "lucide-react";
import SendSmsDialog from "@/components/teacher/SendSmsDialog";
import AttendanceSuccess from "@/components/teacher/AttendanceSuccess";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Link } from "react-router-dom";
import { getCurrentPeriodId, formatTimeRange, type PeriodWithTime } from "@/lib/periodTime";
import { findTimetableEntry, weekdayOfDate, type TimetableEntry } from "@/lib/timetable";

interface Student {
  id: string;
  first_name: string;
  last_name: string;
  student_number: string;
  parent_phone?: string;
  class_id: string;
  class_name?: string;
}

interface LearnerGroup { id: string; name: string; }
interface SubjectAssignment { subject_id: string; subject_name: string; roster_configured: boolean; }
interface PeriodRow extends PeriodWithTime { id: string; name: string; sort_order: number; is_roll_call?: boolean; }

type AttendanceStatus = "present" | "absent" | "late" | "excused";

const STATUS_LABEL: Record<AttendanceStatus, string> = {
  present: "Present",
  absent: "Absent",
  late: "Late",
  excused: "Excused",
};

export default function MarkAttendance() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [mode, setMode] = useState<"daily" | "period">("daily");
  const [autoSelected, setAutoSelected] = useState(false);
  const autoInit = useRef(false);

  const [myClasses, setMyClasses] = useState<{ id: string; name: string }[]>([]);
  const [registrationClassIds, setRegistrationClassIds] = useState<Set<string>>(new Set());
  const [periods, setPeriods] = useState<PeriodRow[]>([]);
  const [registrationPeriodId, setRegistrationPeriodId] = useState<string | null>(null);
  const [extraClassPeriodId, setExtraClassPeriodId] = useState<string | null>(null);
  const [registrationMarkedToday, setRegistrationMarkedToday] = useState(false);
  const [subjectAssignments, setSubjectAssignments] = useState<Record<string, SubjectAssignment[]>>({});
  const [subjectId, setSubjectId] = useState("");
  const [timetable, setTimetable] = useState<TimetableEntry[]>([]);

  // Single-class flow
  const [classId, setClassId] = useState("");
  // Extra class flow
  const [selectedClassIds, setSelectedClassIds] = useState<Set<string>>(new Set());
  const [selectedGroupIds, setSelectedGroupIds] = useState<Set<string>>(new Set());
  const [groups, setGroups] = useState<LearnerGroup[]>([]);

  const [periodId, setPeriodId] = useState("");
  const [date, setDate] = useState(format(new Date(), "yyyy-MM-dd"));
  const [students, setStudents] = useState<Student[]>([]);
  const [attendance, setAttendance] = useState<Record<string, AttendanceStatus>>({});
  const [dailyBase, setDailyBase] = useState<Record<string, AttendanceStatus | null>>({});
  const [existingRecords, setExistingRecords] = useState<Record<string, string>>({});
  const [lessonSubject, setLessonSubject] = useState("");
  const [lessonNote, setLessonNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [smsTarget, setSmsTarget] = useState<Student | null>(null);
  const [smsReason, setSmsReason] = useState<"absence" | "incident">("incident");
  const [showSuccess, setShowSuccess] = useState(false);
  const [lastAbsentCount, setLastAbsentCount] = useState(0);
  const [lastTotalCount, setLastTotalCount] = useState(0);
  const [refreshKey, setRefreshKey] = useState(0);

  const isExtraClass = !!extraClassPeriodId && periodId === extraClassPeriodId;
  const isRegistrationClass = registrationClassIds.has(classId);
  const isRegistrationPeriod = !!registrationPeriodId && periodId === registrationPeriodId;
  const isBlockedNonRegClass = isRegistrationPeriod && classId && !isRegistrationClass;
  const isRegDisabledToday = isRegistrationPeriod && isRegistrationClass && registrationMarkedToday;

  const periodOptions = useMemo(() => {
    if (mode === "daily") {
      return periods.filter((p) => p.is_roll_call || p.id === registrationPeriodId);
    }
    return periods.filter((p) => !(p.is_roll_call || p.id === registrationPeriodId));
  }, [mode, periods, registrationPeriodId]);

  useEffect(() => {
    if (!user) return;
    async function init() {
      const [{ data: ct }, { data: cst }, { data: tt }] = await Promise.all([
        supabase.from("class_teachers").select("class_id").eq("user_id", user!.id),
        supabase.from("class_subject_teachers").select("class_id, subject_id, roster_configured").eq("teacher_id", user!.id),
        supabase.from("timetable_entries").select("id, teacher_id, period_id, class_id, subject_id, weekday").eq("teacher_id", user!.id),
      ]);
      setTimetable((tt || []) as TimetableEntry[]);
      const regIds = new Set(ct?.map((c) => c.class_id) || []);
      setRegistrationClassIds(regIds);
      const idSet = new Set([
        ...regIds,
        ...(cst?.map((c) => c.class_id) || []),
      ]);
      const ids = Array.from(idSet);
      const subjectIds = Array.from(new Set((cst || []).map((assignment) => assignment.subject_id)));
      const [{ data: cl }, { data: p }, { data: subjectRows }] = await Promise.all([
        ids.length > 0 ? supabase.from("classes").select("id, name").in("id", ids) : Promise.resolve({ data: [] as { id: string; name: string }[] }),
        supabase.from("periods").select("id, name, sort_order, start_time, end_time, is_roll_call").order("sort_order"),
        subjectIds.length > 0 ? supabase.from("subjects").select("id, name").in("id", subjectIds) : Promise.resolve({ data: [] as { id: string; name: string }[] }),
      ]);
      if (cl) setMyClasses(cl || []);
      const pRows = (p || []) as PeriodRow[];
      setPeriods(pRows);
      const subjectNameMap = new Map((subjectRows || []).map((subject) => [subject.id, subject.name]));
      const assignmentsByClass: Record<string, SubjectAssignment[]> = {};
      (cst || []).forEach((assignment) => {
        if (!assignmentsByClass[assignment.class_id]) assignmentsByClass[assignment.class_id] = [];
        assignmentsByClass[assignment.class_id].push({
          subject_id: assignment.subject_id,
          subject_name: subjectNameMap.get(assignment.subject_id) || "Subject",
          roster_configured: assignment.roster_configured,
        });
      });
      setSubjectAssignments(assignmentsByClass);

      const regPeriod = pRows.find((pr) => pr.is_roll_call) || pRows.find((pr) => pr.name.toLowerCase().includes("registration"));
      if (regPeriod) setRegistrationPeriodId(regPeriod.id);
      const extra = pRows.find((pr) => pr.name.toLowerCase().includes("extra"));
      if (extra) setExtraClassPeriodId(extra.id);
    }
    init();
  }, [user, refreshKey]);

  useEffect(() => {
    if (autoInit.current || periods.length === 0) return;
    autoInit.current = true;
    const currentId = getCurrentPeriodId(periods);
    if (currentId) {
      const current = periods.find((p) => p.id === currentId);
      const isDaily = !!current && (current.is_roll_call || current.id === registrationPeriodId || current.name.toLowerCase().includes("registration"));
      setMode(isDaily ? "daily" : "period");
      setPeriodId(currentId);
      setAutoSelected(true);
    } else if (registrationPeriodId) {
      setMode("daily");
      setPeriodId(registrationPeriodId);
      setAutoSelected(true);
    }
  }, [periods, registrationPeriodId]);

  // Timetable sync: in period mode, when the period or date changes, land on
  // the class and subject this teacher is timetabled to teach then. Deliberately
  // not keyed on classId/subjectId: a manual override stays until the teacher
  // moves to another period or date, which is when the timetable speaks again.
  useEffect(() => {
    if (mode !== "period" || !periodId || !date || timetable.length === 0) return;
    const entry = findTimetableEntry(timetable, weekdayOfDate(date), periodId);
    if (!entry) return;
    if (!myClasses.some((c) => c.id === entry.class_id)) return;
    setClassId(entry.class_id);
    const options = subjectAssignments[entry.class_id] || [];
    if (options.some((o) => o.subject_id === entry.subject_id)) {
      setSubjectId(entry.subject_id);
    }
  }, [mode, periodId, date, timetable, myClasses, subjectAssignments]);

  // Daily register: default to the registration class when the teacher only
  // has one — it is the only class they are allowed to mark anyway.
  useEffect(() => {
    if (mode !== "daily" || classId || registrationClassIds.size !== 1) return;
    setClassId(Array.from(registrationClassIds)[0]);
  }, [mode, classId, registrationClassIds]);

  useEffect(() => {
    if (periods.length === 0) return;
    if (mode === "daily") {
      if (registrationPeriodId && periodId !== registrationPeriodId) {
        setPeriodId(registrationPeriodId);
        setLoaded(false);
      }
      return;
    }
    const isCurrentValid = periodOptions.some((p) => p.id === periodId);
    if (!isCurrentValid) {
      const currentId = getCurrentPeriodId(periodOptions);
      const next = currentId || periodOptions[0]?.id || "";
      setPeriodId(next);
      setLoaded(false);
    }
  }, [mode, periods, periodOptions, periodId, registrationPeriodId]);

  useEffect(() => {
    const options = subjectAssignments[classId] || [];
    if (isRegistrationPeriod || options.length === 0) {
      setSubjectId("");
    } else if (options.length === 1) {
      setSubjectId(options[0].subject_id);
    } else if (!options.some((option) => option.subject_id === subjectId)) {
      setSubjectId("");
    }
  }, [classId, isRegistrationPeriod, subjectAssignments, subjectId]);

  // Keep lesson subject in sync with selected subject by default in period mode
  useEffect(() => {
    if (mode !== "period") { setLessonSubject(""); setLessonNote(""); return; }
    const options = subjectAssignments[classId] || [];
    const selected = options.find((o) => o.subject_id === subjectId);
    if (selected) {
      setLessonSubject((prev) => (prev.trim() === "" ? selected.subject_name : prev));
    }
  }, [mode, classId, subjectId, subjectAssignments]);

  useTeacherAssignmentsRefresh(user?.id, useCallback(() => setRefreshKey((k) => k + 1), []));

  useEffect(() => {
    if (!user) return;
    async function load() {
      const { data } = await supabase
        .from("learner_groups")
        .select("id, name")
        .eq("teacher_id", user!.id)
        .order("name");
      setGroups(data || []);
    }
    load();
  }, [user, refreshKey]);

  useEffect(() => {
    if (!user || !registrationPeriodId || !date) return;
    async function checkRegMarked() {
      const { data: ct } = await supabase.from("class_teachers").select("class_id").eq("user_id", user!.id);
      const regClassIds = ct?.map((c) => c.class_id) || [];
      if (regClassIds.length === 0) { setRegistrationMarkedToday(false); return; }
      const { data: existing } = await supabase.from("attendance_records")
        .select("id")
        .eq("period_id", registrationPeriodId)
        .eq("date", date)
        .eq("teacher_id", user!.id)
        .in("class_id", regClassIds)
        .limit(1);
      setRegistrationMarkedToday(!!(existing && existing.length > 0));
    }
    checkRegMarked();
  }, [user, registrationPeriodId, date]);

  const normalizeStatus = (s: string | null | undefined): AttendanceStatus => {
    if (s === "absent" || s === "late" || s === "excused") return s;
    return "present";
  };

  // Standard (single-class) loader
  useEffect(() => {
    if (isExtraClass) return;
    if (!classId || !periodId || !date) { setLoaded(false); return; }
    if (isBlockedNonRegClass) { setLoaded(false); return; }
    const availableSubjects = subjectAssignments[classId] || [];
    const needsSubject = !isRegistrationPeriod && availableSubjects.length > 0;
    if (needsSubject && !subjectId) { setLoaded(false); return; }

    async function loadStudents() {
      const { data: stu } = await supabase
        .from("students")
        .select("id, first_name, last_name, student_number, parent_phone, class_id")
        .eq("class_id", classId)
        .eq("status", "active")
        .order("last_name");
      let filteredStu = (stu || []) as Student[];
      const selectedAssignment = availableSubjects.find((assignment) => assignment.subject_id === subjectId);
      if (selectedAssignment?.roster_configured) {
        const ids = filteredStu.map((student) => student.id);
        if (ids.length > 0) {
          const { data: enrolments } = await supabase
            .from("student_subjects")
            .select("student_id")
            .eq("subject_id", selectedAssignment.subject_id)
            .in("student_id", ids);
          const enrolledIds = new Set((enrolments || []).map((row) => row.student_id));
          filteredStu = filteredStu.filter((student) => enrolledIds.has(student.id));
        } else {
          filteredStu = [];
        }
      }
      setStudents(filteredStu);

      const [{ data: existing }, dailyRes] = await Promise.all([
        supabase.from("attendance_records")
          .select("id, student_id, status, lesson_subject, lesson_note")
          .eq("class_id", classId).eq("period_id", periodId).eq("date", date),
        mode === "period" && registrationPeriodId && registrationPeriodId !== periodId
          ? supabase.from("attendance_records")
              .select("student_id, status")
              .eq("class_id", classId).eq("period_id", registrationPeriodId).eq("date", date)
          : Promise.resolve({ data: [] as { student_id: string; status: string }[] }),
      ]);

      const dailyMap: Record<string, AttendanceStatus | null> = {};
      if (mode === "period") {
        const dRows = (dailyRes as any)?.data || [];
        dRows.forEach((r: any) => { dailyMap[r.student_id] = normalizeStatus(r.status); });
        filteredStu.forEach((s) => { if (!(s.id in dailyMap)) dailyMap[s.id] = null; });
      }
      setDailyBase(dailyMap);

      const att: Record<string, AttendanceStatus> = {};
      const ids: Record<string, string> = {};
      const existingRows = (existing || []) as any[];
      if (existingRows.length > 0) {
        existingRows.forEach((r) => { att[r.student_id] = normalizeStatus(r.status); ids[r.student_id] = r.id; });
        // load lesson info from first record if present
        const first = existingRows[0];
        if (mode === "period") {
          setLessonSubject(first.lesson_subject || selectedAssignment?.subject_name || "");
          setLessonNote(first.lesson_note || "");
        } else {
          setLessonSubject("");
          setLessonNote("");
        }
      } else {
        if (mode === "period") {
          filteredStu.forEach((s) => {
            const base = dailyMap[s.id];
            att[s.id] = base ?? "present";
          });
          setLessonSubject(selectedAssignment?.subject_name || "");
          setLessonNote("");
        } else {
          filteredStu.forEach((s) => { att[s.id] = "present"; });
          setLessonSubject("");
          setLessonNote("");
        }
      }
      // Ensure every student has a status
      filteredStu.forEach((s) => { if (!att[s.id]) att[s.id] = mode === "period" ? (dailyMap[s.id] ?? "present") : "present"; });
      setAttendance(att);
      setExistingRecords(ids);
      setLoaded(true);
    }
    loadStudents();
  }, [classId, periodId, date, isBlockedNonRegClass, isExtraClass, isRegistrationPeriod, subjectId, subjectAssignments, user, mode, registrationPeriodId]);

  // Extra Class loader
  useEffect(() => {
    if (!isExtraClass || !user || !date) { return; }
    if (selectedClassIds.size === 0 && selectedGroupIds.size === 0) {
      setStudents([]); setAttendance({}); setExistingRecords({}); setDailyBase({}); setLoaded(false);
      return;
    }
    async function loadExtra() {
      const studentIds = new Set<string>();

      if (selectedClassIds.size > 0) {
        const { data: stuByClass } = await supabase
          .from("students")
          .select("id")
          .eq("status", "active")
          .in("class_id", Array.from(selectedClassIds));
        (stuByClass || []).forEach((s) => studentIds.add(s.id));
      }

      if (selectedGroupIds.size > 0) {
        const { data: members } = await supabase
          .from("learner_group_members")
          .select("student_id")
          .in("group_id", Array.from(selectedGroupIds));
        (members || []).forEach((m) => studentIds.add(m.student_id));
      }

      if (studentIds.size === 0) {
        setStudents([]); setAttendance({}); setExistingRecords({}); setDailyBase({}); setLoaded(true);
        return;
      }

      const { data: stu } = await supabase
        .from("students")
        .select("id, first_name, last_name, student_number, parent_phone, class_id")
        .eq("status", "active")
        .in("id", Array.from(studentIds))
        .order("last_name");

      const classIds = Array.from(new Set((stu || []).map((s) => s.class_id)));
      const { data: cls } = await supabase.from("classes").select("id, name").in("id", classIds);
      const cmap = new Map((cls || []).map((c) => [c.id, c.name]));
      const finalStu: Student[] = (stu || []).map((s) => ({ ...s, class_name: cmap.get(s.class_id) }));
      setStudents(finalStu);

      const [{ data: existing }, dailyRes] = await Promise.all([
        supabase.from("attendance_records")
          .select("id, student_id, status, lesson_subject, lesson_note")
          .eq("period_id", periodId)
          .eq("date", date)
          .eq("teacher_id", user!.id)
          .in("student_id", Array.from(studentIds)),
        mode === "period" && registrationPeriodId && registrationPeriodId !== periodId
          ? supabase.from("attendance_records")
              .select("student_id, status")
              .eq("period_id", registrationPeriodId)
              .eq("date", date)
              .in("student_id", Array.from(studentIds))
          : Promise.resolve({ data: [] as { student_id: string; status: string }[] }),
      ]);

      const dailyMap: Record<string, AttendanceStatus | null> = {};
      if (mode === "period") {
        const dRows = (dailyRes as any)?.data || [];
        dRows.forEach((r: any) => { dailyMap[r.student_id] = normalizeStatus(r.status); });
        finalStu.forEach((s) => { if (!(s.id in dailyMap)) dailyMap[s.id] = null; });
      }
      setDailyBase(dailyMap);

      const att: Record<string, AttendanceStatus> = {};
      const ids: Record<string, string> = {};
      const existingRows = (existing || []) as any[];
      if (existingRows.length > 0) {
        existingRows.forEach((r) => { att[r.student_id] = normalizeStatus(r.status); ids[r.student_id] = r.id; });
        const first = existingRows[0];
        if (mode === "period") {
          setLessonSubject(first.lesson_subject || "Extra Lesson");
          setLessonNote(first.lesson_note || "");
        } else {
          setLessonSubject("");
          setLessonNote("");
        }
      } else {
        finalStu.forEach((s) => {
          att[s.id] = mode === "period" ? (dailyMap[s.id] ?? "present") : "present";
        });
        if (mode === "period") { setLessonSubject("Extra Lesson"); setLessonNote(""); }
        else { setLessonSubject(""); setLessonNote(""); }
      }
      finalStu.forEach((s) => { if (!att[s.id]) att[s.id] = mode === "period" ? (dailyMap[s.id] ?? "present") : "present"; });
      setAttendance(att);
      setExistingRecords(ids);
      setLoaded(true);
    }
    loadExtra();
  }, [isExtraClass, user, periodId, date, selectedClassIds, selectedGroupIds, refreshKey, mode, registrationPeriodId]);

  function setStatus(studentId: string, status: AttendanceStatus) {
    setAttendance((prev) => ({ ...prev, [studentId]: status }));
  }

  function toggleDaily(studentId: string) {
    setAttendance((prev) => ({ ...prev, [studentId]: prev[studentId] === "present" ? "absent" : "present" }));
  }

  function toggleClassSelection(id: string) {
    setSelectedClassIds((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id); else n.add(id);
      return n;
    });
  }
  function toggleGroupSelection(id: string) {
    setSelectedGroupIds((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id); else n.add(id);
      return n;
    });
  }

  async function submit() {
    if (!user || !periodId) return;
    if (!isExtraClass && !classId) return;
    if (mode === "period" && !lessonSubject.trim()) {
      toast({ title: "Lesson required", description: "Please enter the lesson/subject for this period register.", variant: "destructive" });
      return;
    }
    setSubmitting(true);

    const currentStatuses = students.map((s) => ({ s, status: attendance[s.id] ?? "present" as AttendanceStatus }));
    const absentLike = currentStatuses.filter(({ status }) => status === "absent" || status === "late");

    let lateStudentIds = new Set<string>();
    if (mode === "daily" && absentLike.length > 0) {
      const { data: lateRows } = await supabase
        .from("late_comers")
        .select("student_id")
        .eq("incident_date", date)
        .in("student_id", absentLike.map(({ s }) => s.id));
      lateStudentIds = new Set((lateRows || []).map((r) => r.student_id));
    }

    const finalStatusFor = (s: Student): AttendanceStatus => {
      const st = attendance[s.id] ?? "present";
      if (mode === "daily") {
        if (st === "present") return "present";
        if (lateStudentIds.has(s.id)) return "late";
        return "absent";
      }
      return st;
    };

    const lessonFields = mode === "period"
      ? { lesson_subject: lessonSubject.trim(), lesson_note: lessonNote.trim() || null }
      : { lesson_subject: null, lesson_note: null };

    const updateIds = students.filter((s) => existingRecords[s.id]);
    if (updateIds.length > 0) {
      await Promise.all(updateIds.map((s) =>
        supabase.from("attendance_records").update({ status: finalStatusFor(s), ...lessonFields }).eq("id", existingRecords[s.id])
      ));
    }

    const newRows = students
      .filter((s) => !existingRecords[s.id])
      .map((s) => ({
        student_id: s.id,
        class_id: isExtraClass ? s.class_id : classId,
        period_id: periodId,
        date,
        status: finalStatusFor(s),
        teacher_id: user.id,
        ...lessonFields,
      }));
    if (newRows.length > 0) {
      const { error } = await supabase.from("attendance_records").insert(newRows as any);
      if (error) {
        toast({ title: "Error", description: error.message, variant: "destructive" });
        setSubmitting(false);
        return;
      }
    }

    if (mode === "daily") {
      const trulyAbsent = currentStatuses.filter(({ s, status }) => status !== "present" && !lateStudentIds.has(s.id));
      if (lateStudentIds.size > 0) {
        toast({
          title: `${lateStudentIds.size} learner${lateStudentIds.size > 1 ? "s" : ""} marked Late`,
          description: "Detected in prefect late-comer log — absence SMS skipped for them.",
        });
      }
      if (isRegistrationClass && !isExtraClass && trulyAbsent.length > 0) {
        const withPhone = trulyAbsent.filter(({ s }) => s.parent_phone).length;
        if (withPhone > 0) {
          toast({
            title: `${withPhone} absence SMS${withPhone > 1 ? "s" : ""} queued`,
            description: "Parents will be notified in the daily 10:10 batch.",
          });
        }
      }
      if (isRegistrationPeriod && isRegistrationClass) {
        setRegistrationMarkedToday(true);
      }
    }

    const exceptionCount = students.filter((s) => (attendance[s.id] ?? "present") !== "present").length;
    setLastAbsentCount(exceptionCount);
    setLastTotalCount(students.length);
    setShowSuccess(true);
    setSubmitting(false);
    setLoaded(false);
    setRefreshKey((k) => k + 1);
  }

  const exceptionCount = students.filter((s) => (attendance[s.id] ?? "present") !== "present").length;

  const studentsByClass = useMemo(() => {
    if (!isExtraClass) return null;
    const map = new Map<string, Student[]>();
    students.forEach((s) => {
      const key = s.class_name || "Unknown";
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(s);
    });
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [students, isExtraClass]);

  const selectedPeriod = periods.find((p) => p.id === periodId);

  // The timetable slot for the currently selected date+period, and whether the
  // current selection is still the one it points at (the teacher may have
  // overridden it — then we stay quiet rather than nag).
  const timetableEntry = useMemo(() => {
    if (mode !== "period" || !periodId || !date || timetable.length === 0) return undefined;
    return findTimetableEntry(timetable, weekdayOfDate(date), periodId);
  }, [mode, periodId, date, timetable]);
  const timetableActive = !!timetableEntry && timetableEntry.class_id === classId;
  const timetableClassName = myClasses.find((c) => c.id === classId)?.name;
  const timetableSubjectName = timetableEntry
    ? (subjectAssignments[classId] || []).find((o) => o.subject_id === timetableEntry.subject_id)?.subject_name
    : undefined;

  return (
    <div className="animate-fade-in">
      <div className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight">Attendance</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Mark the daily roll-call and period registers separately. Period registers record the lesson and only exceptions (absent/excused/late during that lesson), prefilled from the daily register.
        </p>
      </div>

      <Tabs value={mode} onValueChange={(v) => { setMode(v as "daily" | "period"); setLoaded(false); setAutoSelected(false); }} className="mb-5">
        <TabsList className="grid w-full max-w-md grid-cols-2">
          <TabsTrigger value="daily" className="gap-2"><CalendarDays className="h-4 w-4" /> Daily Register</TabsTrigger>
          <TabsTrigger value="period" className="gap-2"><BookOpen className="h-4 w-4" /> Period Register</TabsTrigger>
        </TabsList>
      </Tabs>

      {autoSelected && selectedPeriod && (
        <Alert className="mb-4">
          <AlertDescription>
            Auto-selected for current time: <strong>{selectedPeriod.name}</strong>
            {selectedPeriod.start_time && selectedPeriod.end_time ? ` (${formatTimeRange(selectedPeriod.start_time, selectedPeriod.end_time)})` : ""}. You can change it if needed.
          </AlertDescription>
        </Alert>
      )}

      {mode === "period" && timetableActive && timetableEntry && (
        <Alert className="mb-4 border-primary/20 bg-primary/5">
          <BookOpen className="h-4 w-4 text-primary" />
          <AlertDescription>
            From your timetable: <strong>{timetableClassName}</strong>
            {timetableSubjectName ? <> · <strong>{timetableSubjectName}</strong></> : null} is your
            lesson for this period. Switch the period or date to move to your next lesson — or
            override any selection yourself.
          </AlertDescription>
        </Alert>
      )}

      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {!isExtraClass && (
          <div className="space-y-1.5">
            <Label className="text-xs font-medium">Class</Label>
            <Select value={classId} onValueChange={(v) => { setClassId(v); setLoaded(false); }}>
              <SelectTrigger className="w-full"><SelectValue placeholder="Select class" /></SelectTrigger>
              <SelectContent>{myClasses.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
        )}
        {!isExtraClass && mode === "period" && (subjectAssignments[classId] || []).length > 0 && (
          <div className="space-y-1.5">
            <Label className="text-xs font-medium">Subject</Label>
            <Select value={subjectId} onValueChange={(value) => { setSubjectId(value); setLoaded(false); }}>
              <SelectTrigger className="w-full"><SelectValue placeholder="Select subject" /></SelectTrigger>
              <SelectContent>{(subjectAssignments[classId] || []).map((subject) => <SelectItem key={subject.subject_id} value={subject.subject_id}>{subject.subject_name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
        )}
        <div className="space-y-1.5">
          <Label className="text-xs font-medium">{mode === "daily" ? "Daily register period" : "Period"}</Label>
          <Select value={periodId} onValueChange={(v) => { setPeriodId(v); setLoaded(false); }} disabled={mode === "daily" && !!registrationPeriodId}>
            <SelectTrigger className="w-full"><SelectValue placeholder="Select period" /></SelectTrigger>
            <SelectContent>
              {(periodOptions.length > 0 ? periodOptions : periods).map((p) => {
                const isRegPeriod = p.id === registrationPeriodId;
                const disabled = mode === "daily" ? false : (isRegPeriod && registrationMarkedToday && registrationClassIds.size > 0);
                return (
                  <SelectItem key={p.id} value={p.id} disabled={disabled}>
                    {p.name}
                    {p.start_time && p.end_time ? ` (${formatTimeRange(p.start_time, p.end_time)})` : ""}
                    {disabled ? " ✓ Done" : ""}
                  </SelectItem>
                );
              })}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5"><Label className="text-xs font-medium">Date</Label><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-full" /></div>
      </div>

      {mode === "daily" && !registrationPeriodId && (
        <Alert variant="destructive" className="mb-4">
          <AlertTriangle className="h-4 w-4" />
          <AlertDescription>No daily roll-call period is configured. Set one in Periods (mark a period as roll call) to use the daily register.</AlertDescription>
        </Alert>
      )}

      {mode === "period" && loaded && !isExtraClass && registrationPeriodId && Object.keys(dailyBase).length === 0 && (
        <Alert className="mb-4">
          <AlertDescription>Daily register not found for this date/class. Defaults to present — mark exceptions as needed once registration is recorded.</AlertDescription>
        </Alert>
      )}

      {isExtraClass && (
        <Card className="mb-4 shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Users className="h-4 w-4 text-primary" />
              Pick learners for Extra Class
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <Label className="text-xs font-medium">Classes (multi-select)</Label>
              <div className="mt-2 flex flex-wrap gap-2">
                {myClasses.length === 0 && (
                  <p className="text-sm text-muted-foreground">No classes assigned to you.</p>
                )}
                {myClasses.map((c) => {
                  const on = selectedClassIds.has(c.id);
                  return (
                    <button key={c.id} type="button" onClick={() => toggleClassSelection(c.id)}
                      className={`rounded-full border px-3 py-1.5 text-sm transition-colors ${on ? "border-primary bg-primary text-primary-foreground" : "border-input hover:bg-muted"}`}>
                      {c.name}
                    </button>
                  );
                })}
              </div>
            </div>
            <div>
              <div className="flex items-center justify-between gap-2">
                <Label className="text-xs font-medium">Learner Groups</Label>
                <Link to="/teacher/learner-groups" className="text-xs text-primary hover:underline">Manage groups →</Link>
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {groups.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No groups yet. <Link to="/teacher/learner-groups" className="text-primary hover:underline">Create one</Link>.</p>
                ) : (
                  groups.map((g) => {
                    const on = selectedGroupIds.has(g.id);
                    return (
                      <button key={g.id} type="button" onClick={() => toggleGroupSelection(g.id)}
                        className={`rounded-full border px-3 py-1.5 text-sm transition-colors ${on ? "border-primary bg-primary text-primary-foreground" : "border-input hover:bg-muted"}`}>
                        {g.name}
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {isBlockedNonRegClass && (
        <Alert variant="destructive" className="mb-4">
          <AlertTriangle className="h-4 w-4" />
          <AlertDescription>This is not your registration class. You can only mark daily registration attendance for your own registration class.</AlertDescription>
        </Alert>
      )}

      {isRegDisabledToday && (
        <Alert className="mb-4">
          <CheckCircle2 className="h-4 w-4 text-success" />
          <AlertDescription>You have already marked daily registration attendance for today. Switch to “Period Register” to mark lesson periods.</AlertDescription>
        </Alert>
      )}

      {loaded && students.length > 0 && !isBlockedNonRegClass && (
        <Card className="shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between gap-3 flex-wrap">
            <CardTitle className="text-lg">
              {mode === "daily" ? "Daily Register (Roll call)" : "Period Register (Lesson)"} — {Object.keys(existingRecords).length > 0 ? "Edit" : "New"}
              <span className="ml-2 text-sm font-normal text-muted-foreground">
                ({exceptionCount} {mode === "daily" ? "absent" : "exception"}{exceptionCount === 1 ? "" : "s"} · {students.length} total)
              </span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {mode === "period" && (
              <div className="mb-4 grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium">Lesson / Subject *</Label>
                  <Input value={lessonSubject} onChange={(e) => setLessonSubject(e.target.value)} placeholder="e.g. Mathematics" />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label className="text-xs font-medium">Lesson note (optional)</Label>
                  <Textarea value={lessonNote} onChange={(e) => setLessonNote(e.target.value)} placeholder="Optional note for this period (e.g. class activity, incidents)" rows={2} />
                </div>
                <p className="text-xs text-muted-foreground sm:col-span-2">
                  Learners are prefilled from the daily register. Mark only exceptions for this lesson (left sick, excused, bunking/absent in lesson, late). If present at registration, they are at school unless marked excused.
                </p>
              </div>
            )}

            <div className="space-y-4">
              {isExtraClass && studentsByClass ? (
                studentsByClass.map(([clsName, list]) => (
                  <div key={clsName} className="space-y-2">
                    <div className="flex items-center gap-2">
                      <Badge variant="outline">{clsName}</Badge>
                      <span className="text-xs text-muted-foreground">{list.length} learner{list.length !== 1 ? "s" : ""}</span>
                    </div>
                    {list.map((s) => (
                      <StudentRow
                        key={s.id}
                        s={s}
                        mode={mode}
                        status={attendance[s.id] ?? "present"}
                        dailyStatus={dailyBase[s.id] ?? null}
                        onToggleDaily={() => toggleDaily(s.id)}
                        onSetStatus={(st) => setStatus(s.id, st)}
                        showSmsHint={mode === "daily" && isRegistrationClass}
                        onSmsClick={() => { setSmsReason("incident"); setSmsTarget(s); }}
                        canSms={isRegistrationClass && !!s.parent_phone}
                      />
                    ))}
                  </div>
                ))
              ) : (
                <div className="space-y-2">
                  {students.map((s) => (
                    <StudentRow
                      key={s.id}
                      s={s}
                      mode={mode}
                      status={attendance[s.id] ?? "present"}
                      dailyStatus={dailyBase[s.id] ?? null}
                      onToggleDaily={() => toggleDaily(s.id)}
                      onSetStatus={(st) => setStatus(s.id, st)}
                      showSmsHint={mode === "daily" && isRegistrationClass}
                      onSmsClick={() => { setSmsReason("incident"); setSmsTarget(s); }}
                      canSms={isRegistrationClass && !!s.parent_phone}
                    />
                  ))}
                </div>
              )}
            </div>
            <div className="safe-bottom sticky bottom-0 z-10 -mx-3 mt-4 border-t border-border bg-card px-3 pt-3 sm:mx-0 sm:px-0">
              <Button onClick={submit} className="w-full" disabled={submitting}>
                {submitting ? "Saving..." : `Submit ${mode === "daily" ? "Daily Register" : "Period Register"}`}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {loaded && students.length === 0 && !isBlockedNonRegClass && (
        <p className="text-muted-foreground">No students selected.</p>
      )}

      {!loaded && !isExtraClass && classId && periodId && !isBlockedNonRegClass && !isRegDisabledToday && (
        <p className="text-muted-foreground">Select all filters to load students.</p>
      )}

      {smsTarget && smsTarget.parent_phone && (
        <SendSmsDialog
          open={!!smsTarget}
          onOpenChange={(o) => { if (!o) setSmsTarget(null); }}
          studentName={`${smsTarget.first_name} ${smsTarget.last_name}`}
          studentId={smsTarget.id}
          parentPhone={smsTarget.parent_phone}
          defaultReason={smsReason}
          date={date}
        />
      )}

      <AttendanceSuccess
        show={showSuccess}
        onDone={() => setShowSuccess(false)}
        absentCount={lastAbsentCount}
        totalCount={lastTotalCount}
      />
    </div>
  );
}

function StudentRow({
  s, mode, status, dailyStatus, onToggleDaily, onSetStatus, showSmsHint, onSmsClick, canSms,
}: {
  s: Student;
  mode: "daily" | "period";
  status: AttendanceStatus;
  dailyStatus: AttendanceStatus | null;
  onToggleDaily: () => void;
  onSetStatus: (status: AttendanceStatus) => void;
  showSmsHint: boolean;
  onSmsClick: () => void;
  canSms: boolean;
}) {
  const isPresent = status === "present";
  const statusClass =
    status === "present" ? "bg-success/10 text-success" :
    status === "late" ? "bg-amber-500/10 text-amber-700 dark:text-amber-400" :
    status === "excused" ? "bg-blue-500/10 text-blue-700 dark:text-blue-400" :
    "bg-destructive/10 text-destructive";
  const StatusIcon = status === "present" ? CheckCircle2 : status === "late" ? Clock3 : status === "excused" ? ShieldAlert : XCircle;

  return (
    <div
      className={`flex flex-col gap-3 rounded-lg border p-3 transition-colors sm:flex-row sm:items-center sm:justify-between sm:gap-3 ${
        status === "present" ? "hover:bg-muted/30" : status === "absent" ? "border-destructive/20 bg-destructive/5" : "border-amber-500/20 bg-amber-500/5"
      }`}
    >
      <div className="flex min-w-0 flex-1 items-start gap-3">
        {mode === "daily" ? (
          <Checkbox checked={isPresent} onCheckedChange={onToggleDaily} />
        ) : (
          <div className={`mt-0.5 flex h-8 w-8 items-center justify-center rounded-full ${statusClass}`}>
            <StatusIcon className="h-4 w-4" />
          </div>
        )}
        <div className="min-w-0 flex-1">
          <p className="break-words text-sm font-medium">{s.last_name}, {s.first_name}</p>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-mono text-xs text-muted-foreground">#{s.student_number}</span>
            {mode === "period" && dailyStatus && dailyStatus !== "present" && (
              <span className="inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                Daily: {STATUS_LABEL[dailyStatus]}
              </span>
            )}
            {mode === "period" && dailyStatus === null && (
              <span className="inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                Daily: not marked
              </span>
            )}
            {showSmsHint && status !== "present" && s.parent_phone && (
              <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                <MessageSquare className="h-3 w-3" /> SMS will be sent
              </span>
            )}
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 pl-8 sm:pl-0 sm:justify-end">
        {mode === "period" && (
          <Select value={status} onValueChange={(v) => onSetStatus(v as AttendanceStatus)}>
            <SelectTrigger className="h-8 w-[150px] text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="present">Present</SelectItem>
              <SelectItem value="absent">Absent (lesson)</SelectItem>
              <SelectItem value="excused">Excused</SelectItem>
              <SelectItem value="late">Late (lesson)</SelectItem>
            </SelectContent>
          </Select>
        )}
        {canSms && (
          <Button
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs text-muted-foreground hover:text-primary"
            onClick={(e) => { e.stopPropagation(); onSmsClick(); }}
            title="Send SMS to parent"
          >
            <MessageSquare className="h-3.5 w-3.5 mr-1" /> SMS
          </Button>
        )}
        <span className={`inline-flex min-h-8 items-center justify-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${statusClass}`}>
          <StatusIcon className="h-3 w-3" />
          {STATUS_LABEL[status]}
        </span>
      </div>
    </div>
  );
}
