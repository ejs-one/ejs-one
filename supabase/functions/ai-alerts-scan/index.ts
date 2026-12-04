import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;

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

    // Window: last 14 days
    const since = new Date(Date.now() - 14 * 86400000).toISOString().slice(0, 10);

    const [attendance, late, students, classes] = await Promise.all([
      admin.from("attendance_records").select("student_id, class_id, status, date").gte("date", since),
      admin.from("late_comers").select("student_id, incident_date").gte("incident_date", since),
      admin.from("students").select("id, first_name, last_name, student_number, class_id"),
      admin.from("classes").select("id, name"),
    ]);

    const sMap = new Map((students.data ?? []).map((s) => [s.id, s]));
    const cMap = new Map((classes.data ?? []).map((c) => [c.id, c]));

    // Per-learner stats
    const stats = new Map<string, { absent: number; total: number; late: number; class_id: string | null }>();
    for (const s of students.data ?? []) {
      stats.set(s.id, { absent: 0, total: 0, late: 0, class_id: s.class_id });
    }
    for (const r of attendance.data ?? []) {
      const x = stats.get(r.student_id);
      if (!x) continue;
      x.total++;
      if (r.status === "absent") x.absent++;
    }
    for (const r of late.data ?? []) {
      const x = stats.get(r.student_id);
      if (x) x.late++;
    }

    // Clear prior unacknowledged auto alerts
    await admin.from("ai_alerts").delete().is("acknowledged_at", null).in("alert_type", ["chronic_absence", "frequent_late", "class_decline"]);

    const inserts: any[] = [];
    for (const [sid, x] of stats.entries()) {
      const s = sMap.get(sid);
      if (!s) continue;
      const rate = x.total > 0 ? x.absent / x.total : 0;

      if (rate >= 0.3 && x.absent >= 3) {
        inserts.push({
          alert_type: "chronic_absence",
          severity: rate >= 0.5 ? "critical" : "warning",
          scope: "learner",
          learner_id: sid,
          class_id: x.class_id,
          title: `Chronic absence: ${s.first_name} ${s.last_name}`,
          body: `${(rate * 100).toFixed(0)}% absence rate in last 14 days (${x.absent}/${x.total} periods).`,
          metadata: { absent: x.absent, total: x.total, rate },
        });
      }
      if (x.late >= 4) {
        inserts.push({
          alert_type: "frequent_late",
          severity: x.late >= 7 ? "critical" : "warning",
          scope: "learner",
          learner_id: sid,
          class_id: x.class_id,
          title: `Frequent late arrivals: ${s.first_name} ${s.last_name}`,
          body: `Logged late ${x.late} times in last 14 days.`,
          metadata: { late: x.late },
        });
      }
    }

    // Class-level: average absence rate
    const classStats = new Map<string, { absent: number; total: number }>();
    for (const x of stats.values()) {
      if (!x.class_id) continue;
      const cs = classStats.get(x.class_id) ?? { absent: 0, total: 0 };
      cs.absent += x.absent;
      cs.total += x.total;
      classStats.set(x.class_id, cs);
    }
    for (const [cid, cs] of classStats.entries()) {
      const rate = cs.total > 0 ? cs.absent / cs.total : 0;
      if (rate >= 0.25 && cs.total >= 20) {
        const c = cMap.get(cid);
        inserts.push({
          alert_type: "class_decline",
          severity: rate >= 0.4 ? "critical" : "warning",
          scope: "class",
          class_id: cid,
          title: `Class attendance decline: ${c?.name ?? "Unknown"}`,
          body: `${(rate * 100).toFixed(0)}% absence rate across class in last 14 days.`,
          metadata: { rate, total: cs.total },
        });
      }
    }

    if (inserts.length) await admin.from("ai_alerts").insert(inserts);

    return new Response(JSON.stringify({ ok: true, generated: inserts.length }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    return new Response(JSON.stringify({ error: (e as Error).message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
