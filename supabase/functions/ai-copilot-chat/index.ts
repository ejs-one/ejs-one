import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY")!;

async function gatherContext(admin: any) {
  const today = new Date().toISOString().slice(0, 10);
  const since = new Date();
  since.setDate(since.getDate() - 30);
  const sinceStr = since.toISOString().slice(0, 10);

  const [{ count: studentCount }, { data: classes }, { data: insights }, { data: recentAtt }] = await Promise.all([
    admin.from("students").select("*", { count: "exact", head: true }),
    admin.from("classes").select("id, name"),
    admin.from("ai_insights").select("risk_level, risk_score, learner_id, class_id").order("risk_score", { ascending: false }).limit(20),
    admin.from("attendance_records").select("status, date, class_id").gte("date", sinceStr),
  ]);

  const totalAtt = recentAtt?.length ?? 0;
  const absent = recentAtt?.filter((a: any) => a.status === "absent").length ?? 0;
  const attRate = totalAtt ? Math.round((1 - absent / totalAtt) * 1000) / 10 : null;

  const riskCounts = { critical: 0, high: 0, medium: 0, low: 0 };
  (insights ?? []).forEach((i: any) => { riskCounts[i.risk_level as keyof typeof riskCounts]++; });

  return {
    date: today,
    total_students: studentCount,
    total_classes: classes?.length ?? 0,
    class_names: classes?.map((c: any) => c.name).slice(0, 30),
    attendance_rate_30d_pct: attRate,
    risk_distribution: riskCounts,
    top_at_risk_count: (insights ?? []).filter((i: any) => i.risk_level === "critical" || i.risk_level === "high").length,
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const auth = req.headers.get("Authorization");
    if (!auth?.startsWith("Bearer ")) return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });

    const userClient = createClient(SUPABASE_URL, ANON, { global: { headers: { Authorization: auth } } });
    const { data: claims } = await userClient.auth.getClaims(auth.replace("Bearer ", ""));
    if (!claims?.claims) return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });

    const admin = createClient(SUPABASE_URL, SERVICE_KEY);
    const { data: roleRow } = await admin.from("user_roles").select("role").eq("user_id", claims.claims.sub).eq("role", "admin").maybeSingle();
    if (!roleRow) return new Response(JSON.stringify({ error: "Admins only" }), { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } });

    const { messages } = await req.json();
    const ctx = await gatherContext(admin);

    const system = `You are the AI Copilot for a school attendance & management system. Use the live school context below to answer admin questions concisely and helpfully. If the question requires data not in context, say so briefly and suggest where to look in the app.

LIVE SCHOOL CONTEXT (JSON):
${JSON.stringify(ctx, null, 2)}

Style: short, helpful, use bullet points for lists. Format in markdown.`;

    const aiResp = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${LOVABLE_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "google/gemini-3-flash-preview",
        stream: true,
        messages: [{ role: "system", content: system }, ...messages],
      }),
    });

    if (aiResp.status === 429) return new Response(JSON.stringify({ error: "Rate limited. Try again shortly." }), { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    if (aiResp.status === 402) return new Response(JSON.stringify({ error: "AI credits exhausted. Add credits in Settings → Workspace → Usage." }), { status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    if (!aiResp.ok) return new Response(JSON.stringify({ error: "AI gateway error" }), { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });

    return new Response(aiResp.body, { headers: { ...corsHeaders, "Content-Type": "text/event-stream" } });
  } catch (e) {
    return new Response(JSON.stringify({ error: (e as Error).message }), { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
});
