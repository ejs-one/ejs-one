import { useEffect, useMemo, useState } from "react";
import * as XLSX from "xlsx";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AlertTriangle, ArrowUpRight, Download, GraduationCap, Loader2, Upload, UserCheck } from "lucide-react";

type StudentRow = {
  id: string;
  first_name: string;
  last_name: string;
  student_number: string;
  class_id: string | null;
  status: string;
};

type ClassRow = { id: string; name: string; sort_order: number };

type PromotionRow = {
  student_id: string;
  to_class_id: string | null;
  to_status: "active" | "graduated";
  notes?: string;
};

function gradeFromClassName(name: string): number | null {
  const m = name.match(/^(\d+)/);
  return m ? parseInt(m[1], 10) : null;
}

export default function LearnerPromotions() {
  const { toast } = useToast();
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [promoting, setPromoting] = useState(false);
  const [sourceClassId, setSourceClassId] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("active");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [academicYear, setAcademicYear] = useState("");
  const [targetClassId, setTargetClassId] = useState<string>("__unassigned__");
  const [importNote, setImportNote] = useState<string | null>(null);
  const [importRows, setImportRows] = useState<Record<string, string>[]>([]);

  async function load() {
    setLoading(true);
    const [{ data: cls, error: cErr }, { data: sts, error: sErr }] = await Promise.all([
      supabase.from("classes").select("id, name, sort_order").order("sort_order"),
      supabase.from("students").select("id, first_name, last_name, student_number, class_id, status").order("last_name"),
    ]);
    if (cErr) toast({ title: "Could not load classes", description: cErr.message, variant: "destructive" });
    if (sErr) toast({ title: "Could not load students", description: sErr.message, variant: "destructive" });
    setClasses((cls || []) as ClassRow[]);
    setStudents((sts || []) as StudentRow[]);
    setLoading(false);
  }

  useEffect(() => { void load(); }, []);

  const classById = useMemo(() => new Map(classes.map((c) => [c.id, c])), [classes]);
  const grades = useMemo(() => {
    const set = new Set<number>();
    for (const c of classes) {
      const g = gradeFromClassName(c.name);
      if (g !== null) set.add(g);
    }
    return [...set].sort((a, b) => a - b);
  }, [classes]);
  const highestGrade = grades.length ? grades[grades.length - 1] : null;

  const filteredStudents = useMemo(() => {
    return students.filter((s) => {
      if (statusFilter !== "all" && s.status !== statusFilter) return false;
      if (sourceClassId !== "all" && s.class_id !== sourceClassId) return false;
      return true;
    });
  }, [students, statusFilter, sourceClassId]);

  const selectedStudents = useMemo(() => filteredStudents.filter((s) => selected.has(s.id)), [filteredStudents, selected]);

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    if (selectedStudents.length === filteredStudents.length && filteredStudents.length > 0) setSelected(new Set());
    else setSelected(new Set(filteredStudents.map((s) => s.id)));
  }

  function destinationForStudent(s: StudentRow): PromotionRow {
    const cls = s.class_id ? classById.get(s.class_id) : null;
    const grade = cls ? gradeFromClassName(cls.name) : null;
    const isHighest = grade !== null && highestGrade !== null && grade === highestGrade;
    if (isHighest) return { student_id: s.id, to_class_id: null, to_status: "graduated", notes: "Graduated / archived" };
    const toClass = targetClassId === "__unassigned__" ? null : targetClassId;
    return { student_id: s.id, to_class_id: toClass, to_status: "active", notes: "Promoted to next grade" };
  }

  async function runPromotion(rows: PromotionRow[], label: string) {
    if (rows.length === 0) return;
    setPromoting(true);
    const { data, error } = await supabase.rpc("promote_students", {
      p_promotions: rows as any,
      p_academic_year: academicYear.trim() || null,
    });
    setPromoting(false);
    if (error) {
      toast({ title: "Promotion failed", description: error.message, variant: "destructive" });
      return;
    }
    const result = data as { promoted?: number; graduated?: number } | null;
    toast({ title: label, description: `${result?.promoted ?? rows.length} learner(s) updated${result?.graduated ? `, ${result.graduated} graduated` : ""}.` });
    setSelected(new Set());
    await load();
  }

  async function promoteSelected() { await runPromotion(selectedStudents.map(destinationForStudent), "Learners promoted"); }
  async function graduateSelected() {
    await runPromotion(selectedStudents.map((s) => ({ student_id: s.id, to_class_id: null, to_status: "graduated" as const, notes: "Graduated / archived" })), "Learners graduated");
  }
  async function promoteIndividual(s: StudentRow) { await runPromotion([destinationForStudent(s)], "Learner promoted"); }

  function exportPromotionTemplate() {
    const rows = filteredStudents.map((s) => {
      const cls = s.class_id ? classById.get(s.class_id) : null;
      return { student_number: s.student_number, first_name: s.first_name, last_name: s.last_name, current_class: cls?.name || "", status: s.status, to_class: "", to_status: "active", notes: "" };
    });
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Promotions");
    XLSX.writeFile(wb, "learner-promotion-template.xlsx");
  }

  async function handleImportFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: "array" });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const json = XLSX.utils.sheet_to_json<Record<string, string>>(ws, { defval: "" });
      setImportRows(json);
      setImportNote(`Loaded ${json.length} row(s) from ${file.name}. SA-SAMS promotion format is not wired yet — review the columns and I can map them once you confirm the file format.`);
    } catch (err) {
      toast({ title: "Could not read file", description: err instanceof Error ? err.message : "Unknown error", variant: "destructive" });
    } finally {
      e.target.value = "";
    }
  }

  const destinationClasses = useMemo(() => {
    if (sourceClassId === "all") return classes;
    const src = classById.get(sourceClassId);
    const g = src ? gradeFromClassName(src.name) : null;
    if (g === null) return classes;
    const next = classes.filter((c) => gradeFromClassName(c.name) === g + 1);
    return next.length > 0 ? next : classes;
  }, [classes, classById, sourceClassId]);

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Learner Promotions</h1>
        <p className="mt-1 text-sm text-muted-foreground">Promote learners to the next grade, assign classes later, or graduate Grade 12 learners. Admin only.</p>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card><CardHeader className="pb-2"><CardDescription>Active learners</CardDescription></CardHeader><CardContent><p className="text-2xl font-semibold">{students.filter((s) => s.status === "active").length}</p></CardContent></Card>
        <Card><CardHeader className="pb-2"><CardDescription>Graduated</CardDescription></CardHeader><CardContent><p className="text-2xl font-semibold">{students.filter((s) => s.status === "graduated").length}</p></CardContent></Card>
        <Card><CardHeader className="pb-2"><CardDescription>Selected</CardDescription></CardHeader><CardContent><p className="text-2xl font-semibold">{selected.size}</p></CardContent></Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Promotion settings</CardTitle>
          <CardDescription>Choose who to promote, where to place them, and the academic year label for the audit record.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-4">
          <div className="space-y-2">
            <Label>Source class</Label>
            <Select value={sourceClassId} onValueChange={(v) => { setSourceClassId(v); setSelected(new Set()); }}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All classes</SelectItem>
                {classes.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Status filter</Label>
            <Select value={statusFilter} onValueChange={(v) => { setStatusFilter(v); setSelected(new Set()); }}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="graduated">Graduated</SelectItem>
                <SelectItem value="archived">Archived</SelectItem>
                <SelectItem value="all">All statuses</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Destination class</Label>
            <Select value={targetClassId} onValueChange={setTargetClassId}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__unassigned__">Unassigned (assign later)</SelectItem>
                {destinationClasses.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Academic year label</Label>
            <Input value={academicYear} onChange={(e) => setAcademicYear(e.target.value)} placeholder="2026 → 2027" />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-4">
          <div>
            <CardTitle className="text-base">Learners</CardTitle>
            <CardDescription>{highestGrade !== null ? `Grade ${highestGrade} is treated as the highest grade and will be graduated when promoted.` : "Select learners to promote."}</CardDescription>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={exportPromotionTemplate}><Download className="mr-2 h-4 w-4" />Template</Button>
            <Button variant="outline" size="sm" onClick={graduateSelected} disabled={promoting || selected.size === 0}><GraduationCap className="mr-2 h-4 w-4" />Graduate selected</Button>
            <Button size="sm" onClick={promoteSelected} disabled={promoting || selected.size === 0}>
              {promoting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ArrowUpRight className="mr-2 h-4 w-4" />}Promote selected
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {loading ? <p className="text-sm text-muted-foreground">Loading learners…</p> : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-10"><Checkbox checked={filteredStudents.length > 0 && selected.size === filteredStudents.length} onCheckedChange={toggleAll} /></TableHead>
                    <TableHead>Student</TableHead>
                    <TableHead>Student #</TableHead>
                    <TableHead>Current class</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Promotion action</TableHead>
                    <TableHead className="w-28">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredStudents.map((s) => {
                    const cls = s.class_id ? classById.get(s.class_id) : null;
                    const dest = destinationForStudent(s);
                    const destClass = dest.to_class_id ? classById.get(dest.to_class_id) : null;
                    return (
                      <TableRow key={s.id}>
                        <TableCell><Checkbox checked={selected.has(s.id)} onCheckedChange={() => toggle(s.id)} /></TableCell>
                        <TableCell className="font-medium">{s.last_name}, {s.first_name}</TableCell>
                        <TableCell>{s.student_number}</TableCell>
                        <TableCell>{cls ? cls.name : <span className="text-muted-foreground">Unassigned</span>}</TableCell>
                        <TableCell><Badge variant={s.status === "active" ? "secondary" : s.status === "graduated" ? "outline" : "destructive"}>{s.status}</Badge></TableCell>
                        <TableCell>{dest.to_status === "graduated" ? <span className="text-sm">Graduate / archive</span> : <span className="text-sm">{destClass ? `Move to ${destClass.name}` : "Next grade, unassigned"}</span>}</TableCell>
                        <TableCell><Button variant="ghost" size="sm" disabled={promoting} onClick={() => void promoteIndividual(s)}><UserCheck className="mr-1 h-4 w-4" />Promote</Button></TableCell>
                      </TableRow>
                    );
                  })}
                  {filteredStudents.length === 0 && <TableRow><TableCell colSpan={7} className="py-8 text-center text-muted-foreground">No learners match the current filters.</TableCell></TableRow>}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2"><Upload className="h-4 w-4" />SA-SAMS promotion import</CardTitle>
          <CardDescription>SA-SAMS promotion format is not wired yet. Upload a sample export and I can map it; for now this previews the file so we can confirm columns.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex items-center gap-3"><Input type="file" accept=".csv,.xls,.xlsx" onChange={handleImportFile} className="max-w-md" /></div>
          {importNote && <div className="flex items-start gap-2 rounded-md border border-yellow-500/40 bg-yellow-500/10 p-3 text-sm"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-yellow-600" /><span>{importNote}</span></div>}
          {importRows.length > 0 && (
            <div className="max-h-64 overflow-auto rounded-md border">
              <Table>
                <TableHeader><TableRow>{Object.keys(importRows[0]).slice(0, 8).map((k) => <TableHead key={k}>{k}</TableHead>)}</TableRow></TableHeader>
                <TableBody>
                  {importRows.slice(0, 20).map((row, i) => (
                    <TableRow key={i}>{Object.keys(importRows[0]).slice(0, 8).map((k) => <TableCell key={k}>{String(row[k] ?? "")}</TableCell>)}</TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
