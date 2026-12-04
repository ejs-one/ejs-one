import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { Megaphone, Mic, Square, Send, Users, User, Loader2, Radio, Volume2, VolumeX, Wifi, WifiOff } from "lucide-react";
import { Room, RoomEvent, createLocalAudioTrack, type LocalAudioTrack } from "livekit-client";

interface Profile {
  user_id: string;
  full_name: string | null;
  email: string | null;
}

interface MessageLog {
  id: string;
  recipient_id: string | null;
  kind: string;
  body: string | null;
  audio_path: string | null;
  created_at: string;
  read_at: string | null;
  recipientName?: string;
  audioUrl?: string;
}

type LiveConnectionStatus = "offline" | "connecting" | "connected" | "reconnecting" | "error";
type MicPermissionStatus = "unknown" | "granted" | "denied";

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => reject(new Error(message)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => {
    if (timeoutId) clearTimeout(timeoutId);
  });
}

function pickMime(): string {
  const candidates = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4;codecs=mp4a.40.2", "audio/mp4"];
  for (const c of candidates) {
    if (typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(c)) return c;
  }
  return "";
}

export default function AdminIntercom() {
  const { user } = useAuth();
  const { toast } = useToast();

  const [recipients, setRecipients] = useState<Profile[]>([]);
  const [recipientId, setRecipientId] = useState<string>("all");
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);

  const [recording, setRecording] = useState(false);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const mediaRecorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);

  const [history, setHistory] = useState<MessageLog[]>([]);

  // LIVE (LiveKit walkie-talkie)
  const [live, setLive] = useState(false);
  const [transmitting, setTransmitting] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [liveStatus, setLiveStatus] = useState<LiveConnectionStatus>("offline");
  const [micPermission, setMicPermission] = useState<MicPermissionStatus>("unknown");
  const [liveError, setLiveError] = useState<string | null>(null);
  const roomRef = useRef<Room | null>(null);
  const trackRef = useRef<LocalAudioTrack | null>(null);
  const talkWantedRef = useRef(false);
  const talkStartingRef = useRef(false);
  const notifyChannelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  useEffect(() => {
    loadRecipients();
    loadHistory();
  }, [user]);

  async function loadRecipients() {
    const { data: prefectRoles } = await supabase
      .from("user_roles").select("user_id").eq("role", "prefect");
    const prefectIds = new Set((prefectRoles ?? []).map((r: any) => r.user_id));
    const { data } = await supabase
      .from("profiles").select("user_id, full_name, email")
      .neq("user_id", user?.id ?? "").order("full_name");
    setRecipients(((data ?? []) as Profile[]).filter((p) => !prefectIds.has(p.user_id)));
  }

  async function loadHistory() {
    if (!user) return;
    const { data } = await supabase
      .from("intercom_messages").select("*")
      .eq("sender_id", user.id).order("created_at", { ascending: false }).limit(30);
    const profileMap = new Map(recipients.map((r) => [r.user_id, r]));
    const items = await Promise.all((data ?? []).map(async (m: any) => {
      let audioUrl: string | undefined;
      if (m.kind === "voice" && m.audio_path) {
        const { data: signed } = await supabase.storage
          .from("intercom-audio").createSignedUrl(m.audio_path, 3600);
        audioUrl = signed?.signedUrl;
      }
      return {
        ...m,
        audioUrl,
        recipientName: m.recipient_id
          ? profileMap.get(m.recipient_id)?.full_name || profileMap.get(m.recipient_id)?.email || "User"
          : "All-Call",
      };
    }));
    setHistory(items);
  }

  // Realtime: refresh history when own messages change
  useEffect(() => {
    if (!user) return;
    const ch = supabase
      .channel("intercom-admin-history")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "intercom_messages", filter: `sender_id=eq.${user.id}` },
        () => loadHistory(),
      )
      .subscribe();
    return () => { supabase.removeChannel(ch); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, recipients]);

  async function sendText() {
    if (!body.trim() || !user) return;
    setSending(true);
    const { error } = await supabase.from("intercom_messages").insert({
      sender_id: user.id,
      recipient_id: recipientId === "all" ? null : recipientId,
      kind: "text", body: body.trim(),
    });
    setSending(false);
    if (error) return toast({ title: "Failed to send", description: error.message, variant: "destructive" });
    toast({ title: "Intercom sent" });
    setBody("");
    loadHistory();
  }

  async function startRecording() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = pickMime();
      const mr = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      chunks.current = [];
      mr.ondataavailable = (e) => { if (e.data.size > 0) chunks.current.push(e.data); };
      mr.onstop = () => {
        const blob = new Blob(chunks.current, { type: mime || chunks.current[0]?.type || "audio/webm" });
        setAudioBlob(blob);
        setAudioUrl(URL.createObjectURL(blob));
        stream.getTracks().forEach((t) => t.stop());
      };
      mr.start();
      mediaRecorder.current = mr;
      setRecording(true);
      setAudioBlob(null);
      setAudioUrl(null);
    } catch (e: any) {
      toast({ title: "Mic error", description: e.message, variant: "destructive" });
    }
  }

  function stopRecording() {
    mediaRecorder.current?.stop();
    setRecording(false);
  }

  async function sendVoice() {
    if (!audioBlob || !user) return;
    setSending(true);
    const contentType = audioBlob.type || "audio/webm";
    const ext = contentType.includes("mp4") ? "m4a" : contentType.includes("ogg") ? "ogg" : "webm";
    const path = `${user.id}/${Date.now()}.${ext}`;
    const { error: upErr } = await supabase.storage
      .from("intercom-audio").upload(path, audioBlob, { contentType });
    if (upErr) {
      setSending(false);
      return toast({ title: "Upload failed", description: upErr.message, variant: "destructive" });
    }
    const { error } = await supabase.from("intercom_messages").insert({
      sender_id: user.id,
      recipient_id: recipientId === "all" ? null : recipientId,
      kind: "voice", body: body.trim() || null, audio_path: path,
    });
    setSending(false);
    if (error) return toast({ title: "Failed to send", description: error.message, variant: "destructive" });
    toast({ title: "Voice intercom sent" });
    setAudioBlob(null); setAudioUrl(null); setBody("");
    loadHistory();
  }

  // ----- LIVE via LiveKit -----
  function getRoomName() {
    return recipientId === "all" ? "intercom-all" : `intercom-dm-${recipientId}`;
  }

  async function startLive() {
    if (!user || live || connecting) return;
    setConnecting(true);
    setLiveStatus("connecting");
    setLiveError(null);
    try {
      const room = getRoomName();
      const { data: sess } = await supabase.auth.getSession();
      if (!sess.session?.access_token) throw new Error("Session expired");

      const { data, error } = await supabase.functions.invoke("livekit-token", {
        body: { room, canPublish: true },
      });
      if (error) throw error;
      const { token, url } = data as { token: string; url: string };

      const lkRoom = new Room({ adaptiveStream: true, dynacast: true });
      roomRef.current = lkRoom;
      lkRoom.on(RoomEvent.Connected, () => setLiveStatus("connected"));
      lkRoom.on(RoomEvent.Reconnecting, () => setLiveStatus("reconnecting"));
      lkRoom.on(RoomEvent.Reconnected, () => setLiveStatus("connected"));
      lkRoom.on(RoomEvent.Disconnected, () => {
        setLiveStatus("offline");
        setLive(false);
        setTransmitting(false);
      });
      await withTimeout(
        lkRoom.connect(url, token, { autoSubscribe: true, maxRetries: 0, websocketTimeout: 10000, peerConnectionTimeout: 10000 }),
        15000,
        "LiveKit connection timed out. Check the school network allows secure WebRTC/WebSocket traffic.",
      );
      setLiveStatus("connected");

      // Notify recipients via Realtime broadcast (so listeners join the room)
      const target = recipientId === "all" ? "all" : recipientId;
      const ch = supabase.channel(`intercom-live-${target}`);
      notifyChannelRef.current = ch;
      await withTimeout(new Promise<void>((resolve) => {
        ch.subscribe((status) => { if (status === "SUBSCRIBED") resolve(); });
      }), 8000, "Live notification channel timed out");
      await ch.send({
        type: "broadcast", event: "live-start",
        payload: { senderId: user.id, room },
      });
      // Log to history
      await supabase.from("intercom_messages").insert({
        sender_id: user.id,
        recipient_id: recipientId === "all" ? null : recipientId,
        kind: "live", body: "🔴 Live intercom started",
      });

      setLive(true);
      setConnecting(false);
      toast({ title: "Live intercom on air", description: "Hold the mic button to talk" });
      loadHistory();
    } catch (e: any) {
      try { await roomRef.current?.disconnect(); } catch {}
      roomRef.current = null;
      if (notifyChannelRef.current) {
        supabase.removeChannel(notifyChannelRef.current);
        notifyChannelRef.current = null;
      }
      setConnecting(false);
      setLive(false);
      setLiveStatus("error");
      setLiveError(e.message || "Could not connect to LiveKit");
      toast({ title: "Live error", description: e.message, variant: "destructive" });
    }
  }

  async function startTalk() {
    talkWantedRef.current = true;
    if (!roomRef.current || transmitting || talkStartingRef.current) return;
    talkStartingRef.current = true;
    try {
      const track = await createLocalAudioTrack({ echoCancellation: true, noiseSuppression: true });
      setMicPermission("granted");
      if (!talkWantedRef.current || !roomRef.current) {
        track.stop();
        return;
      }
      await roomRef.current.localParticipant.publishTrack(track);
      if (!talkWantedRef.current) {
        await roomRef.current.localParticipant.unpublishTrack(track, true);
        return;
      }
      trackRef.current = track;
      setTransmitting(true);
    } catch (e: any) {
      if (e?.name === "NotAllowedError" || e?.name === "PermissionDeniedError") setMicPermission("denied");
      toast({ title: "Mic blocked", description: e.message, variant: "destructive" });
    } finally {
      talkStartingRef.current = false;
    }
  }

  async function stopTalk() {
    talkWantedRef.current = false;
    if (!trackRef.current || !roomRef.current) {
      setTransmitting(false);
      return;
    }
    await roomRef.current.localParticipant.unpublishTrack(trackRef.current, true);
    trackRef.current = null;
    setTransmitting(false);
  }

  async function stopLive() {
    try { await stopTalk(); } catch {}
    if (notifyChannelRef.current) {
      try {
        await notifyChannelRef.current.send({
          type: "broadcast", event: "live-stop", payload: { senderId: user?.id },
        });
      } catch {}
      supabase.removeChannel(notifyChannelRef.current);
      notifyChannelRef.current = null;
    }
    try { await roomRef.current?.disconnect(); } catch {}
    roomRef.current = null;
    setLive(false);
    setTransmitting(false);
    setLiveStatus("offline");
    setLiveError(null);
    toast({ title: "Live intercom ended" });
  }

  useEffect(() => {
    return () => {
      try { trackRef.current?.stop(); } catch {}
      try { roomRef.current?.disconnect(); } catch {}
      if (notifyChannelRef.current) supabase.removeChannel(notifyChannelRef.current);
    };
  }, []);

  const liveStatusLabel =
    liveStatus === "connected" ? "Connected" :
    liveStatus === "connecting" ? "Connecting" :
    liveStatus === "reconnecting" ? "Reconnecting" :
    liveStatus === "error" ? "Connection failed" : "Offline";
  const micStatusLabel = transmitting
    ? "Transmitting"
    : micPermission === "denied"
      ? "Mic blocked"
      : live
        ? "Mic muted"
        : "Mic permission pending";
  const canTalk = live && liveStatus === "connected";

  return (
    <div className="space-y-4 sm:space-y-6 pb-[env(safe-area-inset-bottom)]">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold flex items-center gap-2">
          <Megaphone className="h-5 w-5 sm:h-6 sm:w-6 text-primary" />
          Intercom
        </h1>
        <p className="text-xs sm:text-sm text-muted-foreground">
          Broadcast announcements to everyone or speak directly to a teacher or admin.
        </p>
      </div>

      <Card>
        <CardHeader className="pb-3 sm:pb-6">
          <CardTitle className="text-base sm:text-lg">Send Intercom</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label>Recipient</Label>
            <Select value={recipientId} onValueChange={setRecipientId} disabled={live}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent className="max-h-[50vh]">
                <SelectItem value="all">
                  <span className="flex items-center gap-2"><Users className="h-4 w-4" /> All-Call (Everyone)</span>
                </SelectItem>
                {recipients.map((r) => (
                  <SelectItem key={r.user_id} value={r.user_id}>
                    <span className="flex items-center gap-2"><User className="h-4 w-4" />{r.full_name || r.email}</span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <Tabs defaultValue="text">
            <TabsList className="grid grid-cols-3 w-full">
              <TabsTrigger value="text">Text</TabsTrigger>
              <TabsTrigger value="voice">Voice</TabsTrigger>
              <TabsTrigger value="live">Live</TabsTrigger>
            </TabsList>

            <TabsContent value="text" className="space-y-3 mt-3">
              <Textarea placeholder="Type your announcement..." value={body} onChange={(e) => setBody(e.target.value)} rows={4} />
              <Button onClick={sendText} disabled={sending || !body.trim()} className="w-full sm:w-auto">
                {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Send
              </Button>
            </TabsContent>

            <TabsContent value="voice" className="space-y-3 mt-3">
              <Textarea placeholder="Optional caption..." value={body} onChange={(e) => setBody(e.target.value)} rows={2} />
              <div className="flex flex-wrap items-center gap-2">
                {!recording ? (
                  <Button onClick={startRecording} variant="secondary"><Mic className="h-4 w-4" /> Start recording</Button>
                ) : (
                  <Button onClick={stopRecording} variant="destructive"><Square className="h-4 w-4" /> Stop</Button>
                )}
                {audioUrl && <audio src={audioUrl} controls className="flex-1 min-w-[200px]" />}
              </div>
              <Button onClick={sendVoice} disabled={sending || !audioBlob} className="w-full sm:w-auto">
                {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Send voice
              </Button>
            </TabsContent>

            <TabsContent value="live" className="space-y-4 mt-3">
              <div className="rounded-md border border-border bg-muted/30 p-3 text-xs text-muted-foreground">
                Tap <span className="font-medium text-foreground">Go Live</span>, then <span className="font-medium text-foreground">hold the mic</span> to talk. Recipients hear you instantly.
              </div>

              <div className="grid gap-2 sm:grid-cols-3">
                <div className="flex items-center gap-2 rounded-md border border-border bg-card/50 p-3 text-xs">
                  {liveStatus === "connected" ? <Wifi className="h-4 w-4 text-primary" /> : <WifiOff className="h-4 w-4 text-muted-foreground" />}
                  <div className="min-w-0">
                    <p className="font-medium text-foreground">{liveStatusLabel}</p>
                    <p className="text-muted-foreground">LiveKit</p>
                  </div>
                </div>
                <div className="flex items-center gap-2 rounded-md border border-border bg-card/50 p-3 text-xs">
                  {transmitting ? <Volume2 className="h-4 w-4 text-primary" /> : <VolumeX className="h-4 w-4 text-muted-foreground" />}
                  <div className="min-w-0">
                    <p className="font-medium text-foreground">{micStatusLabel}</p>
                    <p className="text-muted-foreground">Sender audio</p>
                  </div>
                </div>
                <div className="flex items-center gap-2 rounded-md border border-border bg-card/50 p-3 text-xs">
                  <Users className="h-4 w-4 text-primary" />
                  <div className="min-w-0">
                    <p className="font-medium text-foreground">{live ? "Listening" : "Waiting"}</p>
                    <p className="text-muted-foreground truncate">{recipientId === "all" ? "All recipients" : "Selected recipient"}</p>
                  </div>
                </div>
              </div>

              {liveError && (
                <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
                  {liveError}
                </div>
              )}

              {!live ? (
                <Button onClick={startLive} disabled={connecting} className="w-full">
                  {connecting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Radio className="h-4 w-4" />} Go Live
                </Button>
              ) : (
                <div className="flex flex-col items-center gap-3">
                  <div className="flex items-center gap-2 text-xs font-medium text-destructive">
                    <span className="h-2 w-2 rounded-full bg-destructive animate-pulse" /> On Air
                  </div>
                  <button
                    type="button"
                    aria-label="Hold to talk"
                    aria-pressed={transmitting}
                    disabled={!canTalk}
                    onPointerDown={(e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); startTalk(); }}
                    onPointerUp={(e) => { e.preventDefault(); stopTalk(); }}
                    onPointerCancel={stopTalk}
                    onPointerLeave={(e) => { if (e.buttons === 1) stopTalk(); }}
                    onContextMenu={(e) => e.preventDefault()}
                    className={`relative flex h-32 w-32 touch-none items-center justify-center rounded-full border-4 transition-all duration-150 select-none disabled:cursor-not-allowed disabled:opacity-50 ${
                      transmitting
                        ? "scale-110 border-primary bg-primary text-primary-foreground shadow-[0_0_40px_hsl(var(--primary)/0.6)]"
                        : "border-primary bg-primary/10 text-primary"
                    }`}
                  >
                    <Mic className="h-12 w-12" />
                  </button>
                  <p className="text-xs font-mono uppercase tracking-widest text-muted-foreground">
                    {transmitting ? "● Transmitting" : canTalk ? "Hold to talk" : "Waiting for connection"}
                  </p>
                  <Button onClick={stopLive} variant="outline" className="w-full">
                    <Square className="h-4 w-4" /> End Live
                  </Button>
                </div>
              )}
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3 sm:pb-6">
          <CardTitle className="text-base sm:text-lg">Recent</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {history.length === 0 && <p className="text-sm text-muted-foreground">No intercom messages yet.</p>}
          {history.map((m) => (
            <div key={m.id} className="rounded-md border border-border bg-card/40 p-3">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                <Badge variant="outline" className="text-[10px]">{m.kind}</Badge>
                <span className="truncate max-w-full">To: {m.recipientName}</span>
                <span className="opacity-70">· {new Date(m.created_at).toLocaleString()}</span>
              </div>
              {m.body && <p className="mt-1 text-sm break-words">{m.body}</p>}
              {m.kind === "voice" && m.audioUrl && (
                <audio src={m.audioUrl} controls preload="metadata" className="mt-2 w-full" />
              )}
              {m.kind === "voice" && !m.audioUrl && (
                <p className="mt-1 text-xs text-muted-foreground italic">[voice message]</p>
              )}
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
