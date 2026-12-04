import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "sonner";
import { format, isToday } from "date-fns";
import { Clock3, Trash2, X, CheckCircle2, CalendarDays, Users, Timer, Phone, ClipboardList } from "lucide-react";
import { cn } from "@/lib/utils";

interface ClassRow { id: string; name: string }
interface StudentRow { id: string; first_name: string; last_name: string; student_number: string; class_id: string; parent_phone: string | null }
interface LateRow {
  id: string;
  student_id: string;
  arrival_time: string;
  reason: string | null;
  incident_date: string;
  created_at: string;
  studentName?: string;
  className?: string;
  parentPhone?: string | null;
  prefect_id?: string;
  loggedByName?: string;
}

function nowTime() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

const QUICK_REASONS = [
  "Missed transport",
  "Overslept",
  "Doctor's appointment",
  "Family emergency",
  "Traffic",
  "No reason given",
];

export default function LateComers() {
  const { user } = useAuth();
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [logs, setLogs] = useState<LateRow[]>([]);

  const [classIds, setClassIds] = useState<string[]>([]);
  const [studentIds, setStudentIds] = useState<string[]>([]);
  const [studentSearch, setStudentSearch] = useState("");
  const [reason, setReason] = useState("");
  const [arrivalTime, setArrivalTime] = useState(nowTime());
  const [incidentDate, setIncidentDate] = useState(format(new Date(), "yyyy-MM-dd"));
  const [submitting, setSubmitting] = useState(false);
  const [todayOnly, setTodayOnly] = useState(true);

  useEffect(() => { if (user) loadAll(); }, [user]);

  async function loadAll() {
    const [{ data: cls }, { data: stu }] = await Promise.all([
      supabase.from("classes").select("id, name").order("sort_order"),
      supabase.from("students").select("id, first_name, last_name, student_number, class_id, parent_phone").order("last_name"),
    ]);
    setClasses(cls || []);
    setStudents(stu || []);
    await loadLogs(stu || [], cls || []);
  }

  async function loadLogs(stu: StudentRow[], cls: ClassRow[]) {
    if (!user) return;
    const { data } = await supabase
      .from("late_comers")
      .select("*")
      .order("incident_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(200);
    const rows = data || [];
    const prefectIds = Array.from(new Set(rows.map((r) => r.prefect_id)));
    const { data: profs } = prefectIds.length
      ? await supabase.from("profiles").select("user_id, full_name, email").in("user_id", prefectIds)
      : { data: [] as any[] };
    const pMap = new Map((profs || []).map((p: any) => [p.user_id, p.full_name || p.email || "Unknown"]));
    const sMap = new Map(stu.map((s) => [s.id, s]));
    const cMap = new Map(cls.map((c) => [c.id, c.name]));
    setLogs(
      rows.map((d) => {
        const s = sMap.get(d.student_id);
        return {
          ...d,
          studentName: s ? `${s.first_name} ${s.last_name} (${s.student_number})` : "Unknown",
          className: s ? cMap.get(s.class_id) || "—" : "—",
          parentPhone: s?.parent_phone ?? null,
          loggedByName: pMap.get(d.prefect_id) || "Unknown",
        };
      })
    );
  }

  const filteredStudents = useMemo(() => {
    if (classIds.length === 0) return [];
    const list = students.filter((s) => classIds.includes(s.class_id));
    const q = studentSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter((s) => `${s.first_name} ${s.last_name} ${s.student_number}`.toLowerCase().includes(q));
  }, [classIds, students, studentSearch]);

  const selectedStudents = useMemo(() => students.filter((s) => studentIds.includes(s.id)), [studentIds, students]);

  function toggleClass(id: string) {
    setClassIds((prev) => {
      const next = prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id];
      setStudentIds((sids) => sids.filter((sid) => {
        const stu = students.find((s) => s.id === sid);
        return stu && next.includes(stu.class_id);
      }));
      return next;
    });
  }
  function toggleStudent(id: string) {
    setStudentIds((prev) => prev.includes(id) ? prev.filter((s) => s !== id) : [...prev, id]);
  }
  function selectAllVisibleStudents() {
    const ids = filteredStudents.map((s) => s.id);
    setStudentIds((prev) => Array.from(new Set([...prev, ...ids])));
  }
  function clearStudents() { setStudentIds([]); }

  const todaysLogs = useMemo(() => logs.filter((l) => isToday(new Date(l.incident_date))), [logs]);
  const todayCount = todaysLogs.length;
  const visibleLogs = todayOnly ? todaysLogs : logs;

  async function submit() {

    if (!user) return;
    if (studentIds.length === 0) return toast.error("Please select at least one learner");
    if (!arrivalTime) return toast.error("Please enter the arrival time");
    setSubmitting(true);

    // Check for existing entries on this date for any selected learner
    const { data: existing } = await supabase
      .from("late_comers")
      .select("student_id, prefect_id, arrival_time, created_at")
      .eq("incident_date", incidentDate)
      .in("student_id", studentIds);

    const dupMap = new Map((existing || []).map((e: any) => [e.student_id, e]));
    const dupIds = studentIds.filter((id) => dupMap.has(id));
    const freshIds = studentIds.filter((id) => !dupMap.has(id));

    if (dupIds.length > 0) {
      const prefIds = Array.from(new Set(Array.from(dupMap.values()).map((e: any) => e.prefect_id)));
      const { data: profs } = await supabase
        .from("profiles")
        .select("user_id, full_name, email")
        .in("user_id", prefIds);
      const pMap = new Map((profs || []).map((p: any) => [p.user_id, p.full_name || p.email || "Unknown"]));
      const sMap = new Map(students.map((s) => [s.id, s]));
      dupIds.forEach((sid) => {
        const e: any = dupMap.get(sid);
        const stu = sMap.get(sid);
        const name = stu ? `${stu.first_name} ${stu.last_name}` : "Learner";
        const by = pMap.get(e.prefect_id) || "another prefect";
        const when = `${e.arrival_time?.slice(0,5)} on ${format(new Date(incidentDate), "PP")}`;
        toast.error(`${name} already logged late`, {
          description: `Logged by ${by} at ${when}. Duplicates are not allowed.`,
          duration: 7000,
        });
      });
    }

    if (freshIds.length === 0) {
      setSubmitting(false);
      return;
    }

    const rows = freshIds.map((sid) => ({
      student_id: sid,
      prefect_id: user.id,
      arrival_time: arrivalTime,
      reason: reason.trim() || null,
      incident_date: incidentDate,
    }));
    const { error } = await supabase.from("late_comers").insert(rows);
    setSubmitting(false);
    if (error) return toast.error(error.message);
    toast.success(`Logged ${rows.length} late comer${rows.length > 1 ? "s" : ""}`);
    setStudentIds([]);
    setReason("");
    setArrivalTime(nowTime());
    await loadLogs(students, classes);
  }

  async function remove(id: string) {
    const { error } = await supabase.from("late_comers").delete().eq("id", id);
    if (error) return toast.error(error.message);
    toast.success("Entry removed");
    await loadLogs(students, classes);
  }

  return (
    <div className="space-y-6">
      <div className="relative overflow-hidden rounded-2xl border bg-gradient-to-br from-primary/15 via-primary/5 to-transparent p-6 sm:p-8">

        <div className="absolute -right-10 -top-10 h-40 w-40 rounded-full bg-primary/10 blur-3xl" />
        <div className="relative flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-lg shadow-primary/20">
              <Clock3 className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Late Comers</h1>
              <p className="text-sm text-muted-foreground mt-1">Record students arriving late to school.</p>
            </div>
          </div>
          <div className="flex gap-3">
            <div className="rounded-xl border bg-card/60 backdrop-blur px-4 py-3 min-w-[110px]">
              <div className="text-xs text-muted-foreground flex items-center gap-1.5"><CalendarDays className="h-3.5 w-3.5" /> Today</div>
              <div className="text-2xl font-bold">{todayCount}</div>
            </div>
            <div className="rounded-xl border bg-card/60 backdrop-blur px-4 py-3 min-w-[110px]">
              <div className="text-xs text-muted-foreground flex items-center gap-1.5"><Users className="h-3.5 w-3.5" /> Total</div>
              <div className="text-2xl font-bold">{logs.length}</div>
            </div>
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-3 border-2">
          <CardHeader className="border-b bg-muted/30">
            <CardTitle className="text-base flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-md bg-primary/15 text-primary text-xs font-bold">1</span>
              New entry
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-5 pt-6">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Date</Label>
                <Input type="date" value={incidentDate} onChange={(e) => setIncidentDate(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label className="flex items-center justify-between">
                  Arrival
                  <button type="button" onClick={() => setArrivalTime(nowTime())} className="text-[11px] text-primary hover:underline">Now</button>
                </Label>
                <Input type="time" value={arrivalTime} onChange={(e) => setArrivalTime(e.target.value)} />
              </div>
            </div>

            {/* CLASSES — multi-select */}
            <div className="space-y-2">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <Label className="flex items-center gap-1.5">
                  <Users className="h-4 w-4 text-primary" />
                  Classes <span className="text-xs text-muted-foreground font-normal">(pick one or more)</span>
                </Label>
                {classIds.length > 0 && (
                  <Badge variant="secondary" className="text-[11px]">{classIds.length} class{classIds.length > 1 ? "es" : ""} selected</Badge>
                )}
              </div>
              <div className="flex flex-wrap gap-2 rounded-md border bg-muted/20 p-2 max-h-40 overflow-y-auto">
                {classes.length === 0 && <span className="text-xs text-muted-foreground p-2">No classes available</span>}
                {classes.map((c) => {
                  const active = classIds.includes(c.id);
                  return (
                    <button type="button" key={c.id} onClick={() => toggleClass(c.id)}
                      className={cn("rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                        active ? "bg-primary text-primary-foreground border-primary" : "bg-background hover:bg-muted border-border")}>
                      {c.name}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* STUDENTS — multi-select */}
            <div className="space-y-2">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <Label className="flex items-center gap-1.5">
                  <ClipboardList className="h-4 w-4 text-primary" />
                  Learners <span className="text-xs text-muted-foreground font-normal">(pick one or more)</span>
                </Label>
                <div className="flex items-center gap-2">
                  {studentIds.length > 0 && (
                    <Badge variant="secondary" className="text-[11px]">{studentIds.length} learner{studentIds.length > 1 ? "s" : ""}</Badge>
                  )}
                  {filteredStudents.length > 0 && (
                    <Button type="button" variant="ghost" size="sm" onClick={selectAllVisibleStudents} className="h-7 px-2 text-xs">Select all</Button>
                  )}
                  {studentIds.length > 0 && (
                    <Button type="button" variant="ghost" size="sm" onClick={clearStudents} className="h-7 px-2 text-xs">
                      <X className="h-3 w-3 mr-1" /> Clear
                    </Button>
                  )}
                </div>
              </div>
              <Input
                placeholder={classIds.length === 0 ? "Pick a class first" : "Search learners by name or accession number..."}
                value={studentSearch}
                onChange={(e) => setStudentSearch(e.target.value)}
                disabled={classIds.length === 0}
              />
              <div className="rounded-md border bg-muted/20 p-2 max-h-56 overflow-y-auto space-y-1">
                {classIds.length === 0 ? (
                  <p className="text-xs text-muted-foreground text-center py-4">Select at least one class to see learners</p>
                ) : filteredStudents.length === 0 ? (
                  <p className="text-xs text-muted-foreground text-center py-4">No learners match your search</p>
                ) : (
                  filteredStudents.map((s) => {
                    const checked = studentIds.includes(s.id);
                    const className = classes.find((c) => c.id === s.class_id)?.name;
                    return (
                      <label key={s.id}
                        className={cn("flex items-center gap-2 rounded-md border p-2 cursor-pointer transition-colors text-sm",
                          checked ? "border-primary bg-primary/5" : "border-transparent hover:bg-muted/50")}>
                        <Checkbox checked={checked} onCheckedChange={() => toggleStudent(s.id)} />
                        <span className="flex-1 truncate">
                          {s.last_name}, {s.first_name}{" "}
                          <span className="text-xs text-muted-foreground">({s.student_number})</span>
                        </span>
                        <span className="text-[10px] text-muted-foreground shrink-0">{className}</span>
                      </label>
                    );
                  })
                )}
              </div>
            </div>

            <div className="space-y-2">
              <Label>Quick reasons</Label>
              <div className="flex flex-wrap gap-2">
                {QUICK_REASONS.map((q) => {
                  const active = reason === q;
                  return (
                    <button key={q} type="button" onClick={() => setReason(q)}
                      className={`text-xs px-3 py-1.5 rounded-full border transition-colors ${
                        active ? "bg-primary text-primary-foreground border-primary" : "bg-muted/50 hover:bg-muted border-border"
                      }`}>
                      {q}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <Label>Reason (optional)</Label>
              <Textarea placeholder="Additional notes..." value={reason} onChange={(e) => setReason(e.target.value)} rows={3} />
            </div>

            <Button onClick={submit} disabled={submitting} size="lg" className="w-full sm:w-auto">
              <CheckCircle2 className="h-4 w-4" />
              {submitting ? "Saving..." : `Log ${studentIds.length || ""} late comer${studentIds.length === 1 ? "" : "s"}`.trim()}
            </Button>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader className="border-b bg-muted/30 space-y-3">
            <CardTitle className="text-base flex items-center justify-between">
              <span>Recent entries</span>
              <Badge variant="secondary">{visibleLogs.length}</Badge>
            </CardTitle>
            <div className="flex gap-1 rounded-lg bg-muted p-1">
              <button type="button" onClick={() => setTodayOnly(true)}
                className={`flex-1 text-xs font-medium px-3 py-1.5 rounded-md transition-colors ${
                  todayOnly ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>
                Today ({todayCount})
              </button>
              <button type="button" onClick={() => setTodayOnly(false)}
                className={`flex-1 text-xs font-medium px-3 py-1.5 rounded-md transition-colors ${
                  !todayOnly ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>
                All ({logs.length})
              </button>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            {visibleLogs.length === 0 ? (
              <div className="p-8 text-center">
                <Clock3 className="h-10 w-10 text-muted-foreground/40 mx-auto mb-3" />
                <p className="text-sm text-muted-foreground">{todayOnly ? "No late comers logged today." : "No entries yet."}</p>
              </div>
            ) : (
              <div className="max-h-[600px] overflow-y-auto divide-y">
                {visibleLogs.map((log) => (
                  <div key={log.id} className="flex items-start justify-between gap-3 p-4 hover:bg-muted/30 transition-colors">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <div className="font-semibold text-sm">{log.studentName}</div>
                        {log.className && <Badge variant="outline" className="text-[10px] h-5">{log.className}</Badge>}
                      </div>
                      <div className="text-sm text-muted-foreground mt-1 flex items-center gap-1.5">
                        <Timer className="h-3.5 w-3.5" />
                        Arrived <span className="font-semibold text-foreground">{log.arrival_time?.slice(0,5)}</span>
                      </div>
                      {log.parentPhone ? (
                        <a href={`tel:${log.parentPhone}`} className="text-xs mt-1 flex items-center gap-1.5 text-primary hover:underline font-medium">
                          <Phone className="h-3 w-3" /> {log.parentPhone}
                        </a>
                      ) : (
                        <div className="text-xs text-muted-foreground/60 mt-1 flex items-center gap-1.5">
                          <Phone className="h-3 w-3" /> No parent number
                        </div>
                      )}
                      {log.reason && <div className="text-xs text-muted-foreground mt-1 italic">"{log.reason}"</div>}
                      <div className="text-xs text-muted-foreground/70 mt-1.5 flex items-center gap-2 flex-wrap">
                        <span className="flex items-center gap-1"><CalendarDays className="h-3 w-3" />{format(new Date(log.incident_date), "PP")}</span>
                        {log.loggedByName && <span className="flex items-center gap-1">· Logged by <span className="font-medium text-foreground">{log.loggedByName}</span></span>}
                      </div>
                    </div>
                    <Button variant="ghost" size="icon" onClick={() => remove(log.id)} aria-label="Delete">
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
