import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { encode as base64Encode } from "https://deno.land/std@0.168.0/encoding/base64.ts";

const SMSWORX_API_URL = "https://rest.mymobileapi.com/v1/bulkmessages";
const SMSWORX_AUTH_URL = "https://rest.mymobileapi.com/v1/authentication";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

/**
 * South African numbers into the form SMSWorx expects: E.164 without a plus.
 *
 * Every parent number on file is 0XXXXXXXXX, so this is defensiveness rather than
 * a response to the data as it stands: a value that already carries a country
 * code, or arrives with spaces or punctuation, still goes out correctly instead of
 * being rejected by the gateway.
 */
function toE164(raw: string): string | null {
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("27")) return digits;
  if (digits.length === 10 && digits.startsWith("0")) return `27${digits.slice(1)}`;
  if (digits.length === 9) return `27${digits}`;
  return null;
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  // --- Who is asking -------------------------------------------------------
  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) return json({ error: "Unauthorized" }, 401);

  const token = authHeader.replace("Bearer ", "");

  // The caller's own token, used only to establish identity. The token is not
  // forwarded to the database: the function that issues codes is service-role
  // only, because it has to return a code nobody may choose for themselves.
  const userClient = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_ANON_KEY")!
  );

  const { data: claimsData, error: claimsErr } = await userClient.auth.getClaims(token);
  if (claimsErr || !claimsData?.claims) return json({ error: "Unauthorized" }, 401);
  const userId = claimsData.claims.sub as string;

  let body: { phone?: string; student_id?: string };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid request body" }, 400);
  }

  if (!body.phone || !body.student_id) {
    return json({ error: "Missing required fields: phone, student_id" }, 400);
  }

  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
  );

  // --- Create or refresh the code ------------------------------------------
  // The database checks, against the user id we just verified from the token: that
  // they hold the parent role, that their account is approved, that the number
  // they supplied matches the one on file for this learner, and that they are not
  // requesting codes too fast. It generates the code itself, so it cannot be
  // guessed or pre-chosen.
  //
  // It returns the destination, and that is the security property rather than an
  // implementation detail: the number that gets texted is the school's record. If
  // this texted body.phone instead, a caller could aim a school-branded message at
  // any number they happened to know.
  const { data: started, error: startErr } = await admin.rpc("start_parent_link_verification", {
    claimed_phone: body.phone,
    target_student: body.student_id,
    acting_user: userId,
  });

  if (startErr) {
    // Deliberately specific. "That number does not match the one on file for this
    // learner" is what lets a parent work out that they have the wrong contact
    // details, rather than being left guessing.
    return json({ error: startErr.message }, startErr.code === "42501" ? 403 : 400);
  }

  const row = (Array.isArray(started) ? started[0] : started) as
    | { request_id: string; code: string; destination: string; masked_number: string; expires_at: string }
    | undefined;

  if (!row?.request_id || !row.code || !row.destination) {
    return json({ error: "Could not start verification" }, 500);
  }

  // --- Send it --------------------------------------------------------------
  const clientId = Deno.env.get("SMSWORX_CLIENT_ID");
  const apiSecret = Deno.env.get("SMSWORX_API_SECRET");
  if (!clientId || !apiSecret) {
    // A code now exists in the database that the parent will never receive. Saying
    // "we sent it a code" would leave them waiting on a message that is not coming.
    console.error("parent-link-code: SMSWORX credentials are not configured");
    return json({ error: "SMS service is not available. Please contact the school office." }, 503);
  }

  const destination = toE164(row.destination);
  if (!destination) {
    console.error("parent-link-code: unusable number on file for request", row.request_id);
    return json({ error: "The contact number on file is not usable. Please contact the school office." }, 500);
  }

  // No learner name in the message. The recipient should be the parent, but a
  // number gets shared, reassigned, or handed on when someone leaves - and a name
  // in a text is a disclosure to whoever holds the handset now.
  const message =
    `Sunnydale Secondary School: your learner link verification code is ${row.code}. ` +
    `It expires in 10 minutes. Do not share this code.`;

  const authResponse = await fetch(SMSWORX_AUTH_URL, {
    method: "POST",
    headers: {
      Authorization: `Basic ${base64Encode(`${clientId}:${apiSecret}`)}`,
      "Content-Type": "application/json",
    },
  });

  if (!authResponse.ok) {
    const errBody = await authResponse.text();
    console.error("SMSWorx auth error:", authResponse.status, errBody);
    return json({ error: "Could not send the code. Please try again shortly." }, 502);
  }

  const { token: smsworxToken } = await authResponse.json();

  const smsResponse = await fetch(SMSWORX_API_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${smsworxToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messages: [{ content: message, destination }] }),
  });

  if (!smsResponse.ok) {
    const errBody = await smsResponse.text();
    console.error("SMSWorx send error:", smsResponse.status, errBody);
    return json({ error: "Could not send the code. Please try again shortly." }, 502);
  }

  // Deliberately not logged to sms_logs. That table is UNIQUE (student_id,
  // sent_date) - it is the per-learner daily de-duplication the absence pipeline
  // depends on, not a general record of messages sent. Writing verification codes
  // into it would collide with that constraint and, on an upsert, could suppress a
  // real absence message.
  //
  // The audit trail is the request row itself: otp_sent_at, otp_attempts and
  // decision_channel record that a code went out, how many guesses it took, and
  // that possession of the number was what decided it.
  //
  // The caller is told which number was texted, masked. They supplied a number
  // that already matched the file, so this confirms rather than reveals.
  return json({
    request_id: row.request_id,
    masked_number: row.masked_number,
    expires_at: row.expires_at,
  });
});
