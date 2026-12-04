import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Smartphone, Search, Check, Trash2, Ban } from "lucide-react";
import { toast } from "sonner";
import { format } from "date-fns";

interface Row {
  id: string;
  user_id: string;
  device_id: string;
  label: string | null;
  user_agent: string | null;
  approved: boolean;
  first_seen_at: string;
  last_seen_at: string;
  approved_at: string | null;
  staffName: string;
  staffEmail: string;
}

export default function AdminStaffDevices() {
  const { user } = useAuth();
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  useEffect(() => { load(); }, []);

  async function load() {
    setLoading(true);
    const [{ data: devices }, { data: profiles }] = await Promise.all([
      supabase.from("staff_devices").select("*").order("approved", { ascending: true }).order("first_seen_at", { ascending: false }),
      supabase.from("profiles").select("user_id, full_name, email"),
    ]);
    const profMap = new Map((profiles || []).map((p) => [p.user_id, p]));
    const mapped: Row[] = (devices || []).map((d: any) => {
      const p = profMap.get(d.user_id);
      return {
        ...d,
        staffName: p?.full_name || p?.email || "Unknown",
        staffEmail: p?.email || "",
      };
    });
    setRows(mapped);
    setLoading(false);
  }

  const filtered = useMemo(() => rows.filter((r) => {
    if (statusFilter === "approved" && !r.approved) return false;
    if (statusFilter === "pending" && r.approved) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      if (!`${r.staffName} ${r.staffEmail} ${r.label ?? ""} ${r.device_id}`.toLowerCase().includes(q)) return false;
    }
    return true;
  }), [rows, search, statusFilter]);

  async function approve(id: string) {
    const { error } = await supabase.from("staff_devices").update({
      approved: true,
      approved_at: new Date().toISOString(),
      approved_by: user?.id,
    }).eq("id", id);
    if (error) return toast.error(error.message);
    toast.success("Device approved");
    load();
  }

  async function revoke(id: string) {
    const { error } = await supabase.from("staff_devices").update({
      approved: false,
      approved_at: null,
      approved_by: null,
    }).eq("id", id);
    if (error) return toast.error(error.message);
    toast.success("Device revoked");
    load();
  }

  async function remove(id: string) {
    if (!confirm("Delete this device? The staff member will need to re-register.")) return;
    const { error } = await supabase.from("staff_devices").delete().eq("id", id);
    if (error) return toast.error(error.message);
    toast.success("Device removed");
    load();
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Smartphone className="h-7 w-7 text-primary" />
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Staff Devices</h1>
          <p className="text-sm text-muted-foreground">Approve or revoke devices used for staff check-in. Prevents buddy clocking.</p>
        </div>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base">Filters</CardTitle></CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Search</Label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input className="pl-9" placeholder="Staff, label, device id..." value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Status</Label>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All</SelectItem>
                <SelectItem value="pending">Pending</SelectItem>
                <SelectItem value="approved">Approved</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">{filtered.length} {filtered.length === 1 ? "device" : "devices"}</CardTitle></CardHeader>
        <CardContent>
          {loading ? (
            <p className="text-sm text-muted-foreground">Loading...</p>
          ) : filtered.length === 0 ? (
            <p className="text-sm text-muted-foreground">No devices match.</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Staff</TableHead>
                    <TableHead>Device</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>First Seen</TableHead>
                    <TableHead>Last Seen</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell>
                        <div className="font-medium">{r.staffName}</div>
                        <div className="text-xs text-muted-foreground">{r.staffEmail}</div>
                      </TableCell>
                      <TableCell>
                        <div className="font-medium">{r.label || "Device"}</div>
                        <div className="text-xs text-muted-foreground font-mono">{r.device_id.slice(0, 12)}…</div>
                      </TableCell>
                      <TableCell>
                        {r.approved
                          ? <Badge className="bg-emerald-500/15 text-emerald-500 hover:bg-emerald-500/20">Approved</Badge>
                          : <Badge variant="destructive">Pending</Badge>}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-xs">{format(new Date(r.first_seen_at), "PP p")}</TableCell>
                      <TableCell className="whitespace-nowrap text-xs">{format(new Date(r.last_seen_at), "PP p")}</TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          {!r.approved && (
                            <Button size="sm" onClick={() => approve(r.id)}>
                              <Check className="h-4 w-4 mr-1" />Approve
                            </Button>
                          )}
                          {r.approved && (
                            <Button size="sm" variant="outline" onClick={() => revoke(r.id)}>
                              <Ban className="h-4 w-4 mr-1" />Revoke
                            </Button>
                          )}
                          <Button size="icon" variant="ghost" onClick={() => remove(r.id)}>
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        </div>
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
