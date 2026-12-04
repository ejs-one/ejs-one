import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { MessageSquare, Search, Clock, UserX, Clock3, AlertTriangle, Pencil, Inbox } from "lucide-react";
import { format } from "date-fns";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";

type Category = "all" | "absence" | "late" | "misbehaviour" | "custom";

function categorize(message: string): Exclude<Category, "all"> {
  const m = message.toLowerCase();
  if (/(absent|absence|did not attend|was not at school)/.test(m)) return "absence";
  if (/(late|arrived late|tardy|punctual)/.test(m)) return "late";
  if (/(behaviour|behavior|misbehav|incident|disrupt|fight|misconduct)/.test(m)) return "misbehaviour";
  return "custom";
}

const CATEGORY_META: Record<Exclude<Category, "all">, { label: string; icon: typeof UserX; color: string; badgeClass: string }> = {
  absence: { label: "Absence", icon: UserX, color: "text-destructive", badgeClass: "bg-destructive/10 text-destructive border-destructive/20" },
  late: { label: "Late", icon: Clock3, color: "text-amber-500", badgeClass: "bg-amber-500/10 text-amber-600 border-amber-500/20" },
  misbehaviour: { label: "Behavioural", icon: AlertTriangle, color: "text-orange-500", badgeClass: "bg-orange-500/10 text-orange-600 border-orange-500/20" },
  custom: { label: "Custom", icon: Pencil, color: "text-primary", badgeClass: "bg-primary/10 text-primary border-primary/20" },
};

interface SmsLogRow {
  id: string;
  studentName: string;
  phone: string;
  message: string;
  sentAt: string;
  teacherName?: string;
}

