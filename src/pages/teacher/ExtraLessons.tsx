import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription,
} from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import { GraduationCap, Plus, Trash2, Pencil, ChevronDown, ChevronRight, Clock, MapPin, BookOpen } from "lucide-react";

interface Student {
  id: string;
  first_name: string;
  last_name: string;
  student_number: string;
  class_id: string;
  class_name?: string;
}
interface ClassRow { id: string; name: string }
interface SubjectRow { id: string; name: string }
interface Lesson {
  id: string;
  title: string;
  subject_id: string | null;
  subject_name?: string | null;
  lesson_date: string;
  start_time: string;
  end_time: string;
  location: string | null;
  notes: string | null;
  attendees: Student[];
  teacher_id?: string;
  teacher_name?: string;
}

export default function ExtraLessons() {
  const { user, role } = useAuth();
  const isAdmin = role === "admin";
  const { toast } = useToast();

  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [allClasses, setAllClasses] = useState<ClassRow[]>([]);
  const [subjects, setSubjects] = useState<SubjectRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  // Dialog state
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Lesson | null>(null);
  const [title, setTitle] = useState("");
  const [subjectId, setSubjectId] = useState<string>("");
  const [lessonDate, setLessonDate] = useState<string>("");
  const [startTime, setStartTime] = useState<string>("");
  const [endTime, setEndTime] = useState<string>("");
  const [location, setLocation] = useState<string>("");
  const [notes, setNotes] = useState<string>("");
  const [classFilter, setClassFilter] = useState<string>("");
  const [classStudents, setClassStudents] = useState<Student[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [selectedMap, setSelectedMap] = useState<Map<string, Student>>(new Map());
  const [search, setSearch] = useState("");
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Lesson | null>(null);

  // Initial load: classes + subjects
  useEffect(() => {
    if (!user) return;
    (async () => {
      const [{ data: cl }, { data: sj }] = await Promise.all([
        supabase.from("classes").select("id, name").order("sort_order"),
        supabase.from("subjects").select("id, name").order("name"),
      ]);
      setAllClasses(cl || []);
      setSubjects(sj || []);
    })();
  }, [user]);

  // Load lessons (mine, or all if admin)
  useEffect(() => {
    if (!user) return;
    (async () => {
      setLoading(true);
      let q = supabase
        .from("extra_lessons")
        .select("id, title, subject_id, lesson_date, start_time, end_time, location, notes, teacher_id")
        .order("lesson_date", { ascending: false })
        .order("start_time");
      if (!isAdmin) q = q.eq("teacher_id", user.id);
      const { data: ls } = await q;

      const ids = (ls || []).map((l) => l.id);
      let attMap = new Map<string, Student[]>();
      if (ids.length > 0) {
        const { data: rows } = await supabase
          .from("extra_lesson_students")
          .select("lesson_id, student_id")
          .in("lesson_id", ids);
        const studentIds = Array.from(new Set((rows || []).map((r) => r.student_id)));
        let stuMap = new Map<string, Student>();
        if (studentIds.length > 0) {
          const { data: stu } = await supabase
            .from("students")
            .select("id, first_name, last_name, student_number, class_id")
            .in("id", studentIds);
          const cIds = Array.from(new Set((stu || []).map((s) => s.class_id)));
          const { data: cls } = await supabase.from("classes").select("id, name").in("id", cIds);
          const cmap = new Map((cls || []).map((c) => [c.id, c.name]));
          (stu || []).forEach((s) => stuMap.set(s.id, { ...s, class_name: cmap.get(s.class_id) }));
        }
        (rows || []).forEach((r) => {
          const arr = attMap.get(r.lesson_id) || [];
          const s = stuMap.get(r.student_id);
          if (s) arr.push(s);
          attMap.set(r.lesson_id, arr);
        });
      }
      // Lookup teacher names (admin view)
      let teacherMap = new Map<string, string>();
      if (isAdmin) {
        const tIds = Array.from(new Set((ls || []).map((l: any) => l.teacher_id).filter(Boolean)));
        if (tIds.length > 0) {
          const { data: profs } = await supabase
            .from("profiles")
            .select("user_id, full_name, email")
            .in("user_id", tIds);
          (profs || []).forEach((p) => teacherMap.set(p.user_id, p.full_name || p.email || "Unknown"));
        }
      }
      const subjMap = new Map(subjects.map((s) => [s.id, s.name]));
      setLessons(
        (ls || []).map((l: any) => ({
          ...l,
          subject_name: l.subject_id ? subjMap.get(l.subject_id) || null : null,
          teacher_name: teacherMap.get(l.teacher_id),
          attendees: (attMap.get(l.id) || []).sort((a, b) =>
            (a.last_name || "").localeCompare(b.last_name || "")
          ),
        }))
      );
      setLoading(false);
    })();
  }, [user, refreshKey, subjects, isAdmin]);

  // Load students for selected class in dialog
  useEffect(() => {
    if (!classFilter) { setClassStudents([]); return; }
    (async () => {
      const { data } = await supabase
        .from("students")
        .select("id, first_name, last_name, student_number, class_id")
        .eq("class_id", classFilter)
        .order("last_name");
      const cls = allClasses.find((c) => c.id === classFilter);
      setClassStudents((data || []).map((s) => ({ ...s, class_name: cls?.name })));
    })();
  }, [classFilter, allClasses]);

  function resetForm() {
    setEditing(null);
    setTitle("");
    setSubjectId("");
    const today = new Date().toISOString().slice(0, 10);
    setLessonDate(today);
    setStartTime("14:00");
    setEndTime("15:00");
    setLocation("");
    setNotes("");
    setSelectedIds(new Set());
    setSelectedMap(new Map());
    setSearch("");
    if (allClasses[0]) setClassFilter(allClasses[0].id);
  }

  function openNew() {
    resetForm();
    setDialogOpen(true);
  }

  function openEdit(l: Lesson) {
    setEditing(l);
    setTitle(l.title);
    setSubjectId(l.subject_id || "");
    setLessonDate(l.lesson_date);
    setStartTime(l.start_time?.slice(0, 5) || "");
    setEndTime(l.end_time?.slice(0, 5) || "");
    setLocation(l.location || "");
    setNotes(l.notes || "");
    const ids = new Set(l.attendees.map((a) => a.id));
    setSelectedIds(ids);
    const m = new Map<string, Student>();
    l.attendees.forEach((a) => m.set(a.id, a));
    setSelectedMap(m);
    setSearch("");
    if (allClasses[0]) setClassFilter(allClasses[0].id);
    setDialogOpen(true);
  }

  function toggleStudent(s: Student) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(s.id)) next.delete(s.id); else next.add(s.id);
      return next;
    });
    setSelectedMap((prev) => {
      const next = new Map(prev);
      if (next.has(s.id)) next.delete(s.id); else next.set(s.id, s);
      return next;
    });
  }

  async function save() {
    if (!user) return;
    if (!title.trim()) { toast({ title: "Title required", variant: "destructive" }); return; }
    if (!lessonDate || !startTime || !endTime) {
      toast({ title: "Date, start and end time are required", variant: "destructive" });
      return;
    }
    if (endTime <= startTime) {
      toast({ title: "End time must be after start time", variant: "destructive" });
      return;
    }
    if (selectedIds.size === 0) {
      toast({ title: "Add at least one learner", variant: "destructive" });
      return;
    }
    setSaving(true);
    try {
      let lessonId = editing?.id;
      const payload = {
        teacher_id: user.id,
        title: title.trim(),
        subject_id: subjectId || null,
        lesson_date: lessonDate,
        start_time: startTime,
        end_time: endTime,
        location: location.trim() || null,
        notes: notes.trim() || null,
      };
      if (editing) {
        const { error } = await supabase.from("extra_lessons").update(payload).eq("id", editing.id);
        if (error) throw error;
        await supabase.from("extra_lesson_students").delete().eq("lesson_id", editing.id);
      } else {
        const { data, error } = await supabase
          .from("extra_lessons").insert(payload).select("id").single();
        if (error) throw error;
        lessonId = data.id;
      }
      const rows = Array.from(selectedIds).map((sid) => ({ lesson_id: lessonId!, student_id: sid }));
      const { error: insErr } = await supabase.from("extra_lesson_students").insert(rows);
      if (insErr) throw insErr;
      toast({ title: editing ? "Extra lesson updated" : "Extra lesson created" });
      setDialogOpen(false);
      setRefreshKey((k) => k + 1);
    } catch (e: any) {
      toast({ title: "Error", description: e.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    await supabase.from("extra_lessons").delete().eq("id", deleteTarget.id);
    toast({ title: "Lesson deleted" });
    setDeleteTarget(null);
    setRefreshKey((k) => k + 1);
  }

  const filteredClassStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return classStudents;
    return classStudents.filter((s) =>
      s.first_name.toLowerCase().includes(q) ||
      s.last_name.toLowerCase().includes(q) ||
      s.student_number.toLowerCase().includes(q)
    );
  }, [classStudents, search]);

  const selectedList = Array.from(selectedMap.values());

  function fmtTime(t: string) {
    return t ? t.slice(0, 5) : "";
  }

  return (
    <div className="animate-fade-in">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <GraduationCap className="h-6 w-6 text-primary" />
            <h1 className="text-2xl font-bold tracking-tight">Extra Lessons</h1>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Schedule extra classes — pick a subject, time and learners from any class.
          </p>
        </div>
        <Button onClick={openNew}>
          <Plus className="mr-2 h-4 w-4" /> New Extra Lesson
        </Button>
      </div>

      {loading ? (
        <p className="text-muted-foreground">Loading lessons...</p>
      ) : lessons.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center">
            <GraduationCap className="mx-auto mb-3 h-10 w-10 text-muted-foreground/50" />
            <p className="text-muted-foreground">No extra lessons scheduled yet.</p>
            <Button onClick={openNew} className="mt-4">
              <Plus className="mr-2 h-4 w-4" /> Schedule your first lesson
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {lessons.map((l) => {
            const open = expanded.has(l.id);
            return (
              <Card key={l.id} className="shadow-sm">
                <CardHeader
                  className="cursor-pointer pb-3"
                  onClick={() =>
                    setExpanded((p) => {
                      const n = new Set(p);
                      if (n.has(l.id)) n.delete(l.id); else n.add(l.id);
                      return n;
                    })
                  }
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 flex-1 items-start gap-2">
                      {open ? <ChevronDown className="mt-1 h-4 w-4 shrink-0" /> : <ChevronRight className="mt-1 h-4 w-4 shrink-0" />}
                      <div className="min-w-0 flex-1">
                        <CardTitle className="truncate text-lg">{l.title}</CardTitle>
                        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                          {l.subject_name && (
                            <span className="inline-flex items-center gap-1">
                              <BookOpen className="h-3 w-3" />{l.subject_name}
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            {l.lesson_date} · {fmtTime(l.start_time)}–{fmtTime(l.end_time)}
                          </span>
                          {l.location && (
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="h-3 w-3" />{l.location}
                            </span>
                          )}
                          <Badge variant="secondary">
                            {l.attendees.length} learner{l.attendees.length !== 1 ? "s" : ""}
                          </Badge>
                          {isAdmin && l.teacher_name && (
                            <Badge variant="outline">Teacher: {l.teacher_name}</Badge>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="flex shrink-0 gap-2">
                      <Button size="sm" variant="ghost" onClick={(e) => { e.stopPropagation(); openEdit(l); }}>
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button size="sm" variant="ghost" onClick={(e) => { e.stopPropagation(); setDeleteTarget(l); }}>
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </div>
                  </div>
                </CardHeader>
                {open && (
                  <CardContent className="pt-0">
                    {l.notes && (
                      <p className="mb-3 text-sm text-muted-foreground whitespace-pre-wrap">{l.notes}</p>
                    )}
                    {l.attendees.length === 0 ? (
                      <p className="text-sm text-muted-foreground">No learners.</p>
                    ) : (
                      <div className="grid gap-2 sm:grid-cols-2">
                        {l.attendees.map((s) => (
                          <div key={s.id} className="rounded-md border p-2 text-sm">
                            <p className="font-medium">{s.last_name}, {s.first_name}</p>
                            <p className="font-mono text-xs text-muted-foreground">
                              #{s.student_number} · {s.class_name || "—"}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                )}
              </Card>
            );
          })}
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit Extra Lesson" : "New Extra Lesson"}</DialogTitle>
            <DialogDescription>
              Set the subject, date, time and pick learners from any class.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Title</Label>
                <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Grade 12 Maths Extra Class" />
              </div>
              <div className="space-y-1.5">
                <Label>Subject</Label>
                <Select value={subjectId} onValueChange={setSubjectId}>
                  <SelectTrigger><SelectValue placeholder="Select subject (optional)" /></SelectTrigger>
                  <SelectContent>
                    {subjects.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Date</Label>
                <Input type="date" value={lessonDate} onChange={(e) => setLessonDate(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Start time</Label>
                <Input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>End time</Label>
                <Input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Location (optional)</Label>
                <Input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="e.g. Room 12 / Library" />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Notes (optional)</Label>
                <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Topics, materials, etc." />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label className="text-xs">Browse class</Label>
                <Select value={classFilter} onValueChange={setClassFilter}>
                  <SelectTrigger><SelectValue placeholder="Select class" /></SelectTrigger>
                  <SelectContent>
                    {allClasses.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Search</Label>
                <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name or accession #" />
              </div>
            </div>

            <div className="rounded-lg border">
              <div className="border-b bg-muted/40 px-3 py-2 text-xs font-medium text-muted-foreground">
                Learners in {allClasses.find((c) => c.id === classFilter)?.name || "class"}
              </div>
              <div className="max-h-64 overflow-y-auto">
                {filteredClassStudents.length === 0 ? (
                  <p className="p-3 text-sm text-muted-foreground">No learners.</p>
                ) : (
                  filteredClassStudents.map((s) => (
                    <label
                      key={s.id}
                      className="flex cursor-pointer items-center gap-3 border-b px-3 py-2 last:border-0 hover:bg-muted/30"
                    >
                      <Checkbox
                        checked={selectedIds.has(s.id)}
                        onCheckedChange={() => toggleStudent(s)}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{s.last_name}, {s.first_name}</p>
                        <p className="font-mono text-xs text-muted-foreground">#{s.student_number}</p>
                      </div>
                    </label>
                  ))
                )}
              </div>
            </div>

            <div>
              <p className="mb-2 text-xs font-medium text-muted-foreground">
                Selected: {selectedIds.size}
              </p>
              {selectedList.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {selectedList.map((s) => (
                    <Badge key={s.id} variant="secondary" className="cursor-pointer" onClick={() => toggleStudent(s)}>
                      {s.last_name}, {s.first_name} ×
                    </Badge>
                  ))}
                </div>
              )}
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
            <Button onClick={save} disabled={saving}>
              {saving ? "Saving..." : editing ? "Save changes" : "Create lesson"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteTarget} onOpenChange={(o) => { if (!o) setDeleteTarget(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this extra lesson?</AlertDialogTitle>
            <AlertDialogDescription>
              "{deleteTarget?.title}" will be removed along with its learner roster.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDelete}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
