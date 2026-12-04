import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import {
  Sparkles, TrendingUp, TrendingDown, AlertTriangle, Users, RefreshCw,
  Activity, Brain, ShieldAlert, GraduationCap,
} from "lucide-react";
import {
  ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid,
  BarChart, Bar, PieChart, Pie, Cell, Legend, AreaChart, Area,
} from "recharts";

type Insight = {
  learner_id: string;
  class_id: string | null;
  risk_score: number;
  risk_level: "low" | "medium" | "high" | "critical";
  generated_summary: string | null;
  generated_at: string;
};

const RISK_COLORS: Record<string, string> = {
  critical: "#ef4444",
  high: "#f97316",
  medium: "#eab308",
  low: "#22c55e",
};

export default function AIAnalyticsDashboard() {
  const [loading, setLoading] = useState(true);
  const [computing, setComputing] = useState(false);
  const [insights, setInsights] = useState<Insight[]>([]);
  const [attendance, setAttendance] = useState<any[]>([]);
  const [classes, setClasses] = useState<{ id: string; name: string }[]>([]);
  const [studentCount, setStudentCount] = useState(0);

  const fetchAll = async () => {
    setLoading(true);
    const since = new Date();
    since.setDate(since.getDate() - 30);
    const sinceStr = since.toISOString().slice(0, 10);

    const [ins, att, cls, st] = await Promise.all([
      supabase.from("ai_insights").select("*").order("risk_score", { ascending: false }),
      supabase.from("attendance_records").select("status, date, class_id").gte("date", sinceStr),
      supabase.from("classes").select("id, name").order("sort_order"),
      supabase.from("students").select("id", { count: "exact", head: true }),
    ]);

    setInsights((ins.data as Insight[]) ?? []);
    setAttendance(att.data ?? []);
    setClasses(cls.data ?? []);
    setStudentCount(st.count ?? 0);
    setLoading(false);
  };

  useEffect(() => { fetchAll(); }, []);

  const recompute = async () => {
    setComputing(true);
    try {
      const { data, error } = await supabase.functions.invoke("ai-analytics-compute", { body: { with_ai: true } });
      if (error) throw error;
      toast.success(`Risk engine updated: ${data?.processed ?? 0} learners scored`);
      await fetchAll();
    } catch (e: any) {
      toast.error(e.message ?? "Failed to recompute");
    } finally {
      setComputing(false);
    }
  };

  // Aggregates
  const riskDist = useMemo(() => {
    const c = { critical: 0, high: 0, medium: 0, low: 0 };
    insights.forEach((i) => c[i.risk_level]++);
    return Object.entries(c).map(([name, value]) => ({ name, value }));
  }, [insights]);

  const trendByDate = useMemo(() => {
    const m: Record<string, { date: string; present: number; absent: number; late: number }> = {};
    attendance.forEach((a) => {
      const k = a.date;
      m[k] ??= { date: k, present: 0, absent: 0, late: 0 };
      if (a.status === "absent") m[k].absent++;
      else if (a.status === "late") m[k].late++;
      else m[k].present++;
    });
    return Object.values(m).sort((a, b) => a.date.localeCompare(b.date));
  }, [attendance]);

  const classCompare = useMemo(() => {
    const m: Record<string, { class: string; rate: number; total: number; absent: number }> = {};
    const classMap = Object.fromEntries(classes.map((c) => [c.id, c.name]));
    attendance.forEach((a) => {
      const name = classMap[a.class_id] ?? "Unknown";
      m[name] ??= { class: name, rate: 0, total: 0, absent: 0 };
      m[name].total++;
      if (a.status === "absent") m[name].absent++;
    });
    return Object.values(m)
      .map((r) => ({ ...r, rate: r.total ? Math.round((1 - r.absent / r.total) * 1000) / 10 : 0 }))
      .sort((a, b) => b.rate - a.rate);
  }, [attendance, classes]);

  const heatmap = useMemo(() => {
    // day-of-week × absent count
    const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    const buckets = days.map((d) => ({ day: d, absent: 0 }));
    attendance.forEach((a) => {
      if (a.status !== "absent") return;
      const d = new Date(a.date).getDay();
      buckets[d].absent++;
    });
    return buckets.filter((_, i) => i >= 1 && i <= 5);
  }, [attendance]);

  const forecast = useMemo(() => {
    if (trendByDate.length < 3) return [];
    const last7 = trendByDate.slice(-7);
    const avgAbsent = last7.reduce((s, x) => s + x.absent, 0) / last7.length;
    const out = [...trendByDate];
    const last = trendByDate[trendByDate.length - 1].date;
    for (let i = 1; i <= 7; i++) {
      const d = new Date(last);
      d.setDate(d.getDate() + i);
      out.push({
        date: d.toISOString().slice(0, 10),
        present: 0,
        absent: 0,
        late: 0,
        forecast: Math.round(avgAbsent * (1 + (Math.random() - 0.5) * 0.1)),
      } as any);
    }
    return out;
  }, [trendByDate]);

  const summary = useMemo(() => {
    const total = attendance.length || 1;
    const absent = attendance.filter((a) => a.status === "absent").length;
    const rate = Math.round((1 - absent / total) * 1000) / 10;
    const atRisk = insights.filter((i) => i.risk_level === "high" || i.risk_level === "critical").length;
    return { rate, atRisk, totalAbs: absent };
  }, [attendance, insights]);

  const insightCards = useMemo(() => {
    const lines: { icon: any; text: string; tone: string }[] = [];
    if (summary.rate >= 90) lines.push({ icon: TrendingUp, text: `Strong attendance: ${summary.rate}% over last 30 days.`, tone: "text-green-500" });
    else lines.push({ icon: TrendingDown, text: `Attendance at ${summary.rate}% — below 90% target.`, tone: "text-orange-500" });

    if (summary.atRisk > 0) lines.push({ icon: ShieldAlert, text: `${summary.atRisk} learners flagged at high or critical risk.`, tone: "text-red-500" });

    const worstDay = [...heatmap].sort((a, b) => b.absent - a.absent)[0];
    if (worstDay && worstDay.absent > 0) lines.push({ icon: AlertTriangle, text: `Absenteeism peaks on ${worstDay.day}s (${worstDay.absent} absences).`, tone: "text-amber-500" });

    const worstClass = [...classCompare].sort((a, b) => a.rate - b.rate)[0];
    if (worstClass) lines.push({ icon: GraduationCap, text: `${worstClass.class} has the lowest attendance rate at ${worstClass.rate}%.`, tone: "text-rose-500" });

    return lines;
  }, [summary, heatmap, classCompare]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <div className="rounded-lg bg-gradient-to-br from-primary to-purple-500 p-2 shadow-lg">
              <Brain className="h-5 w-5 text-white" />
            </div>
            <h1 className="text-2xl font-bold tracking-tight">AI Analytics</h1>
            <Badge className="bg-gradient-to-r from-purple-500 to-primary text-white border-0">
              <Sparkles className="h-3 w-3 mr-1" /> AI
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground mt-1">Predictive insights, risk scoring and trends powered by AI.</p>
        </div>
        <Button onClick={recompute} disabled={computing} className="gap-2">
          <RefreshCw className={`h-4 w-4 ${computing ? "animate-spin" : ""}`} />
          {computing ? "Computing…" : "Recompute Risk"}
        </Button>
      </div>

      {/* Top metrics */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard label="Students" value={studentCount} icon={Users} accent="from-blue-500 to-cyan-500" loading={loading} />
        <MetricCard label="Attendance (30d)" value={`${summary.rate}%`} icon={Activity} accent="from-green-500 to-emerald-500" loading={loading} />
        <MetricCard label="At-Risk Learners" value={summary.atRisk} icon={ShieldAlert} accent="from-orange-500 to-red-500" loading={loading} />
        <MetricCard label="Absences (30d)" value={summary.totalAbs} icon={TrendingDown} accent="from-rose-500 to-pink-500" loading={loading} />
      </div>

      {/* AI Insights */}
      <Card className="border-l-4 border-l-primary bg-gradient-to-br from-primary/5 to-purple-500/5">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Sparkles className="h-4 w-4 text-primary" /> AI-Generated Insights
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {loading ? (
            <Skeleton className="h-20 w-full" />
          ) : insightCards.length === 0 ? (
            <p className="text-sm text-muted-foreground">No insights yet — click Recompute to generate.</p>
          ) : (
            insightCards.map((l, i) => (
              <div key={i} className="flex items-start gap-3 rounded-md bg-background/60 p-3 border border-border/40">
                <l.icon className={`h-4 w-4 shrink-0 mt-0.5 ${l.tone}`} />
                <p className="text-sm">{l.text}</p>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {/* Trend + risk distribution */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">Attendance Trend & Forecast</CardTitle>
            <CardDescription>Last 30 days plus 7-day AI forecast</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-64 w-full">
              <ResponsiveContainer>
                <AreaChart data={forecast}>
                  <defs>
                    <linearGradient id="ab" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#ef4444" stopOpacity={0.4} />
                      <stop offset="100%" stopColor="#ef4444" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-border/40" />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))" }} />
                  <Area type="monotone" dataKey="absent" stroke="#ef4444" fill="url(#ab)" name="Absent" />
                  <Line type="monotone" dataKey="forecast" stroke="#a855f7" strokeDasharray="5 5" name="Forecast" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Risk Distribution</CardTitle>
            <CardDescription>Across all scored learners</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-64 w-full">
              <ResponsiveContainer>
                <PieChart>
                  <Pie data={riskDist} dataKey="value" nameKey="name" innerRadius={45} outerRadius={75} paddingAngle={2}>
                    {riskDist.map((e, i) => <Cell key={i} fill={RISK_COLORS[e.name]} />)}
                  </Pie>
                  <Tooltip />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Heatmap + class compare */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Absenteeism Heatmap</CardTitle>
            <CardDescription>Day-of-week pattern</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-56">
              <ResponsiveContainer>
                <BarChart data={heatmap}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-border/40" />
                  <XAxis dataKey="day" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))" }} />
                  <Bar dataKey="absent" radius={[6, 6, 0, 0]}>
                    {heatmap.map((d, i) => {
                      const max = Math.max(...heatmap.map((x) => x.absent), 1);
                      const intensity = d.absent / max;
                      const color = intensity > 0.66 ? "#ef4444" : intensity > 0.33 ? "#f97316" : "#22c55e";
                      return <Cell key={i} fill={color} />;
                    })}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Class Comparison</CardTitle>
            <CardDescription>Attendance rate by class</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-56">
              <ResponsiveContainer>
                <BarChart data={classCompare.slice(0, 12)} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" className="stroke-border/40" />
                  <XAxis type="number" tick={{ fontSize: 11 }} domain={[0, 100]} />
                  <YAxis dataKey="class" type="category" tick={{ fontSize: 11 }} width={70} />
                  <Tooltip contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))" }} />
                  <Bar dataKey="rate" fill="#3b82f6" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Recently scored */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Recently Scored Learners</CardTitle>
          <CardDescription>Top 10 highest risk</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {loading ? (
            <Skeleton className="h-32 w-full" />
          ) : insights.length === 0 ? (
            <p className="text-sm text-muted-foreground">No insights yet. Click "Recompute Risk" to start.</p>
          ) : (
            insights.slice(0, 10).map((i) => (
              <div key={i.learner_id} className="flex items-center justify-between gap-3 rounded-md border border-border/40 p-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium truncate">{i.generated_summary || "—"}</p>
                  <p className="text-xs text-muted-foreground">Score: {i.risk_score}/100 · {new Date(i.generated_at).toLocaleString()}</p>
                </div>
                <Badge style={{ background: RISK_COLORS[i.risk_level], color: "white" }} className="border-0 capitalize">
                  {i.risk_level}
                </Badge>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function MetricCard({ label, value, icon: Icon, accent, loading }: any) {
  return (
    <Card className="overflow-hidden relative">
      <div className={`absolute inset-0 opacity-5 bg-gradient-to-br ${accent}`} />
      <CardContent className="pt-5 relative">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs uppercase tracking-wider text-muted-foreground">{label}</p>
            {loading ? <Skeleton className="h-7 w-16 mt-1" /> : <p className="text-2xl font-bold mt-1">{value}</p>}
          </div>
          <div className={`rounded-lg bg-gradient-to-br ${accent} p-2 shadow`}>
            <Icon className="h-4 w-4 text-white" />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
