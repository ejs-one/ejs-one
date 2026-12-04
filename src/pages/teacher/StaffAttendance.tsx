import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { toast } from "@/hooks/use-toast";
import { MapPin, LogIn, LogOut, Loader2, CheckCircle2, AlertTriangle, Smartphone, PenLine } from "lucide-react";
import { format } from "date-fns";
import { getOrCreateDeviceId, getDeviceLabel } from "@/lib/deviceId";
import { SignaturePad, type SignaturePadHandle } from "@/components/SignaturePad";

interface Geofence {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  radius_meters: number;
  allow_multiple_checkins: boolean;
}

interface AttendanceRow {
  id: string;
  check_in_at: string;
  check_out_at: string | null;
  check_in_distance_m: number | null;
  check_out_distance_m: number | null;
  attendance_date: string;
  check_in_reason?: string | null;
  check_in_signature?: string | null;
  check_out_signature?: string | null;
  admin_comment?: string | null;
  auto_checked_out?: boolean | null;
}

function getPosition(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error("Geolocation is not supported by this browser."));
      return;
    }
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: true,
      timeout: 15000,
      maximumAge: 0,
    });
  });
}

export default function StaffAttendance() {
  const { user } = useAuth();
  const [fence, setFence] = useState<Geofence | null>(null);
  const [today, setToday] = useState<AttendanceRow | null>(null);
  const [history, setHistory] = useState<AttendanceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [deviceApproved, setDeviceApproved] = useState<boolean | null>(null);
  const [signOpen, setSignOpen] = useState<null | "in" | "out" | "return">(null);
  const [reason, setReason] = useState("");
  const sigRef = useRef<SignaturePadHandle>(null);
  const deviceId = getOrCreateDeviceId();
  const [searchParams, setSearchParams] = useSearchParams();
  const checkInBtnRef = useRef<HTMLButtonElement>(null);
  const autoTriggeredRef = useRef(false);



  async function load() {
    setLoading(true);
    const todayStr = format(new Date(), "yyyy-MM-dd");
    const [fenceRes, todayRes, histRes, devRes] = await Promise.all([
      supabase.from("school_geofence").select("*").eq("is_active", true).order("updated_at", { ascending: false }).limit(1).maybeSingle(),
      supabase.from("staff_attendance").select("*").eq("user_id", user!.id).eq("attendance_date", todayStr).order("check_in_at", { ascending: false }).limit(1).maybeSingle(),
      supabase.from("staff_attendance").select("*").eq("user_id", user!.id).order("check_in_at", { ascending: false }).limit(20),
      supabase.from("staff_devices").select("approved").eq("user_id", user!.id).eq("device_id", deviceId).maybeSingle(),
    ]);
    if (fenceRes.data) setFence(fenceRes.data as any);
    setToday((todayRes.data as any) ?? null);
    setHistory((histRes.data as any) ?? []);
    setDeviceApproved(devRes.data ? (devRes.data as any).approved : null);
    setLoading(false);
  }

  useEffect(() => {
    if (user) load();
  }, [user]);

  // One-tap quick action from header: scroll to + focus the check-in button,
  // and auto-trigger when the user has not yet checked in today.
  useEffect(() => {
    if (loading || autoTriggeredRef.current) return;
    if (searchParams.get("action") !== "checkin") return;
    autoTriggeredRef.current = true;

    requestAnimationFrame(() => {
      checkInBtnRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      checkInBtnRef.current?.focus({ preventScroll: true });
    });

    // If not checked in yet, prompt signature dialog.
    if (!today && fence && deviceApproved !== false) {
      setSignOpen("in");
    } else if (today && !today.check_out_at) {
      // Already checked in — leave to the user to tap Check Out.
    } else if (today?.check_out_at && fence?.allow_multiple_checkins) {
      setReason("");
      setSignOpen("return");
    }

    const next = new URLSearchParams(searchParams);
    next.delete("action");
    setSearchParams(next, { replace: true });
  }, [loading, searchParams, today, fence, deviceApproved]);

  async function ensureDeviceRegistered(): Promise<{ approved: boolean }> {
    const { data: existing } = await supabase
      .from("staff_devices")
      .select("approved")
      .eq("user_id", user!.id)
      .eq("device_id", deviceId)
      .maybeSingle();
    if (existing) return { approved: (existing as any).approved };

    const { data: inserted, error } = await supabase
      .from("staff_devices")
      .insert({
        user_id: user!.id,
        device_id: deviceId,
        label: getDeviceLabel(),
        user_agent: navigator.userAgent.slice(0, 500),
      })
      .select("approved")
      .single();
    if (error) throw error;
    return { approved: (inserted as any).approved };
  }

  async function checkIn(opts: { signature: string; reasonText?: string }) {
    if (!user) return;
    const isReturn = !!today?.check_out_at;
    if (!opts.signature) {
      toast({ title: "Signature required", description: "Please sign before checking in.", variant: "destructive" });
      return;
    }
    if (isReturn) {
      const trimmed = (opts.reasonText ?? "").trim();
      if (trimmed.length < 3) {
        toast({ title: "Reason required", description: "Please enter at least 3 characters explaining why you're checking in again.", variant: "destructive" });
        return;
      }
      if (trimmed.length > 500) {
        toast({ title: "Reason too long", description: "Keep it under 500 characters.", variant: "destructive" });
        return;
      }
    }
    setBusy(true);
    try {
      const { approved } = await ensureDeviceRegistered();
      setDeviceApproved(approved);
      if (!approved) {
        toast({
          title: "Device pending approval",
          description: "This device has been registered. An admin must approve it before you can check in.",
          variant: "destructive",
        });
        return;
      }
      const pos = await getPosition();
      let ip: string | null = null;
      try {
        const r = await fetch("https://api.ipify.org?format=json");
        if (r.ok) ip = (await r.json()).ip ?? null;
      } catch { /* ignore */ }
      const { error } = await supabase.from("staff_attendance").insert({
        user_id: user.id,
        device_id: deviceId,
        check_in_ip: ip,
        check_in_latitude: pos.coords.latitude,
        check_in_longitude: pos.coords.longitude,
        check_in_reason: isReturn ? opts.reasonText!.trim() : null,
        check_in_signature: opts.signature,
      });
      if (error) throw error;
      toast({ title: "Checked in", description: "Welcome — you are within the school geofence." });
      setSignOpen(null);
      setReason("");
      load();
    } catch (e: any) {
      toast({ title: "Check-in failed", description: e.message ?? String(e), variant: "destructive" });
    } finally {
      setBusy(false);
    }
  }

  async function checkOut(signature: string) {
    if (!user || !today) return;
    if (!signature) {
      toast({ title: "Signature required", description: "Please sign before checking out.", variant: "destructive" });
      return;
    }
    setBusy(true);
    try {
      const pos = await getPosition();
      const { error } = await supabase
        .from("staff_attendance")
        .update({
          check_out_at: new Date().toISOString(),
          check_out_latitude: pos.coords.latitude,
          check_out_longitude: pos.coords.longitude,
          check_out_signature: signature,
        })
        .eq("id", today.id);
      if (error) throw error;
      toast({ title: "Checked out", description: "Have a great day." });
      setSignOpen(null);
      load();
    } catch (e: any) {
      toast({ title: "Check-out failed", description: e.message ?? String(e), variant: "destructive" });
    } finally {
      setBusy(false);
    }
  }

  function openSignDialog(mode: "in" | "out" | "return") {
    setReason("");
    setSignOpen(mode);
    setTimeout(() => sigRef.current?.clear(), 50);
  }

  function submitSignDialog() {
    const sig = sigRef.current?.toDataURL();
    if (!sig) {
      toast({ title: "Signature required", description: "Please sign in the box.", variant: "destructive" });
      return;
    }
    if (signOpen === "out") {
      checkOut(sig);
    } else {
      checkIn({ signature: sig, reasonText: signOpen === "return" ? reason : undefined });
    }
  }

  return (
    <div className="container mx-auto p-4 md:p-6 space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl md:text-3xl font-bold tracking-tight">Staff Attendance</h1>
        <p className="text-sm text-muted-foreground">Check in and out from within the school geofence.</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><MapPin className="h-5 w-5 text-primary" /> School Geofence</CardTitle>
          <CardDescription>
            {fence
              ? <>Active radius: <span className="font-semibold text-foreground">{fence.radius_meters} m</span> around <span className="font-semibold text-foreground">{fence.name}</span>.</>
              : <span className="flex items-center gap-1 text-destructive"><AlertTriangle className="h-4 w-4" /> No geofence configured. Contact an admin.</span>}
          </CardDescription>
        </CardHeader>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Smartphone className="h-5 w-5 text-primary" /> This Device</CardTitle>
          <CardDescription className="break-all">
            ID: <span className="font-mono text-xs">{deviceId.slice(0, 8)}…</span>
            {" · "}
            {deviceApproved === true && <span className="text-emerald-500 font-medium">Approved</span>}
            {deviceApproved === false && <span className="text-destructive font-medium">Pending admin approval — check-in blocked</span>}
            {deviceApproved === null && <span className="text-muted-foreground">Not yet registered. First check-in will register and auto-approve if it's your only device.</span>}
          </CardDescription>
        </CardHeader>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Today — {format(new Date(), "EEE, dd MMM yyyy")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {loading ? (
            <div className="flex items-center gap-2 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</div>
          ) : today ? (
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-sm">
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                Checked in at <strong>{format(new Date(today.check_in_at), "HH:mm")}</strong>
                {today.check_in_distance_m !== null && <Badge variant="secondary">{Math.round(today.check_in_distance_m)} m from school</Badge>}
              </div>
              {today.check_out_at ? (
                <>
                  <div className="flex items-center gap-2 text-sm">
                    <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                    Checked out at <strong>{format(new Date(today.check_out_at), "HH:mm")}</strong>
                    {today.auto_checked_out && <Badge variant="secondary">Automatic</Badge>}
                  </div>
                  {today.auto_checked_out && (
                    <p className="text-xs text-muted-foreground">
                      You were automatically checked out at the school's end-of-day time (no overtime). No signature or location was recorded.
                    </p>
                  )}
                  {fence?.allow_multiple_checkins && (
                    <Button ref={checkInBtnRef} onClick={() => openSignDialog("return")} disabled={busy} className="gap-2">
                      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogIn className="h-4 w-4" />}
                      Check In Again
                    </Button>
                  )}
                </>
              ) : (
                <Button ref={checkInBtnRef} onClick={() => openSignDialog("out")} disabled={busy} className="gap-2">
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogOut className="h-4 w-4" />}
                  Check Out
                </Button>
              )}
            </div>
          ) : (
            <Button ref={checkInBtnRef} onClick={() => openSignDialog("in")} disabled={busy || !fence} className="gap-2">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogIn className="h-4 w-4" />}
              Check In
            </Button>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Recent History</CardTitle>
        </CardHeader>
        <CardContent>
          {history.length === 0 ? (
            <p className="text-sm text-muted-foreground">No records yet.</p>
          ) : (
            <div className="space-y-2">
              {history.map(h => (
                <div key={h.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm">
                  <div className="min-w-0 flex-1">
                    <div className="font-medium">{format(new Date(h.attendance_date), "EEE, dd MMM yyyy")}</div>
                    <div className="text-xs text-muted-foreground flex flex-wrap items-center gap-x-1 gap-y-1">
                      <span>
                        In: {format(new Date(h.check_in_at), "HH:mm")}
                        {h.check_out_at && <> · Out: {format(new Date(h.check_out_at), "HH:mm")}</>}
                      </span>
                      {h.auto_checked_out && <Badge variant="secondary" className="text-[10px] px-1.5 py-0">Auto</Badge>}
                    </div>
                    {h.check_in_reason && (
                      <div className="mt-1 text-xs text-muted-foreground italic break-words">
                        Reason: {h.check_in_reason}
                      </div>
                    )}
                    {h.admin_comment && (
                      <div className="mt-1 text-xs break-words rounded bg-muted px-2 py-1">
                        <span className="font-semibold">Admin note:</span> {h.admin_comment}
                      </div>
                    )}
                    <div className="mt-2 flex flex-wrap gap-3">
                      {h.check_in_signature && (
                        <div className="text-xs">
                          <div className="text-muted-foreground mb-0.5">Check-in signature</div>
                          <img src={h.check_in_signature} alt="Check-in signature" className="h-12 rounded border bg-white" />
                        </div>
                      )}
                      {h.check_out_signature && (
                        <div className="text-xs">
                          <div className="text-muted-foreground mb-0.5">Check-out signature</div>
                          <img src={h.check_out_signature} alt="Check-out signature" className="h-12 rounded border bg-white" />
                        </div>
                      )}
                    </div>
                  </div>
                  {h.check_in_distance_m !== null && (
                    <Badge variant="outline">{Math.round(h.check_in_distance_m)} m</Badge>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={signOpen !== null} onOpenChange={(o) => { if (!busy && !o) setSignOpen(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <PenLine className="h-5 w-5 text-primary" />
              {signOpen === "out" ? "Sign to check out" : signOpen === "return" ? "Sign to check in again" : "Sign to check in"}
            </DialogTitle>
            <DialogDescription>
              {signOpen === "return"
                ? "You already checked out today. Please briefly explain why you're returning to campus, then sign below."
                : "Please sign below. Your signature will be saved with this attendance record."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            {signOpen === "return" && (
              <div className="space-y-2">
                <Label htmlFor="reason">Reason</Label>
                <Textarea
                  id="reason"
                  value={reason}
                  onChange={(e) => setReason(e.target.value.slice(0, 500))}
                  placeholder="e.g. Returning for staff meeting / forgot keys / extra lesson"
                  rows={3}
                  maxLength={500}
                />
                <div className="text-xs text-muted-foreground text-right">{reason.length}/500</div>
              </div>
            )}
            <div className="space-y-1.5">
              <Label>Signature</Label>
              <SignaturePad ref={sigRef} disabled={busy} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSignOpen(null)} disabled={busy}>Cancel</Button>
            <Button
              onClick={submitSignDialog}
              disabled={busy || (signOpen === "return" && reason.trim().length < 3)}
              className="gap-2"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : signOpen === "out" ? <LogOut className="h-4 w-4" /> : <LogIn className="h-4 w-4" />}
              {signOpen === "out" ? "Confirm Check Out" : "Confirm Check In"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
