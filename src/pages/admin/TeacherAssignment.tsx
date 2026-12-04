import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { Plus, Trash2, School, BookOpen, Pencil, ChevronsUpDown, Users, Search } from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";

interface RegistrationAssignment {
  id: string; class_id: string; user_id: string; className: string; teacherEmail: string;
}

interface SubjectAssignment {
  id: string; class_id: string; subject_id: string; teacher_id: string;
  className: string; subjectName: string; teacherEmail: string;
  roster_configured: boolean; learnerCount: number;
}

interface RosterStudent {
  id: string; first_name: string; last_name: string; student_number: string;
}

export default function TeacherAssignment() {
  const [regAssignments, setRegAssignments] = useState<RegistrationAssignment[]>([]);
  const [subjectAssignments, setSubjectAssignments] = useState<SubjectAssignment[]>([]);
  const [classes, setClasses] = useState<{ id: string; name: string }[]>([]);
  const [subjects, setSubjects] = useState<{ id: string; name: string }[]>([]);
  const [teachers, setTeachers] = useState<{ user_id: string; email: string }[]>([]);
  const [regOpen, setRegOpen] = useState(false);
  const [subOpen, setSubOpen] = useState(false);
  const [editingRegId, setEditingRegId] = useState<string | null>(null);
  const [editingSubId, setEditingSubId] = useState<string | null>(null);
  const [classId, setClassId] = useState("");
  const [userId, setUserId] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [subClassId, setSubClassId] = useState("");
  const [subTeacherId, setSubTeacherId] = useState("");
  const [rosterAssignment, setRosterAssignment] = useState<SubjectAssignment | null>(null);
  const [rosterStudents, setRosterStudents] = useState<RosterStudent[]>([]);
  const [selectedStudentIds, setSelectedStudentIds] = useState<Set<string>>(new Set());
  const [rosterSearch, setRosterSearch] = useState("");
  const [rosterLoading, setRosterLoading] = useState(false);
  const [rosterSaving, setRosterSaving] = useState(false);
  const { toast } = useToast();

  async function load() {
    const [{ data: cl }, { data: ct }, { data: cst }, { data: profiles }, { data: roles }, { data: subs }, { data: enrolments }] = await Promise.all([
      supabase.from("classes").select("id, name").order("sort_order"),
      supabase.from("class_teachers").select("*"),
      supabase.from("class_subject_teachers").select("*"),
      supabase.from("profiles").select("user_id, email"),
      supabase.from("user_roles").select("user_id, role").eq("role", "teacher"),
      supabase.from("subjects").select("id, name").order("name"),
      supabase.from("student_subjects").select("student_id, subject_id"),
    ]);
    setClasses(cl || []);
    setSubjects(subs || []);
    const teacherProfiles = (profiles || []).filter((p) => (roles || []).some((r) => r.user_id === p.user_id));
    setTeachers(teacherProfiles.map((p) => ({ user_id: p.user_id, email: p.email || "" })));

    setRegAssignments((ct || []).map((a) => ({
      ...a,
      className: cl?.find((c) => c.id === a.class_id)?.name || "",
      teacherEmail: profiles?.find((p) => p.user_id === a.user_id)?.email || "",
    })));

    setSubjectAssignments((cst || []).map((a) => ({
      ...a,
      className: cl?.find((c) => c.id === a.class_id)?.name || "",
      subjectName: subs?.find((s) => s.id === a.subject_id)?.name || "",
      teacherEmail: profiles?.find((p) => p.user_id === a.teacher_id)?.email || "",
      roster_configured: a.roster_configured,
      learnerCount: (enrolments || []).filter((e) => e.subject_id === a.subject_id).length,
    })));
  }

  useEffect(() => { load(); }, []);

  async function assignRegistration() {
    if (!classId || !userId) { toast({ title: "Select both fields", variant: "destructive" }); return; }
    if (editingRegId) {
      const { error } = await supabase.from("class_teachers").update({ class_id: classId, user_id: userId }).eq("id", editingRegId);
      if (error) { toast({ title: "Error", description: error.message, variant: "destructive" }); return; }
      toast({ title: "Registration assignment updated" });
    } else {
      const { error } = await supabase.from("class_teachers").insert({ class_id: classId, user_id: userId });
      if (error) {
        toast({ title: "Error", description: error.message.includes("duplicate") ? "Already assigned" : error.message, variant: "destructive" }); return;
      }
      toast({ title: "Registration teacher assigned" });
    }
    setRegOpen(false); setClassId(""); setUserId(""); setEditingRegId(null); load();
  }

  async function assignSubject() {
    if (!subClassId || !subjectId || !subTeacherId) { toast({ title: "Select all fields", variant: "destructive" }); return; }
    if (editingSubId) {
      const { error } = await supabase.from("class_subject_teachers").update({ class_id: subClassId, subject_id: subjectId, teacher_id: subTeacherId }).eq("id", editingSubId);
      if (error) { toast({ title: "Error", description: error.message, variant: "destructive" }); return; }
      toast({ title: "Subject assignment updated" });
    } else {
      const { error } = await supabase.from("class_subject_teachers").insert({ class_id: subClassId, subject_id: subjectId, teacher_id: subTeacherId });
      if (error) {
        toast({ title: "Error", description: error.message.includes("duplicate") ? "Already assigned" : error.message, variant: "destructive" }); return;
      }
      toast({ title: "Subject teacher assigned" });
    }
    setSubOpen(false); setSubClassId(""); setSubjectId(""); setSubTeacherId(""); setEditingSubId(null); load();
  }

  function editReg(a: RegistrationAssignment) {
    setClassId(a.class_id); setUserId(a.user_id); setEditingRegId(a.id); setRegOpen(true);
  }

  function editSub(a: SubjectAssignment) {
    setSubClassId(a.class_id); setSubjectId(a.subject_id); setSubTeacherId(a.teacher_id); setEditingSubId(a.id); setSubOpen(true);
  }

  async function removeReg(id: string) {
    await supabase.from("class_teachers").delete().eq("id", id);
    toast({ title: "Registration assignment removed" }); load();
  }

  async function removeSub(id: string) {
    await supabase.from("class_subject_teachers").delete().eq("id", id);
    toast({ title: "Subject assignment removed" }); load();
  }

  async function openRoster(a: SubjectAssignment) {
    setRosterAssignment(a);
    setRosterSearch("");
    setRosterLoading(true);
    const [{ data: learners }, { data: enrolled }] = await Promise.all([
      supabase.from("students").select("id, first_name, last_name, student_number").eq("class_id", a.class_id).order("last_name"),
      supabase.from("student_subjects").select("student_id").eq("subject_id", a.subject_id),
    ]);
    const classLearners = learners || [];
    const classIds = new Set(classLearners.map((learner) => learner.id));
    setRosterStudents(classLearners);
    setSelectedStudentIds(new Set((enrolled || []).map((row) => row.student_id).filter((id) => classIds.has(id))));
    setRosterLoading(false);
  }

  function toggleRosterStudent(studentId: string) {
    setSelectedStudentIds((current) => {
      const next = new Set(current);
      if (next.has(studentId)) next.delete(studentId); else next.add(studentId);
      return next;
    });
  }

  async function saveRoster() {
    if (!rosterAssignment) return;
    setRosterSaving(true);
    const classStudentIds = rosterStudents.map((student) => student.id);
    if (classStudentIds.length > 0) {
      const { error: deleteError } = await supabase.from("student_subjects")
        .delete().eq("subject_id", rosterAssignment.subject_id).in("student_id", classStudentIds);
      if (deleteError) {
        toast({ title: "Could not save learner list", description: deleteError.message, variant: "destructive" });
        setRosterSaving(false);
        return;
      }
    }
    if (selectedStudentIds.size > 0) {
      const { error: insertError } = await supabase.from("student_subjects").insert(
        Array.from(selectedStudentIds).map((student_id) => ({ student_id, subject_id: rosterAssignment.subject_id }))
      );
      if (insertError) {
        toast({ title: "Could not save learner list", description: insertError.message, variant: "destructive" });
        setRosterSaving(false);
        return;
      }
    }
    const { error: assignmentError } = await supabase.from("class_subject_teachers")
      .update({ roster_configured: true }).eq("id", rosterAssignment.id);
    if (assignmentError) {
      toast({ title: "Could not activate learner list", description: assignmentError.message, variant: "destructive" });
      setRosterSaving(false);
      return;
    }
    toast({ title: "Learner list saved", description: `${selectedStudentIds.size} learners will appear for ${rosterAssignment.subjectName}.` });
    setRosterSaving(false);
    setRosterAssignment(null);
    load();
  }

  const filteredRosterStudents = rosterStudents.filter((student) => {
    const query = rosterSearch.trim().toLowerCase();
    return !query || `${student.last_name} ${student.first_name} ${student.student_number}`.toLowerCase().includes(query);
  });

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold">Teacher Assignment</h1>
        <p className="mt-1 text-sm text-muted-foreground">Assign teachers as registration (homeroom) teachers or subject teachers for classes</p>
      </div>

      <Tabs defaultValue="registration" className="space-y-4">
        <TabsList className="grid w-full max-w-md grid-cols-2">
          <TabsTrigger value="registration" className="gap-2"><School className="h-4 w-4" /> Registration</TabsTrigger>
          <TabsTrigger value="subject" className="gap-2"><BookOpen className="h-4 w-4" /> Subject</TabsTrigger>
        </TabsList>

        {/* Registration Teachers Tab */}
        <TabsContent value="registration" className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-semibold">Registration Teachers</h2>
              <p className="text-xs text-muted-foreground">Homeroom / registration class teacher — responsible for daily registration attendance &amp; SMS notifications</p>
            </div>
            <Button onClick={() => { setEditingRegId(null); setClassId(""); setUserId(""); setRegOpen(true); }} size="sm"><Plus className="mr-2 h-4 w-4" /> Assign</Button>
          </div>
          <Card><CardContent className="p-0 overflow-x-auto">
            <Table className="min-w-[400px]">
              <TableHeader><TableRow><TableHead>Class</TableHead><TableHead>Teacher</TableHead><TableHead className="w-20">Actions</TableHead></TableRow></TableHeader>
              <TableBody>
                {regAssignments.map((a) => (
                  <TableRow key={a.id}>
                    <TableCell className="font-medium">{a.className}</TableCell>
                    <TableCell>{a.teacherEmail}</TableCell>
                    <TableCell className="flex gap-1"><Button variant="ghost" size="icon" onClick={() => editReg(a)}><Pencil className="h-4 w-4" /></Button><Button variant="ghost" size="icon" onClick={() => removeReg(a.id)}><Trash2 className="h-4 w-4 text-destructive" /></Button></TableCell>
                  </TableRow>
                ))}
                {regAssignments.length === 0 && <TableRow><TableCell colSpan={3} className="text-center text-muted-foreground py-8">No registration assignments</TableCell></TableRow>}
              </TableBody>
            </Table>
          </CardContent></Card>
        </TabsContent>

        {/* Subject Teachers Tab */}
        <TabsContent value="subject" className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-semibold">Subject Teachers</h2>
              <p className="text-xs text-muted-foreground">Teachers assigned to teach a specific subject to a class — used for period-based attendance</p>
            </div>
            <Button onClick={() => { setEditingSubId(null); setSubClassId(""); setSubjectId(""); setSubTeacherId(""); setSubOpen(true); }} size="sm"><Plus className="mr-2 h-4 w-4" /> Assign</Button>
          </div>
          {subjects.length === 0 ? (
            <Card><CardContent className="py-8 text-center text-muted-foreground">No subjects found. Add subjects in Subject Management first.</CardContent></Card>
          ) : (
            <div className="space-y-3">
              {subjects
                .sort((a, b) => a.name.localeCompare(b.name))
                .map((subject) => {
                  const assignments = subjectAssignments.filter((a) => a.subjectName === subject.name);
                  return (
                  <Collapsible key={subject.id}>
                    <Card>
                      <CollapsibleTrigger asChild>
                        <CardHeader className="cursor-pointer py-3 px-4 flex flex-row items-center justify-between hover:bg-muted/50 transition-colors">
                          <CardTitle className="text-sm font-medium flex items-center gap-2">
                            <BookOpen className="h-4 w-4 text-muted-foreground" />
                            {subject.name}
                            <Badge variant="secondary" className="ml-1">{assignments.length}</Badge>
                          </CardTitle>
                          <ChevronsUpDown className="h-4 w-4 text-muted-foreground" />
                        </CardHeader>
                      </CollapsibleTrigger>
                      <CollapsibleContent>
                        <CardContent className="p-0 overflow-x-auto">
                          {assignments.length === 0 ? (
                            <p className="text-sm text-muted-foreground text-center py-4">No teachers assigned</p>
                          ) : (
                          <Table className="min-w-[400px]">
                            <TableHeader><TableRow><TableHead>Class</TableHead><TableHead>Teacher</TableHead><TableHead>Learners</TableHead><TableHead className="w-32">Actions</TableHead></TableRow></TableHeader>
                            <TableBody>
                              {assignments.map((a) => (
                                <TableRow key={a.id}>
                                  <TableCell className="font-medium">{a.className}</TableCell>
                                  <TableCell>{a.teacherEmail}</TableCell>
                                  <TableCell>{a.roster_configured ? `${a.learnerCount} selected` : "Full class"}</TableCell>
                                  <TableCell><div className="flex gap-1"><Button variant="ghost" size="icon" title="Manage learners" onClick={() => openRoster(a)}><Users className="h-4 w-4 text-primary" /></Button><Button variant="ghost" size="icon" title="Edit assignment" onClick={() => editSub(a)}><Pencil className="h-4 w-4" /></Button><Button variant="ghost" size="icon" title="Remove assignment" onClick={() => removeSub(a.id)}><Trash2 className="h-4 w-4 text-destructive" /></Button></div></TableCell>
                                </TableRow>
                              ))}
                            </TableBody>
                          </Table>
                          )}
                        </CardContent>
                      </CollapsibleContent>
                    </Card>
                  </Collapsible>
                  );
                })}
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* Registration Dialog */}
      <Dialog open={regOpen} onOpenChange={setRegOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>{editingRegId ? "Edit Registration Teacher" : "Assign Registration Teacher"}</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">The registration teacher is the homeroom teacher responsible for daily registration and parent SMS notifications.</p>
          <div className="space-y-4 pt-2">
            <div className="space-y-2">
              <Label>Class</Label>
              <Select value={classId} onValueChange={setClassId}><SelectTrigger><SelectValue placeholder="Select class" /></SelectTrigger><SelectContent>{classes.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent></Select>
            </div>
            <div className="space-y-2">
              <Label>Teacher</Label>
              <Select value={userId} onValueChange={setUserId}><SelectTrigger><SelectValue placeholder="Select teacher" /></SelectTrigger><SelectContent>{teachers.map((t) => <SelectItem key={t.user_id} value={t.user_id}>{t.email}</SelectItem>)}</SelectContent></Select>
            </div>
            <Button onClick={assignRegistration} className="w-full">{editingRegId ? "Update" : "Assign as Registration Teacher"}</Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Subject Dialog */}
      <Dialog open={subOpen} onOpenChange={setSubOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>{editingSubId ? "Edit Subject Teacher" : "Assign Subject Teacher"}</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">Assign a teacher to teach a specific subject to a class. This is used for period-based attendance tracking.</p>
          <div className="space-y-4 pt-2">
            <div className="space-y-2">
              <Label>Class</Label>
              <Select value={subClassId} onValueChange={setSubClassId}><SelectTrigger><SelectValue placeholder="Select class" /></SelectTrigger><SelectContent>{classes.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent></Select>
            </div>
            <div className="space-y-2">
              <Label>Subject</Label>
              <Select value={subjectId} onValueChange={setSubjectId}><SelectTrigger><SelectValue placeholder="Select subject" /></SelectTrigger><SelectContent>{subjects.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent></Select>
            </div>
            <div className="space-y-2">
              <Label>Teacher</Label>
              <Select value={subTeacherId} onValueChange={setSubTeacherId}><SelectTrigger><SelectValue placeholder="Select teacher" /></SelectTrigger><SelectContent>{teachers.map((t) => <SelectItem key={t.user_id} value={t.user_id}>{t.email}</SelectItem>)}</SelectContent></Select>
            </div>
            <Button onClick={assignSubject} className="w-full">{editingSubId ? "Update" : "Assign as Subject Teacher"}</Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!rosterAssignment} onOpenChange={(open) => { if (!open) setRosterAssignment(null); }}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Manage learners — {rosterAssignment?.subjectName}, {rosterAssignment?.className}</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Only selected learners will appear on {rosterAssignment?.teacherEmail}&apos;s attendance list for this subject.
          </p>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              value={rosterSearch}
              onChange={(event) => setRosterSearch(event.target.value)}
              placeholder="Search name or Accession Number"
              className="flex h-10 w-full rounded-md border border-input bg-background pl-9 pr-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-medium">{selectedStudentIds.size} of {rosterStudents.length} selected</span>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => setSelectedStudentIds(new Set(rosterStudents.map((student) => student.id)))}>Select all</Button>
              <Button variant="outline" size="sm" onClick={() => setSelectedStudentIds(new Set())}>Clear</Button>
            </div>
          </div>
          <div className="max-h-[45vh] space-y-2 overflow-y-auto pr-1">
            {rosterLoading ? <p className="py-8 text-center text-sm text-muted-foreground">Loading learners…</p> : filteredRosterStudents.map((student) => (
              <label key={student.id} className="flex cursor-pointer items-center gap-3 rounded-md border p-3 transition-colors hover:bg-muted/40">
                <Checkbox checked={selectedStudentIds.has(student.id)} onCheckedChange={() => toggleRosterStudent(student.id)} />
                <span className="min-w-0 flex-1 text-sm font-medium">{student.last_name}, {student.first_name}</span>
                <span className="font-mono text-xs text-muted-foreground">{student.student_number}</span>
              </label>
            ))}
          </div>
          <Button onClick={saveRoster} disabled={rosterSaving || rosterLoading} className="w-full">
            {rosterSaving ? "Saving…" : "Save learner list"}
          </Button>
        </DialogContent>
      </Dialog>
    </div>
  );
}
