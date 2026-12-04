import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY")!;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const auth = req.headers.get("Authorization");
    if (!auth?.startsWith("Bearer ")) {
      return new Response(JSON.stringify({ error: "unauthorized" }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    const userClient = createClient(SUPABASE_URL, ANON, { global: { headers: { Authorization: auth } } });
    const { data: claims } = await userClient.auth.getClaims(auth.replace("Bearer ", ""));
    if (!claims?.claims) return new Response(JSON.stringify({ error: "unauthorized" }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });

    const admin = createClient(SUPABASE_URL, SERVICE_KEY);
    const { data: roleRow } = await admin.from("user_roles").select("role").eq("user_id", claims.claims.sub).eq("role", "admin").maybeSingle();
    if (!roleRow) return new Response(JSON.stringify({ error: "Admins only" }), { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } });

    const body = await req.json().catch(() => ({}));
    const period: "daily" | "weekly" | "monthly" | "principal" = body.period ?? "weekly";
    const days = period === "daily" ? 1 : period === "weekly" ? 7 : period === "monthly" ? 30 : 30;
    const since = new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
    const [att, late, logs, alerts, insights, students] = await Promise.all([
      admin.from("attendance_records").select("status, date, class_id").gte("date", since),
      admin.from("late_comers").select("incident_date").gte("incident_date", since),
      admin.from("learner_logs").select("category, incident_date").gte("incident_date", since),
      admin.from("ai_alerts").select("severity, alert_type").gte("created_at", since),
      admin.from("ai_insights").select("risk_level"),
      admin.from("students").select("id", { count: "exact", head: true }),
    ]);

    const total = att.data?.length ?? 0;
    const absent = (att.data ?? []).filter((r) => r.status === "absent").length;
    const rate = total ? ((total - absent) / total) * 100 : 100;
    const riskCounts = (insights.data ?? []).reduce((acc: any, r: any) => {
      acc[r.risk_level] = (acc[r.risk_level] ?? 0) + 1;
      return acc;
    }, {});
    const logCounts = (logs.data ?? []).reduce((acc: any, r: any) => {
      acc[r.category] = (acc[r.category] ?? 0) + 1;
      return acc;
    }, {});

    const stats = {
      period,
      days,
      total_students: students.count ?? 0,
      attendance_records: total,
      absences: absent,
      attendance_rate_pct: Number(rate.toFixed(1)),
      late_arrivals: late.data?.length ?? 0,
      alerts: alerts.data?.length ?? 0,
      risk_breakdown: riskCounts,
      log_breakdown: logCounts,
    };

    const r = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${LOVABLE_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "openai/gpt-5-mini",
        messages: [
          { role: "system", content: "You are a school principal's analyst. Write a clear, professional markdown report with sections: Overview, Attendance, Risk Analysis, Behaviour & Discipline, Recommendations. Keep it concise (300-500 words). Use bullet points and bold for key numbers." },
          { role: "user", content: `Generate a ${period} report from these stats:\n${JSON.stringify(stats, null, 2)}` },
        ],
      }),
    });
    const j = await r.json();
    const markdown = j.choices?.[0]?.message?.content ?? "Report generation failed.";

    return new Response(JSON.stringify({ ok: true, markdown, stats }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    return new Response(JSON.stringify({ error: (e as Error).message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
