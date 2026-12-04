import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { encode as base64Encode } from "https://deno.land/std@0.168.0/encoding/base64.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const SMSWORX_API_URL = "https://rest.mymobileapi.com/v1/bulkmessages";
const SMSWORX_AUTH_URL = "https://rest.mymobileapi.com/v1/authentication";

/**
 * The confirmation text a parent gets when they report an absence: their child
 * is expected back at school with a signed note.
 *
 * Three rules this function exists to keep:
 *
 *   1. The number is never taken from the request. It comes from the register,
 *      the learner's parent_phone, so a caller cannot aim this SMS at anyone
 *      but the family already on file. Same rule the daily batch follows.
 *
 *   2. The caller must be the parent who filed the report. The report row is
 *      looked up filtered by the JWT's subject, so someone else's report is
 *      simply not found rather than refused with a distinguishing error.
 *
 *   3. One SMS per learner per day, total. The claim goes through sms_logs —
 *      the same row the 08:10 batch dedupes on — so the confirmation and the
 *      "your child was absent" batch can never both go out for the same
 *      learner and date. Whoever gets there first owns the day.
 *
 * The report is already recorded when this runs; if anything here fails, the
 * parent still has their in-app notification and the office still has the
 * report. That is why every failure path answers 200 with sent:false rather
 * than an error the client would treat as a broken submission.
 */

/**
 * "Tue 29 Sep" for a YYYY-MM-DD date, computed in UTC so no timezone can shift
 * the day.
 *
 * Months are listed rather than asked from the locale: Postgres to_char renders
 * the in-app notification as "Sep", while Node's en-GB locale answers "Sept" for
 * September — and the SMS a parent receives should read exactly like the
 * notification they already saw.
 */
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

function dayLabel(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return `${WEEKDAYS[dt.getUTCDay()]} ${String(d).padStart(2, "0")} ${MONTHS[m - 1]}`;
}

// YYYY-MM-DD for South Africa (UTC+2, no DST).
function todaySAST(): string {
  const now = new Date(Date.now() + 2 * 60 * 60 * 1000);
  return now.toISOString().slice(0, 10);
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  // --- Auth: any signed-in user, but only for their own report -------------
  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return json({ error: "Unauthorized", sent: false }, 401);
  }
  const userClient = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_ANON_KEY")!,
    { global: { headers: { Authorization: authHeader } } },
  );
  const { data: claimsData, error: claimsErr } = await userClient.auth.getClaims(
    authHeader.replace("Bearer ", ""),
  );
  if (claimsErr || !claimsData?.claims) {
    return json({ error: "Unauthorized", sent: false }, 401);
  }
  const callerId = claimsData.claims.sub;

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  let body: { report_id?: string };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid request body", sent: false }, 400);
  }
  if (!body.report_id) {
    return json({ error: "Missing report_id", sent: false }, 400);
  }

  // Filtered by parent_id: another family's report simply does not exist here.
  const { data: report } = await supabase
    .from("absence_reports")
    .select("id, student_id, report_date, parent_id")
    .eq("id", body.report_id)
    .eq("parent_id", callerId)
    .maybeSingle();

  if (!report) {
    return json({ error: "No such report", sent: false }, 404);
  }

  // Only recent reports are worth confirming — yesterday onward. A report
  // about last week already has whatever texts that week sent, and
  // re-announcing it now would be noise.
  const today = todaySAST();
  const earliest = new Date(Date.parse(today) - 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
  if (report.report_date < earliest) {
    return json({ sent: false, reason: "report is older than yesterday" });
  }

  // The number on file. Never anything the caller supplied.
  const { data: student } = await supabase
    .from("students")
    .select("first_name, last_name, full_name, parent_phone")
    .eq("id", report.student_id)
    .maybeSingle();

  if (!student?.parent_phone) {
    return json({ sent: false, reason: "no phone on file for this learner" });
  }

  const name =
    (student.full_name?.trim() ||
      `${student.first_name ?? ""} ${student.last_name ?? ""}`.trim()) ||
    "your child";
  const message =
    `Sunnydale Secondary: ${name}'s absence on ${dayLabel(report.report_date)} has been ` +
    `reported. When they return to school they must bring a signed note from you.`;

  // --- Claim the day's single SMS slot before spending it -------------------
  //
  // Claimed first, sent second: two taps in the same second must not produce
  // two texts, and the row this claims is exactly the one the 08:10 batch
  // skips on. A failed send puts a suppressed marker back the way it was, so
  // the family still keeps the batch's silence they earned by reporting.
  let claimedSuppressed = false;
  let insertedFresh = false;

  const { data: claimed } = await supabase
    .from("sms_logs")
    .update({ kind: "sent", message: "(confirmation pending)", phone: student.parent_phone })
    .eq("student_id", report.student_id)
    .eq("sent_date", report.report_date)
    .eq("kind", "suppressed")
    .select("id");

  if (claimed && claimed.length > 0) {
    claimedSuppressed = true;
  } else {
    // No marker: either today's slot is already spoken for, or the report
    // predates the marker. Inserting decides which — a conflict means taken.
    const { data: inserted } = await supabase
      .from("sms_logs")
      .insert({
        student_id: report.student_id,
        sent_date: report.report_date,
        phone: student.parent_phone,
        message: "(confirmation pending)",
        kind: "sent",
      })
      .select("id");
    if (inserted && inserted.length > 0) {
      insertedFresh = true;
    } else {
      return json({ sent: false, reason: "already texted for that date" });
    }
  }

  const revert = async (reason: string) => {
    if (claimedSuppressed) {
      await supabase
        .from("sms_logs")
        .update({ kind: "suppressed", message: "Confirmation SMS failed; batch still suppressed", phone: student.parent_phone })
        .eq("student_id", report.student_id)
        .eq("sent_date", report.report_date);
    } else if (insertedFresh) {
      await supabase
        .from("sms_logs")
        .delete()
        .eq("student_id", report.student_id)
        .eq("sent_date", report.report_date)
        .eq("message", "(confirmation pending)");
    }
    return json({ sent: false, reason });
  };

  // --- Send -----------------------------------------------------------------
  const clientId = Deno.env.get("SMSWORX_CLIENT_ID");
  const apiSecret = Deno.env.get("SMSWORX_API_SECRET");
  if (!clientId || !apiSecret) {
    return revert("SMSWorx credentials are not configured");
  }

  const authResponse = await fetch(SMSWORX_AUTH_URL, {
    method: "POST",
    headers: {
      Authorization: `Basic ${base64Encode(`${clientId}:${apiSecret}`)}`,
      "Content-Type": "application/json",
    },
  });
  if (!authResponse.ok) {
    return revert(`SMSWorx auth failed [${authResponse.status}]`);
  }
  const { token } = await authResponse.json();

  // Same normalization as every other sender here: spaces out, local 0 to 27.
  const destination = student.parent_phone.replace(/\s+/g, "").replace(/^0/, "27");
  const smsResponse = await fetch(SMSWORX_API_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messages: [{ content: message, destination }] }),
  });
  if (!smsResponse.ok) {
    console.error("SMSWorx send error:", smsResponse.status, await smsResponse.text());
    return revert("SMSWorx send failed");
  }

  // The slot is now a real send, with the real words in the log.
  await supabase
    .from("sms_logs")
    .update({ message, phone: destination })
    .eq("student_id", report.student_id)
    .eq("sent_date", report.report_date);

  return json({ sent: true, phone: destination });
});
