import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { Search, RefreshCw, ShieldAlert, Sparkles, AlertTriangle } from "lucide-react";

type Row = {
  learner_id: string;
  class_id: string | null;
  risk_score: number;
  risk_level: "low" | "medium" | "high" | "critical";
  generated_summary: string | null;
  recommendations: string[];
  generated_at: string;
  student?: { first_name: string; last_name: string; student_number: string };
  class?: { name: string };
};

const RISK_COLORS: Record<string, string> = {
  critical: "bg-red-500 text-white",
  high: "bg-orange-500 text-white",
  medium: "bg-yellow-500 text-black",
  low: "bg-green-500 text-white",
};

const RISK_BORDER: Record<string, string> = {
  critical: "border-l-[6px] border-l-red-500 bg-red-500/10",
  high: "border-l-[6px] border-l-orange-500 bg-orange-500/10",
  medium: "border-l-[6px] border-l-yellow-500 bg-yellow-500/10",
  low: "border-l-[6px] border-l-green-500 bg-green-500/10",
};

export default function AtRiskLearners() {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [computing, setComputing] = useState(false);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<string>("all");
  const [classes, setClasses] = useState<{ id: string; name: string }[]>([]);
  const [classFilter, setClassFilter] = useState<string>("all");

  const load = async () => {
    setLoading(true);
    const [{ data: ins }, { data: studs }, { data: cls }] = await Promise.all([
      supabase.from("ai_insights").select("*").order("risk_score", { ascending: false }),
      supabase.from("students").select("id, first_name, last_name, student_number, class_id"),
      supabase.from("classes").select("id, name").order("sort_order"),
    ]);
    const sMap = Object.fromEntries((studs ?? []).map((s) => [s.id, s]));
    const cMap = Object.fromEntries((cls ?? []).map((c) => [c.id, c]));
    const enriched: Row[] = (ins ?? []).map((r: any) => ({
      ...r,
      recommendations: Array.isArray(r.recommendations) ? r.recommendations : [],
      student: sMap[r.learner_id],
      class: r.class_id ? cMap[r.class_id] : undefined,
    }));
    setRows(enriched);
    setClasses(cls ?? []);
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const recompute = async () => {
    setComputing(true);
    try {
      const { data, error } = await supabase.functions.invoke("ai-analytics-compute", { body: { with_ai: true } });
      if (error) throw error;
      toast.success(`Risk engine updated: ${data?.processed ?? 0} learners scored`);
      await load();
    } catch (e: any) {
      toast.error(e.message ?? "Recompute failed");
    } finally {
      setComputing(false);
    }
  };

  const filtered = useMemo(() => {
    return rows.filter((r) => {
      if (filter !== "all" && r.risk_level !== filter) return false;
      if (classFilter !== "all" && r.class_id !== classFilter) return false;
      if (search) {
        const q = search.toLowerCase();
        const name = `${r.student?.first_name ?? ""} ${r.student?.last_name ?? ""} ${r.student?.student_number ?? ""}`.toLowerCase();
        if (!name.includes(q)) return false;
      }
      return true;
    });
  }, [rows, filter, classFilter, search]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <div className="rounded-lg bg-gradient-to-br from-orange-500 to-red-500 p-2 shadow-lg">
              <ShieldAlert className="h-5 w-5 text-white" />
            </div>
            <h1 className="text-2xl font-bold tracking-tight">At-Risk Learners</h1>
            <Badge className="bg-gradient-to-r from-purple-500 to-primary text-white border-0">
              <Sparkles className="h-3 w-3 mr-1" /> AI Scored
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground mt-1">Learners ranked by AI-computed risk score (0-100).</p>
        </div>
        <Button onClick={recompute} disabled={computing} className="gap-2">
          <RefreshCw className={`h-4 w-4 ${computing ? "animate-spin" : ""}`} />
          {computing ? "Computing…" : "Recompute"}
        </Button>
      </div>

      <Card>
        <CardContent className="pt-5 flex flex-wrap gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search learner…" className="pl-9" />
          </div>
          <Select value={filter} onValueChange={setFilter}>
            <SelectTrigger className="w-[160px]"><SelectValue placeholder="Risk level" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All risk levels</SelectItem>
              <SelectItem value="critical">Critical</SelectItem>
              <SelectItem value="high">High</SelectItem>
              <SelectItem value="medium">Medium</SelectItem>
              <SelectItem value="low">Low</SelectItem>
            </SelectContent>
          </Select>
          <Select value={classFilter} onValueChange={setClassFilter}>
            <SelectTrigger className="w-[160px]"><SelectValue placeholder="Class" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All classes</SelectItem>
              {classes.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </CardContent>
      </Card>

      {loading ? (
        <Skeleton className="h-64 w-full" />
      ) : filtered.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-muted-foreground">
            <AlertTriangle className="h-8 w-8 mx-auto mb-2 opacity-50" />
            {rows.length === 0 ? "No risk scores yet — click Recompute to generate." : "No learners match your filters."}
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {filtered.map((r) => (
            <Card key={r.learner_id} className={RISK_BORDER[r.risk_level]}>
              <CardContent className="pt-5">
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="font-semibold">
                        {r.student ? `${r.student.first_name} ${r.student.last_name}` : "Unknown learner"}
                      </h3>
                      {r.student?.student_number && (
                        <span className="text-xs text-muted-foreground">#{r.student.student_number}</span>
                      )}
                      {r.class?.name && <Badge variant="outline" className="text-xs">{r.class.name}</Badge>}
                    </div>
                    {r.generated_summary && <p className="text-sm text-muted-foreground mt-2">{r.generated_summary}</p>}
                    {r.recommendations.length > 0 && (
                      <ul className="mt-2 space-y-1 text-xs">
                        {r.recommendations.map((rec, i) => (
                          <li key={i} className="flex gap-2"><Sparkles className="h-3 w-3 text-primary shrink-0 mt-0.5" /><span>{rec}</span></li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div className="text-right shrink-0">
                    <Badge className={`${RISK_COLORS[r.risk_level]} border-0 capitalize`}>{r.risk_level}</Badge>
                    <p className="text-2xl font-bold mt-2">{r.risk_score}<span className="text-xs text-muted-foreground">/100</span></p>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
