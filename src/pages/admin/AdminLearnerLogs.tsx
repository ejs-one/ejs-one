import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { format, startOfWeek, endOfWeek, startOfMonth, endOfMonth } from "date-fns";
import { BookX, AlertTriangle, LogOut as Bunk, ShieldAlert, ClipboardList, Search, Printer, FileText, User, Shirt, Clock } from "lucide-react";
import { cn } from "@/lib/utils";

type Category = "homework" | "behaviour" | "bunking" | "misconduct" | "other" | "uniform" | "late";
type Range = "today" | "week" | "month" | "all";

const CATEGORIES: {
  value: Category;
  label: string;
  icon: typeof BookX;
  color: string;
  card: string; // left border + soft bg tint for the record card
  badge: string; // colored badge styling
}[] = [
  {
    value: "homework", label: "Homework", icon: BookX, color: "text-blue-500",
    card: "border-l-[6px] border-l-blue-500 bg-blue-500/20 dark:bg-blue-500/15",
    badge: "bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30",
  },
  {
    value: "behaviour", label: "Behaviour", icon: AlertTriangle, color: "text-amber-500",
    card: "border-l-[6px] border-l-amber-500 bg-amber-500/20 dark:bg-amber-500/15",
    badge: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30",
  },
  {
    value: "bunking", label: "Bunking", icon: Bunk, color: "text-rose-500",
    card: "border-l-[6px] border-l-rose-500 bg-rose-500/20 dark:bg-rose-500/15",
    badge: "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30",
  },
  {
    value: "misconduct", label: "Misconduct", icon: ShieldAlert, color: "text-red-600",
    card: "border-l-[6px] border-l-red-600 bg-red-600/20 dark:bg-red-600/15",
    badge: "bg-red-600/15 text-red-700 dark:text-red-300 border-red-600/30",
  },
  {
    value: "uniform", label: "Uniform", icon: Shirt, color: "text-purple-500",
    card: "border-l-[6px] border-l-purple-500 bg-purple-500/20 dark:bg-purple-500/15",
    badge: "bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/30",
  },
  {
    value: "late", label: "Late", icon: Clock, color: "text-orange-500",
    card: "border-l-[6px] border-l-orange-500 bg-orange-500/20 dark:bg-orange-500/15",
    badge: "bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/30",
  },
  {
    value: "other", label: "Other", icon: ClipboardList, color: "text-muted-foreground",
    card: "border-l-4 border-l-muted-foreground/40 bg-muted/30",
    badge: "bg-muted text-muted-foreground border-border",
  },
];

interface LogRow {
  id: string;
  student_id: string;
  teacher_id: string;
  class_id: string;
  category: string;
  description: string;
  incident_date: string;
  created_at: string;
  studentName?: string;
  studentNumber?: string;
  className?: string;
  teacherName?: string;
  loggerRole?: "admin" | "teacher" | "prefect";
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
}

