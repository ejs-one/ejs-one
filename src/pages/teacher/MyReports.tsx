import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useTeacherAssignmentsRefresh } from "@/hooks/useTeacherAssignmentsRefresh";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { BarChart3, Users, CheckCircle2, XCircle } from "lucide-react";
import { format, subDays } from "date-fns";

interface AttendanceSummary {
  studentId: string;
  firstName: string;
  lastName: string;
  studentNumber: string;
  present: number;
  absent: number;
  total: number;
}

export default function MyReports() {
  const { user } = useAuth();
  const [classes, setClasses] = useState<{ id: string; name: string; teacherName: string }[]>([]);
  const [classId, setClassId] = useState("");
  const [dateFrom, setDateFrom] = useState(format(subDays(new Date(), 7), "yyyy-MM-dd"));
  const [dateTo, setDateTo] = useState(format(new Date(), "yyyy-MM-dd"));
  const [summaries, setSummaries] = useState<AttendanceSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    if (!user) return;
    async function loadClasses() {
      const [{ data: ct }, { data: cst }] = await Promise.all([
        supabase.from("class_teachers").select("class_id").eq("user_id", user!.id),
        supabase.from("class_subject_teachers").select("class_id").eq("teacher_id", user!.id),
      ]);
      const ids = Array.from(new Set([
        ...(ct?.map((c) => c.class_id) || []),
        ...(cst?.map((c) => c.class_id) || []),
      ]));
      if (ids.length === 0) return;
      // Pull recent attendance to figure out who actually marked each class
      const since = format(subDays(new Date(), 30), "yyyy-MM-dd");
      const [{ data }, { data: att }] = await Promise.all([
        supabase.from("classes").select("id, name").in("id", ids).order("sort_order"),
        supabase.from("attendance_records").select("class_id, teacher_id").in("class_id", ids).gte("date", since),
      ]);
      const teacherIds = Array.from(new Set((att || []).map((r) => r.teacher_id)));
      const { data: profs } = teacherIds.length
        ? await supabase.from("profiles").select("user_id, full_name, email").in("user_id", teacherIds)
        : { data: [] as { user_id: string; full_name: string | null; email: string | null }[] };

      const teacherSetByClass: Record<string, Set<string>> = {};
      (att || []).forEach((row) => {
        const p = profs?.find((pr) => pr.user_id === row.teacher_id);
        const name = p?.full_name || p?.email;
        if (!name) return;
        if (!teacherSetByClass[row.class_id]) teacherSetByClass[row.class_id] = new Set();
        teacherSetByClass[row.class_id].add(name);
      });
      const teacherByClass: Record<string, string> = {};
      Object.entries(teacherSetByClass).forEach(([cid, names]) => {
        teacherByClass[cid] = Array.from(names).join(", ");
      });

      setClasses((data || []).map((c) => ({ id: c.id, name: c.name, teacherName: teacherByClass[c.id] || "" })));
    }
    loadClasses();
  }, [user, refreshKey]);

  useTeacherAssignmentsRefresh(user?.id, useCallback(() => setRefreshKey((k) => k + 1), []));

  useEffect(() => {
    if (!classId || !dateFrom || !dateTo) { setSummaries([]); return; }
    async function loadReport() {
      setLoading(true);
      const [{ data: students }, { data: records }] = await Promise.all([
        supabase.from("students").select("id, first_name, last_name, student_number").eq("class_id", classId).order("last_name"),
        supabase.from("attendance_records").select("student_id, status").eq("class_id", classId).gte("date", dateFrom).lte("date", dateTo),
      ]);

      const countMap: Record<string, { present: number; absent: number }> = {};
      (records || []).forEach((r) => {
        if (!countMap[r.student_id]) countMap[r.student_id] = { present: 0, absent: 0 };
        if (r.status === "present") countMap[r.student_id].present++;
        else countMap[r.student_id].absent++;
      });

      setSummaries((students || []).map((s) => ({
        studentId: s.id,
        firstName: s.first_name,
        lastName: s.last_name,
        studentNumber: s.student_number,
        present: countMap[s.id]?.present || 0,
        absent: countMap[s.id]?.absent || 0,
        total: (countMap[s.id]?.present || 0) + (countMap[s.id]?.absent || 0),
      })));
      setLoading(false);
    }
    loadReport();
  }, [classId, dateFrom, dateTo]);

  const totalPresent = summaries.reduce((a, s) => a + s.present, 0);
  const totalAbsent = summaries.reduce((a, s) => a + s.absent, 0);
  const totalRecords = totalPresent + totalAbsent;
  const attendanceRate = totalRecords > 0 ? Math.round((totalPresent / totalRecords) * 100) : 0;

  return (
    <div className="animate-fade-in">
      <div className="mb-8">
        <h1 className="text-2xl font-bold tracking-tight">My Reports</h1>
        <p className="mt-1 text-sm text-muted-foreground">View attendance summaries for your classes</p>
      </div>

      <div className="mb-6 flex flex-wrap items-end gap-3">
        <div className="space-y-1.5">
          <Label className="text-xs font-medium">Class</Label>
          <Select value={classId} onValueChange={setClassId}>
            <SelectTrigger className="w-48"><SelectValue placeholder="Select class" /></SelectTrigger>
            <SelectContent>{classes.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}{c.teacherName ? ` — ${c.teacherName}` : ""}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs font-medium">From</Label>
          <Input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="w-40" />
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs font-medium">To</Label>
          <Input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="w-40" />
        </div>
      </div>

      {classId && (() => {
        const c = classes.find((cl) => cl.id === classId);
        return c?.teacherName ? (
          <div className="mb-4 flex items-center gap-2 text-sm">
            <span className="font-semibold">{c.name}</span>
            <span className="text-muted-foreground">— Teacher: {c.teacherName}</span>
          </div>
        ) : null;
      })()}

      {classId && summaries.length > 0 && (
        <>
          <div className="mb-6 grid gap-4 md:grid-cols-3">
            <Card className="border-primary/20 bg-gradient-to-br from-primary/10 to-primary/5 shadow-sm">
              <CardContent className="pt-6">
                <p className="text-sm text-muted-foreground">Attendance Rate</p>
                <p className="text-3xl font-bold tracking-tight">{attendanceRate}%</p>
              </CardContent>
            </Card>
            <Card className="border-success/20 bg-gradient-to-br from-success/10 to-success/5 shadow-sm">
              <CardContent className="pt-6 flex items-center gap-3">
                <CheckCircle2 className="h-5 w-5 text-success" />
                <div>
                  <p className="text-sm text-muted-foreground">Total Present</p>
                  <p className="text-2xl font-bold">{totalPresent}</p>
                </div>
              </CardContent>
            </Card>
            <Card className="border-destructive/20 bg-gradient-to-br from-destructive/10 to-destructive/5 shadow-sm">
              <CardContent className="pt-6 flex items-center gap-3">
                <XCircle className="h-5 w-5 text-destructive" />
                <div>
                  <p className="text-sm text-muted-foreground">Total Absent</p>
                  <p className="text-2xl font-bold">{totalAbsent}</p>
                </div>
              </CardContent>
            </Card>
          </div>

          <Card className="shadow-sm">
            <CardHeader><CardTitle className="text-lg">Student Breakdown</CardTitle></CardHeader>
            <CardContent>
              <div className="space-y-2">
                {summaries.map((s) => {
                  const rate = s.total > 0 ? Math.round((s.present / s.total) * 100) : 0;
                  return (
                    <div key={s.studentId} className="flex items-center gap-3 rounded-lg border p-3">
                      <div className="flex-1">
                        <span className="font-medium">{s.lastName}, {s.firstName}</span>
                        <span className="ml-2 font-mono text-xs text-muted-foreground">#{s.studentNumber}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge variant="secondary" className="text-xs">{s.present}P / {s.absent}A</Badge>
                        <span className={`text-xs font-semibold ${rate >= 80 ? "text-success" : rate >= 60 ? "text-warning" : "text-destructive"}`}>
                          {rate}%
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        </>
      )}

      {classId && !loading && summaries.length === 0 && (
        <div className="py-8 text-center text-muted-foreground">
          <BarChart3 className="mx-auto mb-2 h-8 w-8 opacity-30" />
          No attendance data for this period.
        </div>
      )}
    </div>
  );
}
