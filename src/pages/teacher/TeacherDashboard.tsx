import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useTeacherAssignmentsRefresh } from "@/hooks/useTeacherAssignmentsRefresh";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CheckCircle2, Clock, School, Users, BookOpen, ClipboardCheck, XCircle } from "lucide-react";
import { format } from "date-fns";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import WelcomeGreeting from "@/components/WelcomeGreeting";

interface ClassSubjectInfo {
  classId: string;
  className: string;
  subjects: string[];
  studentCount: number;
  isRegistration: boolean;
}

export default function TeacherDashboard() {
  const { user } = useAuth();
  const [classSubjects, setClassSubjects] = useState<ClassSubjectInfo[]>([]);
  const [periods, setPeriods] = useState<{ id: string; name: string }[]>([]);
  const [markedCount, setMarkedCount] = useState(0);
  const [totalSlots, setTotalSlots] = useState(0);
  const [markedSlots, setMarkedSlots] = useState<Set<string>>(new Set());
  const [allClassIds, setAllClassIds] = useState<string[]>([]);
  const [classNameMap, setClassNameMap] = useState<Record<string, string>>({});
  const [showCompleted, setShowCompleted] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const today = format(new Date(), "yyyy-MM-dd");

  useEffect(() => {
    if (!user) return;
    async function load() {
      const [{ data: ct }, { data: cst }, { data: p }] = await Promise.all([
        supabase.from("class_teachers").select("class_id").eq("user_id", user!.id),
        supabase.from("class_subject_teachers").select("class_id, subject_id").eq("teacher_id", user!.id),
        supabase.from("periods").select("id, name").order("sort_order"),
      ]);

      const regClassIds = new Set((ct || []).map((c) => c.class_id));
      const ids = Array.from(new Set([
        ...(ct?.map((c) => c.class_id) || []),
        ...(cst?.map((c) => c.class_id) || []),
      ]));

      if (ids.length === 0) {
        setPeriods(p || []);
        return;
      }

      const subjectIdsByClass: Record<string, string[]> = {};
      (cst || []).forEach((r) => {
        if (!subjectIdsByClass[r.class_id]) subjectIdsByClass[r.class_id] = [];
        subjectIdsByClass[r.class_id].push(r.subject_id);
      });

      const allSubjectIds = [...new Set((cst || []).map((r) => r.subject_id))];

      const [{ data: classes }, { data: subjects }, { data: students }, { data: att }] = await Promise.all([
        supabase.from("classes").select("id, name").in("id", ids),
        allSubjectIds.length > 0
          ? supabase.from("subjects").select("id, name").in("id", allSubjectIds)
          : Promise.resolve({ data: [] }),
        supabase.from("students").select("class_id").eq("status", "active").in("class_id", ids),
        supabase.from("attendance_records").select("period_id, class_id").eq("date", today).eq("teacher_id", user!.id),
      ]);

      const cMap: Record<string, string> = {};
      (classes || []).forEach((c) => { cMap[c.id] = c.name; });

      const subjectNameMap: Record<string, string> = {};
      (subjects || []).forEach((s) => { subjectNameMap[s.id] = s.name; });

      const studentCounts: Record<string, number> = {};
      (students || []).forEach((s) => { studentCounts[s.class_id] = (studentCounts[s.class_id] || 0) + 1; });

      const result: ClassSubjectInfo[] = ids.map((id) => ({
        classId: id,
        className: cMap[id] || id,
        subjects: (subjectIdsByClass[id] || []).map((sid) => subjectNameMap[sid] || sid),
        studentCount: studentCounts[id] || 0,
        isRegistration: regClassIds.has(id),
      }));

      const marked = new Set((att || []).map((a) => `${a.class_id}_${a.period_id}`));

      setClassSubjects(result);
      setPeriods(p || []);
      setMarkedSlots(marked);
      setMarkedCount(marked.size);
      setTotalSlots(ids.length * (p || []).length);
      setAllClassIds(ids);
      setClassNameMap(cMap);
    }
    load();
  }, [user, refreshKey]);

  useTeacherAssignmentsRefresh(user?.id, useCallback(() => setRefreshKey((k) => k + 1), []));

  const navigate = useNavigate();

  const cards = [
    { label: "My Classes", value: classSubjects.length, icon: School, gradient: "from-primary/10 to-primary/5", iconColor: "text-primary", border: "border-primary/20", onClick: () => navigate("/teacher/my-classes") },
    { label: "Mark Attendance", value: "Go", icon: ClipboardCheck, gradient: "from-accent/10 to-accent/5", iconColor: "text-accent-foreground", border: "border-accent/20", onClick: () => navigate("/teacher/attendance") },
    { label: "Periods Today", value: periods.length, icon: Clock, gradient: "from-warning/10 to-warning/5", iconColor: "text-warning", border: "border-warning/20", onClick: () => navigate("/teacher/attendance") },
    { label: "Completed", value: `${markedCount} / ${totalSlots}`, icon: CheckCircle2, gradient: "from-success/10 to-success/5", iconColor: "text-success", border: "border-success/20", onClick: () => setShowCompleted(true) },
  ];

  return (
    <div className="animate-fade-in">
      <WelcomeGreeting />
      <div className="mb-8">
        <h1 className="text-2xl font-bold tracking-tight">Teacher Dashboard</h1>
        <p className="mt-1 text-sm text-muted-foreground">Your classes and subjects overview</p>
      </div>

      <div className="mb-6 grid gap-5 grid-cols-2 md:grid-cols-4">
        {cards.map((c) => (
          <Card key={c.label} className={`border ${c.border} bg-gradient-to-br ${c.gradient} shadow-sm cursor-pointer transition-shadow hover:shadow-md`} onClick={c.onClick}>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">{c.label}</CardTitle>
              <div className={`rounded-lg bg-background/60 p-2 ${c.iconColor}`}>
                <c.icon className="h-4 w-4" />
              </div>
            </CardHeader>
            <CardContent><p className="text-3xl font-bold tracking-tight">{c.value}</p></CardContent>
          </Card>
        ))}
      </div>

      <Card className="shadow-sm">
        <CardHeader>
          <CardTitle className="text-lg">My Classes & Subjects</CardTitle>
        </CardHeader>
        <CardContent>
          {classSubjects.length === 0 ? (
            <div className="py-8 text-center text-muted-foreground">
              <School className="mx-auto mb-2 h-8 w-8 opacity-30" />
              No classes assigned yet. Go to <span className="font-medium">My Classes</span> to add one.
            </div>
          ) : (
            <div className="space-y-3">
              {classSubjects.map((cls) => (
                <div key={cls.classId} className="flex items-center gap-3 rounded-lg border p-4">
                  <div className="flex-1">
                    <div className="flex items-center gap-2">
                      <p className="font-semibold">{cls.className}</p>
                      {cls.isRegistration && (
                        <Badge variant="outline" className="text-xs">Registration</Badge>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2 mt-2">
                      {cls.subjects.length > 0 ? (
                        cls.subjects.map((subj) => (
                          <span key={subj} className="inline-flex items-center gap-1 rounded-full bg-primary/10 text-primary px-3 py-1 text-xs font-medium">
                            <BookOpen className="h-3 w-3" />
                            {subj}
                          </span>
                        ))
                      ) : (
                        <span className="text-xs text-muted-foreground italic">Registration class only</span>
                      )}
                    </div>
                  </div>
                  <Badge variant="secondary" className="shrink-0">
                    <Users className="mr-1 h-3 w-3" />
                    {cls.studentCount}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Completed status dialog */}
      <Dialog open={showCompleted} onOpenChange={setShowCompleted}>
        <DialogContent className="max-w-md max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Today's Attendance Status</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 mt-2">
            {allClassIds.length === 0 || periods.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-4">No classes or periods configured.</p>
            ) : (
              allClassIds.map((cid) => (
                <div key={cid} className="rounded-lg border p-3">
                  <p className="font-semibold text-sm mb-2">{classNameMap[cid] || cid}</p>
                  <div className="grid grid-cols-2 gap-2">
                    {periods.map((period) => {
                      const done = markedSlots.has(`${cid}_${period.id}`);
                      return (
                        <div
                          key={period.id}
                          className={`flex items-center gap-2 rounded-md px-3 py-2 text-xs font-medium ${
                            done
                              ? "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400"
                              : "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400"
                          }`}
                        >
                          {done ? (
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                          ) : (
                            <XCircle className="h-3.5 w-3.5 shrink-0" />
                          )}
                          <span className="truncate">{period.name}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}