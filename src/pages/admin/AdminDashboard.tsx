import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { School, Users, AlertTriangle, CheckCircle, BarChart3, Clock, ChevronDown, ChevronRight, MessageSquare, Printer, Download } from "lucide-react";
import { format } from "date-fns";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import SendSmsDialog from "@/components/teacher/SendSmsDialog";
import WelcomeGreeting from "@/components/WelcomeGreeting";
import { useAuth } from "@/hooks/useAuth";

interface AbsentStudent {
  id: string;
  firstName: string;
  lastName: string;
  studentNumber: string;
  parentPhone: string | null;
}

interface ClassAttendance {
  classId: string;
  className: string;
  totalStudents: number;
  present: number;
  absent: number;
  marked: boolean;
  teacherName: string | null;
  markedAt: string | null;
  absentStudents: AbsentStudent[];
}

export default function AdminDashboard() {
  const [stats, setStats] = useState({ classes: 0, students: 0, absentToday: 0 });
  const [classStats, setClassStats] = useState<ClassAttendance[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedClasses, setExpandedClasses] = useState<Set<string>>(new Set());
  const [smsTarget, setSmsTarget] = useState<AbsentStudent | null>(null);

  function toggleClass(classId: string) {
    setExpandedClasses(prev => {
      const next = new Set(prev);
      next.has(classId) ? next.delete(classId) : next.add(classId);
      return next;
    });
  }

  useEffect(() => {
    async function load() {
      const today = new Date().toISOString().split("T")[0];

      const [
        { count: classCount },
        { count: studentCount },
        { count: absentCount },
        { data: classes },
        { data: students },
        { data: todayRecords },
      ] = await Promise.all([
        supabase.from("classes").select("*", { count: "exact", head: true }),
        supabase.from("students").select("*", { count: "exact", head: true }).eq("status", "active"),
        supabase.from("attendance_records").select("*", { count: "exact", head: true })
          .eq("status", "absent").eq("date", today),
        supabase.from("classes").select("id, name"),
        supabase.from("students").select("id, class_id, first_name, last_name, student_number, parent_phone").eq("status", "active"),
        supabase.from("attendance_records").select("student_id, class_id, status, period_id, teacher_id, created_at").eq("date", today),
      ]);

      const teacherIds = [...new Set(todayRecords?.map(r => r.teacher_id) ?? [])];
      const { data: profiles } = teacherIds.length > 0
        ? await supabase.from("profiles").select("user_id, full_name").in("user_id", teacherIds)
        : { data: [] };
      const profileMap: Record<string, string> = {};
      profiles?.forEach(p => { if (p.full_name) profileMap[p.user_id] = p.full_name; });

      setStats({ classes: classCount ?? 0, students: studentCount ?? 0, absentToday: absentCount ?? 0 });

      const { data: periods } = await supabase.from("periods").select("id, name");
      const regPeriod = periods?.find(p => p.name.toLowerCase().includes("registration"));

      const studentsByClass: Record<string, number> = {};
      const studentMap: Record<string, typeof students extends (infer T)[] | null ? T : never> = {};
      students?.forEach(s => {
        studentsByClass[s.class_id] = (studentsByClass[s.class_id] || 0) + 1;
        studentMap[s.id] = s;
      });

      const regRecords = regPeriod
        ? todayRecords?.filter(r => r.period_id === regPeriod.id) ?? []
        : todayRecords ?? [];

      const absentByClass: Record<string, number> = {};
      const presentByClass: Record<string, number> = {};
      const markedClasses = new Set<string>();
      const teacherByClass: Record<string, string> = {};
      const timeByClass: Record<string, string> = {};
      const absentStudentsByClass: Record<string, AbsentStudent[]> = {};

      regRecords.forEach(r => {
        markedClasses.add(r.class_id);
        if (!teacherByClass[r.class_id]) {
          teacherByClass[r.class_id] = profileMap[r.teacher_id] || "Unknown";
          timeByClass[r.class_id] = r.created_at;
        }
        if (r.status === "absent") {
          absentByClass[r.class_id] = (absentByClass[r.class_id] || 0) + 1;
          const student = studentMap[r.student_id];
          if (student) {
            if (!absentStudentsByClass[r.class_id]) absentStudentsByClass[r.class_id] = [];
            absentStudentsByClass[r.class_id].push({
              id: student.id,
              firstName: student.first_name,
              lastName: student.last_name,
              studentNumber: student.student_number,
              parentPhone: student.parent_phone,
            });
          }
        } else {
          presentByClass[r.class_id] = (presentByClass[r.class_id] || 0) + 1;
        }
      });

      const classAttendance: ClassAttendance[] = (classes ?? [])
        .filter(c => c.name !== "Unassigned" && (studentsByClass[c.id] ?? 0) > 0)
        .map(c => ({
          classId: c.id,
          className: c.name,
          totalStudents: studentsByClass[c.id] ?? 0,
          present: presentByClass[c.id] ?? 0,
          absent: absentByClass[c.id] ?? 0,
          marked: markedClasses.has(c.id),
          teacherName: teacherByClass[c.id] ?? null,
          markedAt: timeByClass[c.id] ?? null,
          absentStudents: absentStudentsByClass[c.id] ?? [],
        }))
        .sort((a, b) => b.absent - a.absent);

      setClassStats(classAttendance);
      setLoading(false);
    }
    load();
  }, []);

  const cards = [
    { label: "Total Classes", value: stats.classes, icon: School, gradient: "from-primary/10 to-primary/5", iconColor: "text-primary", border: "border-primary/20" },
    { label: "Total Students", value: stats.students, icon: Users, gradient: "from-success/10 to-success/5", iconColor: "text-success", border: "border-success/20" },
    { label: "Absent Today", value: stats.absentToday, icon: AlertTriangle, gradient: "from-warning/10 to-warning/5", iconColor: "text-warning", border: "border-warning/20" },
  ];

  const markedCount = classStats.filter(c => c.marked).length;
  const totalClassCount = classStats.length;

  function escapeHtml(s: unknown) {
    return String(s ?? "").replace(/[&<>"']/g, (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!)
    );
  }

  function buildRegisterHtml() {
    const markedClasses = classStats.filter(c => c.marked);
    if (markedClasses.length === 0) return null;

    const today = format(new Date(), "dd MMMM yyyy");

    const classesHtml = markedClasses.map(c => {
      const studentRows = c.absentStudents.length > 0
        ? c.absentStudents.map(s =>
            `<tr><td>${escapeHtml(s.studentNumber)}</td><td>${escapeHtml(s.lastName)}, ${escapeHtml(s.firstName)}</td><td>${escapeHtml(s.parentPhone || "—")}</td></tr>`
          ).join("")
        : `<tr><td colspan="3" style="text-align:center;color:#888;font-style:italic;">No absent students</td></tr>`;

      return `
        <div style="page-break-inside:avoid;margin-bottom:24px;">
          <h3 style="margin:0 0 4px;">${escapeHtml(c.className)}</h3>
          <p style="margin:0 0 8px;font-size:13px;color:#555;">
            Enrolled: ${c.totalStudents} &nbsp;|&nbsp; Present: ${c.present} &nbsp;|&nbsp; Absent: ${c.absent}
            &nbsp;|&nbsp; Marked by: ${escapeHtml(c.teacherName || "—")}
            ${c.markedAt ? ` &nbsp;|&nbsp; Time: ${format(new Date(c.markedAt), "HH:mm")}` : ""}
          </p>
          <table>
            <thead><tr><th>Accession No.</th><th>Student Name</th><th>Parent Phone</th></tr></thead>
            <tbody>${studentRows}</tbody>
          </table>
        </div>`;
    }).join("");

    return `<!DOCTYPE html><html><head><title>Attendance Register — ${today}</title>
      <style>
        body{font-family:Arial,sans-serif;padding:20px;font-size:14px;}
        h2{margin:0 0 4px;}
        table{width:100%;border-collapse:collapse;margin-bottom:8px;}
        th,td{border:1px solid #ccc;padding:6px 10px;text-align:left;font-size:13px;}
        th{background:#f5f5f5;font-weight:600;}
        @media print{body{padding:0;} .no-print{display:none;}}
      </style></head><body>
      <h2>Attendance Register</h2>
      <p style="margin:0 0 16px;color:#555;">Date: ${today} &nbsp;|&nbsp; ${markedClasses.length} classes marked</p>
      ${classesHtml}
    </body></html>`;
  }

  function handlePrintRegisters() {
    const html = buildRegisterHtml();
    if (!html) return;
    const printWindow = window.open("", "_blank");
    if (!printWindow) return;
    printWindow.document.write(html);
    printWindow.document.close();
    printWindow.print();
  }

  function handleDownloadRegisters() {
    const html = buildRegisterHtml();
    if (!html) return;
    const today = format(new Date(), "yyyy-MM-dd");
    const blob = new Blob([html], { type: "text/html" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Attendance_Register_${today}.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  return (
    <div className="animate-fade-in">
      <WelcomeGreeting />
      <div className="mb-6 sm:mb-8">
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight">Dashboard</h1>
        <p className="mt-1 text-xs sm:text-sm text-muted-foreground">Overview of your school attendance system</p>
      </div>

      <div className="grid gap-3 sm:gap-5 grid-cols-1 sm:grid-cols-3">
        {cards.map((c) => (
          <Card key={c.label} className={`border ${c.border} bg-gradient-to-br ${c.gradient} shadow-sm transition-shadow hover:shadow-md`}>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-xs sm:text-sm font-medium text-muted-foreground">{c.label}</CardTitle>
              <div className={`rounded-lg bg-background/60 p-2 ${c.iconColor}`}>
                <c.icon className="h-4 w-4" />
              </div>
            </CardHeader>
            <CardContent>
              <p className="text-2xl sm:text-3xl font-bold tracking-tight">{c.value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card className="mt-5 sm:mt-8">
        <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-base sm:text-lg">
              <BarChart3 className="h-5 w-5 text-primary" />
              Today's Registration Attendance
            </CardTitle>
            <p className="mt-1 text-xs sm:text-sm text-muted-foreground">
              {markedCount} of {totalClassCount} classes marked • Click a class to see absent students
            </p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" className="gap-1.5 text-xs sm:text-sm" onClick={handlePrintRegisters}>
              <Printer className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              Print
            </Button>
            <Button variant="outline" size="sm" className="gap-1.5 text-xs sm:text-sm" onClick={handleDownloadRegisters}>
              <Download className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              Download
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="text-sm text-muted-foreground">Loading...</p>
          ) : classStats.length === 0 ? (
            <p className="text-sm text-muted-foreground">No class data available.</p>
          ) : (
            <div className="space-y-0 overflow-x-auto">
              <Table className="min-w-[700px]">
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-8"></TableHead>
                    <TableHead>Class</TableHead>
                    <TableHead className="text-center">Enrolled</TableHead>
                    <TableHead className="text-center">Present</TableHead>
                    <TableHead className="text-center">Absent</TableHead>
                    <TableHead>Marked By</TableHead>
                    <TableHead>Time</TableHead>
                    <TableHead className="text-center">Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {classStats.map((c) => (
                    <Collapsible key={c.classId} open={expandedClasses.has(c.classId)} onOpenChange={() => toggleClass(c.classId)} asChild>
                      <>
                        <CollapsibleTrigger asChild>
                          <TableRow
                            className={`cursor-pointer hover:bg-muted/50 ${c.absent > 0 ? "bg-destructive/5" : ""}`}
                          >
                            <TableCell className="w-8 px-2">
                              {c.marked && c.absent > 0 ? (
                                expandedClasses.has(c.classId) ? (
                                  <ChevronDown className="h-4 w-4 text-muted-foreground" />
                                ) : (
                                  <ChevronRight className="h-4 w-4 text-muted-foreground" />
                                )
                              ) : null}
                            </TableCell>
                            <TableCell className="font-medium">{c.className}</TableCell>
                            <TableCell className="text-center">{c.totalStudents}</TableCell>
                            <TableCell className="text-center text-success font-medium">{c.marked ? c.present : "—"}</TableCell>
                            <TableCell className="text-center">
                              {c.marked ? (
                                <span className={`font-bold ${c.absent > 0 ? "text-destructive" : "text-success"}`}>
                                  {c.absent}
                                </span>
                              ) : "—"}
                            </TableCell>
                            <TableCell className="text-sm">
                              {c.marked && c.teacherName ? c.teacherName : "—"}
                            </TableCell>
                            <TableCell className="text-sm text-muted-foreground">
                              {c.marked && c.markedAt ? (
                                <span className="flex items-center gap-1">
                                  <Clock className="h-3 w-3" />
                                  {format(new Date(c.markedAt), "dd MMM, HH:mm")}
                                </span>
                              ) : "—"}
                            </TableCell>
                            <TableCell className="text-center">
                              {c.marked ? (
                                <Badge variant="outline" className="gap-1 border-success/30 text-success">
                                  <CheckCircle className="h-3 w-3" /> Marked
                                </Badge>
                              ) : (
                                <Badge variant="outline" className="gap-1 border-warning/30 text-warning">
                                  <AlertTriangle className="h-3 w-3" /> Pending
                                </Badge>
                              )}
                            </TableCell>
                          </TableRow>
                        </CollapsibleTrigger>
                        <CollapsibleContent asChild>
                          <tr>
                            <td colSpan={8} className="p-0">
                              <div className="bg-muted/30 border-t border-b px-6 py-3">
                                <p className="text-xs font-semibold text-muted-foreground mb-2 uppercase tracking-wide">
                                  Absent Students — {c.className}
                                </p>
                                {c.absentStudents.length === 0 ? (
                                  <p className="text-sm text-muted-foreground italic">No absent students.</p>
                                ) : (
                                  <Table>
                                    <TableHeader>
                                      <TableRow className="hover:bg-transparent">
                                        <TableHead className="text-xs h-8">Accession No.</TableHead>
                                        <TableHead className="text-xs h-8">Name</TableHead>
                                        <TableHead className="text-xs h-8">Parent Phone</TableHead>
                                        <TableHead className="text-xs h-8 text-center">SMS</TableHead>
                                      </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                      {c.absentStudents.map(s => (
                                        <TableRow key={s.id} className="hover:bg-background/50">
                                          <TableCell className="py-1.5 text-sm font-mono">{s.studentNumber}</TableCell>
                                          <TableCell className="py-1.5 text-sm font-medium">{s.lastName}, {s.firstName}</TableCell>
                                          <TableCell className="py-1.5 text-sm text-muted-foreground">{s.parentPhone || "—"}</TableCell>
                                          <TableCell className="py-1.5 text-center">
                                            {s.parentPhone ? (
                                              <Button
                                                variant="ghost"
                                                size="sm"
                                                className="h-7 px-2 text-primary hover:text-primary"
                                                onClick={(e) => {
                                                  e.stopPropagation();
                                                  setSmsTarget(s);
                                                }}
                                              >
                                                <MessageSquare className="h-3.5 w-3.5 mr-1" />
                                                SMS
                                              </Button>
                                            ) : (
                                              <span className="text-xs text-muted-foreground">No phone</span>
                                            )}
                                          </TableCell>
                                        </TableRow>
                                      ))}
                                    </TableBody>
                                  </Table>
                                )}
                              </div>
                            </td>
                          </tr>
                        </CollapsibleContent>
                      </>
                    </Collapsible>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {smsTarget && (
        <SendSmsDialog
          open={!!smsTarget}
          onOpenChange={(open) => !open && setSmsTarget(null)}
          studentName={`${smsTarget.firstName} ${smsTarget.lastName}`}
          studentId={smsTarget.id}
          parentPhone={smsTarget.parentPhone!}
          defaultReason="absence"
        />
      )}
    </div>
  );
}
