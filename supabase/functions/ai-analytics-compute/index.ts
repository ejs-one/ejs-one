import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY")!;

function riskLevel(score: number) {
  if (score >= 75) return "critical";
  if (score >= 50) return "high";
  if (score >= 25) return "medium";
  return "low";
}

async function aiSummary(stats: any): Promise<{ summary: string; recommendations: string[] }> {
  try {
    const r = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${LOVABLE_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "google/gemini-3-flash-preview",
        messages: [
          { role: "system", content: "You are a school analytics assistant. Reply in compact JSON only: {\"summary\":string,\"recommendations\":string[]} (2-3 short recommendations)." },
          { role: "user", content: `Learner stats: ${JSON.stringify(stats)}. Provide a 1-sentence summary and 2-3 actionable recommendations.` },
        ],
      }),
    });
    const j = await r.json();
    const txt = j.choices?.[0]?.message?.content ?? "{}";
    const cleaned = txt.replace(/```json|```/g, "").trim();
    const parsed = JSON.parse(cleaned);
    return { summary: parsed.summary ?? "", recommendations: parsed.recommendations ?? [] };
  } catch {
    return { summary: "", recommendations: [] };
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const auth = req.headers.get("Authorization");
    if (!auth?.startsWith("Bearer ")) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    const userClient = createClient(SUPABASE_URL, ANON, { global: { headers: { Authorization: auth } } });
    const { data: claims } = await userClient.auth.getClaims(auth.replace("Bearer ", ""));
    if (!claims?.claims) return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });

    const admin = createClient(SUPABASE_URL, SERVICE_KEY);
    const { data: roleRow } = await admin.from("user_roles").select("role").eq("user_id", claims.claims.sub).eq("role", "admin").maybeSingle();
    if (!roleRow) return new Response(JSON.stringify({ error: "Forbidden" }), { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } });

    const body = await req.json().catch(() => ({}));
    const withAI = body.with_ai !== false;
    const limit = Math.min(body.limit ?? 200, 500);

    const since = new Date();
    since.setDate(since.getDate() - 60);
    const sinceStr = since.toISOString().slice(0, 10);

    // Pull students
    const { data: students } = await admin.from("students").select("id, first_name, last_name, class_id").limit(limit);
    if (!students) return new Response(JSON.stringify({ error: "No students" }), { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });

    const ids = students.map((s) => s.id);

    const [{ data: attendance }, { data: lates }, { data: logs }] = await Promise.all([
      admin.from("attendance_records").select("student_id, date, status").in("student_id", ids).gte("date", sinceStr),
      admin.from("late_comers").select("student_id, incident_date").in("student_id", ids).gte("incident_date", sinceStr),
      admin.from("learner_logs").select("student_id, category").in("student_id", ids).gte("incident_date", sinceStr),
    ]);

    const results: any[] = [];
    for (const s of students) {
      const att = (attendance ?? []).filter((a: any) => a.student_id === s.id);
      const total = att.length || 1;
      const absent = att.filter((a: any) => a.status === "absent").length;
      const late = (lates ?? []).filter((l: any) => l.student_id === s.id).length;
      const incidents = (logs ?? []).filter((l: any) => l.student_id === s.id).length;

      // Consecutive absences (recent)
      const sorted = att.sort((a: any, b: any) => b.date.localeCompare(a.date));
      let consec = 0;
      for (const a of sorted) {
        if (a.status === "absent") consec++;
        else break;
      }

      const absRate = absent / total;
      const lateRate = late / 60;
      const score = Math.min(100, Math.round(absRate * 60 + lateRate * 200 + consec * 5 + incidents * 3));
      const lvl = riskLevel(score);

      // Build trend (last 14 days bucketed)
      const trend: { date: string; absent: number }[] = [];
      const map: Record<string, number> = {};
      for (const a of att) {
        if (a.status === "absent") map[a.date] = (map[a.date] ?? 0) + 1;
      }
      Object.entries(map).slice(-14).forEach(([d, v]) => trend.push({ date: d, absent: v }));

      let summary = "";
      let recs: string[] = [];
      if (withAI && (lvl === "high" || lvl === "critical")) {
        const ai = await aiSummary({
          name: `${s.first_name} ${s.last_name}`,
          absences: absent,
          total_records: total,
          lates: late,
          incidents,
          consecutive_absences: consec,
        });
        summary = ai.summary;
        recs = ai.recommendations;
      } else {
        summary =
          lvl === "low"
            ? "Attendance within normal range."
            : `Moderate concern: ${absent} absences and ${late} late arrivals in last 60 days.`;
        recs =
          lvl === "low" ? ["Continue monitoring."] : ["Monitor attendance weekly.", "Notify class teacher."];
      }

      results.push({
        learner_id: s.id,
        class_id: s.class_id,
        risk_score: score,
        risk_level: lvl,
        attendance_trend: trend,
        predicted_risk: Math.min(1, absRate + lateRate * 0.5),
        recommendations: recs,
        generated_summary: summary,
        generated_at: new Date().toISOString(),
      });
    }

    // Upsert
    const { error: upErr } = await admin.from("ai_insights").upsert(results, { onConflict: "learner_id" });
    if (upErr) throw upErr;

    return new Response(JSON.stringify({ ok: true, processed: results.length }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
  } catch (e) {
    console.error(e);
    return new Response(JSON.stringify({ error: (e as Error).message }), { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
});