export default function SmsHistory() {
  const { user, role } = useAuth();
  const [logs, setLogs] = useState<SmsLogRow[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [activeCategory, setActiveCategory] = useState<Category>("all");

  useEffect(() => {
    if (!user || !role) return;
    async function load() {
      setLoading(true);

      // Build query — teachers see their own, admins see all.
      //
      // kind = 'sent' only: a parent-reported absence leaves a suppression
      // marker in this table so the daily batch skips that learner, and a
      // marker is not a message. Showing it here would put texts in the
      // history that nobody's phone ever received.
      let query = supabase
        .from("sms_logs")
        .select("id, phone, message, created_at, student_id, teacher_id")
        .eq("kind", "sent")
        .order("created_at", { ascending: false })
        .limit(500);

      if (role !== "admin") {
        query = query.eq("teacher_id", user!.id);
      }

      const { data: smsData } = await query;
      if (!smsData || smsData.length === 0) {
        setLogs([]);
        setLoading(false);
        return;
      }

      // Fetch student names
      const studentIds = Array.from(new Set(smsData.map((s) => s.student_id).filter(Boolean)));
      const teacherIds = Array.from(new Set(smsData.map((s) => s.teacher_id).filter(Boolean)));

      const [studentsRes, profilesRes] = await Promise.all([
        studentIds.length > 0
          ? supabase.from("students").select("id, first_name, last_name").in("id", studentIds)
          : Promise.resolve({ data: [] as any[] }),
        teacherIds.length > 0
          ? supabase.from("profiles").select("user_id, full_name, email").in("user_id", teacherIds)
          : Promise.resolve({ data: [] as any[] }),
      ]);

      const studentMap = Object.fromEntries(
        (studentsRes.data || []).map((s: any) => [s.id, `${s.first_name} ${s.last_name}`])
      );
      const teacherMap = Object.fromEntries(
        (profilesRes.data || []).map((p: any) => [p.user_id, p.full_name || p.email || "Unknown"])
      );

      const rows: SmsLogRow[] = smsData.map((s) => ({
        id: s.id,
        studentName: studentMap[s.student_id] || "Unknown Student",
        phone: s.phone,
        message: s.message || "—",
        sentAt: s.created_at,
        teacherName: s.teacher_id ? teacherMap[s.teacher_id] || "Unknown" : "Unknown",
      }));

      setLogs(rows);
      setLoading(false);
    }
    load();
  }, [user, role]);

  const logsWithCategory = useMemo(
    () => logs.map((l) => ({ ...l, category: categorize(l.message) })),
    [logs]
  );

  const counts = useMemo(() => {
    const c = { all: logsWithCategory.length, absence: 0, late: 0, misbehaviour: 0, custom: 0 };
    logsWithCategory.forEach((l) => { c[l.category] += 1; });
    return c;
  }, [logsWithCategory]);

  const filtered = logsWithCategory.filter((l) => {
    if (activeCategory !== "all" && l.category !== activeCategory) return false;
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      l.studentName.toLowerCase().includes(q) ||
      l.phone.includes(q) ||
      l.message.toLowerCase().includes(q) ||
      (l.teacherName && l.teacherName.toLowerCase().includes(q))
    );
  });

  const categories: Category[] = ["all", "absence", "late", "misbehaviour", "custom"];

  return (
    <div className="animate-fade-in">
      <div className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight">SMS History</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {role === "admin" ? "View all SMS messages sent by teachers" : "View your sent SMS messages"}
        </p>
      </div>

      <div className="mb-4 relative max-w-sm">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          placeholder="Search by student, phone, or message..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="pl-9"
        />
      </div>

      <Tabs value={activeCategory} onValueChange={(v) => setActiveCategory(v as Category)} className="w-full">
        <TabsList className="grid w-full grid-cols-5 h-auto p-1">
          {categories.map((cat) => {
            const isAll = cat === "all";
            const meta = isAll ? null : CATEGORY_META[cat];
            const Icon = isAll ? Inbox : meta!.icon;
            const label = isAll ? "All" : meta!.label;
            return (
              <TabsTrigger
                key={cat}
                value={cat}
                className="flex flex-col sm:flex-row items-center gap-1.5 py-2 px-2 data-[state=active]:shadow-sm"
              >
                <Icon className={cn("h-4 w-4 shrink-0", isAll ? "text-muted-foreground" : meta!.color)} />
                <span className="text-xs sm:text-sm font-medium truncate">{label}</span>
                <Badge variant="secondary" className="text-[10px] h-4 px-1.5 ml-0.5">{counts[cat]}</Badge>
              </TabsTrigger>
            );
          })}
        </TabsList>

        {categories.map((cat) => (
          <TabsContent key={cat} value={cat} className="mt-4">
            <Card className="shadow-sm">
              <CardHeader>
                <CardTitle className="text-lg flex items-center gap-2">
                  {cat === "all" ? (
                    <Inbox className="h-5 w-5" />
                  ) : (
                    (() => {
                      const Icon = CATEGORY_META[cat].icon;
                      return <Icon className={cn("h-5 w-5", CATEGORY_META[cat].color)} />;
                    })()
                  )}
                  {cat === "all" ? "All Messages" : `${CATEGORY_META[cat].label} Messages`}
                  <Badge variant="secondary" className="ml-2">{filtered.length}</Badge>
                </CardTitle>
              </CardHeader>
              <CardContent>
                {loading ? (
                  <div className="flex justify-center py-8">
                    <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
                  </div>
                ) : filtered.length === 0 ? (
                  <div className="py-8 text-center text-muted-foreground">
                    <MessageSquare className="mx-auto mb-2 h-8 w-8 opacity-30" />
                    No {cat === "all" ? "" : CATEGORY_META[cat].label.toLowerCase() + " "}messages found.
                  </div>
                ) : (
                  <div className="space-y-3 max-h-[600px] overflow-y-auto">
                    {filtered.map((log) => (
                      <div key={log.id} className="rounded-lg border p-4 hover:bg-muted/30 transition-colors">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-semibold text-sm">{log.studentName}</span>
                              <Badge variant="outline" className={cn("text-xs", CATEGORY_META[log.category].badgeClass)}>
                                {CATEGORY_META[log.category].label}
                              </Badge>
                              <Badge variant="outline" className="text-xs font-mono">{log.phone}</Badge>
                            </div>
                            <p className="mt-1.5 text-sm text-foreground/80 whitespace-pre-wrap break-words">{log.message}</p>
                          </div>
                          <div className="shrink-0 text-right">
                            <div className="flex items-center gap-1 text-xs text-muted-foreground">
                              <Clock className="h-3 w-3" />
                              {format(new Date(log.sentAt), "dd MMM yyyy")}
                            </div>
                            <div className="text-xs text-muted-foreground mt-0.5">
                              {format(new Date(log.sentAt), "HH:mm")}
                            </div>
                          </div>
                        </div>
                        {log.teacherName && (
                          <div className="mt-2 pt-2 border-t">
                            <span className="text-xs text-muted-foreground">Sent by: <span className="font-medium text-foreground/70">{log.teacherName}</span></span>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        ))}
      </Tabs>
    </div>
  );
}
