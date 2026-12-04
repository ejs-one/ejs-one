import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Shirt, Search, Download, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { format } from "date-fns";
import * as XLSX from "xlsx";

interface Row {
  id: string;
  student_id: string;
  prefect_id: string;
  description: string;
  incident_date: string;
  created_at: string;
  studentName: string;
  className: string;
  prefectName: string;
}

export default function AdminUniformLogs() {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [prefectFilter, setPrefectFilter] = useState("all");

  useEffect(() => { load(); }, []);

  async function load() {
    setLoading(true);
    const [{ data: logs }, { data: students }, { data: classes }, { data: profiles }] = await Promise.all([
      supabase.from("uniform_logs").select("*").order("incident_date", { ascending: false }).order("created_at", { ascending: false }),
      supabase.from("students").select("id, first_name, last_name, student_number, class_id"),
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
        description: l.description,
        incident_date: l.incident_date,
        created_at: l.created_at,
        studentName: s ? `${s.first_name} ${s.last_name} (${s.student_number})` : "Unknown",
        className: s ? (clsMap.get(s.class_id) || "—") : "—",
        prefectName: profMap.get(l.prefect_id) || "Unknown",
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
        if (!`${r.studentName} ${r.className} ${r.description} ${r.prefectName}`.toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }, [rows, search, dateFrom, dateTo, prefectFilter]);

  function exportXlsx() {
    const data = filtered.map((r) => ({
      Date: r.incident_date,
      Student: r.studentName,
      Class: r.className,
      Issue: r.description,
      "Logged by": r.prefectName,
    }));
    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Uniform Logs");
    XLSX.writeFile(wb, `uniform-logs-${format(new Date(), "yyyy-MM-dd")}.xlsx`);
  }

  async function remove(id: string) {
    const { error } = await supabase.from("uniform_logs").delete().eq("id", id);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Entry deleted");
    load();
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Shirt className="h-7 w-7 text-primary" />
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Prefect Uniform Logs</h1>
          <p className="text-sm text-muted-foreground">All uniform violations recorded by prefects.</p>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Filters</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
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
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Student</TableHead>
                    <TableHead>Class</TableHead>
                    <TableHead>Issue</TableHead>
                    <TableHead>Logged by</TableHead>
                    <TableHead className="w-12"></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((r) => (
                    <TableRow key={r.id} className="border-l-[6px] border-l-purple-500 bg-purple-500/20 dark:bg-purple-500/15 hover:bg-purple-500/30">
                      <TableCell className="whitespace-nowrap">{format(new Date(r.incident_date), "PP")}</TableCell>
                      <TableCell>{r.studentName}</TableCell>
                      <TableCell>{r.className}</TableCell>
                      <TableCell className="max-w-md">{r.description}</TableCell>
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
          )}
        </CardContent>
      </Card>
    </div>
  );
}
