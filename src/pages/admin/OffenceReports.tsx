import { useEffect, useMemo, useState } from "react";
import { SCHOOL } from "@/lib/school.config";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  format, startOfWeek, endOfWeek, startOfMonth, endOfMonth, parseISO, differenceInCalendarDays,
} from "date-fns";
import { Printer, Search, ShieldAlert, Clock, Shirt, FileWarning, TrendingUp, TrendingDown, Minus, User, ChevronDown, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import badgeUrl from "@/assets/school-badge.png";

type Source = "log" | "uniform" | "late";
type RangeKey = "week" | "month" | "term" | "custom";

interface OffenceRow {
  id: string;
  source: Source;
  student_id: string;
  class_id: string | null;
  category: string;
  description: string;
  date: string;
  studentName: string;
  studentNumber: string;
  className: string;
  grade: string;
}

const SOURCE_META: Record<Source, { label: string; badge: string; card: string; icon: typeof Clock }> = {
  log: {
    label: "Conduct",
    badge: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30",
    card: "border-l-[6px] border-l-amber-500 bg-amber-500/10",
    icon: FileWarning,
  },
  uniform: {
    label: "Uniform",
    badge: "bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/30",
    card: "border-l-[6px] border-l-purple-500 bg-purple-500/10",
    icon: Shirt,
  },
  late: {
    label: "Late coming",
    badge: "bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/30",
    card: "border-l-[6px] border-l-orange-500 bg-orange-500/10",
    icon: Clock,
  },
};

function gradeOf(className: string) {
  const m = className.match(/(\d{1,2})/);
  return m ? `Grade ${m[1]}` : "Unassigned";
}

function termRanges(year: number) {
  return [
    { key: "1", label: `Term 1 (${year})`, start: `${year}-01-01`, end: `${year}-03-31` },
    { key: "2", label: `Term 2 (${year})`, start: `${year}-04-01`, end: `${year}-06-30` },
    { key: "3", label: `Term 3 (${year})`, start: `${year}-07-01`, end: `${year}-09-30` },
    { key: "4", label: `Term 4 (${year})`, start: `${year}-10-01`, end: `${year}-12-31` },
  ];
}

function escapeHtml(s: string) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
}

let badgeBase64: string | null = null;

async function loadBadge() {
  if (badgeBase64) return;
  try {
    const res = await fetch(badgeUrl);
    const blob = await res.blob();
    badgeBase64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result as string);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  } catch {
    badgeBase64 = null;
  }
}

// Insert a physical blank page between consecutive learner sections so that
// duplex (back-to-back) printing never places two learners on one sheet.
function withBlankPages(bodyHtml: string) {
  const parts = bodyHtml.split('<div class="learner-page">');
  if (parts.length <= 2) return bodyHtml;
  const blank = '<div class="blank-page">This page intentionally left blank</div>';
  return parts[0] + parts.slice(1).map((p, i) => (i === 0 ? "" : blank) + '<div class="learner-page">' + p).join("");
}

const PRINT_STYLES = `
    *{box-sizing:border-box}
    body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;color:#111;margin:16px;font-size:12px}
    .header{text-align:center;margin-bottom:12px}
    .badge-wrap{display:flex;justify-content:center;margin-bottom:6px}
    .badge-img{height:70px;width:auto}
    h1{font-size:18px;margin:0 0 2px}
    h2{font-size:14px;margin:18px 0 6px;padding-bottom:4px;border-bottom:2px solid #333}
    .sub{color:#555;font-size:11px;margin-bottom:12px}
    table{width:100%;border-collapse:collapse;margin-bottom:10px}
    th,td{border:1px solid #999;padding:4px 6px;text-align:left;vertical-align:top}
    th{background:#eee;font-weight:700}
    .sig{margin-top:36px;display:flex;justify-content:space-between}
    .sig div{border-top:1px solid #333;width:220px;padding-top:4px;font-size:11px}
    /* Each learner starts a new sheet; a physical blank page is inserted after each
       learner so duplex printing can never put two learners back-to-back */
    .learner-page{page-break-before:always;break-before:page;page-break-inside:avoid}
    .learner-page:first-of-type{page-break-before:auto;break-before:auto}
    .learner-page h2{margin-top:0}
    .blank-page{page-break-before:always;break-before:page;page-break-after:always;break-after:page;color:#bbb;font-size:10px;text-align:center}
    thead{display:table-header-group}
    tr{page-break-inside:avoid}
    @page{size:A4 landscape;margin:10mm}
`;

