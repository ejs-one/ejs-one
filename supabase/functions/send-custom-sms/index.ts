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

// SMS service temporarily disabled until 21 July 2026 (SAST).
const SMS_REACTIVATE_AT = Date.UTC(2026, 6, 20, 22, 0, 0); // 2026-07-21 00:00 SAST

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  if (Date.now() < SMS_REACTIVATE_AT) {
    return new Response(
      JSON.stringify({
        error: "SMS service is temporarily disabled. It will resume on 21 July 2026.",
        disabled: true,
        reactivatesOn: "2026-07-21",
      }),
      { status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  // --- Auth: require valid JWT + admin/teacher role ---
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
  const userId = claimsData.claims.sub;

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
  );

  const { data: roles } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .in("role", ["admin", "teacher"]);
  if (!roles || roles.length === 0) {
    return new Response(JSON.stringify({ error: "Forbidden" }), {
      status: 403,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const clientId = Deno.env.get("SMSWORX_CLIENT_ID");
  const apiSecret = Deno.env.get("SMSWORX_API_SECRET");
  if (!clientId || !apiSecret) {
    return new Response(
      JSON.stringify({ error: "SMSWORX credentials are not configured" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  let body: { parent_phone: string; message: string; student_id?: string; teacher_id?: string };
  try {
    body = await req.json();
  } catch {
    return new Response(
      JSON.stringify({ error: "Invalid request body" }),
      { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  const { parent_phone, message, student_id, teacher_id } = body;

  if (!parent_phone || !message) {
    return new Response(
      JSON.stringify({ error: "Missing required fields: parent_phone, message" }),
      { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  if (message.length > 480) {
    return new Response(
      JSON.stringify({ error: "Message too long (max 480 characters)" }),
      { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  const cleanPhone = parent_phone.replace(/\s+/g, "").replace(/^0/, "27");

  const basicAuth = base64Encode(`${clientId}:${apiSecret}`);

  const authResponse = await fetch(SMSWORX_AUTH_URL, {
    method: "POST",
    headers: {
      "Authorization": `Basic ${basicAuth}`,
      "Content-Type": "application/json",
    },
  });

  if (!authResponse.ok) {
    const errBody = await authResponse.text();
    console.error("SMSWorx auth error:", authResponse.status, errBody);
    return new Response(
      JSON.stringify({ error: `SMSWorx authentication failed [${authResponse.status}]: ${errBody}` }),
      { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  const authData = await authResponse.json();
  const smsworxToken = authData.token;

  const smsResponse = await fetch(SMSWORX_API_URL, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${smsworxToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messages: [{ content: message, destination: cleanPhone }],
    }),
  });

  if (!smsResponse.ok) {
    const errBody = await smsResponse.text();
    console.error("SMSWorx send error:", smsResponse.status, errBody);
    return new Response(
      JSON.stringify({ error: `SMSWorx API error [${smsResponse.status}]: ${errBody}` }),
      { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  // Log the SMS with message content
  if (student_id) {
    await supabase.from("sms_logs").insert({
      student_id,
      phone: cleanPhone,
      message,
      teacher_id: teacher_id || userId,
    });
  }

  const result = await smsResponse.json();
  return new Response(
    JSON.stringify({ success: true, result }),
    { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
  );
});
