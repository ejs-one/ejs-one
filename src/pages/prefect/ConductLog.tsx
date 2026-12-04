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
import { FileWarning, X, CheckCircle2, CalendarDays, Users, ClipboardList, ShieldAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";

interface ClassRow { id: string; name: string }
interface StudentRow { id: string; first_name: string; last_name: string; student_number: string; class_id: string }
interface LogRow {
  id: string;
  student_id: string;
  category: string;
  description: string;
  incident_date: string;
  created_at: string;
  studentName?: string;
  className?: string;
}

// Prefect-only offences — strictly non-academic discipline inside school premises.
// Academic matters (homework, classwork, assignments, marks, classroom disruption)
// are intentionally EXCLUDED and remain teacher/admin-only.
const CATEGORIES = [
  { value: "late_coming", label: "Late coming" },
  { value: "incorrect_uniform", label: "Incorrect uniform" },
  { value: "noise_making", label: "Noise making" },
  { value: "littering", label: "Littering" },
  { value: "fighting", label: "Fighting", serious: true },
  { value: "disrespect", label: "Disrespectful behaviour" },
  { value: "bullying", label: "Bullying", serious: true },
  { value: "vaping_smoking", label: "Vaping / Smoking", serious: true },
  { value: "loitering", label: "Loitering" },
  { value: "running_in_passages", label: "Running in passages" },
  { value: "cellphone_misuse", label: "Cellphone misuse" },
  { value: "out_of_bounds", label: "Out-of-bound areas" },
  { value: "skipping_assembly", label: "Skipping assembly" },
  { value: "dangerous_behaviour", label: "Dangerous behaviour", serious: true },
  { value: "public_misconduct", label: "Public misconduct", serious: true },
  { value: "school_property_misuse", label: "School property misuse" },
  { value: "unauthorized_visitors", label: "Unauthorized visitors", serious: true },
  { value: "vandalism", label: "Vandalism", serious: true },
  { value: "foul_language", label: "Foul language" },
  { value: "other", label: "Other (non-academic)" },
];

export default function ConductLog() {
  const { user } = useAuth();
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [logs, setLogs] = useState<LogRow[]>([]);

  const [classIds, setClassIds] = useState<string[]>([]);
  const [studentIds, setStudentIds] = useState<string[]>([]);
  const [studentSearch, setStudentSearch] = useState("");
  const [categories, setCategories] = useState<string[]>([]);
  const [description, setDescription] = useState("");
  const [incidentDate, setIncidentDate] = useState(format(new Date(), "yyyy-MM-dd"));
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => { if (user) loadAll(); }, [user]);

  async function loadAll() {
    const [{ data: cls }, { data: stu }] = await Promise.all([
      supabase.from("classes").select("id, name").order("sort_order"),
      supabase.from("students").select("id, first_name, last_name, student_number, class_id").order("last_name"),
    ]);
    setClasses(cls || []);
    setStudents(stu || []);
    await loadLogs(stu || [], cls || []);
  }

  async function loadLogs(stu: StudentRow[], cls: ClassRow[]) {
    if (!user) return;
    const { data } = await supabase
      .from("learner_logs")
      .select("*")
      .eq("teacher_id", user.id)
      .order("created_at", { ascending: false })
      .limit(100);
    const sMap = new Map(stu.map((s) => [s.id, s]));
    const cMap = new Map(cls.map((c) => [c.id, c.name]));
    setLogs(
      (data || []).map((d) => {
        const s = sMap.get(d.student_id);
        return {
          ...d,
          studentName: s ? `${s.first_name} ${s.last_name} (${s.student_number})` : "Unknown",
          className: s ? cMap.get(s.class_id) || "—" : "—",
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

  const todayCount = useMemo(() => logs.filter((l) => isToday(new Date(l.incident_date))).length, [logs]);

  const [confirmOpen, setConfirmOpen] = useState(false);
  const selectedCategories = CATEGORIES.filter((c) => categories.includes(c.value));
  const isSerious = selectedCategories.some((c) => c.serious);

  function toggleCategory(value: string) {
    setCategories((prev) => prev.includes(value) ? prev.filter((v) => v !== value) : [...prev, value]);
  }

  function openConfirm() {
    if (!user) return;
    if (studentIds.length === 0) return toast.error("Please select at least one learner");
    if (categories.length === 0) return toast.error("Please select at least one offence");
    if (!description.trim()) return toast.error("Please describe the incident");
    setConfirmOpen(true);
  }

  async function submit() {
    if (!user) return;
    setConfirmOpen(false);
    setSubmitting(true);
    const rows = studentIds.flatMap((sid) => {
      const stu = students.find((s) => s.id === sid)!;
      return categories.map((cat) => ({
        student_id: sid,
        teacher_id: user.id,
        class_id: stu.class_id,
        category: cat,
        description: description.trim(),
        incident_date: incidentDate,
      }));
    });
    const { error } = await supabase.from("learner_logs").insert(rows);
    setSubmitting(false);
    if (error) return toast.error(error.message);
    toast.success(
      `Logged ${rows.length} incident${rows.length > 1 ? "s" : ""} across ${categories.length} offence${categories.length > 1 ? "s" : ""}` +
        (isSerious ? " — Admin has been notified." : "")
    );
    setStudentIds([]);
    setCategories([]);
    setDescription("");
    await loadLogs(students, classes);
  }



  return (
    <div className="space-y-6">
      <div className="relative overflow-hidden rounded-2xl border bg-gradient-to-br from-primary/15 via-primary/5 to-transparent p-6 sm:p-8">
        <div className="absolute -right-10 -top-10 h-40 w-40 rounded-full bg-primary/10 blur-3xl" />
        <div className="relative flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-lg shadow-primary/20">
              <FileWarning className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Conduct Log</h1>
              <p className="text-sm text-muted-foreground mt-1">Log learners for behaviour, disrespect, smoking and more.</p>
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
            <div className="space-y-2">
              <Label>Date of incident</Label>
              <Input type="date" value={incidentDate} onChange={(e) => setIncidentDate(e.target.value)} />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <Label>Offences <span className="text-xs text-muted-foreground font-normal">(pick one or more)</span></Label>
                {categories.length > 0 && (
                  <Badge variant="secondary" className="text-[11px]">{categories.length} selected</Badge>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {CATEGORIES.map((c) => {
                  const active = categories.includes(c.value);
                  return (
                    <button key={c.value} type="button" onClick={() => toggleCategory(c.value)}
                      className={cn("text-xs px-3 py-1.5 rounded-full border transition-colors",
                        active ? "bg-primary text-primary-foreground border-primary" : "bg-muted/50 hover:bg-muted border-border")}>
                      {c.label}{c.serious && active ? " ⚠" : ""}
                    </button>
                  );
                })}
              </div>
            </div>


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

            <div className="space-y-2">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <Label className="flex items-center gap-1.5">
                  <ClipboardList className="h-4 w-4 text-primary" />
                  Learners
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
              <Label>Description / notes</Label>
              <Textarea placeholder="Describe what happened..." value={description} onChange={(e) => setDescription(e.target.value)} rows={3} />
            </div>

            <Button onClick={openConfirm} disabled={submitting} size="lg" className="w-full sm:w-auto">
              <CheckCircle2 className="h-4 w-4" />
              {submitting ? "Saving..." : `Log ${studentIds.length || ""} incident${studentIds.length === 1 ? "" : "s"}`.trim()}
            </Button>
            {isSerious && (
              <p className="text-xs text-destructive flex items-center gap-1.5">
                <ShieldAlert className="h-3.5 w-3.5" />
                Serious offence — Admin will be notified automatically.
              </p>
            )}

          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader className="border-b bg-muted/30">
            <CardTitle className="text-base flex items-center justify-between">
              <span>Recent entries</span>
              <Badge variant="secondary">{logs.length}</Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {logs.length === 0 ? (
              <div className="p-8 text-center">
                <FileWarning className="h-10 w-10 text-muted-foreground/40 mx-auto mb-3" />
                <p className="text-sm text-muted-foreground">No entries yet.</p>
              </div>
            ) : (
              <div className="max-h-[600px] overflow-y-auto divide-y">
                {logs.map((log) => (
                  <div key={log.id} className="flex items-start gap-3 p-4 hover:bg-muted/30 transition-colors">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <div className="font-semibold text-sm">{log.studentName}</div>
                        {log.className && <Badge variant="outline" className="text-[10px] h-5">{log.className}</Badge>}
                        <Badge className="text-[10px] h-5 capitalize">{log.category.replace(/_/g, " ")}</Badge>
                        <Badge variant="secondary" className="text-[10px] h-5">Logged by: Prefect</Badge>
                      </div>
                      <div className="text-sm text-muted-foreground mt-1">{log.description}</div>
                      <div className="text-xs text-muted-foreground/70 mt-1.5 flex items-center gap-2">
                        <span className="flex items-center gap-1"><CalendarDays className="h-3 w-3" />{format(new Date(log.incident_date), "PP")}</span>
                        <span>•</span>
                        <span>{format(new Date(log.created_at), "p")}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirm submission</AlertDialogTitle>
            <AlertDialogDescription>
              You are about to log <strong>{studentIds.length}</strong> learner{studentIds.length === 1 ? "" : "s"} for
              {" "}<strong>{selectedCategories.map((c) => c.label).join(", ")}</strong> on {format(new Date(incidentDate), "PP")}.
              {isSerious && " This is a serious offence — Admin will be notified."}
              <br /><br />
              Once submitted, prefects cannot edit or delete this entry.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={submit}>Confirm & Submit</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
