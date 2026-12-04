import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { encode as base64Encode } from "https://deno.land/std@0.168.0/encoding/base64.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

const SMSWORX_API_URL = "https://rest.mymobileapi.com/v1/bulkmessages";
const SMSWORX_AUTH_URL = "https://rest.mymobileapi.com/v1/authentication";

// Expo's push endpoint. Free per message, lock-screen reach identical to an
// SMS — the reason this function now tries push before it spends money.
const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";
const PUSH_TITLE = "Sunnydale Secondary";
// Matches the channel the app creates before it registers its token; the
// config plugin sets it as the Android default too.
const PUSH_CHANNEL = "sunnydale";

// Returns YYYY-MM-DD for South Africa (UTC+2), no DST.
function todaySAST(): string {
  const now = new Date(Date.now() + 2 * 60 * 60 * 1000);
  return now.toISOString().slice(0, 10);
}

// SMS service temporarily disabled until 21 July 2026 (SAST).
const SMS_REACTIVATE_AT = Date.UTC(2026, 6, 20, 22, 0, 0);

interface StudentRow {
  id: string;
  first_name: string;
  last_name: string;
  parent_phone: string | null;
}

interface PushTicket {
  ok: boolean;
  error?: string;
}

/**
 * One text however many children a family has absent. The single-child wording
 * stays byte-identical to what the school has always sent (and what
 * send-absence-sms still sends), so nothing a parent recognises changes.
 */
