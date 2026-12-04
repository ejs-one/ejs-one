import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import { AlertTriangle, Bell, CheckCircle2, RefreshCw, ShieldAlert } from "lucide-react";
import { formatDistanceToNow } from "date-fns";

type Alert = {
  id: string;
  alert_type: string;
  severity: "info" | "warning" | "critical";
  scope: string;
  title: string;
  body: string | null;
  created_at: string;
  acknowledged_at: string | null;
  learner_id: string | null;
  class_id: string | null;
  metadata: any;
};

const SEV_STYLE: Record<string, string> = {
  critical: "border-l-[6px] border-l-red-500 bg-red-500/10",
  warning: "border-l-[6px] border-l-orange-500 bg-orange-500/10",
  info: "border-l-[6px] border-l-blue-500 bg-blue-500/10",
};
const SEV_BADGE: Record<string, string> = {
  critical: "bg-red-500 text-white",
  warning: "bg-orange-500 text-white",
  info: "bg-blue-500 text-white",
};

export default function SmartAlerts() {
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [filter, setFilter] = useState<"open" | "all">("open");

  const load = async () => {
    setLoading(true);
    let q = supabase.from("ai_alerts").select("*").order("created_at", { ascending: false });
    if (filter === "open") q = q.is("acknowledged_at", null);
    const { data, error } = await q;
    if (error) toast.error(error.message);
    setAlerts((data as Alert[]) ?? []);
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, [filter]);

  const scan = async () => {
    setScanning(true);
    const { error } = await supabase.functions.invoke("ai-alerts-scan");
    setScanning(false);
    if (error) return toast.error(error.message);
    toast.success("Alert scan complete");
    load();
  };

  const ack = async (id: string) => {
    const { data: u } = await supabase.auth.getUser();
    const { error } = await supabase
      .from("ai_alerts")
      .update({ acknowledged_at: new Date().toISOString(), acknowledged_by: u.user?.id })
      .eq("id", id);
    if (error) return toast.error(error.message);
    toast.success("Acknowledged");
    load();
  };

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold tracking-tight flex items-center gap-2">
            <ShieldAlert className="h-7 w-7 text-primary" /> Smart Alerts
          </h1>
          <p className="text-muted-foreground text-sm mt-1">AI-detected risk patterns across the school.</p>
        </div>
        <div className="flex gap-2">
          <Button
            variant={filter === "open" ? "default" : "outline"}
            size="sm"
            onClick={() => setFilter("open")}
          >
            Open
          </Button>
          <Button
            variant={filter === "all" ? "default" : "outline"}
            size="sm"
            onClick={() => setFilter("all")}
          >
            All
          </Button>
          <Button onClick={scan} disabled={scanning} size="sm">
            <RefreshCw className={`h-4 w-4 mr-2 ${scanning ? "animate-spin" : ""}`} />
            Run Scan
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        </div>
      ) : alerts.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-muted-foreground">
            <Bell className="h-12 w-12 mx-auto mb-3 opacity-30" />
            <p className="font-medium">No alerts {filter === "open" ? "open" : "yet"}</p>
            <p className="text-sm">Run a scan to detect new patterns.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {alerts.map((a) => (
            <Card key={a.id} className={SEV_STYLE[a.severity] ?? ""}>
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <CardTitle className="text-base flex items-center gap-2 flex-wrap">
                      <AlertTriangle className="h-4 w-4 shrink-0" />
                      <span className="truncate">{a.title}</span>
                      <Badge className={SEV_BADGE[a.severity]}>{a.severity}</Badge>
                      <Badge variant="outline" className="capitalize">{a.alert_type.replace(/_/g, " ")}</Badge>
                    </CardTitle>
                    <CardDescription className="mt-1">
                      {formatDistanceToNow(new Date(a.created_at), { addSuffix: true })}
                      {a.acknowledged_at && " · acknowledged"}
                    </CardDescription>
                  </div>
                  {!a.acknowledged_at && (
                    <Button size="sm" variant="outline" onClick={() => ack(a.id)}>
                      <CheckCircle2 className="h-4 w-4 mr-1" /> Acknowledge
                    </Button>
                  )}
                </div>
              </CardHeader>
              {a.body && (
                <CardContent className="pt-0 text-sm text-muted-foreground">{a.body}</CardContent>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