function openPrintWindow(title: string, bodyHtml: string) {
  const w = window.open("", "_blank", "width=760,height=600");
  if (!w) return;
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"/><title>${escapeHtml(title)}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif; color: #111; margin: 14px; font-size: 12px; }
    h1 { font-size: 16px; margin: 0 0 4px; }
    h2 { font-size: 13px; margin: 12px 0 6px; padding-bottom: 3px; border-bottom: 1px solid #ccc; }
    .meta { color: #555; font-size: 11px; margin-bottom: 10px; }
    .log { border: 1px solid #ddd; border-radius: 4px; padding: 6px 8px; margin-bottom: 6px; page-break-inside: avoid; }
    .log .head { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; font-size: 11px; margin-bottom: 4px; }
    .pill { display: inline-block; padding: 1px 6px; border-radius: 999px; background: #eee; font-size: 10px; text-transform: capitalize; }
    .pill.cat-homework { background: #dbeafe; }
    .pill.cat-behaviour { background: #fef3c7; }
    .pill.cat-bunking { background: #ffe4e6; }
    .pill.cat-misconduct { background: #fee2e2; }
    .pill.cat-other { background: #f1f5f9; }
    .student { font-weight: 600; }
    .desc { font-size: 11px; white-space: pre-wrap; line-height: 1.35; }
    .desc strong { font-weight: 600; }
    .footer { margin-top: 4px; padding-top: 4px; border-top: 1px dashed #ddd; font-size: 10px; color: #555; display: flex; justify-content: space-between; flex-wrap: wrap; gap: 4px; }
    .group-title { background: #f8fafc; padding: 4px 8px; font-weight: 600; font-size: 11px; border-left: 3px solid #444; margin: 12px 0 6px; }
    .empty { color: #777; font-size: 11px; padding: 8px 0; }
    @media print {
      body { margin: 8mm; }
      .no-print { display: none; }
    }
    .toolbar { margin-bottom: 10px; }
    .toolbar button { padding: 5px 10px; font-size: 12px; cursor: pointer; }
  </style></head><body>
  <div class="toolbar no-print"><button onclick="window.print()">🖨️ Print</button></div>
  ${bodyHtml}
  <script>window.onload = () => setTimeout(() => window.print(), 350);</script>
  </body></html>`);
  w.document.close();
}

function logToHtml(log: LogRow) {
  const cat = log.category || "other";
  const desc = escapeHtml(log.description).replace(
    /(What happened:|Measures taken by (?:teacher|admin):|Recommended sanction:|\[Annexure B[^\]]*\])/g,
    "<strong>$1</strong>"
  );
  return `<div class="log">
    <div class="head">
      <span class="pill cat-${cat}">${escapeHtml(cat)}</span>
      <span class="student">${escapeHtml(log.studentName || "")}</span>
      <span style="color:#666;">• ${escapeHtml(log.className || "")}</span>
    </div>
    <div class="desc">${desc}</div>
    <div class="footer">
      <span>Logged by <strong>${escapeHtml(log.teacherName || "")}</strong> (${escapeHtml(log.loggerRole || "user")})</span>
      <span>${escapeHtml(format(new Date(log.incident_date), "PPP"))}</span>
    </div>
  </div>`;
}

export default function AdminLearnerLogs() {
  const [logs, setLogs] = useState<LogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [range, setRange] = useState<Range>("week");
  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState<"all" | Category>("all");
  const [learnerDialogOpen, setLearnerDialogOpen] = useState(false);

  useEffect(() => { load(); }, []);

  // Pages through a table so nothing is lost to the 1000-row server cap.
  async function fetchAll<T>(table: string, columns: string): Promise<T[]> {
    const PAGE = 1000;
    const out: T[] = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await supabase
        .from(table as never)
        .select(columns)
        .order("id")
        .range(from, from + PAGE - 1);
      if (error) break;
      const batch = (data || []) as unknown as T[];
      out.push(...batch);
      if (batch.length < PAGE) break;
    }
    return out;
  }

  // Lookups by id list, chunked so long URLs never truncate results.
  async function fetchByIds<T>(table: string, columns: string, column: string, ids: string[]): Promise<T[]> {
    const out: T[] = [];
    for (let i = 0; i < ids.length; i += 200) {
      const { data } = await supabase
        .from(table as never)
        .select(columns)
        .in(column, ids.slice(i, i + 200));
      if (data) out.push(...(data as unknown as T[]));
    }
    return out;
  }

  async function load() {
    setLoading(true);
    const [tlogs, ulogs, llogs] = await Promise.all([
      fetchAll<any>("learner_logs", "id, student_id, teacher_id, class_id, category, description, incident_date, created_at"),
      fetchAll<any>("uniform_logs", "id, student_id, prefect_id, description, incident_date, created_at"),
      fetchAll<any>("late_comers", "id, student_id, prefect_id, arrival_time, reason, incident_date, created_at"),
    ]);

    const teacherLogs = (tlogs || []).map((l) => ({ ...l, _source: "teacher" as const }));
    const prefectLogs = (ulogs || []).map((l: any) => ({
      id: l.id,
      student_id: l.student_id,
      teacher_id: l.prefect_id,
      class_id: "",
      category: "uniform",
      description: l.description,
      incident_date: l.incident_date,
      created_at: l.created_at,
      _source: "prefect" as const,
    }));
    const lateLogs = (llogs || []).map((l: any) => ({
      id: l.id,
      student_id: l.student_id,
      teacher_id: l.prefect_id,
      class_id: "",
      category: "late",
      description: `Arrived at ${l.arrival_time}${l.reason ? ` — ${l.reason}` : ""}`,
      incident_date: l.incident_date,
      created_at: l.created_at,
      _source: "prefect" as const,
    }));
    const data = [...teacherLogs, ...prefectLogs, ...lateLogs].sort((a, b) =>
      a.incident_date < b.incident_date ? 1 : a.incident_date > b.incident_date ? -1 :
      (a.created_at < b.created_at ? 1 : -1)
    );

    if (data.length === 0) { setLogs([]); setLoading(false); return; }

    const studentIds = Array.from(new Set(data.map((l) => l.student_id).filter(Boolean)));
    const userIds = Array.from(new Set(data.map((l) => l.teacher_id).filter(Boolean)));

    const [studs, cls, profs, roles] = await Promise.all([
      fetchByIds<any>("students", "id, first_name, last_name, student_number, class_id", "id", studentIds),
      fetchAll<any>("classes", "id, name"),
      fetchByIds<any>("profiles", "user_id, full_name, email", "user_id", userIds),
      fetchByIds<any>("user_roles", "user_id, role", "user_id", userIds),
    ]);

    const sMap = new Map((studs || []).map((s: any) => [s.id, { name: `${s.first_name} ${s.last_name}`, num: s.student_number, class_id: s.class_id }]));
    const cMap = new Map((cls || []).map((c: any) => [c.id, c.name]));
    const tMap = new Map((profs || []).map((p: any) => [p.user_id, p.full_name || p.email || "Unknown"]));
    const rMap = new Map((roles || []).map((r: any) => [r.user_id, r.role as "admin" | "teacher" | "prefect"]));

    setLogs(data.map((l) => {
      const s = sMap.get(l.student_id);
      const classId = l.class_id || s?.class_id || "";
      return {
        ...l,
        class_id: classId,
        studentName: s ? `${s.name} (${s.num})` : "Unknown student",
        studentNumber: s?.num,
        className: cMap.get(classId) || "Unknown class",
        teacherName: tMap.get(l.teacher_id) || "Unknown",
        loggerRole: rMap.get(l.teacher_id) || (l._source === "prefect" ? "prefect" : undefined),
      };
    }));
    setLoading(false);
  }

  const rangeFiltered = useMemo(() => {
    const now = new Date();
    const today = format(now, "yyyy-MM-dd");
    if (range === "today") return logs.filter((l) => l.incident_date === today);
    if (range === "week") {
      const s = format(startOfWeek(now, { weekStartsOn: 1 }), "yyyy-MM-dd");
      const e = format(endOfWeek(now, { weekStartsOn: 1 }), "yyyy-MM-dd");
      return logs.filter((l) => l.incident_date >= s && l.incident_date <= e);
    }
    if (range === "month") {
      const s = format(startOfMonth(now), "yyyy-MM-dd");
      const e = format(endOfMonth(now), "yyyy-MM-dd");
      return logs.filter((l) => l.incident_date >= s && l.incident_date <= e);
    }
    return logs;
  }, [logs, range]);

  const searchFiltered = useMemo(() => {
    if (!search.trim()) return rangeFiltered;
    const q = search.toLowerCase();
    return rangeFiltered.filter((l) =>
      l.studentName?.toLowerCase().includes(q) ||
      l.teacherName?.toLowerCase().includes(q) ||
      l.className?.toLowerCase().includes(q) ||
      l.description.toLowerCase().includes(q)
    );
  }, [rangeFiltered, search]);

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: searchFiltered.length };
    CATEGORIES.forEach((cat) => { c[cat.value] = searchFiltered.filter((l) => l.category === cat.value).length; });
    return c;
  }, [searchFiltered]);

  const visible = activeTab === "all" ? searchFiltered : searchFiltered.filter((l) => l.category === activeTab);

  // Group visible logs by class for the "by class" print
  const visibleByClass = useMemo(() => {
    const map = new Map<string, LogRow[]>();
    visible.forEach((l) => {
      const key = l.className || "Unknown class";
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(l);
    });
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [visible]);

  // Unique learners in current view (for individual report selector)
  const learnersInView = useMemo(() => {
    const map = new Map<string, { id: string; name: string; className: string }>();
    logs.forEach((l) => {
      if (!map.has(l.student_id)) {
        map.set(l.student_id, { id: l.student_id, name: l.studentName || "Unknown", className: l.className || "" });
      }
    });
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [logs]);

  function rangeLabel() {
    if (range === "today") return "Today";
    if (range === "week") return "This Week";
    if (range === "month") return "This Month";
    return "All Time";
  }

  function printAllVisible() {
    const title = `Learner Logs — ${rangeLabel()}`;
    const body = `<h1>${escapeHtml(title)}</h1>
      <div class="meta">${escapeHtml(format(new Date(), "PPP p"))} · ${visible.length} entr${visible.length === 1 ? "y" : "ies"}${activeTab !== "all" ? ` · Category: ${activeTab}` : ""}${search.trim() ? ` · Search: "${escapeHtml(search)}"` : ""}</div>
      ${visible.length === 0 ? '<div class="empty">No records.</div>' : visible.map(logToHtml).join("")}`;
    openPrintWindow(title, body);
  }

  function printByClass() {
    const title = `Learner Logs by Class — ${rangeLabel()}`;
    const body = `<h1>${escapeHtml(title)}</h1>
      <div class="meta">${escapeHtml(format(new Date(), "PPP p"))} · ${visibleByClass.length} class${visibleByClass.length === 1 ? "" : "es"} · ${visible.length} total entr${visible.length === 1 ? "y" : "ies"}</div>
      ${visibleByClass.length === 0 ? '<div class="empty">No records.</div>' : visibleByClass.map(([cls, items]) => `
        <div class="group-title">${escapeHtml(cls)} — ${items.length} entr${items.length === 1 ? "y" : "ies"}</div>
        ${items.map(logToHtml).join("")}
      `).join("")}`;
    openPrintWindow(title, body);
  }

  function summarizeDescription(desc: string): string {
    if (!desc) return "—";
    // Try to extract the "What happened:" line if present
    const m = desc.match(/What happened:\s*([^\n\r]+)/i);
    let text = m ? m[1] : desc.split(/\n|\r/).find((l) => l.trim()) || desc;
    text = text.replace(/\[Annexure B[^\]]*\]/g, "").trim();
    if (text.length > 110) text = text.slice(0, 107) + "…";
    return text;
  }

  function printLearner(studentId: string) {
    const learnerLogs = logs.filter((l) => l.student_id === studentId);
    if (learnerLogs.length === 0) return;
    const learner = learnerLogs[0];
    const title = `Learner Report — ${learner.studentName}`;

    const byCat: Record<string, number> = {};
    learnerLogs.forEach((l) => { byCat[l.category] = (byCat[l.category] || 0) + 1; });
    const summary = Object.entries(byCat).map(([k, v]) => `<span class="pill cat-${k}">${escapeHtml(k)}: ${v}</span>`).join(" ");

    const rows = learnerLogs.map((l) => `
      <tr>
        <td style="white-space:nowrap;">${escapeHtml(format(new Date(l.incident_date), "dd MMM yyyy"))}</td>
        <td><span class="pill cat-${escapeHtml(l.category)}">${escapeHtml(l.category)}</span></td>
        <td>${escapeHtml(summarizeDescription(l.description))}</td>
        <td style="white-space:nowrap;">${escapeHtml(l.teacherName || "")} (${escapeHtml(l.loggerRole || "user")})</td>
      </tr>`).join("");

    const body = `<h1>Learner Report — ${escapeHtml(learner.studentName || "")}</h1>
      <div class="meta">${escapeHtml(learner.className || "")} · ${learnerLogs.length} incident${learnerLogs.length === 1 ? "" : "s"} · ${escapeHtml(format(new Date(), "PPP"))}</div>
      <div style="margin:6px 0 8px;">${summary || ""}</div>
      <table style="width:100%; border-collapse:collapse; font-size:10.5px;">
        <thead>
          <tr style="background:#f1f5f9; text-align:left;">
            <th style="padding:4px 6px; border-bottom:1px solid #ccc;">Date</th>
            <th style="padding:4px 6px; border-bottom:1px solid #ccc;">Category</th>
            <th style="padding:4px 6px; border-bottom:1px solid #ccc;">Summary</th>
            <th style="padding:4px 6px; border-bottom:1px solid #ccc;">By</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>`;

    openPrintWindow(title, body);
    setLearnerDialogOpen(false);
  }

  return (
    <div className="space-y-4 md:space-y-6 p-3 sm:p-4 md:p-6 max-w-full overflow-x-hidden">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl md:text-3xl font-bold">Learner Logs</h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
            All teacher-submitted incident reports. Filter by day, week, or month.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={printAllVisible} disabled={visible.length === 0}>
            <Printer className="h-4 w-4 mr-1.5" /> Print current view
          </Button>
          <Button variant="outline" size="sm" onClick={printByClass} disabled={visible.length === 0}>
            <FileText className="h-4 w-4 mr-1.5" /> Print by class
          </Button>
          <Button variant="default" size="sm" onClick={() => setLearnerDialogOpen(true)} disabled={learnersInView.length === 0}>
            <User className="h-4 w-4 mr-1.5" /> Individual learner report
          </Button>
        </div>
      </div>

      <Card>
        <CardContent className="pt-4 sm:pt-6 px-3 sm:px-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4">
            <div className="space-y-2">
              <Label className="text-xs sm:text-sm">Time Range</Label>
              <Select value={range} onValueChange={(v) => setRange(v as Range)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="today">Today</SelectItem>
                  <SelectItem value="week">This Week</SelectItem>
                  <SelectItem value="month">This Month</SelectItem>
                  <SelectItem value="all">All Time</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label className="text-xs sm:text-sm">Search</Label>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Student, teacher, class..."
                  className="pl-9"
                />
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="px-3 sm:px-6 py-4 sm:py-6">
          <CardTitle className="text-base sm:text-lg">Logs ({searchFiltered.length})</CardTitle>
        </CardHeader>
        <CardContent className="px-2 sm:px-6">
          <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as any)}>
            <div className="-mx-2 sm:mx-0 overflow-x-auto scrollbar-thin sm:overflow-visible">
              <TabsList className="inline-flex sm:grid sm:w-full sm:grid-cols-8 h-auto p-1 gap-1 mx-2 sm:mx-0">
                <TabsTrigger value="all" className="flex-shrink-0 flex flex-row sm:flex-col md:flex-row items-center gap-1.5 py-2 px-3">
                  <ClipboardList className="h-4 w-4" />
                  <span className="text-xs sm:text-[11px] md:text-sm">All</span>
                  <Badge variant="secondary" className="text-[10px] px-1.5">{counts.all}</Badge>
                </TabsTrigger>
                {CATEGORIES.map((cat) => (
                  <TabsTrigger key={cat.value} value={cat.value} className="flex-shrink-0 flex flex-row sm:flex-col md:flex-row items-center gap-1.5 py-2 px-3">
                    <cat.icon className={cn("h-4 w-4", cat.color)} />
                    <span className="text-xs sm:text-[11px] md:text-sm">{cat.label}</span>
                    <Badge variant="secondary" className="text-[10px] px-1.5">{counts[cat.value]}</Badge>
                  </TabsTrigger>
                ))}
              </TabsList>
            </div>

            <TabsContent value={activeTab} className="mt-4">
              {loading ? (
                <p className="text-center text-muted-foreground py-8">Loading...</p>
              ) : visible.length === 0 ? (
                <p className="text-center text-muted-foreground py-8 text-sm">No logs found for this filter.</p>
              ) : (
                <div className="space-y-3">
                  {visible.map((log) => {
                    const cat = CATEGORIES.find((c) => c.value === log.category);
                    const Icon = cat?.icon ?? ClipboardList;
                    return (
                      <div key={log.id} className={cn("border rounded-lg p-3 sm:p-4 bg-card transition-colors", cat?.card)}>
                        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 mb-2">
                          <Badge variant="outline" className={cn("gap-1 text-[10px] sm:text-xs border", cat?.badge)}>
                            <Icon className={cn("h-3 w-3", cat?.color)} />
                            {cat?.label ?? log.category}
                          </Badge>
                          <span className="text-xs sm:text-sm font-semibold break-words">{log.studentName}</span>
                          <span className="text-[10px] sm:text-xs text-muted-foreground">• {log.className}</span>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="ml-auto h-7 px-2 text-[10px] sm:text-xs"
                            onClick={() => printLearner(log.student_id)}
                          >
                            <Printer className="h-3 w-3 mr-1" /> Print learner
                          </Button>
                        </div>
                        <p className="text-xs sm:text-sm text-foreground whitespace-pre-wrap break-words">
                          {log.description.split(/(What happened:|Measures taken by (?:teacher|admin):|Recommended sanction:|\[Annexure B[^\]]*\])/g).map((part, i) =>
                            part && /^(What happened:|Measures taken by (?:teacher|admin):|Recommended sanction:|\[Annexure B[^\]]*\])$/.test(part)
                              ? <strong key={i} className="font-semibold">{part}</strong>
                              : <span key={i}>{part}</span>
                          )}
                        </p>
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 sm:gap-2 mt-3 pt-3 border-t">
                          <p className="text-[11px] sm:text-xs text-muted-foreground flex flex-wrap items-center gap-1.5">
                            Logged by
                            <Badge
                              className={cn(
                                "text-[10px] capitalize px-1.5 py-0 border",
                                log.loggerRole === "admin" && "bg-primary text-primary-foreground border-primary",
                                log.loggerRole === "teacher" && "bg-blue-500/15 text-blue-600 dark:text-blue-300 border-blue-500/30",
                                log.loggerRole === "prefect" && "bg-purple-500/15 text-purple-600 dark:text-purple-300 border-purple-500/30",
                                !log.loggerRole && "bg-muted text-muted-foreground border-border",
                              )}
                            >
                              {log.loggerRole ?? "user"}
                            </Badge>
                            <span className="font-medium text-foreground break-words">{log.teacherName}</span>
                          </p>
                          <p className="text-[11px] sm:text-xs text-muted-foreground">
                            {format(new Date(log.incident_date), "PPP")}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>

      <Dialog open={learnerDialogOpen} onOpenChange={setLearnerDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Print individual learner report</DialogTitle>
            <DialogDescription>
              Select a learner to print a full report of all their logged incidents.
            </DialogDescription>
          </DialogHeader>
          <LearnerPicker learners={learnersInView} onPick={printLearner} />
        </DialogContent>
      </Dialog>
    </div>
  );
}

function LearnerPicker({
  learners,
  onPick,
}: {
  learners: { id: string; name: string; className: string }[];
  onPick: (id: string) => void;
}) {
  const [q, setQ] = useState("");
  const filtered = q.trim()
    ? learners.filter((l) => `${l.name} ${l.className}`.toLowerCase().includes(q.toLowerCase()))
    : learners;
  return (
    <div className="space-y-3">
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search learner by name or class"
          className="pl-9"
          autoFocus
        />
      </div>
      <div className="max-h-72 overflow-y-auto rounded-md border divide-y">
        {filtered.length === 0 ? (
          <p className="p-3 text-sm text-muted-foreground">No learners found.</p>
        ) : (
          filtered.map((l) => (
            <button
              key={l.id}
              type="button"
              onClick={() => onPick(l.id)}
              className="w-full text-left p-2.5 text-sm hover:bg-muted transition-colors flex items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <div className="font-medium truncate">{l.name}</div>
                <div className="text-xs text-muted-foreground truncate">{l.className}</div>
              </div>
              <Printer className="h-4 w-4 text-muted-foreground shrink-0" />
            </button>
          ))
        )}
      </div>
    </div>
  );
}
