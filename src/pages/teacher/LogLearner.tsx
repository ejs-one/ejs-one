import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { format } from "date-fns";
import { BookX, AlertTriangle, LogOut as Bunk, ShieldAlert, ClipboardList, Trash2, Plus, Gavel, Info, MessageSquare, Users, X, Send } from "lucide-react";
import { cn } from "@/lib/utils";
import { Checkbox } from "@/components/ui/checkbox";
import { GRADE_META, getOffencesByGrade, getOffenceById, type OffenceGrade } from "@/data/annexureB";

type Category = "homework" | "behaviour" | "bunking" | "misconduct" | "other";

const CATEGORIES: { value: Category; label: string; icon: typeof BookX; color: string }[] = [
  { value: "homework", label: "Homework", icon: BookX, color: "text-blue-500" },
  { value: "behaviour", label: "Behaviour", icon: AlertTriangle, color: "text-amber-500" },
  { value: "bunking", label: "Bunking", icon: Bunk, color: "text-rose-500" },
  { value: "misconduct", label: "Misconduct", icon: ShieldAlert, color: "text-red-600" },
  { value: "other", label: "Other", icon: ClipboardList, color: "text-muted-foreground" },
];

interface ClassOption { id: string; name: string }
interface StudentOption { id: string; first_name: string; last_name: string; student_number: string; class_id: string; parent_phone: string | null }
interface LogRow {
  id: string;
  student_id: string;
  class_id: string;
  category: string;
  description: string;
  incident_date: string;
  created_at: string;
  studentName?: string;
  className?: string;
}