function badgeHeaderHtml(subtitle: string) {
  const badgeHtml = badgeBase64
    ? `<div class="badge-wrap"><img src="${badgeBase64}" alt="School badge" class="badge-img"/></div>`
    : "";
  return `<div class="header">${badgeHtml}<h1>${SCHOOL.name}</h1><div class="sub">${escapeHtml(subtitle)}</div></div>`;
}

function signatureHtml() {
  return `<div class="sig"><div>Principal: ${SCHOOL.principalName}</div><div>Date: ${format(new Date(), "PP")}</div></div>`;
}

function writePrintDoc(title: string, innerHtml: string) {
  const w = window.open("", "_blank", "width=900,height=700");
  if (!w) return;
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"/><title>${escapeHtml(title)}</title>
  <style>${PRINT_STYLES}</style></head><body>
  ${innerHtml}
  <script>window.onload=()=>{window.print()}<\/script></body></html>`);
  w.document.close();
}

function openPrintWindow(title: string, subtitle: string, bodyHtml: string) {
  writePrintDoc(title, `${badgeHeaderHtml(subtitle)}${withBlankPages(bodyHtml)}${signatureHtml()}`);
}

// Prints a list of self-contained pages — each page has its own badge header,
// subtitle and principal signature, exactly like a single-learner printout.
function openPrintPages(title: string, pages: { subtitle: string; bodyHtml: string }[]) {
  if (pages.length === 0) {
    writePrintDoc(title, `${badgeHeaderHtml(title)}<p>No records.</p>${signatureHtml()}`);
    return;
  }
  const blank = '<div class="blank-page">This page intentionally left blank</div>';
  const inner = pages
    .map((p, i) => `${i > 0 ? blank : ""}<div class="learner-page">${badgeHeaderHtml(p.subtitle)}${p.bodyHtml}${signatureHtml()}</div>`)
    .join("");
  writePrintDoc(title, inner);
}


export default function OffenceReports() {
  const [rows, setRows] = useState<OffenceRow[]>([]);
  const [classNames, setClassNames] = useState<string[]>([]);
  const [expandedClass, setExpandedClass] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);


  const [rangeKey, setRangeKey] = useState<RangeKey>("week");
  const [term, setTerm] = useState<string>(String(Math.floor(new Date().getMonth() / 3) + 1));
  const [customStart, setCustomStart] = useState(format(startOfMonth(new Date()), "yyyy-MM-dd"));
  const [customEnd, setCustomEnd] = useState(format(new Date(), "yyyy-MM-dd"));
  const [classFilter, setClassFilter] = useState("all");
  const [sourceFilter, setSourceFilter] = useState<"all" | Source>("all");
  const [search, setSearch] = useState("");
  const [selectedLearner, setSelectedLearner] = useState<string>("");

  useEffect(() => { load(); loadBadge(); }, []);

  // Fetches every row of a table in pages, so no records are lost to the
  // server-side row cap (which silently truncates large tables).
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

  async function load() {
    setLoading(true);
    const [students, { data: classes }, logs, uniforms, lates] = await Promise.all([
      fetchAll<{ id: string; first_name: string; last_name: string; student_number: string; class_id: string }>(
        "students", "id, first_name, last_name, student_number, class_id"),
      supabase.from("classes").select("id, name").order("sort_order"),
      fetchAll<{ id: string; student_id: string; class_id: string | null; category: string; description: string; incident_date: string }>(
        "learner_logs", "id, student_id, class_id, category, description, incident_date"),
      fetchAll<{ id: string; student_id: string; description: string; incident_date: string }>(
        "uniform_logs", "id, student_id, description, incident_date"),
      fetchAll<{ id: string; student_id: string; reason: string | null; arrival_time: string | null; incident_date: string }>(
        "late_comers", "id, student_id, reason, arrival_time, incident_date"),
    ]);
    setClassNames((classes || []).map((c) => c.name));

    const cMap = new Map((classes || []).map((c) => [c.id, c.name]));
    const sMap = new Map((students || []).map((s) => [s.id, s]));

    const enrich = (student_id: string, class_id: string | null) => {
      const s = sMap.get(student_id);
      const cid = class_id || s?.class_id || null;
      const className = (cid && cMap.get(cid)) || "—";
      return {
        studentName: s ? `${s.last_name}, ${s.first_name}` : "Unknown",
        studentNumber: s?.student_number || "—",
        className,
        grade: gradeOf(className),
        class_id: cid,
      };
    };

    const all: OffenceRow[] = [
      ...(logs || []).map((l) => ({
        id: l.id, source: "log" as Source, student_id: l.student_id,
        category: l.category, description: l.description, date: l.incident_date,
        ...enrich(l.student_id, l.class_id),
      })),
      ...(uniforms || []).map((u) => ({
        id: u.id, source: "uniform" as Source, student_id: u.student_id,
        category: "incorrect_uniform", description: u.description, date: u.incident_date,
        ...enrich(u.student_id, null),
      })),
      ...(lates || []).map((l) => ({
        id: l.id, source: "late" as Source, student_id: l.student_id,
        category: "late_coming",
        description: `Arrived ${l.arrival_time?.slice(0, 5) || "—"}${l.reason ? ` — ${l.reason}` : ""}`,
        date: l.incident_date,
        ...enrich(l.student_id, null),
      })),
    ].sort((a, b) => b.date.localeCompare(a.date));

    setRows(all);
    setLoading(false);
  }

  const classOptions = useMemo(
    () => Array.from(new Set([...classNames, ...rows.map((r) => r.className)]))
      .filter((c) => c && c !== "—")
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true })),
    [rows, classNames]
  );


  const { start, end, rangeLabel } = useMemo(() => {
    const now = new Date();
    if (rangeKey === "week") {
      const s = startOfWeek(now, { weekStartsOn: 1 }), e = endOfWeek(now, { weekStartsOn: 1 });
      return { start: format(s, "yyyy-MM-dd"), end: format(e, "yyyy-MM-dd"), rangeLabel: `Week of ${format(s, "PP")}` };
    }
    if (rangeKey === "month") {
      const s = startOfMonth(now), e = endOfMonth(now);
      return { start: format(s, "yyyy-MM-dd"), end: format(e, "yyyy-MM-dd"), rangeLabel: format(now, "MMMM yyyy") };
    }
    if (rangeKey === "term") {
      const t = termRanges(now.getFullYear()).find((x) => x.key === term)!;
      return { start: t.start, end: t.end, rangeLabel: t.label };
    }
    return { start: customStart, end: customEnd, rangeLabel: `${customStart} to ${customEnd}` };
  }, [rangeKey, term, customStart, customEnd]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (r.date < start || r.date > end) return false;
      if (classFilter !== "all" && r.className !== classFilter) return false;
      if (sourceFilter !== "all" && r.source !== sourceFilter) return false;
      if (q && !`${r.studentName} ${r.studentNumber} ${r.category} ${r.description}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [rows, start, end, classFilter, sourceFilter, search]);

  const byClass = useMemo(() => {
    const m = new Map<string, OffenceRow[]>();
    filtered.forEach((r) => {
      const k = r.className;
      if (!m.has(k)) m.set(k, []);
      m.get(k)!.push(r);
    });
    return Array.from(m.entries()).sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }));
  }, [filtered]);

  // Every class in the school (so a class can be clicked even with 0 offences in the period)
  const classCards = useMemo(() => {
    const periodMap = new Map(byClass);
    const names = classFilter === "all" ? classOptions : classOptions.filter((c) => c === classFilter);
    return names.map((name) => ({ className: name, period: periodMap.get(name) || [] }));
  }, [byClass, classOptions, classFilter]);

  // All offences ever recorded for the expanded class, grouped per learner
  const expandedData = useMemo(() => {
    if (!expandedClass) return null;
    const q = search.trim().toLowerCase();
    const list = rows.filter((r) => {
      if (r.className !== expandedClass) return false;
      if (sourceFilter !== "all" && r.source !== sourceFilter) return false;
      if (q && !`${r.studentName} ${r.studentNumber} ${r.category} ${r.description}`.toLowerCase().includes(q)) return false;
      return true;
    });
    const m = new Map<string, { name: string; number: string; items: OffenceRow[] }>();
    list.forEach((r) => {
      if (!m.has(r.student_id)) m.set(r.student_id, { name: r.studentName, number: r.studentNumber, items: [] });
      m.get(r.student_id)!.items.push(r);
    });
    const learners = Array.from(m.values())
      .map((l) => ({ ...l, items: l.items.sort((a, b) => b.date.localeCompare(a.date)) }))
      .sort((a, b) => b.items.length - a.items.length || a.name.localeCompare(b.name));
    return { total: list.length, learners };
  }, [expandedClass, rows, sourceFilter, search]);

  function learnerPage(l: { name: string; number: string; items: OffenceRow[] }, className: string) {
    const items = [...l.items].sort((a, b) => b.date.localeCompare(a.date));
    const rowsHtml = items.map((r, i) => `<tr><td>${i + 1}</td>
      <td>${escapeHtml(format(parseISO(r.date), "PP"))}</td>
      <td>${escapeHtml(SOURCE_META[r.source].label)}</td>
      <td>${escapeHtml(r.category.replace(/_/g, " "))}</td>
      <td>${escapeHtml(r.description || "")}</td></tr>`).join("");
    return {
      subtitle: `Offence Record — ${l.name} (${l.number}) · ${className} · ${l.items.length} record(s)`,
      bodyHtml: `<h2>${escapeHtml(l.name)} (${escapeHtml(l.number)}) — ${escapeHtml(className)} — ${l.items.length} offence(s)</h2>
        <table><thead><tr><th>#</th><th>Date</th><th>Type</th><th>Offence</th><th>Description</th></tr></thead>
        <tbody>${rowsHtml || `<tr><td colspan="5">No records.</td></tr>`}</tbody></table>`,
    };
  }

  function printExpandedClass() {
    if (!expandedClass || !expandedData) return;
    openPrintPages(
      `Offences — ${expandedClass}`,
      expandedData.learners.map((l) => learnerPage(l, expandedClass)),
    );
  }

  function printSingleLearnerInClass(l: { name: string; number: string; items: OffenceRow[] }) {
    if (!expandedClass) return;
    openPrintPages(`Offences — ${l.name} (${expandedClass})`, [learnerPage(l, expandedClass)]);
  }



  // ---------- Individual behavioural pattern ----------
  const learnerOptions = useMemo(() => {
    const m = new Map<string, { id: string; name: string; number: string; className: string; count: number }>();
    rows.forEach((r) => {
      const cur = m.get(r.student_id);
      if (cur) cur.count++;
      else m.set(r.student_id, { id: r.student_id, name: r.studentName, number: r.studentNumber, className: r.className, count: 1 });
    });
    return Array.from(m.values()).sort((a, b) => b.count - a.count);
  }, [rows]);

  const pattern = useMemo(() => {
    if (!selectedLearner) return null;
    const mine = rows.filter((r) => r.student_id === selectedLearner);
    const inRange = mine.filter((r) => r.date >= start && r.date <= end);
    const byCategory = new Map<string, number>();
    const bySource = { log: 0, uniform: 0, late: 0 } as Record<Source, number>;
    const byWeekday = [0, 0, 0, 0, 0, 0, 0];
    const byMonth = new Map<string, number>();
    mine.forEach((r) => {
      byCategory.set(r.category, (byCategory.get(r.category) || 0) + 1);
      bySource[r.source]++;
      byWeekday[parseISO(r.date).getDay()]++;
      const mk = r.date.slice(0, 7);
      byMonth.set(mk, (byMonth.get(mk) || 0) + 1);
    });
    const sorted = [...mine].sort((a, b) => a.date.localeCompare(b.date));
    const first = sorted[0], last = sorted[sorted.length - 1];
    const span = first && last ? Math.max(1, differenceInCalendarDays(parseISO(last.date), parseISO(first.date)) + 1) : 1;
    const per30 = (mine.length / span) * 30;

    // trend: last 30 days vs previous 30 days
    const today = new Date();
    const d = (n: number) => format(new Date(today.getTime() - n * 86400000), "yyyy-MM-dd");
    const recent = mine.filter((r) => r.date >= d(30)).length;
    const prev = mine.filter((r) => r.date >= d(60) && r.date < d(30)).length;
    const trend = recent > prev ? "up" : recent < prev ? "down" : "flat";

    const info = learnerOptions.find((l) => l.id === selectedLearner);
    return {
      info, total: mine.length, inRange: inRange.length, bySource, byWeekday, per30, trend, recent, prev,
      byCategory: Array.from(byCategory.entries()).sort((a, b) => b[1] - a[1]),
      byMonth: Array.from(byMonth.entries()).sort((a, b) => a[0].localeCompare(b[0])),
      timeline: [...mine].sort((a, b) => b.date.localeCompare(a.date)),
    };
  }, [selectedLearner, rows, start, end, learnerOptions]);

  function printClassReport() {
    const pages = byClass.flatMap(([cls, list]) => {
      const learners = new Map<string, { name: string; number: string; items: OffenceRow[] }>();
      list.forEach((r) => {
        if (!learners.has(r.student_id)) learners.set(r.student_id, { name: r.studentName, number: r.studentNumber, items: [] });
        learners.get(r.student_id)!.items.push(r);
      });
      return Array.from(learners.values())
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((l) => learnerPage(l, cls));
    });
    openPrintPages("Offence Report", pages);
  }


  function printLearnerReport() {
    if (!pattern || !pattern.info) return;
    const p = pattern;
    const subtitle = `Individual Behavioural Report — ${p.info!.name} (${p.info!.number}) · ${p.info!.className}`;
    const summary = `<h2>Summary</h2><table><tbody>
      <tr><th>Total offences (all time)</th><td>${p.total}</td></tr>
      <tr><th>Offences in ${escapeHtml(rangeLabel)}</th><td>${p.inRange}</td></tr>
      <tr><th>Conduct / Uniform / Late</th><td>${p.bySource.log} / ${p.bySource.uniform} / ${p.bySource.late}</td></tr>
      <tr><th>Average per 30 days</th><td>${p.per30.toFixed(1)}</td></tr>
      <tr><th>Trend (last 30d vs prior 30d)</th><td>${p.recent} vs ${p.prev} — ${p.trend}</td></tr>
      </tbody></table>`;
    const cats = `<h2>Offence breakdown</h2><table><thead><tr><th>Offence</th><th>Count</th></tr></thead><tbody>
      ${p.byCategory.map(([c, n]) => `<tr><td>${escapeHtml(c.replace(/_/g, " "))}</td><td>${n}</td></tr>`).join("")}</tbody></table>`;
    const tl = `<h2>Full history</h2><table><thead><tr><th>#</th><th>Date</th><th>Type</th><th>Offence</th><th>Description</th></tr></thead><tbody>
      ${p.timeline.map((r, i) => `<tr><td>${i + 1}</td><td>${escapeHtml(format(parseISO(r.date), "PP"))}</td>
        <td>${escapeHtml(SOURCE_META[r.source].label)}</td><td>${escapeHtml(r.category.replace(/_/g, " "))}</td>
        <td>${escapeHtml(r.description || "")}</td></tr>`).join("")}</tbody></table>`;
    openPrintWindow(`Behavioural Report — ${p.info!.name}`, subtitle, summary + cats + tl);
  }

  const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const maxWeekday = pattern ? Math.max(1, ...pattern.byWeekday) : 1;

  return (
    <div className="space-y-6">
      <div className="relative overflow-hidden rounded-2xl border bg-gradient-to-br from-primary/15 via-primary/5 to-transparent p-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-lg">
              <ShieldAlert className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Offence Reports</h1>
              <p className="text-sm text-muted-foreground mt-1">
                Print all offences per class by week, month or term — plus individual behavioural patterns.
              </p>
            </div>
          </div>
          <div className="rounded-xl border bg-card/60 backdrop-blur px-4 py-3 min-w-[120px]">
            <div className="text-xs text-muted-foreground">In period</div>
            <div className="text-2xl font-bold">{filtered.length}</div>
          </div>
        </div>
      </div>

      <Card>
        <CardContent className="grid gap-4 pt-6 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-2">
            <Label>Period</Label>
            <Select value={rangeKey} onValueChange={(v) => setRangeKey(v as RangeKey)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="week">This week</SelectItem>
                <SelectItem value="month">This month</SelectItem>
                <SelectItem value="term">Term</SelectItem>
                <SelectItem value="custom">Custom range</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {rangeKey === "term" && (
            <div className="space-y-2">
              <Label>Term</Label>
              <Select value={term} onValueChange={setTerm}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {termRanges(new Date().getFullYear()).map((t) => (
                    <SelectItem key={t.key} value={t.key}>{t.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          {rangeKey === "custom" && (
            <>
              <div className="space-y-2"><Label>From</Label><Input type="date" value={customStart} onChange={(e) => setCustomStart(e.target.value)} /></div>
              <div className="space-y-2"><Label>To</Label><Input type="date" value={customEnd} onChange={(e) => setCustomEnd(e.target.value)} /></div>
            </>
          )}
          <div className="space-y-2">
            <Label>Class</Label>
            <Select value={classFilter} onValueChange={setClassFilter}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All classes</SelectItem>
                {classOptions.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Offence type</Label>
            <Select value={sourceFilter} onValueChange={(v) => setSourceFilter(v as typeof sourceFilter)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All types</SelectItem>
                <SelectItem value="log">Conduct</SelectItem>
                <SelectItem value="uniform">Uniform</SelectItem>
                <SelectItem value="late">Late coming</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label>Search</Label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input className="pl-9" placeholder="Learner, accession number, offence..." value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
          </div>
        </CardContent>
      </Card>

      <Tabs defaultValue="by-class">
        <TabsList>
          <TabsTrigger value="by-class">By Class</TabsTrigger>
          <TabsTrigger value="individual">Individual Pattern</TabsTrigger>
        </TabsList>

        <TabsContent value="by-class" className="space-y-4 mt-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <p className="text-sm text-muted-foreground">
              {rangeLabel} · {byClass.length} class{byClass.length === 1 ? "" : "es"} · {filtered.length} offence(s)
            </p>
            <Button onClick={printClassReport} disabled={filtered.length === 0}>
              <Printer className="mr-2 h-4 w-4" /> Print report
            </Button>
          </div>

          {loading ? (
            <Card><CardContent className="py-10 text-center text-muted-foreground">Loading…</CardContent></Card>
          ) : classCards.length === 0 ? (
            <Card><CardContent className="py-10 text-center text-muted-foreground">No classes found.</CardContent></Card>
          ) : (
            classCards.map(({ className: cls, period }) => {
              const open = expandedClass === cls;
              return (
                <Card key={cls}>
                  <CardHeader
                    className="border-b bg-muted/30 py-3 cursor-pointer select-none hover:bg-muted/50 transition-colors"
                    onClick={() => setExpandedClass(open ? null : cls)}
                  >
                    <CardTitle className="text-base flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2">
                        {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                        {cls}
                      </span>
                      <span className="flex items-center gap-2">
                        <Badge variant="secondary">{period.length} in period</Badge>
                        {open && expandedData && <Badge>{expandedData.total} all-time</Badge>}
                      </span>
                    </CardTitle>
                  </CardHeader>

                  {!open ? (
                    <CardContent className="p-0 divide-y">
                      {period.length === 0 ? (
                        <p className="p-3 text-sm text-muted-foreground">No offences in this period — click to see all recorded offences.</p>
                      ) : period.map((r) => {
                        const meta = SOURCE_META[r.source];
                        const Icon = meta.icon;
                        return (
                          <div key={`${r.source}-${r.id}`} className={cn("flex items-start gap-3 p-3", meta.card)}>
                            <Icon className="h-4 w-4 mt-0.5 shrink-0 text-muted-foreground" />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-semibold text-sm">{r.studentName}</span>
                                <span className="text-xs text-muted-foreground">({r.studentNumber})</span>
                                <Badge variant="outline" className={cn("text-[10px] h-5", meta.badge)}>{meta.label}</Badge>
                                <Badge variant="outline" className="text-[10px] h-5 capitalize">{r.category.replace(/_/g, " ")}</Badge>
                              </div>
                              {r.description && <p className="text-sm text-muted-foreground mt-1">{r.description}</p>}
                              <p className="text-xs text-muted-foreground/70 mt-1">{format(parseISO(r.date), "PP")}</p>
                            </div>
                          </div>
                        );
                      })}
                    </CardContent>
                  ) : (
                    <CardContent className="p-0">
                      <div className="flex items-center justify-between gap-2 flex-wrap p-3 border-b bg-card">
                        <p className="text-xs text-muted-foreground">
                          All offences ever recorded for {cls} — {expandedData?.learners.length || 0} learner(s), {expandedData?.total || 0} record(s)
                        </p>
                        <Button size="sm" variant="outline" onClick={(e) => { e.stopPropagation(); printExpandedClass(); }} disabled={!expandedData?.total}>
                          <Printer className="mr-2 h-4 w-4" /> Print {cls}
                        </Button>
                      </div>
                      {!expandedData || expandedData.total === 0 ? (
                        <p className="p-4 text-sm text-muted-foreground">No offences have been recorded for this class.</p>
                      ) : (
                        <div className="divide-y">
                          {expandedData.learners.map((l) => (
                            <div key={l.number + l.name} className="p-3 space-y-2">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-semibold text-sm">{l.name}</span>
                                <span className="text-xs text-muted-foreground">({l.number})</span>
                                <Badge variant="secondary" className="text-[10px] h-5">{l.items.length} offence(s)</Badge>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-7 px-2 text-xs ml-auto"
                                  onClick={(e) => { e.stopPropagation(); printSingleLearnerInClass(l); }}
                                >
                                  <Printer className="mr-1 h-3.5 w-3.5" /> Print learner
                                </Button>
                              </div>
                              <div className="space-y-1">
                                {l.items.map((r) => {
                                  const meta = SOURCE_META[r.source];
                                  return (
                                    <div key={`${r.source}-${r.id}`} className={cn("rounded-md p-2", meta.card)}>
                                      <div className="flex items-center gap-2 flex-wrap">
                                        <Badge variant="outline" className={cn("text-[10px] h-5", meta.badge)}>{meta.label}</Badge>
                                        <Badge variant="outline" className="text-[10px] h-5 capitalize">{r.category.replace(/_/g, " ")}</Badge>
                                        <span className="text-xs text-muted-foreground">{format(parseISO(r.date), "PP")}</span>
                                      </div>
                                      {r.description && <p className="text-sm text-muted-foreground mt-1">{r.description}</p>}
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </CardContent>
                  )}
                </Card>
              );
            })
          )}

        </TabsContent>

        <TabsContent value="individual" className="space-y-4 mt-4">
          <Card>
            <CardContent className="pt-6 flex flex-col sm:flex-row gap-4 sm:items-end">
              <div className="space-y-2 flex-1">
                <Label>Learner</Label>
                <Select value={selectedLearner} onValueChange={setSelectedLearner}>
                  <SelectTrigger><SelectValue placeholder="Select a learner with offences" /></SelectTrigger>
                  <SelectContent className="max-h-72">
                    {learnerOptions.map((l) => (
                      <SelectItem key={l.id} value={l.id}>
                        {l.name} ({l.number}) · {l.className} — {l.count}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <Button onClick={printLearnerReport} disabled={!pattern}>
                <Printer className="mr-2 h-4 w-4" /> Print learner report
              </Button>
            </CardContent>
          </Card>

          {!pattern ? (
            <Card><CardContent className="py-10 text-center text-muted-foreground">
              <User className="h-10 w-10 mx-auto mb-3 opacity-40" />
              Select a learner to view their behavioural pattern.
            </CardContent></Card>
          ) : (
            <>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  { label: "Total offences", value: pattern.total },
                  { label: `In ${rangeLabel}`, value: pattern.inRange },
                  { label: "Avg per 30 days", value: pattern.per30.toFixed(1) },
                ].map((s) => (
                  <Card key={s.label}><CardContent className="pt-6">
                    <div className="text-xs text-muted-foreground">{s.label}</div>
                    <div className="text-2xl font-bold">{s.value}</div>
                  </CardContent></Card>
                ))}
                <Card><CardContent className="pt-6">
                  <div className="text-xs text-muted-foreground">Trend (30d vs prior)</div>
                  <div className={cn("text-2xl font-bold flex items-center gap-2",
                    pattern.trend === "up" ? "text-destructive" : pattern.trend === "down" ? "text-emerald-600" : "")}>
                    {pattern.trend === "up" ? <TrendingUp className="h-5 w-5" /> : pattern.trend === "down" ? <TrendingDown className="h-5 w-5" /> : <Minus className="h-5 w-5" />}
                    {pattern.recent} vs {pattern.prev}
                  </div>
                </CardContent></Card>
              </div>

              <div className="grid gap-4 lg:grid-cols-2">
                <Card>
                  <CardHeader className="border-b bg-muted/30 py-3"><CardTitle className="text-base">Offence breakdown</CardTitle></CardHeader>
                  <CardContent className="pt-4 space-y-2">
                    {pattern.byCategory.map(([c, n]) => (
                      <div key={c} className="space-y-1">
                        <div className="flex justify-between text-sm">
                          <span className="capitalize">{c.replace(/_/g, " ")}</span>
                          <span className="font-semibold">{n}</span>
                        </div>
                        <div className="h-2 rounded-full bg-muted overflow-hidden">
                          <div className="h-full bg-primary" style={{ width: `${(n / pattern.total) * 100}%` }} />
                        </div>
                      </div>
                    ))}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="border-b bg-muted/30 py-3"><CardTitle className="text-base">Day-of-week pattern</CardTitle></CardHeader>
                  <CardContent className="pt-4">
                    <div className="flex items-end gap-2 h-32">
                      {pattern.byWeekday.map((n, i) => (
                        <div key={i} className="flex-1 flex flex-col items-center gap-1">
                          <span className="text-xs font-medium">{n}</span>
                          <div className="w-full rounded-t bg-primary/70" style={{ height: `${(n / maxWeekday) * 90}%` }} />
                          <span className="text-[10px] text-muted-foreground">{WEEKDAYS[i]}</span>
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              </div>

              <Card>
                <CardHeader className="border-b bg-muted/30 py-3">
                  <CardTitle className="text-base flex items-center justify-between">
                    <span>Full history</span><Badge variant="secondary">{pattern.timeline.length}</Badge>
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-0 divide-y max-h-[500px] overflow-y-auto">
                  {pattern.timeline.map((r) => {
                    const meta = SOURCE_META[r.source];
                    return (
                      <div key={`${r.source}-${r.id}`} className={cn("p-3", meta.card)}>
                        <div className="flex items-center gap-2 flex-wrap">
                          <Badge variant="outline" className={cn("text-[10px] h-5", meta.badge)}>{meta.label}</Badge>
                          <Badge variant="outline" className="text-[10px] h-5 capitalize">{r.category.replace(/_/g, " ")}</Badge>
                          <span className="text-xs text-muted-foreground">{format(parseISO(r.date), "PP")}</span>
                        </div>
                        {r.description && <p className="text-sm text-muted-foreground mt-1">{r.description}</p>}
                      </div>
                    );
                  })}
                </CardContent>
              </Card>
            </>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
