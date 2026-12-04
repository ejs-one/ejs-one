import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Clock3, Search, Download, Trash2, MessageSquare, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { format } from "date-fns";
import * as XLSX from "xlsx";
import SendSmsDialog from "@/components/teacher/SendSmsDialog";

interface Row {
  id: string;
  student_id: string;
  prefect_id: string;
  arrival_time: string;
  reason: string | null;
  incident_date: string;
  created_at: string;
  studentName: string;
  className: string;
  prefectName: string;
  parentPhone: string | null;
}

interface FrequentRow {
  student_id: string;
  studentName: string;
  className: string;
  parentPhone: string | null;
  count: number;
  lastDate: string;
  dates: string[];
}

export default function AdminLateComers() {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [prefectFilter, setPrefectFilter] = useState("all");
  const [groupBy, setGroupBy] = useState<"none" | "grade" | "class" | "date" | "prefect">("none");

  // Frequent tab state
  const [threshold, setThreshold] = useState(3);
  const [freqWindow, setFreqWindow] = useState<"7" | "30" | "90" | "all">("30");
  const [freqSearch, setFreqSearch] = useState("");
  const [smsTarget, setSmsTarget] = useState<FrequentRow | null>(null);

  useEffect(() => { load(); }, []);

  async function load() {
    setLoading(true);
    const [{ data: logs }, { data: students }, { data: classes }, { data: profiles }] = await Promise.all([
      supabase.from("late_comers").select("*").order("incident_date", { ascending: false }).order("created_at", { ascending: false }),
      supabase.from("students").select("id, first_name, last_name, student_number, class_id, parent_phone"),
      supabase.from("classes").select("id, name"),
      supabase.from("profiles").select("user_id, full_name, email"),
    ]);

    const stuMap = new Map((students || []).map((s) => [s.id, s]));
    const clsMap = new Map((classes || []).map((c) => [c.id, c.name]));
    const profMap = new Map((profiles || []).map((p) => [p.user_id, p.full_name || p.email || "Unknown"]));

    const mapped: Row[] = (logs || []).map((l) => {
      const s = stuMap.get(l.student_id);
      return {
        id: l.id,
        student_id: l.student_id,
        prefect_id: l.prefect_id,
        arrival_time: l.arrival_time,
        reason: l.reason,
        incident_date: l.incident_date,
        created_at: l.created_at,
        studentName: s ? `${s.first_name} ${s.last_name} (${s.student_number})` : "Unknown",
        className: s ? (clsMap.get(s.class_id) || "—") : "—",
        prefectName: profMap.get(l.prefect_id) || "Unknown",
        parentPhone: s?.parent_phone || null,
      };
    });
    setRows(mapped);
    setLoading(false);
  }

  const prefectOptions = useMemo(() => {
    const seen = new Map<string, string>();
    rows.forEach((r) => seen.set(r.prefect_id, r.prefectName));
    return Array.from(seen.entries());
  }, [rows]);

  const filtered = useMemo(() => {
    return rows.filter((r) => {
      if (prefectFilter !== "all" && r.prefect_id !== prefectFilter) return false;
      if (dateFrom && r.incident_date < dateFrom) return false;
      if (dateTo && r.incident_date > dateTo) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        if (!`${r.studentName} ${r.className} ${r.reason ?? ""} ${r.prefectName}`.toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }, [rows, search, dateFrom, dateTo, prefectFilter]);

  const frequent = useMemo<FrequentRow[]>(() => {
    const cutoff = freqWindow === "all" ? null : (() => {
      const d = new Date();
      d.setDate(d.getDate() - parseInt(freqWindow));
      return d.toISOString().slice(0, 10);
    })();
    const map = new Map<string, FrequentRow>();
    rows.forEach((r) => {
      if (cutoff && r.incident_date < cutoff) return;
      const cur = map.get(r.student_id);
      if (cur) {
        cur.count += 1;
        cur.dates.push(r.incident_date);
        if (r.incident_date > cur.lastDate) cur.lastDate = r.incident_date;
      } else {
        map.set(r.student_id, {
          student_id: r.student_id,
          studentName: r.studentName,
          className: r.className,
          parentPhone: r.parentPhone,
          count: 1,
          lastDate: r.incident_date,
          dates: [r.incident_date],
        });
      }
    });
    let arr = Array.from(map.values()).filter((x) => x.count >= threshold);
    if (freqSearch.trim()) {
      const q = freqSearch.toLowerCase();
      arr = arr.filter((x) => `${x.studentName} ${x.className}`.toLowerCase().includes(q));
    }
    arr.sort((a, b) => b.count - a.count || (b.lastDate > a.lastDate ? 1 : -1));
    return arr;
  }, [rows, threshold, freqWindow, freqSearch]);

  function exportXlsx() {
    const data = filtered.map((r) => ({
      Date: r.incident_date,
      "Arrival time": r.arrival_time,
      Student: r.studentName,
      Class: r.className,
      Reason: r.reason || "",
      "Logged by": r.prefectName,
    }));
    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Late Comers");
    XLSX.writeFile(wb, `late-comers-${format(new Date(), "yyyy-MM-dd")}.xlsx`);
  }

  function exportFrequent() {
    const data = frequent.map((r) => ({
      Student: r.studentName,
      Class: r.className,
      "Late count": r.count,
      "Last late": r.lastDate,
      "Parent phone": r.parentPhone || "",
    }));
    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Frequent Late");
    XLSX.writeFile(wb, `frequent-late-${format(new Date(), "yyyy-MM-dd")}.xlsx`);
  }

  async function remove(id: string) {
    const { error } = await supabase.from("late_comers").delete().eq("id", id);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Entry deleted");
    load();
  }

  async function clearStudentLates(studentId: string, name: string) {
    if (!confirm(`Delete ALL late entries for ${name}?`)) return;
    const { error } = await supabase.from("late_comers").delete().eq("student_id", studentId);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Entries cleared");
    load();
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Clock3 className="h-7 w-7 text-primary" />
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Late Comers</h1>
          <p className="text-sm text-muted-foreground">All late arrivals recorded by prefects.</p>
        </div>
      </div>

      <Tabs defaultValue="all" className="space-y-6">
        <TabsList>
          <TabsTrigger value="all">All Entries</TabsTrigger>
          <TabsTrigger value="frequent" className="gap-2">
            Frequently Late
            {frequent.length > 0 && <Badge variant="destructive" className="h-5 px-1.5">{frequent.length}</Badge>}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="all" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Filters</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <div className="space-y-1.5">
                <Label>Search</Label>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input className="pl-9" placeholder="Student, class, prefect..." value={search} onChange={(e) => setSearch(e.target.value)} />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label>From</Label>
                <Input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>To</Label>
                <Input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Prefect</Label>
                <Select value={prefectFilter} onValueChange={setPrefectFilter}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All prefects</SelectItem>
                    {prefectOptions.map(([id, name]) => <SelectItem key={id} value={id}>{name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Group by</Label>
                <Select value={groupBy} onValueChange={(v) => setGroupBy(v as any)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">No grouping</SelectItem>
                    <SelectItem value="grade">Grade</SelectItem>
                    <SelectItem value="class">Class</SelectItem>
                    <SelectItem value="date">Date</SelectItem>
                    <SelectItem value="prefect">Prefect</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-base">{filtered.length} {filtered.length === 1 ? "entry" : "entries"}</CardTitle>
              <Button variant="outline" size="sm" onClick={exportXlsx} disabled={filtered.length === 0}>
                <Download className="h-4 w-4 mr-2" />Export Excel
              </Button>
            </CardHeader>
            <CardContent>
              {loading ? (
                <p className="text-sm text-muted-foreground">Loading...</p>
              ) : filtered.length === 0 ? (
                <p className="text-sm text-muted-foreground">No entries match the filters.</p>
              ) : (
                <div className="overflow-x-auto space-y-6">
                  {(() => {
                    const groups: { key: string; label: string; rows: Row[] }[] = [];
                    if (groupBy === "none") {
                      groups.push({ key: "all", label: "", rows: filtered });
                    } else {
                      const map = new Map<string, Row[]>();
                      filtered.forEach((r) => {
                        const gradeMatch = r.className?.match(/\d+/);
                        const grade = gradeMatch ? `Grade ${gradeMatch[0]}` : "Ungraded";
                        const k = groupBy === "class" ? r.className
                          : groupBy === "grade" ? grade
                          : groupBy === "date" ? r.incident_date
                          : r.prefectName;
                        if (!map.has(k)) map.set(k, []);
                        map.get(k)!.push(r);
                      });
                      Array.from(map.entries())
                        .sort(([a], [b]) => a.localeCompare(b))
                        .forEach(([k, rows]) => {
                          const label = groupBy === "date" ? format(new Date(k), "PP") : k;
                          groups.push({ key: k, label, rows });
                        });
                    }
                    return groups.map((g) => (
                      <div key={g.key}>
                        {g.label && (
                          <div className="flex items-center justify-between mb-2 px-1">
                            <h3 className="text-sm font-semibold">{g.label}</h3>
                            <span className="text-xs text-muted-foreground">{g.rows.length} {g.rows.length === 1 ? "entry" : "entries"}</span>
                          </div>
                        )}
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>Date</TableHead>
                              <TableHead>Time</TableHead>
                              <TableHead>Student</TableHead>
                              <TableHead>Class</TableHead>
                              <TableHead>Reason</TableHead>
                              <TableHead>Logged by</TableHead>
                              <TableHead className="w-12"></TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {g.rows.map((r) => (
                              <TableRow key={r.id} className="border-l-[6px] border-l-orange-500 bg-orange-500/20 dark:bg-orange-500/15 hover:bg-orange-500/30">
                                <TableCell className="whitespace-nowrap">{format(new Date(r.incident_date), "PP")}</TableCell>
                                <TableCell className="whitespace-nowrap">{r.arrival_time}</TableCell>
                                <TableCell>{r.studentName}</TableCell>
                                <TableCell>{r.className}</TableCell>
                                <TableCell className="max-w-md">{r.reason || <span className="text-muted-foreground">—</span>}</TableCell>
                                <TableCell>{r.prefectName}</TableCell>
                                <TableCell>
                                  <Button variant="ghost" size="icon" onClick={() => remove(r.id)} aria-label="Delete">
                                    <Trash2 className="h-4 w-4 text-destructive" />
                                  </Button>
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                    ));
                  })()}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="frequent" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-destructive" />
                Frequent Late Comers
              </CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-1.5">
                <Label>Search</Label>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input className="pl-9" placeholder="Student or class..." value={freqSearch} onChange={(e) => setFreqSearch(e.target.value)} />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label>Window</Label>
                <Select value={freqWindow} onValueChange={(v) => setFreqWindow(v as any)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="7">Last 7 days</SelectItem>
                    <SelectItem value="30">Last 30 days</SelectItem>
                    <SelectItem value="90">Last 90 days</SelectItem>
                    <SelectItem value="all">All time</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Min late count</Label>
                <Input type="number" min={2} value={threshold} onChange={(e) => setThreshold(Math.max(2, parseInt(e.target.value) || 2))} />
              </div>
              <div className="space-y-1.5 flex items-end">
                <Button variant="outline" size="sm" onClick={exportFrequent} disabled={frequent.length === 0} className="w-full">
                  <Download className="h-4 w-4 mr-2" />Export Excel
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                {frequent.length} {frequent.length === 1 ? "learner" : "learners"} late {threshold}+ times
              </CardTitle>
            </CardHeader>
            <CardContent>
              {loading ? (
                <p className="text-sm text-muted-foreground">Loading...</p>
              ) : frequent.length === 0 ? (
                <p className="text-sm text-muted-foreground">No learners match this threshold. 🎉</p>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Student</TableHead>
                        <TableHead>Class</TableHead>
                        <TableHead className="text-center">Late count</TableHead>
                        <TableHead>Last late</TableHead>
                        <TableHead>Parent phone</TableHead>
                        <TableHead className="text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {frequent.map((r) => (
                        <TableRow key={r.student_id} className="border-l-[6px] border-l-red-600 bg-red-500/20 dark:bg-red-500/15 hover:bg-red-500/30">
                          <TableCell className="font-medium">{r.studentName}</TableCell>
                          <TableCell>{r.className}</TableCell>
                          <TableCell className="text-center">
                            <Badge variant={r.count >= threshold + 2 ? "destructive" : "secondary"}>{r.count}</Badge>
                          </TableCell>
                          <TableCell className="whitespace-nowrap">{format(new Date(r.lastDate), "PP")}</TableCell>
                          <TableCell className="whitespace-nowrap">{r.parentPhone || <span className="text-muted-foreground">—</span>}</TableCell>
                          <TableCell className="text-right space-x-2 whitespace-nowrap">
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={!r.parentPhone}
                              onClick={() => setSmsTarget(r)}
                            >
                              <MessageSquare className="h-4 w-4 mr-1" />SMS Parent
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => clearStudentLates(r.student_id, r.studentName)}
                            >
                              <Trash2 className="h-4 w-4 text-destructive" />
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {smsTarget && (
        <SendSmsDialog
          open={!!smsTarget}
          onOpenChange={(o) => { if (!o) setSmsTarget(null); }}
          studentName={smsTarget.studentName}
          studentId={smsTarget.student_id}
          parentPhone={smsTarget.parentPhone || ""}
          defaultReason="incident"
        />
      )}
    </div>
  );
}