export default function LogLearner() {
  const { user, role } = useAuth();
  const isAdmin = role === "admin";
  const actorLabel = isAdmin ? "admin" : "teacher";
  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [students, setStudents] = useState<StudentOption[]>([]);
  const [logs, setLogs] = useState<LogRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [classIds, setClassIds] = useState<string[]>([]);
  const [studentIds, setStudentIds] = useState<string[]>([]);
  const [selectedCategories, setSelectedCategories] = useState<Category[]>([]);
  const [offenceGrade, setOffenceGrade] = useState<OffenceGrade | "">("");
  const [offenceId, setOffenceId] = useState<string>("");
  const [description, setDescription] = useState("");
  const [measuresTaken, setMeasuresTaken] = useState("");
  const [incidentDate, setIncidentDate] = useState(format(new Date(), "yyyy-MM-dd"));
  const [activeTab, setActiveTab] = useState<"all" | Category>("all");
  const [sendSms, setSendSms] = useState(false);
  const [smsMessage, setSmsMessage] = useState("");
  const [studentSearch, setStudentSearch] = useState("");

  const selectedOffence = useMemo(() => (offenceId ? getOffenceById(offenceId) : undefined), [offenceId]);
  const offencesForGrade = useMemo(
    () => (offenceGrade ? getOffencesByGrade(offenceGrade) : []),
    [offenceGrade]
  );

  useEffect(() => {
    if (!user) return;
    loadInitial();
  }, [user]);

  async function loadInitial() {
    setLoading(true);
    const { data: cls } = await supabase.from("classes").select("id, name").order("sort_order");
    setClasses(cls || []);
    const { data: st } = await supabase
      .from("students")
      .select("id, first_name, last_name, student_number, class_id, parent_phone")
      .order("last_name");
    setStudents(st || []);
    await loadLogs();
    setLoading(false);
  }

  async function loadLogs() {
    const { data } = await supabase
      .from("learner_logs")
      .select("id, student_id, class_id, category, description, incident_date, created_at")
      .eq("teacher_id", user!.id)
      .order("incident_date", { ascending: false })
      .order("created_at", { ascending: false });

    if (!data) { setLogs([]); return; }

    const studentIds = Array.from(new Set(data.map((l) => l.student_id)));
    const classIds = Array.from(new Set(data.map((l) => l.class_id)));
    const [{ data: studs }, { data: cls }] = await Promise.all([
      studentIds.length ? supabase.from("students").select("id, first_name, last_name, student_number").in("id", studentIds) : Promise.resolve({ data: [] as any[] }),
      classIds.length ? supabase.from("classes").select("id, name").in("id", classIds) : Promise.resolve({ data: [] as any[] }),
    ]);
    const sMap = new Map((studs || []).map((s: any) => [s.id, `${s.first_name} ${s.last_name} (${s.student_number})`]));
    const cMap = new Map((cls || []).map((c: any) => [c.id, c.name]));
    setLogs(data.map((l) => ({ ...l, studentName: sMap.get(l.student_id), className: cMap.get(l.class_id) })));
  }

  const filteredStudents = useMemo(() => {
    if (classIds.length === 0) return [];
    const list = students.filter((s) => classIds.includes(s.class_id));
    const q = studentSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter((s) =>
      `${s.first_name} ${s.last_name} ${s.student_number}`.toLowerCase().includes(q)
    );
  }, [classIds, students, studentSearch]);

  const selectedStudents = useMemo(
    () => students.filter((s) => studentIds.includes(s.id)),
    [studentIds, students]
  );

  const studentsWithPhone = useMemo(
    () => selectedStudents.filter((s) => s.parent_phone && s.parent_phone.trim().length > 0),
    [selectedStudents]
  );

  function toggleClass(id: string) {
    setClassIds((prev) => {
      const next = prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id];
      // drop students whose class is no longer selected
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

  function clearStudents() {
    setStudentIds([]);
  }

  async function handleSubmit() {
    if (classIds.length === 0 || studentIds.length === 0 || !description.trim()) {
      toast.error("Select at least one class, one student, and add a description");
      return;
    }
    if (!measuresTaken.trim()) {
      toast.error("Please describe the measures you took");
      return;
    }
    if (selectedCategories.length === 0) {
      toast.error("Select at least one category");
      return;
    }
    if (!offenceGrade || !selectedOffence) {
      toast.error("Select an Annexure B offence grade and specific offence");
      return;
    }
    if (sendSms && !smsMessage.trim()) {
      toast.error("Write the SMS message or turn off the SMS option");
      return;
    }
    setSubmitting(true);

    const finalDescription =
      `[Annexure B – ${GRADE_META[selectedOffence.grade].label}] ${selectedOffence.offence}\n` +
      `Recommended sanction: ${selectedOffence.sanction}\n\n` +
      `What happened: ${description.trim()}\n\n` +
      `Measures taken by ${actorLabel}: ${measuresTaken.trim()}`;

    // Build one row per (student × category)
    const rows = selectedStudents.flatMap((stu) =>
      selectedCategories.map((cat) => ({
        student_id: stu.id,
        teacher_id: user!.id,
        class_id: stu.class_id,
        category: cat,
        description: finalDescription,
        incident_date: incidentDate,
      }))
    );
    const { error } = await supabase.from("learner_logs").insert(rows);
    if (error) {
      setSubmitting(false);
      toast.error(error.message);
      return;
    }
    toast.success(
      `Logged ${rows.length} incident${rows.length > 1 ? "s" : ""} for ${selectedStudents.length} learner${selectedStudents.length > 1 ? "s" : ""}`
    );

    // Optional SMS broadcast
    if (sendSms && studentsWithPhone.length > 0) {
      const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
      const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
      const { data: sessionData } = await supabase.auth.getSession();
      const jwt = sessionData.session?.access_token;
      let sent = 0;
      let failed = 0;
      await Promise.all(
        studentsWithPhone.map(async (stu) => {
          const personalised = smsMessage
            .replace(/\{name\}/gi, `${stu.first_name} ${stu.last_name}`)
            .replace(/\{date\}/gi, incidentDate);
          try {
            const res = await fetch(`${SUPABASE_URL}/functions/v1/send-custom-sms`, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${jwt ?? SUPABASE_KEY}`,
                apikey: SUPABASE_KEY,
              },
              body: JSON.stringify({
                parent_phone: stu.parent_phone,
                message: personalised,
                student_id: stu.id,
                teacher_id: user!.id,
              }),
            });
            if (res.ok) sent++;
            else failed++;
          } catch {
            failed++;
          }
        })
      );
      if (sent > 0) toast.success(`SMS sent to ${sent} parent${sent > 1 ? "s" : ""}`);
      if (failed > 0) toast.error(`${failed} SMS failed to send`);
    } else if (sendSms && studentsWithPhone.length === 0) {
      toast.warning("None of the selected learners have a parent phone on file");
    }

    setSubmitting(false);
    setDescription("");
    setMeasuresTaken("");
    setStudentIds([]);
    setSelectedCategories([]);
    setOffenceGrade("");
    setOffenceId("");
    setSendSms(false);
    setSmsMessage("");
    await loadLogs();
  }

  async function handleDelete(id: string) {
    const { error } = await supabase.from("learner_logs").delete().eq("id", id);
    if (error) { toast.error(error.message); return; }
    toast.success("Log deleted");
    setLogs((prev) => prev.filter((l) => l.id !== id));
  }

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: logs.length };
    CATEGORIES.forEach((cat) => { c[cat.value] = logs.filter((l) => l.category === cat.value).length; });
    return c;
  }, [logs]);

  const visibleLogs = activeTab === "all" ? logs : logs.filter((l) => l.category === activeTab);

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div>
        <h1 className="text-2xl md:text-3xl font-bold">Log a Learner</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Record incidents: missed homework, behaviour issues, bunking, or misconduct.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <Plus className="h-5 w-5 text-primary" /> New Log Entry
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-4">
            {/* CLASSES — multi-select */}
            <div className="space-y-2">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <Label className="flex items-center gap-1.5">
                  <Users className="h-4 w-4 text-primary" />
                  Classes <span className="text-xs text-muted-foreground font-normal">(pick one or more)</span>
                </Label>
                {classIds.length > 0 && (
                  <Badge variant="secondary" className="text-[11px]">
                    {classIds.length} class{classIds.length > 1 ? "es" : ""} selected
                  </Badge>
                )}
              </div>
              <div className="flex flex-wrap gap-2 rounded-md border bg-muted/20 p-2 max-h-40 overflow-y-auto">
                {classes.length === 0 && (
                  <span className="text-xs text-muted-foreground p-2">No classes available</span>
                )}
                {classes.map((c) => {
                  const active = classIds.includes(c.id);
                  return (
                    <button
                      type="button"
                      key={c.id}
                      onClick={() => toggleClass(c.id)}
                      className={cn(
                        "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                        active
                          ? "bg-primary text-primary-foreground border-primary"
                          : "bg-background hover:bg-muted border-border"
                      )}
                    >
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
                  Students <span className="text-xs text-muted-foreground font-normal">(pick one or more)</span>
                </Label>
                <div className="flex items-center gap-2">
                  {studentIds.length > 0 && (
                    <Badge variant="secondary" className="text-[11px]">
                      {studentIds.length} learner{studentIds.length > 1 ? "s" : ""}
                    </Badge>
                  )}
                  {filteredStudents.length > 0 && (
                    <Button type="button" variant="ghost" size="sm" onClick={selectAllVisibleStudents} className="h-7 px-2 text-xs">
                      Select all
                    </Button>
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
                      <label
                        key={s.id}
                        className={cn(
                          "flex items-center gap-2 rounded-md border p-2 cursor-pointer transition-colors text-sm",
                          checked ? "border-primary bg-primary/5" : "border-transparent hover:bg-muted/50"
                        )}
                      >
                        <Checkbox checked={checked} onCheckedChange={() => toggleStudent(s.id)} />
                        <span className="flex-1 truncate">
                          {s.last_name}, {s.first_name}{" "}
                          <span className="text-xs text-muted-foreground">({s.student_number})</span>
                        </span>
                        <span className="text-[10px] text-muted-foreground shrink-0">{className}</span>
                        {!s.parent_phone && (
                          <span className="text-[10px] text-amber-500 shrink-0" title="No parent phone on file">no SMS</span>
                        )}
                      </label>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2 md:col-span-2">
              <Label>Categories <span className="text-xs text-muted-foreground font-normal">(select one or more)</span></Label>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                {CATEGORIES.map((c) => {
                  const checked = selectedCategories.includes(c.value);
                  return (
                    <label
                      key={c.value}
                      className={cn(
                        "flex items-center gap-2 rounded-md border p-2.5 cursor-pointer transition-colors",
                        checked ? "border-primary bg-primary/5" : "border-border hover:bg-muted/50"
                      )}
                    >
                      <Checkbox
                        checked={checked}
                        onCheckedChange={(v) =>
                          setSelectedCategories((prev) =>
                            v ? [...prev, c.value] : prev.filter((x) => x !== c.value)
                          )
                        }
                      />
                      <c.icon className={cn("h-4 w-4 shrink-0", c.color)} />
                      <span className="text-sm">{c.label}</span>
                    </label>
                  );
                })}
              </div>
            </div>
            <div className="space-y-2">
              <Label>Date of Incident</Label>
              <Input type="date" value={incidentDate} onChange={(e) => setIncidentDate(e.target.value)} max={format(new Date(), "yyyy-MM-dd")} />
            </div>
          </div>

          {/* Annexure B – Offence & Recommended Sanction */}
          <div className="rounded-lg border border-dashed bg-muted/30 p-3 sm:p-4 space-y-3">
            <div className="flex items-center gap-2">
              <Gavel className="h-4 w-4 text-primary" />
              <Label className="m-0">Annexure B – Offence & Recommended Sanction <span className="text-xs text-destructive font-normal">(required)</span></Label>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">Offence Grade</Label>
                <Select
                  value={offenceGrade ? String(offenceGrade) : ""}
                  onValueChange={(v) => {
                    setOffenceGrade(Number(v) as OffenceGrade);
                    setOffenceId("");
                  }}
                >
                  <SelectTrigger><SelectValue placeholder="Select grade (1-4)" /></SelectTrigger>
                  <SelectContent>
                    {([1, 2, 3, 4] as OffenceGrade[]).map((g) => (
                      <SelectItem key={g} value={String(g)}>
                        <span className={cn("font-medium", GRADE_META[g].color)}>{GRADE_META[g].label}</span>
                        <span className="text-muted-foreground ml-2 text-xs">{GRADE_META[g].description}</span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Specific Offence</Label>
                <Select value={offenceId} onValueChange={setOffenceId} disabled={!offenceGrade}>
                  <SelectTrigger>
                    <SelectValue placeholder={offenceGrade ? "Select offence" : "Pick grade first"} />
                  </SelectTrigger>
                  <SelectContent className="max-w-[90vw]">
                    {offencesForGrade.map((o) => (
                      <SelectItem key={o.id} value={o.id}>
                        <span className="text-sm">{o.offence}</span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            {selectedOffence && (
              <div className="rounded-md bg-primary/5 border border-primary/20 p-3 space-y-1.5">
                <div className="flex items-center gap-2">
                  <Info className="h-3.5 w-3.5 text-primary shrink-0" />
                  <span className="text-xs font-semibold text-primary uppercase tracking-wide">
                    Recommended Corrective Sanction
                  </span>
                </div>
                <p className="text-sm font-medium">{selectedOffence.offence}</p>
                <p className="text-sm text-muted-foreground leading-relaxed">{selectedOffence.sanction}</p>
              </div>
            )}
          </div>
          <div className="space-y-2">
            <Label>Description <span className="text-xs text-destructive font-normal">(what happened)</span></Label>
            <Textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe what happened..."
              rows={4}
              maxLength={1000}
            />
            <p className="text-xs text-muted-foreground text-right">{description.length}/1000</p>
          </div>
          <div className="space-y-2">
            <Label>Measures Taken by {isAdmin ? "Admin" : "Teacher"} <span className="text-xs text-destructive font-normal">(required)</span></Label>
            <Textarea
              value={measuresTaken}
              onChange={(e) => setMeasuresTaken(e.target.value)}
              placeholder="e.g. Verbal warning issued, parent contacted, detention assigned, learner sent to HOD..."
              rows={3}
              maxLength={1000}
            />
            <p className="text-xs text-muted-foreground text-right">{measuresTaken.length}/1000</p>
          </div>

          {/* SMS broadcast feature temporarily disabled */}

          <Button onClick={handleSubmit} disabled={submitting} className="w-full sm:w-auto">
            <Send className="mr-1.5 h-4 w-4" />
            {submitting
              ? "Saving..."
              : `Save log${studentIds.length > 1 ? "s" : ""}${sendSms ? " & send SMS" : ""}`}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">My Logs</CardTitle>
        </CardHeader>
        <CardContent>
          <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as any)}>
            <TabsList className="grid w-full grid-cols-3 sm:grid-cols-6 h-auto p-1 gap-1">
              <TabsTrigger value="all" className="flex flex-col sm:flex-row items-center gap-1.5 py-2">
                <ClipboardList className="h-4 w-4" />
                <span className="text-xs sm:text-sm">All</span>
                <Badge variant="secondary" className="text-[10px]">{counts.all}</Badge>
              </TabsTrigger>
              {CATEGORIES.map((cat) => (
                <TabsTrigger key={cat.value} value={cat.value} className="flex flex-col sm:flex-row items-center gap-1.5 py-2">
                  <cat.icon className={cn("h-4 w-4", cat.color)} />
                  <span className="text-xs sm:text-sm">{cat.label}</span>
                  <Badge variant="secondary" className="text-[10px]">{counts[cat.value]}</Badge>
                </TabsTrigger>
              ))}
            </TabsList>

            <TabsContent value={activeTab} className="mt-4">
              {loading ? (
                <p className="text-center text-muted-foreground py-8">Loading...</p>
              ) : visibleLogs.length === 0 ? (
                <p className="text-center text-muted-foreground py-8">No logs in this category.</p>
              ) : (
                <div className="space-y-3">
                  {visibleLogs.map((log) => {
                    const cat = CATEGORIES.find((c) => c.value === log.category);
                    const Icon = cat?.icon ?? ClipboardList;
                    return (
                      <div key={log.id} className="border rounded-lg p-4 bg-card">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2 mb-2">
                              <Badge variant="outline" className="gap-1">
                                <Icon className={cn("h-3 w-3", cat?.color)} />
                                {cat?.label ?? log.category}
                              </Badge>
                              <span className="text-sm font-semibold">{log.studentName}</span>
                              <span className="text-xs text-muted-foreground">• {log.className}</span>
                            </div>
                            <p className="text-sm text-foreground whitespace-pre-wrap break-words">{log.description}</p>
                            <p className="text-xs text-muted-foreground mt-2">
                              {format(new Date(log.incident_date), "PPP")}
                            </p>
                          </div>
                          <Button variant="ghost" size="icon" onClick={() => handleDelete(log.id)} className="text-destructive hover:text-destructive">
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>
    </div>
  );
}
