import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { Plus, Pencil, Trash2, School } from "lucide-react";

interface ClassRow {
  id: string;
  name: string;
  description: string | null;
  studentCount: number;
  teacherId: string | null;
  teacherEmail: string | null;
}

export default function ClassManagement() {
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [teachers, setTeachers] = useState<{ user_id: string; email: string; full_name: string | null }[]>([]);
  const [open, setOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [teacherId, setTeacherId] = useState("");
  const { toast } = useToast();

  async function load() {
    const [{ data: cl }, { data: students }, { data: ct }, { data: profiles }, { data: roles }] = await Promise.all([
      supabase.from("classes").select("id, name, description").order("sort_order"),
      supabase.from("students").select("class_id").eq("status", "active"),
      supabase.from("class_teachers").select("class_id, user_id"),
      supabase.from("profiles").select("user_id, email, full_name"),
      supabase.from("user_roles").select("user_id, role").eq("role", "teacher"),
    ]);

    const counts: Record<string, number> = {};
    students?.forEach((s) => { counts[s.class_id] = (counts[s.class_id] || 0) + 1; });

    const teacherProfiles = (profiles || []).filter((p) => (roles || []).some((r) => r.user_id === p.user_id));
    setTeachers(teacherProfiles.map((p) => ({ user_id: p.user_id, email: p.email || "", full_name: p.full_name })));

    setClasses((cl || []).map((c) => {
      const assignment = ct?.find((a) => a.class_id === c.id);
      const profile = assignment ? profiles?.find((p) => p.user_id === assignment.user_id) : null;
      return {
        ...c,
        studentCount: counts[c.id] || 0,
        teacherId: assignment?.user_id || null,
        teacherEmail: profile?.email || null,
      };
    }));
  }

  useEffect(() => { load(); }, []);

  function openEdit(c: ClassRow) {
    setEditId(c.id);
    setName(c.name);
    setDescription(c.description || "");
    setTeacherId(c.teacherId || "");
    setOpen(true);
  }

  function openNew() {
    setEditId(null);
    setName("");
    setDescription("");
    setTeacherId("");
    setOpen(true);
  }

  async function save() {
    if (!name.trim()) { toast({ title: "Name required", variant: "destructive" }); return; }
    if (!teacherId) { toast({ title: "Registration teacher required", description: "Each class must have an assigned teacher.", variant: "destructive" }); return; }

    if (editId) {
      const { error } = await supabase.from("classes").update({ name, description }).eq("id", editId);
      if (error) { toast({ title: "Error", description: error.message, variant: "destructive" }); return; }

      // Update teacher assignment: remove old, insert new
      await supabase.from("class_teachers").delete().eq("class_id", editId);
      await supabase.from("class_teachers").insert({ class_id: editId, user_id: teacherId });
    } else {
      const { data: newClass, error } = await supabase.from("classes").insert({ name, description }).select("id").single();
      if (error || !newClass) { toast({ title: "Error", description: error?.message || "Failed to create", variant: "destructive" }); return; }

      const { error: assignError } = await supabase.from("class_teachers").insert({ class_id: newClass.id, user_id: teacherId });
      if (assignError) { toast({ title: "Error assigning teacher", description: assignError.message, variant: "destructive" }); }
    }

    toast({ title: editId ? "Class updated" : "Class created" });
    setOpen(false);
    load();
  }

  async function remove(id: string) {
    await supabase.from("class_teachers").delete().eq("class_id", id);
    const { error } = await supabase.from("classes").delete().eq("id", id);
    if (error) { toast({ title: "Error", description: error.message, variant: "destructive" }); return; }
    toast({ title: "Class deleted" }); load();
  }

  return (
    <div className="animate-fade-in">
      <div className="mb-8 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Class Management</h1>
          <p className="mt-1 text-sm text-muted-foreground">Create and manage your school classes</p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button onClick={openNew}><Plus className="mr-2 h-4 w-4" /> Add Class</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>{editId ? "Edit Class" : "New Class"}</DialogTitle></DialogHeader>
            <div className="space-y-4 pt-2">
              <div className="space-y-2"><Label>Name</Label><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Grade 8A" /></div>
              <div className="space-y-2"><Label>Description</Label><Input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Optional" /></div>
              <div className="space-y-2">
                <Label>Registration Teacher <span className="text-destructive">*</span></Label>
                <Select value={teacherId} onValueChange={setTeacherId}>
                  <SelectTrigger><SelectValue placeholder="Select teacher" /></SelectTrigger>
                  <SelectContent>
                    {teachers.map((t) => (
                      <SelectItem key={t.user_id} value={t.user_id}>
                        {t.full_name || t.email}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <Button onClick={save} className="w-full">Save</Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      <Card className="shadow-sm">
        <CardContent className="p-0 overflow-x-auto">
          <Table className="min-w-[500px]">
            <TableHeader>
              <TableRow className="bg-muted/50">
                <TableHead className="font-semibold">Name</TableHead>
                <TableHead className="font-semibold">Description</TableHead>
                <TableHead className="font-semibold">Registration Teacher</TableHead>
                <TableHead className="font-semibold">Students</TableHead>
                <TableHead className="w-24 font-semibold">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {classes.map((c) => (
                <TableRow key={c.id} className="transition-colors hover:bg-muted/30">
                  <TableCell className="font-medium">{c.name}</TableCell>
                  <TableCell className="text-muted-foreground">{c.description || "—"}</TableCell>
                  <TableCell>{c.teacherEmail || <span className="text-destructive text-xs">Unassigned</span>}</TableCell>
                  <TableCell>
                    <span className="inline-flex items-center rounded-md bg-muted px-2 py-0.5 text-xs font-medium">{c.studentCount}</span>
                  </TableCell>
                  <TableCell>
                    <div className="flex gap-1">
                      <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openEdit(c)}><Pencil className="h-3.5 w-3.5" /></Button>
                      <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => remove(c.id)}><Trash2 className="h-3.5 w-3.5 text-destructive" /></Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
              {classes.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} className="py-12 text-center text-muted-foreground">
                    <School className="mx-auto mb-2 h-8 w-8 opacity-30" />
                    No classes yet
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
