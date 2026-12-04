import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Fingerprint, Search, Download, MessageSquarePlus, UserX, Save, Loader2 } from "lucide-react";
import { format } from "date-fns";
import { toast } from "@/hooks/use-toast";
import * as XLSX from "xlsx";

interface Row {
  id: string;
  user_id: string;
  attendance_date: string;
  check_in_at: string;
  check_out_at: string | null;
  check_in_distance_m: number | null;
  check_out_distance_m: number | null;
  check_in_signature: string | null;
  check_out_signature: string | null;
  admin_comment: string | null;
  auto_checked_out?: boolean | null;
  staffName: string;
  staffEmail: string;
}

interface AbsenceRow {
  id: string;
  user_id: string;
  attendance_date: string;
  comment: string | null;
  staffName: string;
  staffEmail: string;
}

interface StaffOption {
  user_id: string;
  full_name: string | null;
  email: string | null;
  staff_type: string;
}

export default function AdminStaffAttendanceReport() {
  const { user } = useAuth();
  const [rows, setRows] = useState<Row[]>([]);
  const [absences, setAbsences] = useState<AbsenceRow[]>([]);
  const [allStaff, setAllStaff] = useState<StaffOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [staffFilter, setStaffFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState<"all" | "teaching" | "non_teaching">("all");

  const [commentDlg, setCommentDlg] = useState<Row | null>(null);
  const [commentText, setCommentText] = useState("");
  const [commentBusy, setCommentBusy] = useState(false);

  const [absentDlg, setAbsentDlg] = useState(false);
  const [absentStaffId, setAbsentStaffId] = useState<string>("");
  const [absentDate, setAbsentDate] = useState<string>(format(new Date(), "yyyy-MM-dd"));
  const [absentComment, setAbsentComment] = useState("");
  const [absentBusy, setAbsentBusy] = useState(false);

  const [sigPreview, setSigPreview] = useState<string | null>(null);

  useEffect(() => { load(); }, []);

  async function load() {
    setLoading(true);
    const [recRes, profRes, absRes] = await Promise.all([
      supabase.from("staff_attendance").select("*").order("attendance_date", { ascending: false }).order("check_in_at", { ascending: false }),
      supabase.from("profiles").select("user_id, full_name, email, staff_type").eq("account_status", "approved"),
      (supabase as any).from("staff_absences").select("*").order("attendance_date", { ascending: false }),
    ]);
    const profiles = profRes.data || [];
    const profMap = new Map<string, any>(profiles.map((p) => [p.user_id, p]));
    setAllStaff(profiles as StaffOption[]);

    const mapped: Row[] = (recRes.data || []).map((r: any) => {
      const p = profMap.get(r.user_id);
      return {
        ...r,
        staffName: p?.full_name || p?.email || "Unknown",
        staffEmail: p?.email || "",
      };
    });
    setRows(mapped);

    const absMapped: AbsenceRow[] = ((absRes as any).data || []).map((a: any) => {
      const p = profMap.get(a.user_id);
      return {
        ...a,
        staffName: p?.full_name || p?.email || "Unknown",
        staffEmail: p?.email || "",
      };
    });
    setAbsences(absMapped);
    setLoading(false);
  }

  const staffTypeMap = useMemo(() => {
    const m = new Map<string, string>();
    allStaff.forEach((s) => m.set(s.user_id, s.staff_type || "teaching"));
    return m;
  }, [allStaff]);

  const staffOptions = useMemo(() => {
    return [...allStaff]
      .filter((s) => typeFilter === "all" || (s.staff_type || "teaching") === typeFilter)
      .map((s) => [s.user_id, s.full_name || s.email || "Unknown"] as [string, string])
      .sort((a, b) => a[1].localeCompare(b[1]));
  }, [allStaff, typeFilter]);

  const matchesType = (uid: string) =>
    typeFilter === "all" || (staffTypeMap.get(uid) || "teaching") === typeFilter;

  const filtered = useMemo(() => {
    return rows.filter((r) => {
      if (!matchesType(r.user_id)) return false;
      if (staffFilter !== "all" && r.user_id !== staffFilter) return false;
      if (dateFrom && r.attendance_date < dateFrom) return false;
      if (dateTo && r.attendance_date > dateTo) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        if (!`${r.staffName} ${r.staffEmail}`.toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }, [rows, search, dateFrom, dateTo, staffFilter, typeFilter, staffTypeMap]);

  const filteredAbsences = useMemo(() => {
    return absences.filter((a) => {
      if (!matchesType(a.user_id)) return false;
      if (staffFilter !== "all" && a.user_id !== staffFilter) return false;
      if (dateFrom && a.attendance_date < dateFrom) return false;
      if (dateTo && a.attendance_date > dateTo) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        if (!`${a.staffName} ${a.staffEmail}`.toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }, [absences, search, dateFrom, dateTo, staffFilter, typeFilter, staffTypeMap]);

  // Staff who have NOT checked in for the chosen absent date
  const staffWithoutCheckin = useMemo(() => {
    const checkedIds = new Set(rows.filter((r) => r.attendance_date === absentDate).map((r) => r.user_id));
    const absentIds = new Set(absences.filter((a) => a.attendance_date === absentDate).map((a) => a.user_id));
    return allStaff
      .filter((s) => typeFilter === "all" || (s.staff_type || "teaching") === typeFilter)
      .filter((s) => !checkedIds.has(s.user_id) && !absentIds.has(s.user_id));
  }, [allStaff, rows, absences, absentDate, typeFilter]);

  function buildExportRows() {
    const records = filtered.map((r) => ({
      Date: r.attendance_date,
      Status: "Present",
      Staff: r.staffName,
      Email: r.staffEmail,
      "Check In": format(new Date(r.check_in_at), "HH:mm:ss"),
      "Check Out": r.check_out_at ? format(new Date(r.check_out_at), "HH:mm:ss") : "",
      "Auto Check-Out": r.auto_checked_out ? "Yes" : "No",
      "Hours Worked": r.check_out_at
        ? ((new Date(r.check_out_at).getTime() - new Date(r.check_in_at).getTime()) / 3600000).toFixed(2)
        : "",
      "Check-In Distance (m)": r.check_in_distance_m !== null ? Math.round(r.check_in_distance_m) : "",
      "Check-Out Distance (m)": r.check_out_distance_m !== null ? Math.round(r.check_out_distance_m) : "",
      "Check-In Signed": r.check_in_signature ? "Yes" : "No",
      "Check-Out Signed": r.check_out_signature ? "Yes" : "No",
      "Admin Comment": r.admin_comment || "",
    }));
    const abs = filteredAbsences.map((a) => ({
      Date: a.attendance_date,
      Status: "Absent",
      Staff: a.staffName,
      Email: a.staffEmail,
      "Check In": "",
      "Check Out": "",
      "Auto Check-Out": "",
      "Hours Worked": "",
      "Check-In Distance (m)": "",
      "Check-Out Distance (m)": "",
      "Check-In Signed": "",
      "Check-Out Signed": "",
      "Admin Comment": a.comment || "",
    }));
    return [...records, ...abs];
  }

  function exportXlsx() {
    const ws = XLSX.utils.json_to_sheet(buildExportRows());
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Staff Attendance");
    XLSX.writeFile(wb, `staff-attendance-${format(new Date(), "yyyy-MM-dd")}.xlsx`);
  }

  function exportCsv() {
    const ws = XLSX.utils.json_to_sheet(buildExportRows());
    const csv = XLSX.utils.sheet_to_csv(ws);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `staff-attendance-${format(new Date(), "yyyy-MM-dd")}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function openComment(r: Row) {
    setCommentDlg(r);
    setCommentText(r.admin_comment || "");
  }

  async function saveComment() {
    if (!commentDlg) return;
    setCommentBusy(true);
    const { error } = await supabase
      .from("staff_attendance")
      .update({ admin_comment: commentText.trim() || null })
      .eq("id", commentDlg.id);
    setCommentBusy(false);
    if (error) {
      toast({ title: "Failed to save", description: error.message, variant: "destructive" });
      return;
    }
    toast({ title: "Comment saved" });
    setCommentDlg(null);
    load();
  }

  async function markAbsent() {
    if (!absentStaffId || !absentDate) {
      toast({ title: "Missing info", description: "Select a staff member and date.", variant: "destructive" });
      return;
    }
    setAbsentBusy(true);
    const { error } = await (supabase as any).from("staff_absences").insert({
      user_id: absentStaffId,
      attendance_date: absentDate,
      comment: absentComment.trim() || null,
      marked_by: user?.id ?? null,
    });
    setAbsentBusy(false);
    if (error) {
      toast({ title: "Failed", description: error.message, variant: "destructive" });
      return;
    }
    toast({ title: "Marked absent" });
    setAbsentDlg(false);
    setAbsentStaffId("");
    setAbsentComment("");
    load();
  }

  async function removeAbsence(id: string) {
    const { error } = await (supabase as any).from("staff_absences").delete().eq("id", id);
    if (error) {
      toast({ title: "Failed", description: error.message, variant: "destructive" });
      return;
    }
    load();
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <Fingerprint className="h-7 w-7 text-primary" />
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Staff Attendance Records</h1>
            <p className="text-sm text-muted-foreground">All staff check-ins, check-outs, signatures, and absences.</p>
          </div>
        </div>
        <Button onClick={() => setAbsentDlg(true)} className="gap-2">
          <UserX className="h-4 w-4" /> Mark Absent
        </Button>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base">Filters</CardTitle></CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="space-y-1.5">
            <Label>Staff Group</Label>
            <Select value={typeFilter} onValueChange={(v) => { setTypeFilter(v as any); setStaffFilter("all"); }}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All staff</SelectItem>
                <SelectItem value="teaching">Teaching staff</SelectItem>
                <SelectItem value="non_teaching">Non-teaching staff</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Search</Label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input className="pl-9" placeholder="Staff name or email..." value={search} onChange={(e) => setSearch(e.target.value)} />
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
            <Label>Staff Member</Label>
            <Select value={staffFilter} onValueChange={setStaffFilter}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All staff</SelectItem>
                {staffOptions.map(([id, name]) => <SelectItem key={id} value={id}>{name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2 flex-wrap">
          <CardTitle className="text-base">
            {filtered.length} present · {filteredAbsences.length} absent
          </CardTitle>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={exportCsv} disabled={filtered.length + filteredAbsences.length === 0}>
              <Download className="h-4 w-4 mr-2" />Export CSV
            </Button>
            <Button size="sm" onClick={exportXlsx} disabled={filtered.length + filteredAbsences.length === 0}>
              <Download className="h-4 w-4 mr-2" />Export Excel
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="text-sm text-muted-foreground">Loading...</p>
          ) : filtered.length === 0 && filteredAbsences.length === 0 ? (
            <p className="text-sm text-muted-foreground">No records match the filters.</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Staff</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Check In</TableHead>
                    <TableHead>Check Out</TableHead>
                    <TableHead>Signatures</TableHead>
                    <TableHead>Admin Comment</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell className="whitespace-nowrap">{format(new Date(r.attendance_date), "PP")}</TableCell>
                      <TableCell>
                        <div className="font-medium">{r.staffName}</div>
                        <div className="text-xs text-muted-foreground">{r.staffEmail}</div>
                      </TableCell>
                      <TableCell><Badge variant="secondary">Present</Badge></TableCell>
                      <TableCell className="whitespace-nowrap">{format(new Date(r.check_in_at), "HH:mm")}</TableCell>
                      <TableCell className="whitespace-nowrap">
                        {r.check_out_at ? (
                          <div className="flex items-center gap-1.5">
                            <span>{format(new Date(r.check_out_at), "HH:mm")}</span>
                            {r.auto_checked_out && <Badge variant="secondary">Auto</Badge>}
                          </div>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="flex gap-1">
                          {r.check_in_signature && (
                            <button type="button" onClick={() => setSigPreview(r.check_in_signature)} className="rounded border bg-white p-0.5" title="Check-in signature">
                              <img src={r.check_in_signature} alt="In" className="h-7 w-14 object-contain" />
                            </button>
                          )}
                          {r.check_out_signature && (
                            <button type="button" onClick={() => setSigPreview(r.check_out_signature)} className="rounded border bg-white p-0.5" title="Check-out signature">
                              <img src={r.check_out_signature} alt="Out" className="h-7 w-14 object-contain" />
                            </button>
                          )}
                          {r.auto_checked_out && !r.check_out_signature && (
                            <span className="text-xs text-muted-foreground">Auto (no signature)</span>
                          )}
                          {!r.check_in_signature && !r.check_out_signature && !r.auto_checked_out && <span className="text-xs text-muted-foreground">—</span>}
                        </div>
                      </TableCell>
                      <TableCell className="max-w-[14rem] text-xs">
                        {r.admin_comment ? <span className="break-words">{r.admin_comment}</span> : <span className="text-muted-foreground">—</span>}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button size="sm" variant="outline" onClick={() => openComment(r)} className="gap-1">
                          <MessageSquarePlus className="h-3.5 w-3.5" />
                          {r.admin_comment ? "Edit" : "Comment"}
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                  {filteredAbsences.map((a) => (
                    <TableRow key={`abs-${a.id}`} className="bg-destructive/5">
                      <TableCell className="whitespace-nowrap">{format(new Date(a.attendance_date), "PP")}</TableCell>
                      <TableCell>
                        <div className="font-medium">{a.staffName}</div>
                        <div className="text-xs text-muted-foreground">{a.staffEmail}</div>
                      </TableCell>
                      <TableCell><Badge variant="destructive">Absent</Badge></TableCell>
                      <TableCell colSpan={3} className="text-xs text-muted-foreground italic">Marked absent by admin</TableCell>
                      <TableCell className="max-w-[14rem] text-xs">
                        {a.comment ? <span className="break-words">{a.comment}</span> : <span className="text-muted-foreground">—</span>}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button size="sm" variant="ghost" onClick={() => removeAbsence(a.id)}>Remove</Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Admin comment dialog */}
      <Dialog open={!!commentDlg} onOpenChange={(o) => { if (!commentBusy && !o) setCommentDlg(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Admin comment</DialogTitle>
            <DialogDescription>
              {commentDlg && <>Comment for <strong>{commentDlg.staffName}</strong> on <strong>{format(new Date(commentDlg.attendance_date), "PP")}</strong>.</>}
            </DialogDescription>
          </DialogHeader>
          <Textarea
            value={commentText}
            onChange={(e) => setCommentText(e.target.value.slice(0, 1000))}
            rows={5}
            placeholder="e.g. Late arrival noted, approved leave for half day, etc."
          />
          <div className="text-xs text-muted-foreground text-right">{commentText.length}/1000</div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCommentDlg(null)} disabled={commentBusy}>Cancel</Button>
            <Button onClick={saveComment} disabled={commentBusy} className="gap-2">
              {commentBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Save Comment
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Mark absent dialog */}
      <Dialog open={absentDlg} onOpenChange={(o) => { if (!absentBusy) setAbsentDlg(o); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Mark staff absent</DialogTitle>
            <DialogDescription>Use for staff who did not check in for the day.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>Date</Label>
              <Input type="date" value={absentDate} onChange={(e) => setAbsentDate(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Staff member (only those without a check-in)</Label>
              <Select value={absentStaffId} onValueChange={setAbsentStaffId}>
                <SelectTrigger><SelectValue placeholder="Select staff..." /></SelectTrigger>
                <SelectContent>
                  {staffWithoutCheckin.length === 0 ? (
                    <div className="p-2 text-sm text-muted-foreground">All staff are accounted for on this date.</div>
                  ) : staffWithoutCheckin.map((s) => (
                    <SelectItem key={s.user_id} value={s.user_id}>{s.full_name || s.email}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Comment (optional)</Label>
              <Textarea
                rows={3}
                value={absentComment}
                onChange={(e) => setAbsentComment(e.target.value.slice(0, 1000))}
                placeholder="e.g. Sick leave, no notice given, family emergency..."
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAbsentDlg(false)} disabled={absentBusy}>Cancel</Button>
            <Button onClick={markAbsent} disabled={absentBusy || !absentStaffId} className="gap-2">
              {absentBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserX className="h-4 w-4" />}
              Mark Absent
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Signature preview */}
      <Dialog open={!!sigPreview} onOpenChange={(o) => { if (!o) setSigPreview(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Signature</DialogTitle>
          </DialogHeader>
          {sigPreview && <img src={sigPreview} alt="Signature" className="w-full rounded border bg-white" />}
        </DialogContent>
      </Dialog>
    </div>
  );
}
