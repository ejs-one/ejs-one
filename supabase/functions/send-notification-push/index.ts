import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-cron-secret",
};

// Expo's push endpoint. Same transport the daily absence batch uses, so a
// message and an absence arrive the same way on a parent's lock screen.
const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";
// Matches the channel the app creates before it registers its token.
const PUSH_CHANNEL = "sunnydale";

// The `notifications` row carries its own title and body, so unlike the
// absence digest there is no copy to compose here — the push says exactly what
// the in-app bell says, which is the whole point of fanning out from one row.
interface NotificationRow {
  id: string;
  user_id: string;
  type: string;
  title: string;
  body: string;
  link: string;
  created_at: string;
}

interface PushTicket {
  ok: boolean;
  error?: string;
}

/** Best-effort push of one message to one device; the error string drives pruning. */
async function sendExpoPush(
  token: string,
  title: string,
  body: string,
  data: Record<string, unknown>,
): Promise<PushTicket> {
  try {
    const res = await fetch(EXPO_PUSH_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        to: token,
        title,
        body,
        sound: "default",
        channelId: PUSH_CHANNEL,
        data,
      }),
    });
    if (!res.ok) return { ok: false, error: `http_${res.status}` };
    const json = await res.json();
    const ticket = Array.isArray(json?.data) ? json.data[0] : json?.data;
    if (ticket?.status === "ok") return { ok: true };
    return {
      ok: false,
      error: String(ticket?.details?.error ?? ticket?.message ?? "unknown"),
    };
  } catch (e) {
    return { ok: false, error: String(e) };
  }
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  // Auth: only the database trigger may call this. It carries the shared
  // secret out of Vault; a browser holding the anon key never does.
  const cronSecret = Deno.env.get("CRON_SECRET");
  const provided = req.headers.get("x-cron-secret");
  if (!cronSecret || provided !== cronSecret) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const { notification_id } = await req.json().catch(() => ({}) as { notification_id?: string });
  if (!notification_id) {
    return new Response(JSON.stringify({ error: "notification_id required" }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  // The trigger already filtered to the types that push, but re-read rather
  // than trusting the request body: the row is the source of the copy, the
  // recipient, and the link, all of which must come from the database.
  const { data: note } = await supabase
    .from("notifications")
    .select("id, user_id, type, title, body, link")
    .eq("id", notification_id)
    .maybeSingle<NotificationRow>();

  if (!note) {
    // Already deleted between the insert and this call. Not an error.
    return new Response(JSON.stringify({ skipped: "missing" }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const { data: tokenRows } = await supabase
    .from("push_tokens")
    .select("token")
    .eq("user_id", note.user_id);

  const tokens = (tokenRows ?? []).map((t) => t.token);
  if (tokens.length === 0) {
    // No device registered — the in-app bell still has it. Nothing to do.
    return new Response(JSON.stringify({ sent: 0, reason: "no tokens" }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const deadTokens: string[] = [];
  let sent = 0;
  for (const token of tokens) {
    const ticket = await sendExpoPush(token, note.title, note.body, { url: note.link });
    if (ticket.ok) {
      sent += 1;
    } else if (ticket.error === "DeviceNotRegistered") {
      // Expo says this device is gone. Drop it so the next message does not
      // keep paying for a token that can never be delivered.
      deadTokens.push(token);
    }
  }

  if (deadTokens.length > 0) {
    await supabase.from("push_tokens").delete().in("token", deadTokens);
  }

  return new Response(JSON.stringify({ sent, pruned: deadTokens.length }), {
    status: 200,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
});
