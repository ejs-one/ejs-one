import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { useToast } from "@/hooks/use-toast";
import { Plus, Pencil, Trash2, FileSpreadsheet, Search, Users, BookOpen, UserCheck, Printer, Download } from "lucide-react";
import * as XLSX from "xlsx";
import BulkStudentImport from "@/components/admin/BulkStudentImport";
import AssignStudentTeacherSubject from "@/components/admin/AssignStudentTeacherSubject";

interface Student { id: string; first_name: string; last_name: string; student_number: string; class_id: string | null; parent_phone?: string; status?: string; }
interface ClassOption { id: string; name: string; }
interface SubjectOption { id: string; name: string; }

export default function StudentManagement() {
  const [students, setStudents] = useState<Student[]>([]);
  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [subjects, setSubjects] = useState<SubjectOption[]>([]);
  const [filterClass, setFilterClass] = useState<string>("all");
  const [filterNoPhone, setFilterNoPhone] = useState(false);
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [studentNumber, setStudentNumber] = useState("");
  const [classId, setClassId] = useState("");
  const [parentPhone, setParentPhone] = useState("");

  // Subject assignment state
  const [subjectOpen, setSubjectOpen] = useState(false);
  const [subjectStudent, setSubjectStudent] = useState<Student | null>(null);
  const [assignedSubjectIds, setAssignedSubjectIds] = useState<string[]>([]);
  const [savingSubjects, setSavingSubjects] = useState(false);

  // Assign to teacher+subject state
  const [teacherSubjectOpen, setTeacherSubjectOpen] = useState(false);
  const [teacherSubjectStudent, setTeacherSubjectStudent] = useState<Student | null>(null);

  // Highlight recently updated records
  const [highlightedIds, setHighlightedIds] = useState<Set<string>>(new Set());

  function highlightRecord(id: string) {
    setHighlightedIds((prev) => new Set(prev).add(id));
    setTimeout(() => {
      setHighlightedIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }, 7000);
  }

  const { toast } = useToast();

  async function load() {
    const [{ data: cl }, { data: subj }] = await Promise.all([
      supabase.from("classes").select("id, name").order("sort_order"),
      supabase.from("subjects").select("id, name").order("name"),
    ]);
    setClasses(cl || []);
    setSubjects(subj || []);
    let q = supabase.from("students").select("*").eq("status", "active").order("last_name");
    if (filterClass && filterClass !== "all") q = q.eq("class_id", filterClass);
    const { data } = await q;
    setStudents((data || []) as Student[]);
  }

  useEffect(() => { load(); }, [filterClass]);

  function openNew() { setEditId(null); setFirstName(""); setLastName(""); setStudentNumber(""); setClassId(classes[0]?.id || ""); setParentPhone(""); setOpen(true); }
  function openEdit(s: Student) { setEditId(s.id); setFirstName(s.first_name); setLastName(s.last_name); setStudentNumber(s.student_number); setClassId(s.class_id || ""); setParentPhone(s.parent_phone || ""); setOpen(true); }

  async function save() {
    if (!firstName.trim() || !lastName.trim() || !studentNumber.trim() || !classId) {
      toast({ title: "All fields required", variant: "destructive" }); return;
    }
    const payload = { first_name: firstName, last_name: lastName, student_number: studentNumber, class_id: classId, parent_phone: parentPhone.trim() || null };
    const { error } = editId
      ? await supabase.from("students").update(payload).eq("id", editId)
      : await supabase.from("students").insert(payload);
    if (error) { toast({ title: "Error", description: error.message, variant: "destructive" }); return; }
    const savedId = editId;
    toast({ title: editId ? "Student updated" : "Student added" });
    setOpen(false);
    if (savedId) {
      highlightRecord(savedId);
    }
    await load();
    if (savedId) {
      setTimeout(() => {
        document.getElementById(`student-row-${savedId}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 100);
    }
  }

  async function remove(id: string) {
    await supabase.from("students").delete().eq("id", id);
    toast({ title: "Student removed" }); load();
  }

  // Subject assignment
  async function openSubjects(s: Student) {
    setSubjectStudent(s);
    setSubjectOpen(true);
    const { data } = await supabase.from("student_subjects").select("subject_id").eq("student_id", s.id);
    setAssignedSubjectIds((data || []).map((r) => r.subject_id));
  }

  function toggleSubject(subjectId: string) {
    setAssignedSubjectIds((prev) =>
      prev.includes(subjectId) ? prev.filter((id) => id !== subjectId) : [...prev, subjectId]
    );
  }

  async function saveSubjects() {
    if (!subjectStudent) return;
    setSavingSubjects(true);
    // Delete all existing, then insert selected
    await supabase.from("student_subjects").delete().eq("student_id", subjectStudent.id);
    if (assignedSubjectIds.length > 0) {
      const rows = assignedSubjectIds.map((subject_id) => ({ student_id: subjectStudent.id, subject_id }));
      const { error } = await supabase.from("student_subjects").insert(rows);
      if (error) { toast({ title: "Error saving subjects", description: error.message, variant: "destructive" }); setSavingSubjects(false); return; }
    }
    toast({ title: "Subjects updated", description: `${assignedSubjectIds.length} subject(s) assigned to ${subjectStudent.first_name} ${subjectStudent.last_name}` });
    setSavingSubjects(false);
    setSubjectOpen(false);
  }

  const getClassName = (id: string | null) => (id ? classes.find((c) => c.id === id)?.name || "Unassigned" : "Unassigned");

  function getExportRows() {
    return filteredStudents.map((s) => ({
      "Last Name": s.last_name,
      "First Name": s.first_name,
      "Accession #": s.student_number,
      "Class": getClassName(s.class_id),
      "Parent Phone": s.parent_phone || "",
    }));
  }

  function handleDownload() {
    const rows = getExportRows();
    if (rows.length === 0) { toast({ title: "No students to export", variant: "destructive" }); return; }
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Students");
    const classLabel = filterClass === "all" ? "All_Classes" : (classes.find(c => c.id === filterClass)?.name || "Class").replace(/\s+/g, "_");
    XLSX.writeFile(wb, `Students_${classLabel}.xlsx`);
  }

  function escapeHtml(s: unknown) {
    return String(s ?? "").replace(/[&<>"']/g, (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!)
    );
  }

  function handlePrint() {
    const rows = getExportRows();
    if (rows.length === 0) { toast({ title: "No students to print", variant: "destructive" }); return; }
    const classLabel = filterClass === "all" ? "All Classes" : (classes.find(c => c.id === filterClass)?.name || "");
    const filterLabel = filterNoPhone ? " — Missing Phone Numbers" : "";
    const html = `<html><head><title>Student List</title><style>
      body{font-family:Arial,sans-serif;padding:20px}
      h2{margin-bottom:4px} p.sub{color:#666;margin-top:0;margin-bottom:16px;font-size:13px}
      table{width:100%;border-collapse:collapse}
      th,td{border:1px solid #ddd;padding:6px 10px;text-align:left;font-size:13px}
      th{background:#f5f5f5;font-weight:600}
      tr:nth-child(even){background:#fafafa}
      @media print{body{padding:0}}
    </style></head><body>
    <h2>Student List — ${escapeHtml(classLabel)}${escapeHtml(filterLabel)}</h2>
    <p class="sub">${rows.length} student(s) • Printed ${new Date().toLocaleDateString()}</p>
    <table><thead><tr>${Object.keys(rows[0]).map(k => `<th>${escapeHtml(k)}</th>`).join("")}</tr></thead>
    <tbody>${rows.map(r => `<tr>${Object.values(r).map(v => `<td>${escapeHtml(v)}</td>`).join("")}</tr>`).join("")}</tbody></table>
    </body></html>`;
    const w = window.open("", "_blank");
    if (w) { w.document.write(html); w.document.close(); w.print(); }
  }


  const filteredStudents = students.filter(s => {
    if (filterNoPhone && s.parent_phone) return false;
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return s.last_name.toLowerCase().includes(q) || s.student_number.toLowerCase().includes(q);
  });

  return (
    <div className="animate-fade-in">
      <div className="mb-8">
        <h1 className="text-2xl font-bold tracking-tight">Student Management</h1>
        <p className="mt-1 text-sm text-muted-foreground">Manage student records, class & subject assignments</p>
      </div>

      <div className="mb-5 space-y-3">
        {/* Row 1: Search + Class filter */}
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1 min-w-0">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search surname or accession #..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <Select value={filterClass} onValueChange={setFilterClass}>
            <SelectTrigger className="w-full sm:w-44"><SelectValue placeholder="Filter by class" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Classes</SelectItem>
              {classes.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        {/* Row 2: Action buttons */}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant={filterNoPhone ? "default" : "outline"}
            size="sm"
            onClick={() => setFilterNoPhone((v) => !v)}
            className="gap-1.5"
          >
            <Users className="h-4 w-4" />
            No Phone
          </Button>
          <Button variant="outline" size="sm" onClick={handlePrint} className="gap-1.5">
            <Printer className="h-4 w-4" /> <span className="hidden xs:inline">Print</span>
          </Button>
          <Button variant="outline" size="sm" onClick={handleDownload} className="gap-1.5">
            <Download className="h-4 w-4" /> <span className="hidden xs:inline">Download</span>
          </Button>
          <div className="ml-auto flex gap-2">
            <Button variant="outline" size="sm" onClick={() => setBulkOpen(true)}>
              <FileSpreadsheet className="mr-1 h-4 w-4" /> Import
            </Button>
            <Dialog open={open} onOpenChange={setOpen}>
              <DialogTrigger asChild>
                <Button size="sm" onClick={openNew}><Plus className="mr-1 h-4 w-4" /> Add</Button>
              </DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>{editId ? "Edit Student" : "New Student"}</DialogTitle></DialogHeader>
              <div className="space-y-4 pt-2">
                <div className="space-y-2"><Label>First Name</Label><Input value={firstName} onChange={(e) => setFirstName(e.target.value)} /></div>
                <div className="space-y-2"><Label>Last Name</Label><Input value={lastName} onChange={(e) => setLastName(e.target.value)} /></div>
                <div className="space-y-2"><Label>Accession Number</Label><Input value={studentNumber} onChange={(e) => setStudentNumber(e.target.value)} /></div>
                <div className="space-y-2">
                  <Label>Class</Label>
                  <Select value={classId} onValueChange={setClassId}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>{classes.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Parent Phone Number <span className="text-muted-foreground text-xs">(optional — for SMS alerts)</span></Label>
                  <Input placeholder="e.g. 0821234567" value={parentPhone} onChange={(e) => setParentPhone(e.target.value)} />
                </div>
                <Button onClick={save} className="w-full">Save</Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>
        </div>
      </div>

      <Card className="shadow-sm overflow-hidden">
        <CardContent className="p-0 overflow-x-auto">
          <Table className="min-w-[600px]">
            <TableHeader>
              <TableRow className="bg-muted/50">
                <TableHead className="font-semibold">Name</TableHead>
                <TableHead className="font-semibold">Acc. #</TableHead>
                <TableHead className="font-semibold">Class</TableHead>
                <TableHead className="font-semibold hidden sm:table-cell">Parent Phone</TableHead>
                <TableHead className="w-28 font-semibold">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredStudents.map((s) => (
                <TableRow key={s.id} id={`student-row-${s.id}`} className={`transition-all duration-700 hover:bg-muted/30 ${highlightedIds.has(s.id) ? "bg-primary/15 ring-1 ring-primary/30" : ""}`}>
                  <TableCell className="font-medium whitespace-nowrap">{s.last_name}, {s.first_name}</TableCell>
                  <TableCell className="font-mono text-sm text-muted-foreground">{s.student_number}</TableCell>
                  <TableCell>
                    <span className="inline-flex items-center rounded-md bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                      {getClassName(s.class_id)}
                    </span>
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground hidden sm:table-cell">
                    {s.parent_phone
                      ? <span className="font-mono">{s.parent_phone}</span>
                      : <span className="italic opacity-50">—</span>}
                  </TableCell>
                  <TableCell>
                    <div className="flex gap-0.5">
                      <Button variant="ghost" size="icon" className="h-7 w-7 sm:h-8 sm:w-8" title="Assign to Teacher & Subject" onClick={() => { setTeacherSubjectStudent(s); setTeacherSubjectOpen(true); }}>
                        <UserCheck className="h-3.5 w-3.5 text-accent-foreground" />
                      </Button>
                      <Button variant="ghost" size="icon" className="h-7 w-7 sm:h-8 sm:w-8" title="Assign Subjects" onClick={() => openSubjects(s)}>
                        <BookOpen className="h-3.5 w-3.5 text-primary" />
                      </Button>
                      <Button variant="ghost" size="icon" className="h-7 w-7 sm:h-8 sm:w-8" title="Edit Student" onClick={() => openEdit(s)}>
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button variant="ghost" size="icon" className="h-7 w-7 sm:h-8 sm:w-8" title="Remove Student" onClick={() => remove(s.id)}>
                        <Trash2 className="h-3.5 w-3.5 text-destructive" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
              {filteredStudents.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} className="py-12 text-center text-muted-foreground">
                    <Users className="mx-auto mb-2 h-8 w-8 opacity-30" />
                    No students found
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Subject Assignment Dialog */}
      <Dialog open={subjectOpen} onOpenChange={setSubjectOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Assign Subjects — {subjectStudent?.first_name} {subjectStudent?.last_name}
            </DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground mb-4">
            Select the subjects this learner takes (e.g. Accounting, Mathematics). Changes are saved when you click Save.
          </p>
          {subjects.length === 0 ? (
            <p className="text-sm text-muted-foreground italic">No subjects created yet. Add subjects in Subject Management first.</p>
          ) : (
            <div className="space-y-3 max-h-64 overflow-y-auto pr-2">
              {subjects.map((subj) => (
                <label key={subj.id} className="flex items-center gap-3 rounded-md border p-3 cursor-pointer hover:bg-muted/40 transition-colors">
                  <Checkbox
                    checked={assignedSubjectIds.includes(subj.id)}
                    onCheckedChange={() => toggleSubject(subj.id)}
                  />
                  <span className="text-sm font-medium">{subj.name}</span>
                </label>
              ))}
            </div>
          )}
          <div className="flex justify-between items-center pt-2">
            <span className="text-xs text-muted-foreground">{assignedSubjectIds.length} subject(s) selected</span>
            <Button onClick={saveSubjects} disabled={savingSubjects}>
              {savingSubjects ? "Saving…" : "Save"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <AssignStudentTeacherSubject
        open={teacherSubjectOpen}
        onOpenChange={setTeacherSubjectOpen}
        student={teacherSubjectStudent}
        onSaved={load}
      />

      <BulkStudentImport open={bulkOpen} onOpenChange={setBulkOpen} onImported={load} />
    </div>
  );
}
