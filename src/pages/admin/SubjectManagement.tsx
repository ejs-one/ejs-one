import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { useToast } from "@/hooks/use-toast";
import { Plus, Pencil, Trash2, BookOpen, School } from "lucide-react";

interface SubjectRow { id: string; name: string; }
interface ClassOption { id: string; name: string; }

export default function SubjectManagement() {
  const [subjects, setSubjects] = useState<SubjectRow[]>([]);
  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [open, setOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const { toast } = useToast();

  // Class assignment state
  const [classOpen, setClassOpen] = useState(false);
  const [classSubject, setClassSubject] = useState<SubjectRow | null>(null);
  const [assignedClassIds, setAssignedClassIds] = useState<string[]>([]);
  const [savingClasses, setSavingClasses] = useState(false);

  async function load() {
    const [{ data: subjs }, { data: cls }] = await Promise.all([
      supabase.from("subjects").select("id, name").order("name"),
      supabase.from("classes").select("id, name").order("sort_order"),
    ]);
    setSubjects(subjs || []);
    setClasses(cls || []);
  }

  useEffect(() => { load(); }, []);

  function openEdit(s: SubjectRow) { setEditId(s.id); setName(s.name); setOpen(true); }
  function openNew() { setEditId(null); setName(""); setOpen(true); }

  async function save() {
    if (!name.trim()) { toast({ title: "Name required", variant: "destructive" }); return; }
    if (editId) {
      const { error } = await supabase.from("subjects").update({ name: name.trim() }).eq("id", editId);
      if (error) { toast({ title: "Error", description: error.message, variant: "destructive" }); return; }
    } else {
      const { error } = await supabase.from("subjects").insert({ name: name.trim() });
      if (error) { toast({ title: "Error", description: error.message, variant: "destructive" }); return; }
    }
    toast({ title: editId ? "Subject updated" : "Subject created" }); setOpen(false); load();
  }

  async function remove(id: string) {
    const { error } = await supabase.from("subjects").delete().eq("id", id);
    if (error) { toast({ title: "Error", description: error.message, variant: "destructive" }); return; }
    toast({ title: "Subject deleted" }); load();
  }

  // Class assignment
  async function openClasses(s: SubjectRow) {
    setClassSubject(s);
    setClassOpen(true);
    const { data } = await supabase.from("class_subjects").select("class_id").eq("subject_id", s.id);
    setAssignedClassIds((data || []).map((r: any) => r.class_id));
  }

  function toggleClass(classId: string) {
    setAssignedClassIds((prev) =>
      prev.includes(classId) ? prev.filter((id) => id !== classId) : [...prev, classId]
    );
  }

  function selectAll() {
    setAssignedClassIds(classes.map((c) => c.id));
  }

  function deselectAll() {
    setAssignedClassIds([]);
  }

  async function saveClasses() {
    if (!classSubject) return;
    setSavingClasses(true);
    await supabase.from("class_subjects").delete().eq("subject_id", classSubject.id);
    if (assignedClassIds.length > 0) {
      const rows = assignedClassIds.map((class_id) => ({ subject_id: classSubject.id, class_id }));
      const { error } = await supabase.from("class_subjects").insert(rows);
      if (error) { toast({ title: "Error saving classes", description: error.message, variant: "destructive" }); setSavingClasses(false); return; }
    }
    toast({ title: "Classes updated", description: `${assignedClassIds.length} class(es) assigned to ${classSubject.name}` });
    setSavingClasses(false);
    setClassOpen(false);
  }

  return (
    <div className="animate-fade-in">
      <div className="mb-8 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Subject Management</h1>
          <p className="mt-1 text-sm text-muted-foreground">Create and manage subjects offered at the school</p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button onClick={openNew}><Plus className="mr-2 h-4 w-4" /> Add Subject</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>{editId ? "Edit Subject" : "New Subject"}</DialogTitle></DialogHeader>
            <div className="space-y-4 pt-2">
              <div className="space-y-2"><Label>Subject Name</Label><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Mathematics" /></div>
              <Button onClick={save} className="w-full">Save</Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      <Card className="shadow-sm">
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/50">
                <TableHead className="font-semibold">Subject Name</TableHead>
                <TableHead className="w-32 font-semibold">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {subjects.map((s) => (
                <TableRow key={s.id} className="transition-colors hover:bg-muted/30">
                  <TableCell className="font-medium">{s.name}</TableCell>
                  <TableCell>
                    <div className="flex gap-1">
                      <Button variant="ghost" size="icon" className="h-8 w-8" title="Assign Classes" onClick={() => openClasses(s)}>
                        <School className="h-3.5 w-3.5 text-primary" />
                      </Button>
                      <Button variant="ghost" size="icon" className="h-8 w-8" title="Edit Subject" onClick={() => openEdit(s)}>
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button variant="ghost" size="icon" className="h-8 w-8" title="Delete Subject" onClick={() => remove(s.id)}>
                        <Trash2 className="h-3.5 w-3.5 text-destructive" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
              {subjects.length === 0 && (
                <TableRow>
                  <TableCell colSpan={2} className="py-12 text-center text-muted-foreground">
                    <BookOpen className="mx-auto mb-2 h-8 w-8 opacity-30" />
                    No subjects yet
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Class Assignment Dialog */}
      <Dialog open={classOpen} onOpenChange={setClassOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Assign Classes — {classSubject?.name}</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground mb-2">
            Select which classes take this subject. Use Select All for bulk assignment.
          </p>
          <div className="flex gap-2 mb-3">
            <Button variant="outline" size="sm" onClick={selectAll}>Select All</Button>
            <Button variant="outline" size="sm" onClick={deselectAll}>Deselect All</Button>
          </div>
          {classes.length === 0 ? (
            <p className="text-sm text-muted-foreground italic">No classes created yet.</p>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto pr-2">
              {classes.map((cls) => (
                <label key={cls.id} className="flex items-center gap-3 rounded-md border p-3 cursor-pointer hover:bg-muted/40 transition-colors">
                  <Checkbox
                    checked={assignedClassIds.includes(cls.id)}
                    onCheckedChange={() => toggleClass(cls.id)}
                  />
                  <span className="text-sm font-medium">{cls.name}</span>
                </label>
              ))}
            </div>
          )}
          <div className="flex justify-between items-center pt-2">
            <span className="text-xs text-muted-foreground">{assignedClassIds.length} class(es) selected</span>
            <Button onClick={saveClasses} disabled={savingClasses}>
              {savingClasses ? "Saving…" : "Save"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
