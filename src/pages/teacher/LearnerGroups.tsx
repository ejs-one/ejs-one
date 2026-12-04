import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useTeacherAssignmentsRefresh } from "@/hooks/useTeacherAssignmentsRefresh";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription,
} from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import { Users, Plus, Trash2, Pencil, ChevronDown, ChevronRight } from "lucide-react";

interface Student {
  id: string;
  first_name: string;
  last_name: string;
  student_number: string;
  class_id: string;
  class_name?: string;
}
interface LearnerGroup {
  id: string;
  name: string;
  members: Student[];
}

export default function LearnerGroups() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [groups, setGroups] = useState<LearnerGroup[]>([]);
  const [myClasses, setMyClasses] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  // Dialog state
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<LearnerGroup | null>(null);
  const [groupName, setGroupName] = useState("");
  const [classFilter, setClassFilter] = useState<string>("");
  const [classStudents, setClassStudents] = useState<Student[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState("");
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<LearnerGroup | null>(null);

  useTeacherAssignmentsRefresh(user?.id, useCallback(() => setRefreshKey((k) => k + 1), []));

  // Load teacher classes
  useEffect(() => {
    if (!user) return;
    async function load() {
      const [{ data: ct }, { data: cst }] = await Promise.all([
        supabase.from("class_teachers").select("class_id").eq("user_id", user!.id),
        supabase.from("class_subject_teachers").select("class_id").eq("teacher_id", user!.id),
      ]);
      const ids = Array.from(new Set([
        ...(ct?.map((c) => c.class_id) || []),
        ...(cst?.map((c) => c.class_id) || []),
      ]));
      if (ids.length === 0) { setMyClasses([]); return; }
      const { data: cl } = await supabase.from("classes").select("id, name").in("id", ids).order("sort_order");
      setMyClasses(cl || []);
      if (cl && cl[0] && !classFilter) setClassFilter(cl[0].id);
    }
    load();
  }, [user, refreshKey]);

  // Load groups
  useEffect(() => {
    if (!user) return;
    async function load() {
      setLoading(true);
      const { data: gs } = await supabase
        .from("learner_groups")
        .select("id, name")
        .eq("teacher_id", user!.id)
        .order("name");
      const ids = (gs || []).map((g) => g.id);
      if (ids.length === 0) { setGroups([]); setLoading(false); return; }
      const { data: members } = await supabase
        .from("learner_group_members")
        .select("group_id, student_id")
        .in("group_id", ids);
      const studentIds = Array.from(new Set((members || []).map((m) => m.student_id)));
      let studentMap = new Map<string, Student>();
      if (studentIds.length > 0) {
        const { data: stu } = await supabase
          .from("students")
          .select("id, first_name, last_name, student_number, class_id")
          .in("id", studentIds);
        const classIds = Array.from(new Set((stu || []).map((s) => s.class_id)));
        const { data: cls } = await supabase.from("classes").select("id, name").in("id", classIds);
        const cmap = new Map((cls || []).map((c) => [c.id, c.name]));
        (stu || []).forEach((s) => studentMap.set(s.id, { ...s, class_name: cmap.get(s.class_id) }));
      }
      const result: LearnerGroup[] = (gs || []).map((g) => ({
        id: g.id,
        name: g.name,
        members: (members || [])
          .filter((m) => m.group_id === g.id)
          .map((m) => studentMap.get(m.student_id))
          .filter(Boolean) as Student[],
      }));
      setGroups(result);
      setLoading(false);
    }
    load();
  }, [user, refreshKey]);

  // Load students for selected class in dialog
  useEffect(() => {
    if (!classFilter) { setClassStudents([]); return; }
    async function load() {
      const { data } = await supabase
        .from("students")
        .select("id, first_name, last_name, student_number, class_id")
        .eq("class_id", classFilter)
        .order("last_name");
      const cls = myClasses.find((c) => c.id === classFilter);
      setClassStudents((data || []).map((s) => ({ ...s, class_name: cls?.name })));
    }
    load();
  }, [classFilter, myClasses]);

  function openNew() {
    setEditing(null);
    setGroupName("");
    setSelectedIds(new Set());
    setSearch("");
    if (myClasses[0]) setClassFilter(myClasses[0].id);
    setDialogOpen(true);
  }

  function openEdit(g: LearnerGroup) {
    setEditing(g);
    setGroupName(g.name);
    setSelectedIds(new Set(g.members.map((m) => m.id)));
    setSearch("");
    if (myClasses[0]) setClassFilter(myClasses[0].id);
    setDialogOpen(true);
  }

  function toggleStudent(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  async function save() {
    if (!user || !groupName.trim()) {
      toast({ title: "Name required", variant: "destructive" });
      return;
    }
    if (selectedIds.size === 0) {
      toast({ title: "Add at least one learner", variant: "destructive" });
      return;
    }
    setSaving(true);
    try {
      let groupId = editing?.id;
      if (editing) {
        await supabase.from("learner_groups").update({ name: groupName.trim() }).eq("id", editing.id);
        await supabase.from("learner_group_members").delete().eq("group_id", editing.id);
      } else {
        const { data, error } = await supabase
          .from("learner_groups")
          .insert({ teacher_id: user.id, name: groupName.trim() })
          .select("id")
          .single();
        if (error) throw error;
        groupId = data.id;
      }
      const rows = Array.from(selectedIds).map((sid) => ({ group_id: groupId!, student_id: sid }));
      const { error: insErr } = await supabase.from("learner_group_members").insert(rows);
      if (insErr) throw insErr;
      toast({ title: editing ? "Group updated" : "Group created" });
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
    await supabase.from("learner_groups").delete().eq("id", deleteTarget.id);
    toast({ title: "Group deleted" });
    setDeleteTarget(null);
    setRefreshKey((k) => k + 1);
  }

  // Currently selected learners across all classes (for the dialog summary)
  const selectedSummary = (() => {
    const map = new Map<string, Student>();
    classStudents.forEach((s) => { if (selectedIds.has(s.id)) map.set(s.id, s); });
    // Include previously selected students that aren't in current class filter
    if (editing) {
      editing.members.forEach((m) => { if (selectedIds.has(m.id) && !map.has(m.id)) map.set(m.id, m); });
    }
    return Array.from(map.values());
  })();

  const filteredClassStudents = classStudents.filter((s) => {
    const q = search.toLowerCase();
    if (!q) return true;
    return (
      s.first_name.toLowerCase().includes(q) ||
      s.last_name.toLowerCase().includes(q) ||
      s.student_number.toLowerCase().includes(q)
    );
  });

  return (
    <div className="animate-fade-in">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Users className="h-6 w-6 text-primary" />
            <h1 className="text-2xl font-bold tracking-tight">Learner Groups</h1>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Create custom groups of learners from any of your classes (e.g. Extra Class).
          </p>
        </div>
        <Button onClick={openNew}>
          <Plus className="mr-2 h-4 w-4" /> New Group
        </Button>
      </div>

      {loading ? (
        <p className="text-muted-foreground">Loading groups...</p>
      ) : groups.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center">
            <Users className="mx-auto mb-3 h-10 w-10 text-muted-foreground/50" />
            <p className="text-muted-foreground">No learner groups yet.</p>
            <Button onClick={openNew} className="mt-4">
              <Plus className="mr-2 h-4 w-4" /> Create your first group
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {groups.map((g) => {
            const open = expanded.has(g.id);
            return (
              <Card key={g.id} className="shadow-sm">
                <CardHeader
                  className="cursor-pointer pb-3"
                  onClick={() =>
                    setExpanded((p) => {
                      const n = new Set(p);
                      if (n.has(g.id)) n.delete(g.id); else n.add(g.id);
                      return n;
                    })
                  }
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-2">
                      {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                      <CardTitle className="truncate text-lg">{g.name}</CardTitle>
                      <Badge variant="secondary">{g.members.length} learner{g.members.length !== 1 ? "s" : ""}</Badge>
                    </div>
                    <div className="flex shrink-0 gap-2">
                      <Button size="sm" variant="ghost" onClick={(e) => { e.stopPropagation(); openEdit(g); }}>
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button size="sm" variant="ghost" onClick={(e) => { e.stopPropagation(); setDeleteTarget(g); }}>
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </div>
                  </div>
                </CardHeader>
                {open && (
                  <CardContent className="pt-0">
                    {g.members.length === 0 ? (
                      <p className="text-sm text-muted-foreground">No learners.</p>
                    ) : (
                      <div className="grid gap-2 sm:grid-cols-2">
                        {g.members.map((s) => (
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
            <DialogTitle>{editing ? "Edit Group" : "New Learner Group"}</DialogTitle>
            <DialogDescription>
              Pick learners from any of your classes. They'll show up in Extra Class attendance.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>Group name</Label>
              <Input
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                placeholder="e.g. Maths Extra Class"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label className="text-xs">Browse class</Label>
                <Select value={classFilter} onValueChange={setClassFilter}>
                  <SelectTrigger><SelectValue placeholder="Select class" /></SelectTrigger>
                  <SelectContent>
                    {myClasses.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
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
                Learners in {myClasses.find((c) => c.id === classFilter)?.name || "class"}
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
                        onCheckedChange={() => toggleStudent(s.id)}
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
              {selectedSummary.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {selectedSummary.map((s) => (
                    <Badge key={s.id} variant="secondary" className="cursor-pointer" onClick={() => toggleStudent(s.id)}>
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
              {saving ? "Saving..." : editing ? "Save changes" : "Create group"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteTarget} onOpenChange={(o) => { if (!o) setDeleteTarget(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this group?</AlertDialogTitle>
            <AlertDialogDescription>
              "{deleteTarget?.name}" will be removed. Existing attendance records are kept.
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
