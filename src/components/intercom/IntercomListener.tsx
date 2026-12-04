import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Megaphone, Volume2, Radio, VolumeX, Wifi, WifiOff } from "lucide-react";
import { Room, RoomEvent, Track, type RemoteTrack, type RemoteParticipant } from "livekit-client";

type LiveConnectionStatus = "offline" | "connecting" | "connected" | "reconnecting" | "error";

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => reject(new Error(message)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => {
    if (timeoutId) clearTimeout(timeoutId);
  });
}

interface IncomingMsg {
  id: string;
  sender_id: string;
  recipient_id: string | null;
  kind: string;
  body: string | null;
  audio_path: string | null;
  created_at: string;
  senderName?: string;
  audioUrl?: string;
}

/**
 * System-wide listener: shows a popup whenever a new intercom message
 * targets the current user (or is an all-call). Plays voice messages.
 * Live broadcasts use LiveKit (real-time WebRTC).
 */
export default function IntercomListener() {
  const { user } = useAuth();
  const [msg, setMsg] = useState<IncomingMsg | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const beepRef = useRef<HTMLAudioElement | null>(null);

  const [liveOn, setLiveOn] = useState(false);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [liveStatus, setLiveStatus] = useState<LiveConnectionStatus>("offline");
  const [listening, setListening] = useState(false);
  const [liveSenderName, setLiveSenderName] = useState<string>("Admin");
  const liveRoomRef = useRef<Room | null>(null);
  const attachedElsRef = useRef<HTMLAudioElement[]>([]);

  function detachAll() {
    attachedElsRef.current.forEach((el) => { try { el.remove(); } catch {} });
    attachedElsRef.current = [];
  }

  async function teardownLive() {
    setLiveOn(false);
    setAudioBlocked(false);
    setLiveStatus("offline");
    setListening(false);
    detachAll();
    try { await liveRoomRef.current?.disconnect(); } catch {}
    liveRoomRef.current = null;
  }

  async function joinLiveRoom(senderId: string, room: string) {
    try {
      setLiveStatus("connecting");
      setLiveOn(true);
      setListening(false);
      const { data: profile } = await supabase
        .from("profiles").select("full_name, email").eq("user_id", senderId).maybeSingle();
      setLiveSenderName(profile?.full_name || profile?.email || "Admin");

      const { data, error } = await supabase.functions.invoke("livekit-token", {
        body: { room, canPublish: false },
      });
      if (error) throw error;
      const { token, url } = data as { token: string; url: string };

      const lkRoom = new Room({ adaptiveStream: true });
      lkRoom.on(RoomEvent.Connected, () => setLiveStatus("connected"));
      lkRoom.on(RoomEvent.Reconnecting, () => setLiveStatus("reconnecting"));
      lkRoom.on(RoomEvent.Reconnected, () => setLiveStatus("connected"));
      lkRoom.on(RoomEvent.TrackSubscribed, (track: RemoteTrack, _pub, _p: RemoteParticipant) => {
        if (track.kind === Track.Kind.Audio) {
          const el = track.attach() as HTMLAudioElement;
          el.autoplay = true;
          (el as any).playsInline = true;
          el.style.display = "none";
          document.body.appendChild(el);
          attachedElsRef.current.push(el);
          el.play()
            .then(() => { setAudioBlocked(false); setListening(true); })
            .catch(() => { setAudioBlocked(true); setListening(false); });
        }
      });
      lkRoom.on(RoomEvent.TrackUnsubscribed, (track) => {
        track.detach().forEach((el) => el.remove());
        setListening(false);
      });
      lkRoom.on(RoomEvent.TrackMuted, () => setListening(false));
      lkRoom.on(RoomEvent.TrackUnmuted, () => {
        if (!audioBlocked) setListening(true);
      });
      lkRoom.on(RoomEvent.Disconnected, () => teardownLive());

      await withTimeout(
        lkRoom.connect(url, token, { autoSubscribe: true, maxRetries: 0, websocketTimeout: 10000, peerConnectionTimeout: 10000 }),
        15000,
        "LiveKit connection timed out",
      );
      liveRoomRef.current = lkRoom;
      setLiveOn(true);
      setLiveStatus("connected");
      try { beepRef.current?.play().catch(() => {}); } catch {}
    } catch (e) {
      setLiveStatus("error");
      setListening(false);
      console.error("Live join failed", e);
    }
  }

  function unlockSound() {
    attachedElsRef.current.forEach((el) => {
      el.play()
        .then(() => { setAudioBlocked(false); setListening(true); })
        .catch(() => setAudioBlocked(true));
    });
    setAudioBlocked(false);
  }

  useEffect(() => {
    if (!user) return;

    const channel = supabase
      .channel("intercom-listener")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "intercom_messages" },
        async (payload) => {
          const m = payload.new as IncomingMsg;
          if (m.sender_id === user.id) return;
          if (m.recipient_id && m.recipient_id !== user.id) return;
          if (m.kind === "live") return; // handled by broadcast channel below

          const { data: profile } = await supabase
            .from("profiles").select("full_name, email").eq("user_id", m.sender_id).maybeSingle();

          let audioUrl: string | undefined;
          if (m.kind === "voice" && m.audio_path) {
            const { data } = await supabase.storage
              .from("intercom-audio").createSignedUrl(m.audio_path, 600);
            audioUrl = data?.signedUrl;
          }

          setMsg({
            ...m,
            senderName: profile?.full_name || profile?.email || "Admin",
            audioUrl,
          });

          try { beepRef.current?.play().catch(() => {}); } catch {}
          if (audioUrl) {
            setTimeout(() => { audioRef.current?.play().catch(() => {}); }, 300);
          }
        }
      )
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [user]);

  // Listen for live-start broadcasts, then join the LiveKit room
  useEffect(() => {
    if (!user) return;
    const targets = ["all", user.id];
    const channels = targets.map((t) => {
      const ch = supabase.channel(`intercom-live-${t}`, {
        config: { broadcast: { self: false } },
      });
      ch.on("broadcast", { event: "live-start" }, (payload) => {
        const p = payload.payload as { senderId: string; room: string };
        if (p.senderId === user.id) return;
        if (liveRoomRef.current) return;
        joinLiveRoom(p.senderId, p.room);
      });
      ch.on("broadcast", { event: "live-stop" }, () => {
        teardownLive();
      });
      ch.subscribe();
      return ch;
    });
    return () => {
      channels.forEach((c) => supabase.removeChannel(c));
      teardownLive();
    };
  }, [user]);

  const handleClose = async () => {
    if (msg) {
      await supabase.from("intercom_messages")
        .update({ read_at: new Date().toISOString() }).eq("id", msg.id);
    }
    setMsg(null);
  };

  const liveStatusLabel =
    liveStatus === "connected" ? "Connected" :
    liveStatus === "connecting" ? "Connecting" :
    liveStatus === "reconnecting" ? "Reconnecting" :
    liveStatus === "error" ? "Connection failed" : "Offline";
  const audioStatusLabel = audioBlocked ? "Tap Listen" : listening ? "Listening" : "Muted";

  return (
    <>
      <audio
        ref={beepRef}
        preload="auto"
        src="data:audio/wav;base64,UklGRiQEAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAEAAB/f39/f39/f39/f39/f3+AgICAgICAgICAgICAgICAgIB/f39/f39/f39/f39/f39/gICAgICAgICAgICAgICAgICAf39/f39/f39/f39/f39/f4CAgICAgICAgICAgICAgICAgH9/f39/f39/f39/f39/f3+AgICAgICAgICAgICAgICAgIA="
      />

      {audioBlocked && liveOn && (
        <div className="fixed inset-x-3 bottom-4 z-[70] rounded-md border border-primary/40 bg-background/95 p-3 shadow-lg backdrop-blur sm:left-auto sm:right-4 sm:w-80">
          <div className="flex items-center gap-3">
            <Volume2 className="h-5 w-5 shrink-0 text-primary" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">Live intercom is on</p>
              <p className="text-xs text-muted-foreground">Tap to enable audio.</p>
            </div>
            <Button size="sm" onClick={unlockSound}>Listen</Button>
          </div>
        </div>
      )}

      {liveOn && (
        <div
          className="fixed top-3 left-1/2 -translate-x-1/2 z-[60] flex max-w-[calc(100vw-1.5rem)] items-center gap-2 rounded-full border border-destructive/40 bg-background/95 px-3 py-1.5 shadow-lg backdrop-blur"
          role="status" aria-live="polite"
        >
          <span className="relative flex h-2.5 w-2.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-destructive opacity-75" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-destructive" />
          </span>
          <Radio className="h-4 w-4 text-destructive" />
          <span className="truncate text-xs font-medium">Live · {liveSenderName}</span>
          <span className="hidden items-center gap-1 border-l border-border pl-2 text-[10px] text-muted-foreground sm:flex">
            {liveStatus === "connected" ? <Wifi className="h-3 w-3 text-primary" /> : <WifiOff className="h-3 w-3" />}
            {liveStatusLabel}
          </span>
          <span className="flex items-center gap-1 border-l border-border pl-2 text-[10px] text-muted-foreground">
            {listening ? <Volume2 className="h-3 w-3 text-primary" /> : <VolumeX className="h-3 w-3" />}
            {audioStatusLabel}
          </span>
        </div>
      )}

      <Dialog open={!!msg} onOpenChange={(o) => !o && handleClose()}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Megaphone className="h-5 w-5 text-primary" />
              {msg?.recipient_id === null ? "All-Call Intercom" : "Intercom"}
            </DialogTitle>
          </DialogHeader>

          {msg && (
            <div className="space-y-3">
              <p className="text-xs text-muted-foreground">
                From <span className="font-medium text-foreground">{msg.senderName}</span> ·{" "}
                {new Date(msg.created_at).toLocaleTimeString()}
              </p>
              {msg.body && <p className="text-base leading-relaxed whitespace-pre-wrap break-words">{msg.body}</p>}
              {msg.kind === "voice" && msg.audioUrl && (
                <div className="rounded-md border border-border bg-muted/40 p-3 flex items-center gap-2">
                  <Volume2 className="h-4 w-4 text-primary shrink-0" />
                  <audio ref={audioRef} src={msg.audioUrl} controls autoPlay className="w-full" />
                </div>
              )}
            </div>
          )}

          <DialogFooter>
            <Button onClick={handleClose}>Acknowledge</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
