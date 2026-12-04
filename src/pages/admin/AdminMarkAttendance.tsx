import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { format } from "date-fns";
import { CheckCircle2, XCircle, ShieldCheck, CalendarDays, BookOpen, Clock3, ShieldAlert } from "lucide-react";
import AttendanceSuccess from "@/components/teacher/AttendanceSuccess";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getCurrentPeriodId, formatTimeRange, type PeriodWithTime } from "@/lib/periodTime";
import { findTimetableEntry, weekdayOfDate, type TimetableEntry } from "@/lib/timetable";

interface Student {
  id: string;
  first_name: string;
  last_name: string;
  student_number: string;
  parent_phone?: string;
}

interface TeacherOption {
  userId: string;
  fullName: string;
  email: string;
}

interface PeriodRow extends PeriodWithTime {
  id: string;
  name: string;
  sort_order: number;
  is_roll_call?: boolean;
}

type AttendanceStatus = "present" | "absent" | "late" | "excused";
const STATUS_LABEL: Record<AttendanceStatus, string> = { present: "Present", absent: "Absent", late: "Late", excused: "Excused" };

export default function AdminMarkAttendance() {
  const { user } = useAuth();
  const { toast } = useToast();

  const [mode, setMode] = useState<"daily" | "period">("daily");
  const [autoSelected, setAutoSelected] = useState(false);
  const autoInit = useRef(false);

  const [allClasses, setAllClasses] = useState<{ id: string; name: string }[]>([]);
  const [classTeachers, setClassTeachers] = useState<TeacherOption[]>([]);
  const [periods, setPeriods] = useState<PeriodRow[]>([]);
  const [registrationPeriodId, setRegistrationPeriodId] = useState<string | null>(null);
  const [timetableEntries, setTimetableEntries] = useState<TimetableEntry[]>([]);
  const [subjectNames, setSubjectNames] = useState<Map<string, string>>(new Map());

  const [classId, setClassId] = useState("");
  const [teacherId, setTeacherId] = useState("");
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

  const [showSuccess, setShowSuccess] = useState(false);
  const [lastAbsentCount, setLastAbsentCount] = useState(0);
  const [lastTotalCount, setLastTotalCount] = useState(0);

  const periodOptions = useMemo(() => {
    if (mode === "daily") {
      return periods.filter((p) => p.is_roll_call || p.id === registrationPeriodId);
    }
    return periods.filter((p) => !(p.is_roll_call || p.id === registrationPeriodId));
  }, [mode, periods, registrationPeriodId]);

  useEffect(() => {
    async function init() {
      const [{ data: cl }, { data: p }, { data: tt }, { data: subj }] = await Promise.all([
        supabase.from("classes").select("id, name").order("sort_order"),
        supabase.from("periods").select("id, name, sort_order, start_time, end_time, is_roll_call").order("sort_order"),
        supabase.from("timetable_entries").select("id, teacher_id, period_id, class_id, subject_id, weekday"),
        supabase.from("subjects").select("id, name"),
      ]);
      setAllClasses(cl || []);
      setTimetableEntries((tt || []) as TimetableEntry[]);
      setSubjectNames(new Map(((subj || []) as { id: string; name: string }[]).map((s) => [s.id, s.name])));
      const pRows = (p || []) as PeriodRow[];
      setPeriods(pRows);
      const regPeriod = pRows.find((pr) => pr.is_roll_call) || pRows.find((pr) => pr.name.toLowerCase().includes("registration"));
      if (regPeriod) {
        setRegistrationPeriodId(regPeriod.id);
        setPeriodId(regPeriod.id);
      }
    }
    init();
  }, []);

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
      setPeriodId(currentId || periodOptions[0]?.id || "");
      setLoaded(false);
    }
  }, [mode, periods, periodOptions, periodId, registrationPeriodId]);

  useEffect(() => {
    if (!classId) { setClassTeachers([]); setTeacherId(""); return; }
    async function loadTeachers() {
      const { data: ct } = await supabase
        .from("class_teachers")
        .select("user_id")
        .eq("class_id", classId);
      const teacherIds = ct?.map((c) => c.user_id) || [];
      if (teacherIds.length === 0) { setClassTeachers([]); setTeacherId(""); return; }

      const { data: profiles } = await supabase
        .from("profiles")
        .select("user_id, full_name, email")
        .in("user_id", teacherIds);

      const list = (profiles || []).map((p) => ({
        userId: p.user_id,
        fullName: p.full_name || "Unknown",
        email: p.email || "",
      }));
      setClassTeachers(list);
      if (list.length === 1) {
        setTeacherId(list[0].userId);
      } else {
        setTeacherId("");
      }
    }
    loadTeachers();
  }, [classId]);

  const normalizeStatus = (s: string | null | undefined): AttendanceStatus => {
    if (s === "absent" || s === "late" || s === "excused") return s;
    return "present";
  };

  useEffect(() => {
    if (!classId || !periodId || !teacherId || !date) { setLoaded(false); return; }
    async function loadStudents() {
      const { data: stu } = await supabase
        .from("students")
        .select("id, first_name, last_name, student_number, parent_phone")
        .eq("class_id", classId)
        .eq("status", "active")
        .order("last_name");
      const list = (stu || []) as Student[];
      setStudents(list);

      const [{ data: existing }, dailyRes] = await Promise.all([
        supabase.from("attendance_records")
          .select("id, student_id, status, lesson_subject, lesson_note")
          .eq("class_id", classId)
          .eq("period_id", periodId)
          .eq("date", date)
          .eq("teacher_id", teacherId),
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
        list.forEach((s) => { if (!(s.id in dailyMap)) dailyMap[s.id] = null; });
      }
      setDailyBase(dailyMap);

      // The teacher's timetable slot for this day+period: the lesson name it
      // carries pre-fills the lesson field when there is nothing saved yet.
      const ttEntry = findTimetableEntry(timetableEntries, weekdayOfDate(date), periodId);
      const ttSubject =
        ttEntry && ttEntry.class_id === classId && ttEntry.teacher_id === teacherId
          ? subjectNames.get(ttEntry.subject_id) || ""
          : "";

      const att: Record<string, AttendanceStatus> = {};
      const ids: Record<string, string> = {};
      const existingRows = (existing || []) as any[];
      if (existingRows.length > 0) {
        existingRows.forEach((r) => { att[r.student_id] = normalizeStatus(r.status); ids[r.student_id] = r.id; });
        if (mode === "period") {
          setLessonSubject(existingRows[0].lesson_subject || ttSubject);
          setLessonNote(existingRows[0].lesson_note || "");
        } else {
          setLessonSubject(""); setLessonNote("");
        }
      } else {
        if (mode === "period") {
          list.forEach((s) => { att[s.id] = dailyMap[s.id] ?? "present"; });
          setLessonSubject(ttSubject);
          setLessonNote("");
        } else {
          list.forEach((s) => { att[s.id] = "present"; });
          setLessonSubject(""); setLessonNote("");
        }
      }
      list.forEach((s) => { if (!att[s.id]) att[s.id] = mode === "period" ? (dailyMap[s.id] ?? "present") : "present"; });
      setAttendance(att);
      setExistingRecords(ids);
      setLoaded(true);
    }
    loadStudents();
  }, [classId, periodId, teacherId, date, mode, registrationPeriodId, timetableEntries, subjectNames]);

  function setStatus(studentId: string, status: AttendanceStatus) {
    setAttendance((prev) => ({ ...prev, [studentId]: status }));
  }
  function toggleDaily(studentId: string) {
    setAttendance((prev) => ({ ...prev, [studentId]: prev[studentId] === "present" ? "absent" : "present" }));
  }
  function markAll(status: AttendanceStatus) {
    const next: Record<string, AttendanceStatus> = {};
    students.forEach((s) => { next[s.id] = status; });
    setAttendance(next);
  }

  async function submit() {
    if (!user || !classId || !periodId || !teacherId) return;
    if (mode === "period" && !lessonSubject.trim()) {
      toast({ title: "Lesson required", description: "Please enter the lesson/subject for this period register.", variant: "destructive" });
      return;
    }
    setSubmitting(true);

    const hasExisting = Object.keys(existingRecords).length > 0;
    const lessonFields = mode === "period"
      ? { lesson_subject: lessonSubject.trim(), lesson_note: lessonNote.trim() || null }
      : { lesson_subject: null, lesson_note: null };

    if (hasExisting) {
      const updates = students.map((s) =>
        supabase.from("attendance_records").update({ status: attendance[s.id] ?? "present", ...lessonFields }).eq("id", existingRecords[s.id])
      );
      await Promise.all(updates);
    } else {
      const rows = students.map((s) => ({
        student_id: s.id,
        class_id: classId,
        period_id: periodId,
        date,
        status: attendance[s.id] ?? "present",
        teacher_id: teacherId,
        ...lessonFields,
      }));
      const { error } = await supabase.from("attendance_records").insert(rows as any);
      if (error) {
        toast({ title: "Error", description: error.message, variant: "destructive" });
        setSubmitting(false);
        return;
      }
    }

    const exceptions = students.filter((s) => (attendance[s.id] ?? "present") !== "present");
    if (mode === "daily" && exceptions.length > 0) {
      const withPhone = exceptions.filter((s) => s.parent_phone).length;
      if (withPhone > 0) {
        toast({ title: `${withPhone} absence SMS${withPhone > 1 ? "s" : ""} queued`, description: "Parents will be notified in the daily 10:10 batch." });
      }
    }

    setLastAbsentCount(exceptions.length);
    setLastTotalCount(students.length);
    setShowSuccess(true);
    setSubmitting(false);
  }

  const exceptionCount = students.filter((s) => (attendance[s.id] ?? "present") !== "present").length;
  const selectedTeacher = classTeachers.find((t) => t.userId === teacherId);
  const selectedPeriod = periods.find((p) => p.id === periodId);
  const dailyMarked = mode === "period" && students.length > 0 && Object.values(dailyBase).some((v) => v !== null);

  return (
    <div className="animate-fade-in">
      <div className="mb-6">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-6 w-6 text-primary" />
          <h1 className="text-2xl font-bold tracking-tight">Admin – Attendance</h1>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          Mark daily roll-call and period registers separately on behalf of a teacher. Period registers capture the lesson and only exceptions, prefilled from the daily register.
        </p>
      </div>

      <Tabs value={mode} onValueChange={(v) => { setMode(v as "daily" | "period"); setLoaded(false); setAutoSelected(false); }} className="mb-4">
        <TabsList className="grid w-full max-w-md grid-cols-2">
          <TabsTrigger value="daily" className="gap-2"><CalendarDays className="h-4 w-4" /> Daily Register</TabsTrigger>
          <TabsTrigger value="period" className="gap-2"><BookOpen className="h-4 w-4" /> Period Register</TabsTrigger>
        </TabsList>
      </Tabs>

      <Alert className="mb-4 border-primary/20 bg-primary/5">
        <ShieldCheck className="h-4 w-4 text-primary" />
        <AlertDescription className="text-sm">
          You are marking attendance as an <strong>administrator</strong>. The record will be saved under the selected teacher's name.
        </AlertDescription>
      </Alert>

      {autoSelected && selectedPeriod && (
        <Alert className="mb-4">
          <AlertDescription>
            Auto-selected for current time: <strong>{selectedPeriod.name}</strong>
            {selectedPeriod.start_time && selectedPeriod.end_time ? ` (${formatTimeRange(selectedPeriod.start_time, selectedPeriod.end_time)})` : ""}. You can change it if needed.
          </AlertDescription>
        </Alert>
      )}

      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1.5">
          <Label className="text-xs font-medium">Class</Label>
          <Select value={classId} onValueChange={(v) => { setClassId(v); setLoaded(false); }}>
            <SelectTrigger className="w-full"><SelectValue placeholder="Select class" /></SelectTrigger>
            <SelectContent>
              {allClasses.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs font-medium">Teacher</Label>
          <Select value={teacherId} onValueChange={setTeacherId} disabled={classTeachers.length === 0}>
            <SelectTrigger className="w-full">
              <SelectValue placeholder={classTeachers.length === 0 ? "No teacher assigned" : "Select teacher"} />
            </SelectTrigger>
            <SelectContent>
              {classTeachers.map((t) => (
                <SelectItem key={t.userId} value={t.userId}>{t.fullName}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs font-medium">{mode === "daily" ? "Daily register period" : "Period"}</Label>
          <Select value={periodId} onValueChange={(v) => { setPeriodId(v); setLoaded(false); }} disabled={mode === "daily" && !!registrationPeriodId}>
            <SelectTrigger className="w-full"><SelectValue placeholder="Select period" /></SelectTrigger>
            <SelectContent>
              {(periodOptions.length > 0 ? periodOptions : periods).map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.name}{p.start_time && p.end_time ? ` (${formatTimeRange(p.start_time, p.end_time)})` : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs font-medium">Date</Label>
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-full" />
        </div>
      </div>

      {mode === "daily" && !registrationPeriodId && (
        <Alert variant="destructive" className="mb-4">
          <AlertDescription>No daily roll-call period is configured. Set one in Periods to use the daily register.</AlertDescription>
        </Alert>
      )}

      {mode === "period" && loaded && !dailyMarked && (
        <Alert className="mb-4">
          <AlertDescription>Daily register not found for this date/class. Defaults to present — mark exceptions as needed once registration is recorded.</AlertDescription>
        </Alert>
      )}

      {classId && classTeachers.length === 0 && (
        <Alert variant="destructive" className="mb-4">
          <AlertDescription>No registration teacher is assigned to this class. Please assign a teacher first.</AlertDescription>
        </Alert>
      )}

      {loaded && students.length > 0 && (
        <Card className="shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between gap-3 flex-wrap">
            <CardTitle className="text-lg">
              {mode === "daily" ? "Daily Register (Roll call)" : "Period Register (Lesson)"} — {Object.keys(existingRecords).length > 0 ? "Edit" : "New"}
              <span className="ml-2 text-sm font-normal text-muted-foreground">({exceptionCount} {mode === "daily" ? "absent" : "exception"}{exceptionCount === 1 ? "" : "s"})</span>
            </CardTitle>
            {selectedTeacher && (
              <span className="text-xs text-muted-foreground">On behalf of: <strong>{selectedTeacher.fullName}</strong></span>
            )}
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
                  <Textarea value={lessonNote} onChange={(e) => setLessonNote(e.target.value)} placeholder="Optional note for this period" rows={2} />
                </div>
                <p className="text-xs text-muted-foreground sm:col-span-2">Prefilled from daily register. Mark only lesson exceptions (absent in lesson, excused, late). Present at registration means at school unless marked excused.</p>
              </div>
            )}
            {mode === "daily" && (
              <div className="mb-3 flex flex-wrap gap-2">
                <Button variant="outline" size="sm" onClick={() => markAll("present")} className="gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-success" /> Mark All Present
                </Button>
                <Button variant="outline" size="sm" onClick={() => markAll("absent")} className="gap-1.5">
                  <XCircle className="h-3.5 w-3.5 text-destructive" /> Mark All Absent
                </Button>
              </div>
            )}
            <div className="space-y-2">
              {students.map((s) => {
                const status = attendance[s.id] ?? "present";
                const statusClass = status === "present" ? "bg-success/10 text-success" : status === "late" ? "bg-amber-500/10 text-amber-700 dark:text-amber-400" : status === "excused" ? "bg-blue-500/10 text-blue-700 dark:text-blue-400" : "bg-destructive/10 text-destructive";
                const StatusIcon = status === "present" ? CheckCircle2 : status === "late" ? Clock3 : status === "excused" ? ShieldAlert : XCircle;
                return (
                  <div
                    key={s.id}
                    className={`flex flex-col gap-3 rounded-lg border p-3 transition-colors sm:flex-row sm:items-center sm:justify-between sm:gap-3 ${status === "present" ? "hover:bg-muted/30" : status === "absent" ? "border-destructive/20 bg-destructive/5" : "border-amber-500/20 bg-amber-500/5"}`}
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      {mode === "daily" ? (
                        <Checkbox checked={status === "present"} onCheckedChange={() => toggleDaily(s.id)} />
                      ) : (
                        <div className={`mt-0.5 flex h-8 w-8 items-center justify-center rounded-full ${statusClass}`}>
                          <StatusIcon className="h-4 w-4" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="break-words text-sm font-medium">{s.last_name}, {s.first_name}</p>
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span className="font-mono text-xs text-muted-foreground">#{s.student_number}</span>
                          {mode === "period" && dailyBase[s.id] && dailyBase[s.id] !== "present" && (
                            <span className="inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">Daily: {STATUS_LABEL[dailyBase[s.id] as AttendanceStatus]}</span>
                          )}
                          {mode === "period" && dailyBase[s.id] === null && (
                            <span className="inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">Daily: not marked</span>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pl-8 sm:pl-0 sm:justify-end">
                      {mode === "period" && (
                        <Select value={status} onValueChange={(v) => setStatus(s.id, v as AttendanceStatus)}>
                          <SelectTrigger className="h-8 w-[150px] text-xs"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="present">Present</SelectItem>
                            <SelectItem value="absent">Absent (lesson)</SelectItem>
                            <SelectItem value="excused">Excused</SelectItem>
                            <SelectItem value="late">Late (lesson)</SelectItem>
                          </SelectContent>
                        </Select>
                      )}
                      <span className={`inline-flex min-h-8 items-center justify-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${statusClass}`}>
                        <StatusIcon className="h-3 w-3" />
                        {STATUS_LABEL[status]}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="safe-bottom sticky bottom-0 z-10 -mx-3 mt-4 border-t border-border bg-card px-3 pt-3 sm:mx-0 sm:px-0">
              <Button onClick={submit} className="w-full" disabled={submitting}>
                {submitting ? "Saving..." : `Submit ${mode === "daily" ? "Daily Register" : "Period Register"}`}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {loaded && students.length === 0 && <p className="text-muted-foreground">No students in this class.</p>}
      {!loaded && classId && periodId && teacherId && <p className="text-muted-foreground">Loading students...</p>}

      <AttendanceSuccess
        show={showSuccess}
        onDone={() => setShowSuccess(false)}
        absentCount={lastAbsentCount}
        totalCount={lastTotalCount}
      />
    </div>
  );
}
