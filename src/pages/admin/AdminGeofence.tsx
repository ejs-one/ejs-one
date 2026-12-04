import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/hooks/use-toast";
import { MapPin, Loader2, Crosshair, Save } from "lucide-react";
import { format } from "date-fns";

interface Geofence {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  radius_meters: number;
  is_active: boolean;
  allow_multiple_checkins: boolean;
  auto_checkout_enabled?: boolean;
  auto_checkout_time?: string | null;
}

interface AttendanceRow {
  id: string;
  user_id: string;
  attendance_date: string;
  check_in_at: string;
  check_out_at: string | null;
  check_in_distance_m: number | null;
  auto_checked_out?: boolean | null;
}

export default function AdminGeofence() {
  const { user } = useAuth();
  const [fence, setFence] = useState<Geofence | null>(null);
  const [name, setName] = useState("Main Campus");
  const [lat, setLat] = useState("");
  const [lng, setLng] = useState("");
  const [radius, setRadius] = useState("150");
  const [active, setActive] = useState(true);
  const [allowMulti, setAllowMulti] = useState(false);
  const [autoCheckoutEnabled, setAutoCheckoutEnabled] = useState(false);
  const [autoCheckoutTime, setAutoCheckoutTime] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [records, setRecords] = useState<AttendanceRow[]>([]);
  const [profiles, setProfiles] = useState<Record<string, string>>({});

  async function load() {
    setLoading(true);
    const today = format(new Date(), "yyyy-MM-dd");
    const [fenceRes, recRes] = await Promise.all([
      supabase.from("school_geofence").select("*").order("updated_at", { ascending: false }).limit(1).maybeSingle(),
      supabase.from("staff_attendance").select("*").eq("attendance_date", today).order("check_in_at", { ascending: false }),
    ]);
    if (fenceRes.data) {
      const f = fenceRes.data as any as Geofence;
      setFence(f);
      setName(f.name);
      setLat(String(f.latitude));
      setLng(String(f.longitude));
      setRadius(String(f.radius_meters));
      setActive(f.is_active);
      setAllowMulti(!!f.allow_multiple_checkins);
      setAutoCheckoutEnabled(!!f.auto_checkout_enabled);
      setAutoCheckoutTime(f.auto_checkout_time ? String(f.auto_checkout_time).slice(0, 5) : "");
    }
    const recs = (recRes.data as any[]) ?? [];
    setRecords(recs);
    if (recs.length) {
      const ids = [...new Set(recs.map(r => r.user_id))];
      const { data: profs } = await supabase.from("profiles").select("user_id, full_name, email").in("user_id", ids);
      const map: Record<string, string> = {};
      (profs ?? []).forEach((p: any) => { map[p.user_id] = p.full_name || p.email || p.user_id; });
      setProfiles(map);
    }
    setLoading(false);
  }

  useEffect(() => { load(); }, []);

  async function useMyLocation() {
    if (!navigator.geolocation) {
      toast({ title: "Unsupported", description: "Geolocation is not available.", variant: "destructive" });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(String(pos.coords.latitude));
        setLng(String(pos.coords.longitude));
        toast({ title: "Location captured", description: `Accuracy ~${Math.round(pos.coords.accuracy)} m` });
      },
      (err) => toast({ title: "Location error", description: err.message, variant: "destructive" }),
      { enableHighAccuracy: true, timeout: 15000 }
    );
  }

  async function save() {
    const latN = parseFloat(lat);
    const lngN = parseFloat(lng);
    const radN = parseInt(radius, 10);
    if (Number.isNaN(latN) || Number.isNaN(lngN) || Number.isNaN(radN) || radN <= 0) {
      toast({ title: "Invalid input", description: "Provide valid latitude, longitude, and radius.", variant: "destructive" });
      return;
    }
    if (autoCheckoutEnabled && !autoCheckoutTime) {
      toast({ title: "Auto check-out time required", description: "Set an end-of-day time, or turn automatic check-out off.", variant: "destructive" });
      return;
    }
    setSaving(true);
    const payload = {
      name,
      latitude: latN,
      longitude: lngN,
      radius_meters: radN,
      is_active: active,
      allow_multiple_checkins: allowMulti,
      auto_checkout_enabled: autoCheckoutEnabled,
      auto_checkout_time: autoCheckoutEnabled && autoCheckoutTime ? autoCheckoutTime : null,
      updated_by: user?.id,
    };
    const { error } = fence
      ? await supabase.from("school_geofence").update(payload).eq("id", fence.id)
      : await supabase.from("school_geofence").insert(payload);
    setSaving(false);
    if (error) {
      toast({ title: "Save failed", description: error.message, variant: "destructive" });
    } else {
      toast({ title: "Geofence saved" });
      load();
    }
  }

  return (
    <div className="container mx-auto p-4 md:p-6 space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl md:text-3xl font-bold tracking-tight">School Geofence & Staff Attendance</h1>
        <p className="text-sm text-muted-foreground">Configure where staff must be standing to check in.</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><MapPin className="h-5 w-5 text-primary" /> Geofence</CardTitle>
          <CardDescription>Only admins / principals can change these values.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : (
            <>
              <div className="grid gap-4 md:grid-cols-2">
                <div>
                  <Label>Campus Name</Label>
                  <Input value={name} onChange={e => setName(e.target.value)} />
                </div>
                <div>
                  <Label>Radius (meters)</Label>
                  <Input type="number" min="10" value={radius} onChange={e => setRadius(e.target.value)} />
                </div>
                <div>
                  <Label>Latitude</Label>
                  <Input value={lat} onChange={e => setLat(e.target.value)} placeholder="-26.2041" />
                </div>
                <div>
                  <Label>Longitude</Label>
                  <Input value={lng} onChange={e => setLng(e.target.value)} placeholder="28.0473" />
                </div>
              </div>
              <div className="flex items-center gap-3">
                <Switch checked={active} onCheckedChange={setActive} id="active" />
                <Label htmlFor="active">Active</Label>
              </div>
              <div className="flex items-start gap-3 rounded-md border p-3">
                <Switch checked={allowMulti} onCheckedChange={setAllowMulti} id="multi" />
                <div className="space-y-0.5">
                  <Label htmlFor="multi">Allow multiple check-ins per day</Label>
                  <p className="text-xs text-muted-foreground">When enabled, staff can check in and out more than once in the same day (e.g. leaving and returning to campus).</p>
                </div>
              </div>
              <div className="flex items-start gap-3 rounded-md border p-3">
                <Switch checked={autoCheckoutEnabled} onCheckedChange={setAutoCheckoutEnabled} id="autocheckout" />
                <div className="space-y-2 flex-1">
                  <div className="space-y-0.5">
                    <Label htmlFor="autocheckout">Automatic check-out (no overtime)</Label>
                    <p className="text-xs text-muted-foreground">
                      When enabled, staff who forget to check out are automatically checked out at the configured time (SAST). The check-out is capped at that time, recorded with no location or signature, and marked as automatic.
                    </p>
                  </div>
                  {autoCheckoutEnabled && (
                    <div className="max-w-[14rem] space-y-1.5">
                      <Label htmlFor="autocheckout-time">End-of-day check-out time</Label>
                      <Input
                        id="autocheckout-time"
                        type="time"
                        value={autoCheckoutTime}
                        onChange={(e) => setAutoCheckoutTime(e.target.value)}
                      />
                    </div>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" onClick={useMyLocation} className="gap-2"><Crosshair className="h-4 w-4" /> Use my current location</Button>
                <Button onClick={save} disabled={saving} className="gap-2">
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save
                </Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Today's Staff Check-Ins</CardTitle>
          <CardDescription>{format(new Date(), "EEE, dd MMM yyyy")}</CardDescription>
        </CardHeader>
        <CardContent>
          {records.length === 0 ? (
            <p className="text-sm text-muted-foreground">No staff have checked in yet today.</p>
          ) : (
            <div className="space-y-2">
              {records.map(r => (
                <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm">
                  <div>
                    <div className="font-medium">{profiles[r.user_id] ?? r.user_id}</div>
                    <div className="text-xs text-muted-foreground flex flex-wrap items-center gap-x-1 gap-y-1">
                      <span>
                        In: {format(new Date(r.check_in_at), "HH:mm")}
                        {r.check_out_at && <> · Out: {format(new Date(r.check_out_at), "HH:mm")}</>}
                      </span>
                      {r.auto_checked_out && <Badge variant="secondary" className="text-[10px] px-1.5 py-0">Auto</Badge>}
                    </div>
                  </div>
                  {r.check_in_distance_m !== null && (
                    <Badge variant="outline">{Math.round(r.check_in_distance_m)} m</Badge>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
