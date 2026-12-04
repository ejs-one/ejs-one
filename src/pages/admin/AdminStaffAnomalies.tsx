import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertTriangle, ShieldAlert, Smartphone, Wifi, Check, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { format } from "date-fns";

interface Anomaly {
  id: string;
  anomaly_type: "shared_device" | "shared_ip" | string;
  device_id: string | null;
  ip: string | null;
  user_ids: string[];
  attendance_ids: string[];
  window_start: string;
  window_end: string;
  resolved: boolean;
  resolved_at: string | null;
  notes: string | null;
  created_at: string;
}

export default function AdminStaffAnomalies() {
  const { user } = useAuth();
  const [rows, setRows] = useState<Anomaly[]>([]);
  const [profiles, setProfiles] = useState<Map<string, string>>(new Map());
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<"unresolved" | "all" | "resolved">("unresolved");

  async function load() {
    setLoading(true);
    const [{ data: anoms }, { data: profs }] = await Promise.all([
      supabase.from("staff_attendance_anomalies").select("*").order("created_at", { ascending: false }).limit(500),
      supabase.from("profiles").select("user_id, full_name, email"),
    ]);
    setRows((anoms as any) || []);
    setProfiles(new Map((profs || []).map((p) => [p.user_id, p.full_name || p.email || "Unknown"])));
    setLoading(false);
  }

  useEffect(() => { load(); }, []);

  useEffect(() => {
    const ch = supabase
      .channel("staff_anomalies_admin")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "staff_attendance_anomalies" }, (payload) => {
        toast.warning("New staff check-in anomaly detected", { description: (payload.new as any).anomaly_type === "shared_device" ? "Same device used by multiple staff." : "Same IP used by multiple staff." });
        load();
      })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, []);

  const filtered = useMemo(() => rows.filter((r) => filter === "all" ? true : filter === "resolved" ? r.resolved : !r.resolved), [rows, filter]);

  async function resolve(id: string) {
    const { error } = await supabase.from("staff_attendance_anomalies").update({
      resolved: true, resolved_at: new Date().toISOString(), resolved_by: user?.id,
    }).eq("id", id);
    if (error) return toast.error(error.message);
    toast.success("Marked as resolved");
    load();
  }

  async function unresolve(id: string) {
    const { error } = await supabase.from("staff_attendance_anomalies").update({
      resolved: false, resolved_at: null, resolved_by: null,
    }).eq("id", id);
    if (error) return toast.error(error.message);
    load();
  }

  async function remove(id: string) {
    if (!confirm("Delete this anomaly entry?")) return;
    const { error } = await supabase.from("staff_attendance_anomalies").delete().eq("id", id);
    if (error) return toast.error(error.message);
    toast.success("Deleted");
    load();
  }

  const unresolvedCount = rows.filter((r) => !r.resolved).length;

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <ShieldAlert className="h-7 w-7 text-primary" />
        <div className="flex-1">
          <h1 className="text-2xl font-bold tracking-tight">Check-in Anomalies</h1>
          <p className="text-sm text-muted-foreground">
            Suspicious staff check-in patterns detected within a 15-minute window.
          </p>
        </div>
        {unresolvedCount > 0 && (
          <Badge variant="destructive" className="text-base px-3 py-1">
            <AlertTriangle className="h-4 w-4 mr-1" />{unresolvedCount} unresolved
          </Badge>
        )}
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2 flex-wrap">
          <CardTitle className="text-base">{filtered.length} {filtered.length === 1 ? "entry" : "entries"}</CardTitle>
          <Select value={filter} onValueChange={(v: any) => setFilter(v)}>
            <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="unresolved">Unresolved</SelectItem>
              <SelectItem value="resolved">Resolved</SelectItem>
              <SelectItem value="all">All</SelectItem>
            </SelectContent>
          </Select>
        </CardHeader>
        <CardContent className="space-y-3">
          {loading ? (
            <p className="text-sm text-muted-foreground">Loading...</p>
          ) : filtered.length === 0 ? (
            <p className="text-sm text-muted-foreground">No anomalies. All clear.</p>
          ) : (
            filtered.map((a) => {
              const isDev = a.anomaly_type === "shared_device";
              return (
                <div key={a.id} className={`rounded-lg border p-4 ${a.resolved ? "opacity-60" : "border-destructive/40 bg-destructive/5"}`}>
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div className="flex items-start gap-3">
                      <div className={`mt-0.5 rounded-md p-2 ${a.resolved ? "bg-muted" : "bg-destructive/15"}`}>
                        {isDev ? <Smartphone className="h-4 w-4" /> : <Wifi className="h-4 w-4" />}
                      </div>
                      <div className="space-y-1">
                        <div className="font-semibold flex items-center gap-2 flex-wrap">
                          {isDev ? "Shared device" : "Shared IP address"}
                          <Badge variant="outline" className="text-xs">
                            {a.user_ids.length} staff · {a.attendance_ids.length} check-ins
                          </Badge>
                          {a.resolved && <Badge className="bg-emerald-500/15 text-emerald-500 hover:bg-emerald-500/20">Resolved</Badge>}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {format(new Date(a.window_start), "PP p")} → {format(new Date(a.window_end), "p")}
                        </div>
                        <div className="text-xs font-mono text-muted-foreground break-all">
                          {isDev ? `Device: ${a.device_id?.slice(0, 16)}…` : `IP: ${a.ip}`}
                        </div>
                        <div className="pt-1 text-sm">
                          <span className="text-muted-foreground">Staff involved: </span>
                          {a.user_ids.map((id) => profiles.get(id) || "Unknown").join(", ")}
                        </div>
                      </div>
                    </div>
                    <div className="flex gap-1">
                      {!a.resolved ? (
                        <Button size="sm" onClick={() => resolve(a.id)}>
                          <Check className="h-4 w-4 mr-1" />Resolve
                        </Button>
                      ) : (
                        <Button size="sm" variant="outline" onClick={() => unresolve(a.id)}>Reopen</Button>
                      )}
                      <Button size="icon" variant="ghost" onClick={() => remove(a.id)}>
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>
    </div>
  );
}
