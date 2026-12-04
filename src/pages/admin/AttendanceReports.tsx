import { useEffect, useState, useMemo } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { format } from "date-fns";
import { CheckCircle2, XCircle, ChevronDown, ChevronRight, School, Users, ClipboardList, Clock, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";

interface AttRecord {
  id: string; date: string; status: string; studentName: string;
  className: string; classId: string; periodId: string; periodName: string; teacherEmail: string;
}

interface MarkerInfo { teacher: string; subject: string; periodLabel: string; periodKey: string }

interface ClassGroup {
  classId: string; className: string;
  markers: MarkerInfo[];
  records: AttRecord[];
  present: number; absent: number;
}

// Period color palette — each period gets a distinct accent
const PERIOD_COLORS: Record<string, { bg: string; text: string; border: string; dot: string }> = {
  Reg: { bg: "bg-primary/10", text: "text-primary", border: "border-primary/30", dot: "bg-primary" },
  P1: { bg: "bg-sky-500/10", text: "text-sky-600 dark:text-sky-400", border: "border-sky-500/30", dot: "bg-sky-500" },
  P2: { bg: "bg-violet-500/10", text: "text-violet-600 dark:text-violet-400", border: "border-violet-500/30", dot: "bg-violet-500" },
  P3: { bg: "bg-emerald-500/10", text: "text-emerald-600 dark:text-emerald-400", border: "border-emerald-500/30", dot: "bg-emerald-500" },
  P4: { bg: "bg-amber-500/10", text: "text-amber-600 dark:text-amber-400", border: "border-amber-500/30", dot: "bg-amber-500" },
  P5: { bg: "bg-rose-500/10", text: "text-rose-600 dark:text-rose-400", border: "border-rose-500/30", dot: "bg-rose-500" },
  P6: { bg: "bg-cyan-500/10", text: "text-cyan-600 dark:text-cyan-400", border: "border-cyan-500/30", dot: "bg-cyan-500" },
};
const periodKey = (name: string) => name.toLowerCase().includes("registration") ? "Reg" : name.replace("Period ", "P");

export default function AttendanceReports() {
  const { roles } = useAuth();
  const { toast } = useToast();
  const isAdmin = roles.includes("admin");
  const [overriding, setOverriding] = useState<string | null>(null);
  const [records, setRecords] = useState<AttRecord[]>([]);
  const [classes, setClasses] = useState<{ id: string; name: string }[]>([]);
  const [filterClass, setFilterClass] = useState("all");
  const [dateFrom, setDateFrom] = useState(format(new Date(), "yyyy-MM-dd"));
  const [dateTo, setDateTo] = useState(format(new Date(), "yyyy-MM-dd"));
  const [openClasses, setOpenClasses] = useState<Set<string>>(new Set());
  const [activeTab, setActiveTab] = useState<string>("all");

  // Map: classId -> periodName -> array of { teacher, subject }
  const [markedByClassPeriod, setMarkedByClassPeriod] = useState<Record<string, Record<string, { teacher: string; subject: string }[]>>>({});

  async function load() {
    const [{ data: cl }, { data: students }, { data: periods }, { data: profiles }, { data: subjects }, { data: cst }] = await Promise.all([
      supabase.from("classes").select("id, name"),
      supabase.from("students").select("id, first_name, last_name, class_id"),
      supabase.from("periods").select("id, name"),
      supabase.from("profiles").select("user_id, email, full_name"),
      supabase.from("subjects").select("id, name"),
      supabase.from("class_subject_teachers").select("class_id, subject_id, teacher_id"),
    ]);
    setClasses((cl || []).sort((a, b) => a.name.localeCompare(b.name)));

    let q = supabase.from("attendance_records").select("*").gte("date", dateFrom).lte("date", dateTo);
    if (filterClass !== "all") q = q.eq("class_id", filterClass);
    const { data: att } = await q;

    // Lookup: classId+teacherId -> subject name (joined via class_subject_teachers)
    const subjectByClassTeacher: Record<string, string> = {};
    (cst || []).forEach((row) => {
      const subj = subjects?.find((s) => s.id === row.subject_id);
      if (!subj) return;
      const key = `${row.class_id}|${row.teacher_id}`;
      subjectByClassTeacher[key] = subjectByClassTeacher[key]
        ? `${subjectByClassTeacher[key]}/${subj.name}`
        : subj.name;
    });

    // Derive teachers who actually marked the register, grouped by class + period
    const periodNameById: Record<string, string> = {};
    (periods || []).forEach((p) => { periodNameById[p.id] = p.name; });
    const setByClassPeriod: Record<string, Record<string, Map<string, string>>> = {};
    (att || []).forEach((a) => {
      const p = profiles?.find((pr) => pr.user_id === a.teacher_id);
      const name = p?.full_name || p?.email;
      if (!name) return;
      const periodName = periodNameById[a.period_id] || "";
      const isReg = periodName.toLowerCase().includes("registration");
      const subject = isReg ? "" : (subjectByClassTeacher[`${a.class_id}|${a.teacher_id}`] || "");
      if (!setByClassPeriod[a.class_id]) setByClassPeriod[a.class_id] = {};
      if (!setByClassPeriod[a.class_id][periodName]) setByClassPeriod[a.class_id][periodName] = new Map();
      setByClassPeriod[a.class_id][periodName].set(name, subject);
    });
    const teacherByClassPeriod: Record<string, Record<string, { teacher: string; subject: string }[]>> = {};
    Object.entries(setByClassPeriod).forEach(([cid, periodMap]) => {
      teacherByClassPeriod[cid] = {};
      Object.entries(periodMap).forEach(([pname, m]) => {
        teacherByClassPeriod[cid][pname] = Array.from(m.entries()).map(([teacher, subject]) => ({ teacher, subject }));
      });
    });
    setMarkedByClassPeriod(teacherByClassPeriod);

    const mapped = (att || []).map((a) => ({
      id: a.id,
      date: a.date,
      status: a.status,
      classId: a.class_id,
      periodId: a.period_id,
      studentName: (() => { const s = students?.find((s) => s.id === a.student_id); return s ? `${s.last_name}, ${s.first_name}` : ""; })(),
      className: cl?.find((c) => c.id === a.class_id)?.name || "",
      periodName: periods?.find((p) => p.id === a.period_id)?.name || "",
      teacherEmail: profiles?.find((p) => p.user_id === a.teacher_id)?.full_name || profiles?.find((p) => p.user_id === a.teacher_id)?.email || "",
    }));
    setRecords(mapped);
  }

  useEffect(() => { load(); }, [filterClass, dateFrom, dateTo]);

  const filteredRecords = useMemo(() => {
    if (activeTab === "all") return records;
    if (activeTab === "registration") return records.filter((r) => r.periodName.toLowerCase().includes("registration"));
    // Specific period name like "Period 1"
    return records.filter((r) => r.periodName === activeTab);
  }, [records, activeTab]);

  const summary = useMemo(() => ({
    present: filteredRecords.filter((r) => r.status === "present").length,
    absent: filteredRecords.filter((r) => r.status === "absent").length,
  }), [filteredRecords]);

  const classGroups = useMemo<ClassGroup[]>(() => {
    const map = new Map<string, ClassGroup>();
    for (const r of filteredRecords) {
      if (!map.has(r.classId)) {
        const periodMap = markedByClassPeriod[r.classId] || {};
        const markers: MarkerInfo[] = [];
        const collect = (pname: string) => {
          const arr = periodMap[pname] || [];
          const pk = periodKey(pname);
          arr.forEach(({ teacher, subject }) => {
            markers.push({ teacher, subject, periodLabel: pk, periodKey: pk });
          });
        };
        if (activeTab === "all") {
          Object.keys(periodMap).sort().forEach(collect);
        } else if (activeTab === "registration") {
          const key = Object.keys(periodMap).find((k) => k.toLowerCase().includes("registration"));
          if (key) collect(key);
        } else {
          if (periodMap[activeTab]) collect(activeTab);
        }
        map.set(r.classId, { classId: r.classId, className: r.className, markers, records: [], present: 0, absent: 0 });
      }
      const g = map.get(r.classId)!;
      g.records.push(r);
      if (r.status === "absent") g.absent++; else g.present++;
    }
    return Array.from(map.values()).sort((a, b) => a.className.localeCompare(b.className));
  }, [filteredRecords, markedByClassPeriod, activeTab]);

  const tabCounts = useMemo(() => {
    const counts: Record<string, number> = { all: records.length, registration: 0 };
    for (let i = 1; i <= 6; i++) counts[`Period ${i}`] = 0;
    for (const r of records) {
      if (r.periodName.toLowerCase().includes("registration")) counts.registration++;
      else if (counts[r.periodName] !== undefined) counts[r.periodName]++;
    }
    return counts;
  }, [records]);

  async function markPresent(recordId: string) {
    if (!isAdmin) return;
    setOverriding(recordId);
    const { error } = await supabase
      .from("attendance_records")
      .update({ status: "present" })
      .eq("id", recordId);
    setOverriding(null);
    if (error) {
      toast({ title: "Could not update", description: error.message, variant: "destructive" });
      return;
    }
    setRecords((prev) => prev.map((r) => (r.id === recordId ? { ...r, status: "present" } : r)));
    toast({ title: "Marked present", description: "Attendance overridden by admin." });
  }

  function toggleClass(classId: string) {
    setOpenClasses((prev) => {
      const next = new Set(prev);
      if (next.has(classId)) next.delete(classId); else next.add(classId);
      return next;
    });
  }

  return (
    <div className="animate-fade-in">
      <div className="mb-8">
        <h1 className="text-2xl font-bold tracking-tight">Attendance Reports</h1>
        <p className="mt-1 text-sm text-muted-foreground">View and filter attendance records</p>
      </div>

      <div className="mb-5 flex flex-col sm:flex-row flex-wrap items-start sm:items-end gap-3">
        <div className="space-y-1.5 w-full sm:w-auto">
          <Label className="text-xs font-medium">Class</Label>
          <Select value={filterClass} onValueChange={setFilterClass}>
            <SelectTrigger className="w-full sm:w-44"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Classes</SelectItem>
              {classes.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5 w-full sm:w-auto">
          <Label className="text-xs font-medium">From</Label>
          <Input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="w-full sm:w-40" />
        </div>
        <div className="space-y-1.5 w-full sm:w-auto">
          <Label className="text-xs font-medium">To</Label>
          <Input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="w-full sm:w-40" />
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="mb-5">
        <TabsList className="grid w-full grid-cols-4 sm:grid-cols-8 h-auto p-1 gap-1">
          <TabsTrigger value="all" className="flex flex-col sm:flex-row items-center gap-1 text-xs px-2 py-1.5">
            <Users className="h-3.5 w-3.5" />
            <span>All</span>
            <Badge variant="secondary" className="text-[10px] h-4 px-1">{tabCounts.all}</Badge>
          </TabsTrigger>
          <TabsTrigger value="registration" className="flex flex-col sm:flex-row items-center gap-1 text-xs px-2 py-1.5">
            <ClipboardList className="h-3.5 w-3.5" />
            <span>Reg</span>
            <Badge variant="secondary" className="text-[10px] h-4 px-1">{tabCounts.registration}</Badge>
          </TabsTrigger>
          {[1, 2, 3, 4, 5, 6].map((n) => {
            const c = PERIOD_COLORS[`P${n}`];
            return (
              <TabsTrigger
                key={n}
                value={`Period ${n}`}
                className={`flex flex-col sm:flex-row items-center gap-1 text-xs px-2 py-1.5 data-[state=active]:${c.bg} data-[state=active]:${c.text} data-[state=active]:border data-[state=active]:${c.border}`}
              >
                <Clock className={`h-3.5 w-3.5 ${c.text}`} />
                <span>P{n}</span>
                <Badge variant="secondary" className="text-[10px] h-4 px-1">{tabCounts[`Period ${n}`] || 0}</Badge>
              </TabsTrigger>
            );
          })}
        </TabsList>
      </Tabs>

      <div className="mb-5 grid grid-cols-2 gap-4">
        <Card className="border-success/20 bg-gradient-to-br from-success/10 to-success/5 shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm text-muted-foreground">
              <CheckCircle2 className="h-4 w-4 text-success" /> Present
            </CardTitle>
          </CardHeader>
          <CardContent><p className="text-3xl font-bold tracking-tight text-success">{summary.present}</p></CardContent>
        </Card>
        <Card className="border-destructive/20 bg-gradient-to-br from-destructive/10 to-destructive/5 shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm text-muted-foreground">
              <XCircle className="h-4 w-4 text-destructive" /> Absent
            </CardTitle>
          </CardHeader>
          <CardContent><p className="text-3xl font-bold tracking-tight text-destructive">{summary.absent}</p></CardContent>
        </Card>
      </div>

      {classGroups.length === 0 ? (
        <Card className="shadow-sm">
          <CardContent className="py-12 text-center text-muted-foreground">
            <School className="mx-auto mb-2 h-8 w-8 opacity-30" />
            No records found for the selected filters
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {classGroups.map((g) => {
            const isOpen = openClasses.has(g.classId);
            return (
              <Card key={g.classId} className="shadow-sm overflow-hidden border-l-4 border-l-primary/60">
                <Collapsible open={isOpen} onOpenChange={() => toggleClass(g.classId)}>
                  <CollapsibleTrigger className="w-full">
                    <div className="flex flex-col gap-2 px-4 py-3 hover:bg-muted/30 transition-colors cursor-pointer">
                      <div className="flex items-center gap-3">
                        {isOpen ? <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" /> : <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />}
                        <School className="h-4 w-4 text-primary shrink-0" />
                        <span className="font-semibold text-sm">{g.className}</span>
                        <div className="ml-auto flex items-center gap-2">
                          <Badge className="border-success/30 bg-success/10 text-success hover:bg-success/20 gap-1 text-xs">
                            <CheckCircle2 className="h-3 w-3" /> {g.present}
                          </Badge>
                          <Badge variant="secondary" className="bg-destructive/10 text-destructive hover:bg-destructive/20 gap-1 text-xs">
                            <XCircle className="h-3 w-3" /> {g.absent}
                          </Badge>
                          <Badge variant="outline" className="gap-1 text-xs">
                            <Users className="h-3 w-3" /> {g.records.length}
                          </Badge>
                        </div>
                      </div>
                      {g.markers.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 pl-7">
                          {g.markers.map((m, i) => {
                            const c = PERIOD_COLORS[m.periodKey] || PERIOD_COLORS.Reg;
                            return (
                              <span
                                key={`${m.periodKey}-${m.teacher}-${i}`}
                                className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium ${c.bg} ${c.text} ${c.border}`}
                              >
                                <span className={`inline-block h-1.5 w-1.5 rounded-full ${c.dot}`} />
                                <span className="font-semibold">{m.periodLabel}</span>
                                <span className="opacity-90">{m.teacher}</span>
                                {m.subject && (
                                  <span className="rounded-sm bg-background/70 px-1 py-0.5 text-[10px] font-semibold uppercase tracking-wide">
                                    {m.subject}
                                  </span>
                                )}
                              </span>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </CollapsibleTrigger>
                  <CollapsibleContent>
                    <div className="overflow-x-auto border-t">
                      <Table>
                        <TableHeader>
                          <TableRow className="bg-muted/30">
                            <TableHead className="font-semibold text-xs">Date</TableHead>
                            <TableHead className="font-semibold text-xs">Student</TableHead>
                            <TableHead className="font-semibold text-xs">Period</TableHead>
                            <TableHead className="font-semibold text-xs">Status</TableHead>
                            <TableHead className="font-semibold text-xs hidden sm:table-cell">Teacher</TableHead>
                            {isAdmin && <TableHead className="font-semibold text-xs text-right">Override</TableHead>}
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {g.records
                            .sort((a, b) => a.date.localeCompare(b.date) || a.studentName.localeCompare(b.studentName))
                            .map((r) => (
                            <TableRow key={r.id} className="transition-colors hover:bg-muted/20">
                              <TableCell className="font-mono text-xs">{r.date}</TableCell>
                              <TableCell className="text-sm font-medium">{r.studentName}</TableCell>
                              <TableCell className="text-sm">{r.periodName}</TableCell>
                              <TableCell>
                                <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${r.status === "absent" ? "bg-destructive/10 text-destructive" : "bg-success/10 text-success"}`}>
                                  {r.status === "absent" ? <XCircle className="h-3 w-3" /> : <CheckCircle2 className="h-3 w-3" />}
                                  {r.status}
                                </span>
                              </TableCell>
                              <TableCell className="text-xs text-muted-foreground hidden sm:table-cell">{r.teacherEmail}</TableCell>
                              {isAdmin && (
                                <TableCell className="text-right">
                                  {r.status === "absent" ? (
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      className="h-7 gap-1 text-xs"
                                      disabled={overriding === r.id}
                                      onClick={() => markPresent(r.id)}
                                    >
                                      <ShieldCheck className="h-3 w-3 text-success" />
                                      {overriding === r.id ? "Saving..." : "Mark Present"}
                                    </Button>
                                  ) : (
                                    <span className="text-[11px] text-muted-foreground">—</span>
                                  )}
                                </TableCell>
                              )}
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  </CollapsibleContent>
                </Collapsible>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
