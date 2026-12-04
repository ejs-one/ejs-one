import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useToast } from "@/hooks/use-toast";
import { UserCheck } from "lucide-react";

interface Student {
  id: string;
  first_name: string;
  last_name: string;
  class_id: string;
}

interface TeacherOption {
  teacher_id: string;
  full_name: string;
}

interface SubjectForTeacher {
  subject_id: string;
  subject_name: string;
  assigned: boolean;
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  student: Student | null;
  onSaved: () => void;
}

export default function AssignStudentTeacherSubject({ open, onOpenChange, student, onSaved }: Props) {
  const [teachers, setTeachers] = useState<TeacherOption[]>([]);
  const [selectedTeacher, setSelectedTeacher] = useState("");
  const [subjects, setSubjects] = useState<SubjectForTeacher[]>([]);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(false);
  const { toast } = useToast();

  // Load teachers assigned to the student's class
  useEffect(() => {
    if (!open || !student) return;
    setSelectedTeacher("");
    setSubjects([]);
    loadTeachers();
  }, [open, student]);

  async function loadTeachers() {
    if (!student) return;
    setLoading(true);
    // Get distinct teachers for this class from class_subject_teachers
    const { data: cst } = await supabase
      .from("class_subject_teachers")
      .select("teacher_id")
      .eq("class_id", student.class_id);

    const teacherIds = [...new Set((cst || []).map((r) => r.teacher_id))];
    if (teacherIds.length === 0) {
      setTeachers([]);
      setLoading(false);
      return;
    }

    // Get teacher names from profiles
    const { data: profiles } = await supabase
      .from("profiles")
      .select("user_id, full_name")
      .in("user_id", teacherIds);

    setTeachers(
      (profiles || []).map((p) => ({
        teacher_id: p.user_id,
        full_name: p.full_name || p.user_id,
      }))
    );
    setLoading(false);
  }

  // Load subjects for selected teacher in this class, and check which are already assigned to the student
  useEffect(() => {
    if (!selectedTeacher || !student) {
      setSubjects([]);
      return;
    }
    loadSubjectsForTeacher();
  }, [selectedTeacher]);

  async function loadSubjectsForTeacher() {
    if (!student || !selectedTeacher) return;
    setLoading(true);

    // Get subjects this teacher teaches in this class
    const { data: cst } = await supabase
      .from("class_subject_teachers")
      .select("subject_id")
      .eq("class_id", student.class_id)
      .eq("teacher_id", selectedTeacher);

    const subjectIds = (cst || []).map((r) => r.subject_id);
    if (subjectIds.length === 0) {
      setSubjects([]);
      setLoading(false);
      return;
    }

    // Get subject names
    const { data: subjectRows } = await supabase
      .from("subjects")
      .select("id, name")
      .in("id", subjectIds);

    // Check which are already assigned to this student
    const { data: existing } = await supabase
      .from("student_subjects")
      .select("subject_id")
      .eq("student_id", student.id)
      .in("subject_id", subjectIds);

    const assignedSet = new Set((existing || []).map((r) => r.subject_id));

    setSubjects(
      (subjectRows || []).map((s) => ({
        subject_id: s.id,
        subject_name: s.name,
        assigned: assignedSet.has(s.id),
      }))
    );
    setLoading(false);
  }

  function toggleSubject(subjectId: string) {
    setSubjects((prev) =>
      prev.map((s) =>
        s.subject_id === subjectId ? { ...s, assigned: !s.assigned } : s
      )
    );
  }

  async function save() {
    if (!student) return;
    setSaving(true);

    const subjectIds = subjects.filter((s) => s.assigned).map((s) => s.subject_id);
    const unassignedIds = subjects.filter((s) => !s.assigned).map((s) => s.subject_id);

    // Remove unassigned
    if (unassignedIds.length > 0) {
      await supabase
        .from("student_subjects")
        .delete()
        .eq("student_id", student.id)
        .in("subject_id", unassignedIds);
    }

    // Upsert assigned (insert ignore conflicts)
    if (subjectIds.length > 0) {
      const rows = subjectIds.map((subject_id) => ({
        student_id: student.id,
        subject_id,
      }));
      // Delete then insert to avoid conflict issues
      await supabase
        .from("student_subjects")
        .delete()
        .eq("student_id", student.id)
        .in("subject_id", subjectIds);
      const { error } = await supabase.from("student_subjects").insert(rows);
      if (error) {
        toast({ title: "Error", description: error.message, variant: "destructive" });
        setSaving(false);
        return;
      }
    }

    toast({
      title: "Subjects updated",
      description: `${subjectIds.length} subject(s) assigned for ${student.first_name} ${student.last_name}`,
    });
    setSaving(false);
    onOpenChange(false);
    onSaved();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <UserCheck className="h-5 w-5 text-primary" />
            Assign to Teacher & Subject
          </DialogTitle>
        </DialogHeader>

        {student && (
          <p className="text-sm text-muted-foreground">
            Student: <span className="font-medium text-foreground">{student.first_name} {student.last_name}</span>
          </p>
        )}

        <div className="space-y-4 pt-2">
          <div className="space-y-2">
            <Label>Select Teacher</Label>
            {teachers.length === 0 && !loading ? (
              <p className="text-sm text-muted-foreground italic">
                No teachers assigned to this class yet. Assign teachers in Teacher Assignment first.
              </p>
            ) : (
              <Select value={selectedTeacher} onValueChange={setSelectedTeacher}>
                <SelectTrigger>
                  <SelectValue placeholder="Choose a teacher…" />
                </SelectTrigger>
                <SelectContent>
                  {teachers.map((t) => (
                    <SelectItem key={t.teacher_id} value={t.teacher_id}>
                      {t.full_name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>

          {selectedTeacher && subjects.length === 0 && !loading && (
            <p className="text-sm text-muted-foreground italic">
              This teacher has no subjects assigned in this class.
            </p>
          )}

          {subjects.length > 0 && (
            <div className="space-y-2">
              <Label>Subjects taught by this teacher</Label>
              <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                {subjects.map((subj) => (
                  <label
                    key={subj.subject_id}
                    className="flex items-center gap-3 rounded-md border p-3 cursor-pointer hover:bg-muted/40 transition-colors"
                  >
                    <Checkbox
                      checked={subj.assigned}
                      onCheckedChange={() => toggleSubject(subj.subject_id)}
                    />
                    <span className="text-sm font-medium">{subj.subject_name}</span>
                  </label>
                ))}
              </div>
            </div>
          )}

          {subjects.length > 0 && (
            <div className="flex justify-between items-center pt-1">
              <span className="text-xs text-muted-foreground">
                {subjects.filter((s) => s.assigned).length} subject(s) selected
              </span>
              <Button onClick={save} disabled={saving}>
                {saving ? "Saving…" : "Save"}
              </Button>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
