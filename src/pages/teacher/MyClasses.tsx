import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useTeacherAssignmentsRefresh } from "@/hooks/useTeacherAssignmentsRefresh";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { School, Users, Plus, X, ChevronDown, ChevronRight, MessageSquare, UserMinus } from "lucide-react";
import SendSmsDialog from "@/components/teacher/SendSmsDialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

interface StudentRow {
  id: string; first_name: string; last_name: string; student_number: string; parent_phone?: string;
}

interface MyClass {
  id: string; name: string; isRegistration: boolean; students: StudentRow[]; subjectId?: string; subjectName?: string; classId?: string;
}

export default function MyClasses() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [myClasses, setMyClasses] = useState<MyClass[]>([]);
  const [allClasses, setAllClasses] = useState<{ id: string; name: string }[]>([]);
  const [selectedClassToAdd, setSelectedClassToAdd] = useState("");
  const [adding, setAdding] = useState(false);
  const [expandedClasses, setExpandedClasses] = useState<Set<string>>(new Set());
  const [refreshKey, setRefreshKey] = useState(0);
  const [smsTarget, setSmsTarget] = useState<StudentRow | null>(null);
  const [removeConfirm, setRemoveConfirm] = useState<{ student: StudentRow; myClass: MyClass } | null>(null);

  useEffect(() => {
    if (!user) return;
    async function load() {
      const [{ data: ct }, { data: cst }] = await Promise.all([
        supabase.from("class_teachers").select("class_id").eq("user_id", user!.id),
        supabase.from("class_subject_teachers").select("class_id, subject_id").eq("teacher_id", user!.id),
      ]);
      const regIds = new Set(ct?.map((c) => c.class_id) || []);
      const subjectClassEntries = cst || [];
      const allClassIds = Array.from(new Set([...regIds, ...subjectClassEntries.map((c) => c.class_id)]));
      const allSubjectIds = Array.from(new Set(subjectClassEntries.map((c) => c.subject_id)));

      const [studentsRes, classesRes, allClassesRes, subjectsRes] = await Promise.all([
        allClassIds.length > 0
          ? supabase.from("students").select("id, first_name, last_name, student_number, parent_phone, class_id").eq("status", "active").in("class_id", allClassIds).order("last_name")
          : Promise.resolve({ data: [] as any[] }),
        allClassIds.length > 0
          ? supabase.from("classes").select("id, name").in("id", allClassIds).order("sort_order")
          : Promise.resolve({ data: [] as { id: string; name: string }[] }),
        supabase.from("classes").select("id, name").order("sort_order"),
        allSubjectIds.length > 0
          ? supabase.from("subjects").select("id, name").in("id", allSubjectIds)
          : Promise.resolve({ data: [] as { id: string; name: string }[] }),
      ]);

      const classMap = Object.fromEntries((classesRes.data || []).map((c) => [c.id, c.name]));
      const subjectMap = Object.fromEntries((subjectsRes.data || []).map((s) => [s.id, s.name]));
      const allStudents = studentsRes.data || [];

      // Fetch subject enrolments for all students currently visible (to filter subject classes)
      const allStudentIds = allStudents.map((s: any) => s.id);
      let studentSubjectMap = new Map<string, Set<string>>(); // subject_id -> set of student_ids
      if (allStudentIds.length > 0 && allSubjectIds.length > 0) {
        const { data: ss } = await supabase
          .from("student_subjects")
          .select("student_id, subject_id")
          .in("student_id", allStudentIds)
          .in("subject_id", allSubjectIds);
        for (const row of ss || []) {
          if (!studentSubjectMap.has(row.subject_id)) studentSubjectMap.set(row.subject_id, new Set());
          studentSubjectMap.get(row.subject_id)!.add(row.student_id);
        }
      }

      const result: MyClass[] = [];

      // Registration classes — show all students in the class
      for (const classId of regIds) {
        result.push({
          id: classId,
          name: classMap[classId] || classId,
          isRegistration: true,
          students: allStudents.filter((s: any) => s.class_id === classId),
        });
      }

      // Subject classes — show all students in the class assigned to the teacher.
      // Per-student subject enrolments are unreliable for many grades, so we display the
      // full class roster (matching Mark Attendance behaviour).
      for (const entry of subjectClassEntries) {
        const key = `${entry.class_id}_${entry.subject_id}`;
        const studentsInClass = allStudents.filter((s: any) => s.class_id === entry.class_id);

        result.push({
          id: key,
          name: classMap[entry.class_id] || entry.class_id,
          isRegistration: false,
          students: studentsInClass,
          subjectId: entry.subject_id,
          subjectName: subjectMap[entry.subject_id] || "Unknown",
          classId: entry.class_id,
        });
      }

      setMyClasses(result);
      setAllClasses(allClassesRes.data || []);
    }
    load();
  }, [user, refreshKey]);

  useTeacherAssignmentsRefresh(user?.id, useCallback(() => setRefreshKey((k) => k + 1), []));

  const hasRegistration = myClasses.some((c) => c.isRegistration);
  const registrationIds = new Set(myClasses.filter((c) => c.isRegistration).map((c) => c.id));
  const availableClasses = allClasses.filter((c) => !registrationIds.has(c.id));

  async function addRegistrationClass() {
    if (!user || !selectedClassToAdd) return;
    if (hasRegistration) {
      toast({ title: "Error", description: "You can only have one registration class. Remove the current one first.", variant: "destructive" });
      return;
    }
    setAdding(true);
    const { error } = await supabase.from("class_teachers").insert({ class_id: selectedClassToAdd, user_id: user.id });
    if (error) {
      toast({ title: "Error", description: error.message.includes("duplicate") ? "Already assigned" : error.message, variant: "destructive" });
    } else {
      toast({ title: "Registration class added!" });
      setSelectedClassToAdd("");
      setRefreshKey((k) => k + 1);
    }
    setAdding(false);
  }

  async function removeRegistrationClass(classId: string) {
    if (!user) return;
    const { error } = await supabase.from("class_teachers").delete().eq("class_id", classId).eq("user_id", user.id);
    if (error) {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    } else {
      toast({ title: "Registration class removed" });
      setRefreshKey((k) => k + 1);
    }
  }

  async function removeSubjectClass(classId: string, subjectId: string) {
    if (!user) return;
    const { error } = await supabase.from("class_subject_teachers").delete().eq("class_id", classId).eq("subject_id", subjectId).eq("teacher_id", user.id);
    if (error) {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    } else {
      toast({ title: "Subject class removed" });
      setRefreshKey((k) => k + 1);
    }
  }

  async function removeStudentFromClass() {
    if (!removeConfirm) return;
    const { student, myClass } = removeConfirm;
    const previousClasses = myClasses;

    // Optimistically remove the student only from the selected class card.
    setMyClasses((prev) =>
      prev.map((c) =>
        c.id === myClass.id
          ? { ...c, students: c.students.filter((s) => s.id !== student.id) }
          : c
      )
    );
    setRemoveConfirm(null);

    if (myClass.isRegistration) {
      const { error } = await supabase.from("students").delete().eq("id", student.id);
      if (error) {
        setMyClasses(previousClasses);
        toast({ title: "Error removing student", description: error.message, variant: "destructive" });
      } else {
        toast({ title: "Student removed", description: `${student.first_name} ${student.last_name} removed from ${myClass.name}` });
      }
    } else if (myClass.subjectId) {
      const { error } = await supabase
        .from("student_subjects")
        .delete()
        .eq("student_id", student.id)
        .eq("subject_id", myClass.subjectId);
      if (error) {
        setMyClasses(previousClasses);
        toast({ title: "Error removing student", description: error.message, variant: "destructive" });
      } else {
        toast({ title: "Student removed from subject", description: `${student.first_name} ${student.last_name} removed from ${myClass.subjectName}` });
      }
    }
  }

  function toggleExpand(classId: string) {
    setExpandedClasses((prev) => {
      const next = new Set(prev);
      next.has(classId) ? next.delete(classId) : next.add(classId);
      return next;
    });
  }

  return (
    <div className="animate-fade-in">
      <div className="mb-8">
        <h1 className="text-2xl font-bold tracking-tight">My Classes</h1>
        <p className="mt-1 text-sm text-muted-foreground">Manage your registration and subject classes</p>
      </div>

      {/* Add Registration Class */}
      <Card className="mb-6 shadow-sm">
        <CardHeader>
          <CardTitle className="text-lg">Add Registration Class</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-end gap-3">
            <div className="flex-1">
              <Select value={selectedClassToAdd} onValueChange={setSelectedClassToAdd}>
                <SelectTrigger><SelectValue placeholder="Select a class" /></SelectTrigger>
                <SelectContent>
                  {availableClasses.map((c) => (
                    <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button onClick={addRegistrationClass} disabled={!selectedClassToAdd || adding || hasRegistration} size="sm">
              <Plus className="mr-1 h-4 w-4" />
              {adding ? "Adding..." : "Add"}
            </Button>
            {hasRegistration && (
              <p className="text-xs text-muted-foreground mt-1">You already have a registration class. Remove it first to assign a different one.</p>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Class List */}
      <Card className="shadow-sm">
        <CardHeader>
          <CardTitle className="text-lg">All My Classes</CardTitle>
        </CardHeader>
        <CardContent>
          {myClasses.length === 0 ? (
            <div className="py-8 text-center text-muted-foreground">
              <School className="mx-auto mb-2 h-8 w-8 opacity-30" />
              No classes assigned yet.
            </div>
          ) : (
            <div className="space-y-3">
              {myClasses.map((c) => {
                const isExpanded = expandedClasses.has(c.id);
                return (
                  <div key={c.id} className="rounded-lg border transition-colors">
                    <div className="flex items-center gap-3 p-4 cursor-pointer hover:bg-muted/30" onClick={() => toggleExpand(c.id)}>
                      <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0">
                        {isExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                      </Button>
                      <div className="flex-1">
                        <div className="flex items-center gap-2">
                          <p className="font-semibold">{c.name}</p>
                          {c.isRegistration && <Badge variant="outline" className="text-xs border-primary/30 text-primary">Registration</Badge>}
                          {!c.isRegistration && <Badge variant="secondary" className="text-xs">{c.subjectName}</Badge>}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <Badge variant="secondary"><Users className="mr-1 h-3 w-3" />{c.students.length} students</Badge>
                        {c.isRegistration && (
                          <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-destructive"
                            onClick={(e) => { e.stopPropagation(); removeRegistrationClass(c.id); }} title="Remove registration class">
                            <X className="h-4 w-4" />
                          </Button>
                        )}
                        {!c.isRegistration && c.subjectId && c.classId && (
                          <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-destructive"
                            onClick={(e) => { e.stopPropagation(); removeSubjectClass(c.classId!, c.subjectId!); }} title="Remove subject class">
                            <X className="h-4 w-4" />
                          </Button>
                        )}
                      </div>
                    </div>
                    {isExpanded && (
                      <div className="border-t bg-muted/10 px-4 py-3">
                        {c.students.length > 0 ? (
                          <ul className="space-y-1 max-h-[50svh] sm:max-h-72 overflow-y-auto overscroll-contain [-webkit-overflow-scrolling:touch] [touch-action:pan-y] pr-1">
                            {c.students.map((s) => (
                              <li key={s.id} className="flex items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-muted/50">
                                <Users className="h-3.5 w-3.5 text-muted-foreground" />
                                <span className="font-medium">{s.last_name}, {s.first_name}</span>
                                <span className="ml-auto font-mono text-xs text-muted-foreground">#{s.student_number}</span>
                                {c.isRegistration && (
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    className="h-6 px-2 text-xs text-muted-foreground hover:text-destructive ml-1"
                                    onClick={(e) => { e.stopPropagation(); setRemoveConfirm({ student: s, myClass: c }); }}
                                    title={`Remove from ${c.name}`}
                                  >
                                    <UserMinus className="h-3 w-3 mr-1" /> Remove
                                  </Button>
                                )}
                                {!c.isRegistration && c.subjectId && (
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    className="h-6 px-2 text-xs text-muted-foreground hover:text-destructive ml-1"
                                    onClick={(e) => { e.stopPropagation(); setRemoveConfirm({ student: s, myClass: c }); }}
                                    title={`Remove from ${c.subjectName}`}
                                  >
                                    <UserMinus className="h-3 w-3 mr-1" /> Remove
                                  </Button>
                                )}
                                {s.parent_phone && (
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    className="h-6 px-2 text-xs text-muted-foreground hover:text-primary ml-1"
                                    onClick={(e) => { e.stopPropagation(); setSmsTarget(s); }}
                                    title="Send SMS to parent"
                                  >
                                    <MessageSquare className="h-3 w-3 mr-1" /> SMS
                                  </Button>
                                )}
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="text-sm text-muted-foreground text-center py-2">No students in this class</p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Remove Student Confirmation */}
      <AlertDialog open={!!removeConfirm} onOpenChange={(o) => { if (!o) setRemoveConfirm(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove student from {removeConfirm?.myClass.isRegistration ? removeConfirm?.myClass.name : removeConfirm?.myClass.subjectName}?</AlertDialogTitle>
            <AlertDialogDescription>
              <strong>{removeConfirm?.student.first_name} {removeConfirm?.student.last_name}</strong> will be removed from <strong>{removeConfirm?.myClass.isRegistration ? removeConfirm?.myClass.name : removeConfirm?.myClass.subjectName}</strong>.{" "}
              {removeConfirm?.myClass.isRegistration
                ? "This student will be permanently deleted from the system."
                : "The student will not be deleted from the system — only unlinked from this subject."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={removeStudentFromClass} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {smsTarget && smsTarget.parent_phone && (
        <SendSmsDialog
          open={!!smsTarget}
          onOpenChange={(o) => { if (!o) setSmsTarget(null); }}
          studentName={`${smsTarget.first_name} ${smsTarget.last_name}`}
          studentId={smsTarget.id}
          parentPhone={smsTarget.parent_phone}
          defaultReason="incident"
        />
      )}
    </div>
  );
}