function formatNameList(names: string[]): string {
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(", ")}, and ${names[names.length - 1]}`;
}

function composeAbsenceMessage(names: string[], date: string): string {
  if (names.length === 1) {
    return `Your child ${names[0]} was absent from school today (${date}). Please contact the school if you have any concerns.`;
  }
  return `Your children ${formatNameList(names)} were absent from school today (${date}). Please contact the school if you have any concerns.`;
}

/** Best-effort push of one message to one device; the error string decides fallback. */
async function sendExpoPush(
  token: string,
  body: string,
  data: Record<string, unknown>,
): Promise<PushTicket> {
  try {
    const res = await fetch(EXPO_PUSH_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        to: token,
        title: PUSH_TITLE,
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

const cleanPhone = (raw: string) => raw.replace(/\s+/g, "").replace(/^0/, "27");

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  if (Date.now() < SMS_REACTIVATE_AT) {
    return new Response(
      JSON.stringify({
        disabled: true,
        message: "SMS service is temporarily disabled until 21 July 2026.",
        reactivatesOn: "2026-07-21",
        sent: 0,
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  // --- Auth: require either a CRON shared secret OR an admin JWT ---
  const cronSecret = Deno.env.get("CRON_SECRET");
  const providedCron = req.headers.get("x-cron-secret");
  const isCron = !!cronSecret && providedCron === cronSecret;

  if (!isCron) {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const token = authHeader.replace("Bearer ", "");
    const userClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } }
    );
    const { data: claimsData, error: claimsErr } = await userClient.auth.getClaims(token);
    if (claimsErr || !claimsData?.claims) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const tmp = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );
    const { data: roleRow } = await tmp
      .from("user_roles")
      .select("role")
      .eq("user_id", claimsData.claims.sub)
      .eq("role", "admin")
      .maybeSingle();
    if (!roleRow) {
      return new Response(JSON.stringify({ error: "Admins only" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
  }

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
  );

  // Allow override for testing: { date?: "YYYY-MM-DD", dryRun?: true }.
  // dryRun walks the whole plan — who would be pushed, who would be texted,
  // with the exact wording — and sends nothing, writes nothing. It is the
  // only safe way to exercise this against real families.
  let bodyDate: string | undefined;
  let dryRun = false;
  try {
    const j = await req.json();
    bodyDate = j?.date;
    dryRun = j?.dryRun === true;
  } catch {
    // no body
  }
  const date = bodyDate || todaySAST();

  // 1. Identify the roll call.
  //
  // periods.is_roll_call is the declaration; the name match it replaces was a
  // convention nobody had written down, and the parent-facing `attendance` view
  // decides a day's verdict from the same flag. Two ways of naming the same period
  // is how those two drift apart and a parent ends up told "absent" by SMS and
  // "present" by the app — which is exactly what happened on 540 notifications
  // before the flag existed.
  //
  // The fallback to the name is deliberate rather than removed: this function is
  // deployed and the column is new, so if a deploy ever lands out of order the
  // absence texts keep going out instead of silently stopping. The flag and the
  // name agree today, and pgtools/verify_attendance_agreement.sql fails the build
  // if they ever stop agreeing.
  const { data: periods } = await supabase
    .from("periods")
    .select("id, name, is_roll_call");
  const regPeriod =
    (periods || []).find((p) => p.is_roll_call === true) ??
    (periods || []).find((p) => p.name.toLowerCase().includes("registration"));
  if (!regPeriod) {
    return new Response(JSON.stringify({ error: "No roll-call period found" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  // 2. Get absent records for that day in the registration period
  const { data: absentRecords, error: arErr } = await supabase
    .from("attendance_records")
    .select("student_id")
    .eq("period_id", regPeriod.id)
    .eq("date", date)
    .eq("status", "absent");

  if (arErr) {
    return new Response(JSON.stringify({ error: arErr.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const absentIds = Array.from(new Set((absentRecords || []).map((r) => r.student_id)));
  if (absentIds.length === 0) {
    return new Response(JSON.stringify({ date, sent: 0, message: "No absent students" }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  // 3. Exclude students logged as late by prefects
  const { data: lateRows } = await supabase
    .from("late_comers")
    .select("student_id")
    .eq("incident_date", date)
    .in("student_id", absentIds);
  const lateSet = new Set((lateRows || []).map((r) => r.student_id));
  const trulyAbsent = absentIds.filter((id) => !lateSet.has(id));

  // 4. Exclude students already notified today (dedupe). The slot is per
  // student per date and any kind claims it — an SMS, a push, or the
  // suppression marker a parent's own report wrote — which is what keeps
  // "at most one notification per learner per day" true across channels.
  const { data: alreadySent } = await supabase
    .from("sms_logs")
    .select("student_id")
    .eq("sent_date", date)
    .in("student_id", trulyAbsent);
  const sentSet = new Set((alreadySent || []).map((r) => r.student_id));
  const toNotify = trulyAbsent.filter((id) => !sentSet.has(id));

  if (toNotify.length === 0) {
    return new Response(
      JSON.stringify({ date, sent: 0, skippedLate: lateSet.size, alreadySent: sentSet.size }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  // 5. Student details. The phone is fetched but no longer a filter: a parent
  // with no number on file can still be reached by push.
  const { data: students } = await supabase
    .from("students")
    .select("id, first_name, last_name, parent_phone")
    .in("id", toNotify);
  const allStudents = (students || []) as StudentRow[];
  if (allStudents.length === 0) {
    return new Response(JSON.stringify({ date, sent: 0, message: "No student details found" }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
  const nameOf = (s: StudentRow) => `${s.first_name} ${s.last_name}`;

  // 6. Push first: one digest per linked parent per device, free.
  const { data: links } = await supabase
    .from("parent_students")
    .select("parent_id, student_id")
    .in("student_id", allStudents.map((s) => s.id));

  const studentsByParent = new Map<string, Set<string>>();
  for (const l of links || []) {
    if (!studentsByParent.has(l.parent_id)) studentsByParent.set(l.parent_id, new Set());
    studentsByParent.get(l.parent_id)!.add(l.student_id);
  }

  const tokensByParent = new Map<string, string[]>();
  if (studentsByParent.size > 0) {
    const { data: tokenRows } = await supabase
      .from("push_tokens")
      .select("user_id, token")
      .in("user_id", [...studentsByParent.keys()]);
    for (const t of tokenRows || []) {
      if (!tokensByParent.has(t.user_id)) tokensByParent.set(t.user_id, []);
      tokensByParent.get(t.user_id)!.push(t.token);
    }
  }

  const covered = new Set<string>(); // students some push reached today
  const deadTokens: string[] = [];
  const pushLogs: Record<string, unknown>[] = [];
  let pushUsers = 0;

  for (const [parentId, studentIds] of studentsByParent) {
    const tokens = tokensByParent.get(parentId);
    if (!tokens || tokens.length === 0) continue;
    const mine = allStudents.filter((s) => studentIds.has(s.id));
    if (mine.length === 0) continue;

    const content = composeAbsenceMessage(mine.map(nameOf), date);
    let reached = false;
    for (const token of tokens) {
      const ticket = dryRun
        ? ({ ok: true } as PushTicket)
        : await sendExpoPush(token, content, { url: "/attendance", date });
      if (ticket.ok) {
        reached = true;
      } else if (ticket.error === "DeviceNotRegistered") {
        // Expo says this device is gone; stop counting it so the family
        // falls back to SMS instead of being silently unreachable.
        deadTokens.push(token);
      }
    }

    if (reached) {
      pushUsers += 1;
      for (const s of mine) {
        if (covered.has(s.id)) continue; // the other parent's push logged it
        covered.add(s.id);
        pushLogs.push({
          student_id: s.id,
          sent_date: date,
          phone: s.parent_phone ? cleanPhone(s.parent_phone) : null,
          message: content,
          channel: "push",
        });
      }
    }
  }

  if (!dryRun && deadTokens.length > 0) {
    await supabase.from("push_tokens").delete().in("token", deadTokens);
  }
  // Push receipts land before any SMS attempt: if SMSWorx then fails, the
  // pushed families must not be pushed again on the retry.
  if (!dryRun && pushLogs.length > 0) {
    await supabase.from("sms_logs").insert(pushLogs);
  }

  // 7. SMS fallback: everyone push did not reach, grouped per phone so a
  // family gets one text however many of their children are absent.
  const smsGroups = new Map<string, { destination: string; ids: string[]; names: string[] }>();
  for (const s of allStudents) {
    if (covered.has(s.id) || !s.parent_phone) continue;
    const destination = cleanPhone(s.parent_phone);
    if (!smsGroups.has(destination)) {
      smsGroups.set(destination, { destination, ids: [], names: [] });
    }
    const g = smsGroups.get(destination)!;
    g.ids.push(s.id);
    g.names.push(nameOf(s));
  }
  const smsMessages = [...smsGroups.values()].map((g) => ({
    destination: g.destination,
    content: composeAbsenceMessage(g.names, date),
    ids: g.ids,
  }));

  let smsResult: unknown = null;
  if (smsMessages.length > 0 && !dryRun) {
    const clientId = Deno.env.get("SMSWORX_CLIENT_ID");
    const apiSecret = Deno.env.get("SMSWORX_API_SECRET");
    if (!clientId || !apiSecret) {
      return new Response(JSON.stringify({ error: "SMSWORX credentials not configured" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Authenticate with SMSWorx (only when a text is actually going out)
    const basicAuth = base64Encode(`${clientId}:${apiSecret}`);
    const authResponse = await fetch(SMSWORX_AUTH_URL, {
      method: "POST",
      headers: { Authorization: `Basic ${basicAuth}`, "Content-Type": "application/json" },
    });
    if (!authResponse.ok) {
      const errBody = await authResponse.text();
      return new Response(
        JSON.stringify({ error: `SMSWorx auth failed [${authResponse.status}]: ${errBody}` }),
        { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }
    const { token } = await authResponse.json();

    const smsResponse = await fetch(SMSWORX_API_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        messages: smsMessages.map(({ content, destination }) => ({ content, destination })),
      }),
    });

    if (!smsResponse.ok) {
      const errBody = await smsResponse.text();
      console.error("SMSWorx send error:", smsResponse.status, errBody);
      return new Response(
        JSON.stringify({ error: `SMSWorx error [${smsResponse.status}]: ${errBody}` }),
        { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }
    smsResult = await smsResponse.json();

    const logRows = smsMessages.flatMap((m) =>
      m.ids.map((id) => ({
        student_id: id,
        sent_date: date,
        phone: m.destination,
        message: m.content,
        channel: "sms",
      }))
    );
    await supabase.from("sms_logs").insert(logRows);
  }

  const smsStudents = smsMessages.reduce((n, m) => n + m.ids.length, 0);
  const response = {
    date,
    sent: covered.size + smsStudents,
    push: { users: pushUsers, students: covered.size, prunedTokens: deadTokens.length },
    sms: { messages: smsMessages.length, students: smsStudents },
    skippedLate: lateSet.size,
    alreadySent: sentSet.size,
    ...(dryRun
      ? {
          dryRun: true,
          plan: {
            push: [...studentsByParent.entries()]
              .filter(([id]) => (tokensByParent.get(id) || []).length > 0)
              .map(([id, ids]) => ({
                parent: id,
                tokens: (tokensByParent.get(id) || []).length,
                students: allStudents.filter((s) => ids.has(s.id)).map(nameOf),
              })),
            sms: smsMessages.map((m) => ({ destination: m.destination, students: m.ids.length, content: m.content })),
          },
        }
      : {}),
    ...(smsResult ? { result: smsResult } : {}),
  };

  return new Response(JSON.stringify(response), {
    status: 200,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
});
