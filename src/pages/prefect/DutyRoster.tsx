import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Plus, Trash2, Pencil, MapPin, Users, CheckCircle2, Pen, Wand2, Shuffle, AlertTriangle, UserPlus, X } from "lucide-react";

const DAYS = [
  { n: 1, label: "Mon" },
  { n: 2, label: "Tue" },
  { n: 3, label: "Wed" },
  { n: 4, label: "Thu" },
  { n: 5, label: "Fri" },
];

const LEADER_TITLES = ["head_boy", "head_girl", "deputy_head_boy", "deputy_head_girl"];

interface Point { id: string; name: string; sort_order: number; gender_restriction: string | null; }
interface Team { id: string; name: string; sort_order: number; }
interface Prefect { user_id: string; full_name: string | null; email: string | null; prefect_title: string | null; gender: string | null; }
interface Assignment { id: string; team_id: string; prefect_id: string; weekday: number; duty_point_id: string; }
interface SignIn { id: string; assignment_id: string; signed_date: string; prefect_id: string; }
interface Member { id: string; team_id: string; prefect_id: string; sort_order: number; }

function todayWeekday(): number {
  const d = new Date().getDay();
  return d >= 1 && d <= 5 ? d : 0;
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export default function DutyRoster() {
  const { user, roles } = useAuth();
  const isAdmin = roles.includes("admin");
  const { toast } = useToast();
  const [myTitle, setMyTitle] = useState<string | null>(null);
  const [points, setPoints] = useState<Point[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [prefects, setPrefects] = useState<Prefect[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [signins, setSignins] = useState<SignIn[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [activeTeamId, setActiveTeamId] = useState<string>("");
  const today = new Date().toISOString().slice(0, 10);
  const todayN = todayWeekday();

  const isLeader = isAdmin || (!!myTitle && LEADER_TITLES.includes(myTitle));

  // Dialog state
  const [pointDlg, setPointDlg] = useState(false);
  const [pointName, setPointName] = useState("");
  const [pointGender, setPointGender] = useState<string>("any");
  const [editPointId, setEditPointId] = useState<string | null>(null);

  const [teamDlg, setTeamDlg] = useState(false);
  const [teamName, setTeamName] = useState("");
  const [editTeamId, setEditTeamId] = useState<string | null>(null);

  const [assignDlg, setAssignDlg] = useState(false);
  const [aPrefectId, setAPrefectId] = useState("");
  const [aWeekday, setAWeekday] = useState<string>("1");
  const [aPointId, setAPointId] = useState("");
  const [editAssignId, setEditAssignId] = useState<string | null>(null);

  const [memberDlg, setMemberDlg] = useState(false);
  const [memberPickId, setMemberPickId] = useState("");

  const [busy, setBusy] = useState(false);

  async function load() {
    const [{ data: pts }, { data: tms }, { data: as }, { data: si }, { data: profs }, { data: roles }, { data: mb }] = await Promise.all([
      supabase.from("duty_points").select("*").order("sort_order"),
      supabase.from("duty_teams").select("*").order("sort_order"),
      supabase.from("duty_assignments").select("*"),
      supabase.from("duty_signins").select("*").eq("signed_date", today),
      supabase.from("profiles").select("user_id, full_name, email, prefect_title, gender"),
      supabase.from("user_roles").select("user_id, role").eq("role", "prefect"),
      supabase.from("duty_team_members" as any).select("*").order("sort_order"),
    ]);
    setPoints((pts as any) || []);
    setTeams(tms || []);
    setAssignments(as || []);
    setSignins(si || []);
    setMembers(((mb as any) || []) as Member[]);
    const prefectIds = new Set((roles || []).map((r) => r.user_id));
    const pf = ((profs as any[]) || [])
      .filter((p) => prefectIds.has(p.user_id))
      .map((p) => ({ user_id: p.user_id, full_name: p.full_name, email: p.email, prefect_title: p.prefect_title, gender: p.gender ?? null }));
    setPrefects(pf);
    const me = ((profs as any[]) || []).find((p) => p.user_id === user?.id);
    setMyTitle(me?.prefect_title || null);
    if (!activeTeamId && (tms || []).length > 0) setActiveTeamId(tms![0].id);
  }

  useEffect(() => { load(); /* eslint-disable-next-line */ }, [user]);

  const prefectName = (id: string) => {
    const p = prefects.find((x) => x.user_id === id);
    return p?.full_name || p?.email || "Unknown";
  };
  const prefectGender = (id: string) => prefects.find((x) => x.user_id === id)?.gender || null;
  const point = (id: string) => points.find((p) => p.id === id);
  const pointName_ = (id: string) => point(id)?.name || "—";

  const teamAssignments = useMemo(
    () => assignments.filter((a) => a.team_id === activeTeamId),
    [assignments, activeTeamId]
  );

  const teamMembers = useMemo(
    () => members.filter((m) => m.team_id === activeTeamId).sort((a, b) => a.sort_order - b.sort_order),
    [members, activeTeamId]
  );

  // Roster rows = team members (going down). Each row gets its day-by-day assignments.
  // Prefects with assignments but no membership still show at the bottom (legacy data).
  const rosterRows = useMemo(() => {
    const byPrefect = new Map<string, Record<number, Assignment>>();
    for (const a of teamAssignments) {
      const row = byPrefect.get(a.prefect_id) || {};
      row[a.weekday] = a;
      byPrefect.set(a.prefect_id, row);
    }
    const memberIds = teamMembers.map((m) => m.prefect_id);
    const orphanIds = Array.from(byPrefect.keys()).filter((id) => !memberIds.includes(id));
    const orderedIds = [...memberIds, ...orphanIds];
    return orderedIds.map((prefectId) => ({
      prefectId,
      days: byPrefect.get(prefectId) || {},
      title: prefects.find((p) => p.user_id === prefectId)?.prefect_title || "prefect",
      isOrphan: !memberIds.includes(prefectId),
    }));
  }, [teamAssignments, teamMembers, prefects]);

  // Detect conflicts: assignments where prefect gender doesn't match the point's restriction
  const conflicts = useMemo(() => {
    return teamAssignments.filter((a) => {
      const p = point(a.duty_point_id);
      const g = prefectGender(a.prefect_id);
      return p?.gender_restriction && g && p.gender_restriction !== g;
    });
  }, [teamAssignments, points, prefects]);

  function genderOk(prefectId: string, pointId: string): boolean {
    const p = point(pointId);
    if (!p?.gender_restriction) return true;
    const g = prefectGender(prefectId);
    if (!g) return false; // unknown gender → block restricted points
    return g === p.gender_restriction;
  }

  // Eligible prefects for a given point (gender match)
  function eligiblePrefects(pointId: string): Prefect[] {
    const p = point(pointId);
    if (!p?.gender_restriction) return prefects;
    return prefects.filter((pr) => pr.gender === p.gender_restriction);
  }

  // ---- Duty Points CRUD ----
  async function savePoint() {
    if (!pointName.trim()) return;
    const restriction = pointGender === "any" ? null : pointGender;
    if (editPointId) {
      const { error } = await supabase.from("duty_points").update({ name: pointName.trim(), gender_restriction: restriction } as any).eq("id", editPointId);
      if (error) return toast({ title: "Error", description: error.message, variant: "destructive" });
    } else {
      const max = Math.max(0, ...points.map((p) => p.sort_order));
      const { error } = await supabase.from("duty_points").insert({ name: pointName.trim(), sort_order: max + 10, gender_restriction: restriction } as any);
      if (error) return toast({ title: "Error", description: error.message, variant: "destructive" });
    }
    setPointDlg(false); setPointName(""); setPointGender("any"); setEditPointId(null); load();
  }
  async function deletePoint(id: string) {
    if (!confirm("Delete this duty point? All assignments using it will also be removed.")) return;
    const { error } = await supabase.from("duty_points").delete().eq("id", id);
    if (error) return toast({ title: "Error", description: error.message, variant: "destructive" });
    load();
  }

  // ---- Teams CRUD ----
  async function saveTeam() {
    if (!teamName.trim()) return;
    if (editTeamId) {
      const { error } = await supabase.from("duty_teams").update({ name: teamName.trim() }).eq("id", editTeamId);
      if (error) return toast({ title: "Error", description: error.message, variant: "destructive" });
    } else {
      const max = Math.max(0, ...teams.map((t) => t.sort_order));
      const { error } = await supabase.from("duty_teams").insert({ name: teamName.trim(), sort_order: max + 1 });
      if (error) return toast({ title: "Error", description: error.message, variant: "destructive" });
    }
    setTeamDlg(false); setTeamName(""); setEditTeamId(null); load();
  }
  async function deleteTeam(id: string) {
    if (!confirm("Delete this team? All its assignments will be removed.")) return;
    const { error } = await supabase.from("duty_teams").delete().eq("id", id);
    if (error) return toast({ title: "Error", description: error.message, variant: "destructive" });
    if (activeTeamId === id) setActiveTeamId("");
    load();
  }

  // ---- Assignments CRUD ----
  function openNewAssignment(weekday?: number, prefectId?: string) {
    setEditAssignId(null);
    setAPrefectId(prefectId || "");
    setAWeekday(String(weekday || 1));
    setAPointId("");
    setAssignDlg(true);
  }
  function openEditAssignment(a: Assignment) {
    setEditAssignId(a.id);
    setAPrefectId(a.prefect_id);
    setAWeekday(String(a.weekday));
    setAPointId(a.duty_point_id);
    setAssignDlg(true);
  }
  async function saveAssignment() {
    if (!activeTeamId || !aPrefectId || !aPointId) {
      return toast({ title: "Select prefect, day and duty point", variant: "destructive" });
    }
    if (!genderOk(aPrefectId, aPointId)) {
      const p = point(aPointId);
      return toast({
        title: "Gender mismatch",
        description: `${p?.name} requires a ${p?.gender_restriction} prefect.`,
        variant: "destructive",
      });
    }
    const payload = {
      team_id: activeTeamId,
      prefect_id: aPrefectId,
      weekday: Number(aWeekday),
      duty_point_id: aPointId,
    };
    if (editAssignId) {
      const { error } = await supabase.from("duty_assignments").update(payload).eq("id", editAssignId);
      if (error) return toast({ title: "Error", description: error.message, variant: "destructive" });
    } else {
      const { error } = await supabase.from("duty_assignments").insert(payload);
      if (error) {
        return toast({
          title: "Error",
          description: error.message.includes("duplicate") ? "This prefect already has a duty for that day in this team." : error.message,
          variant: "destructive",
        });
      }
    }
    setAssignDlg(false); load();
  }
  async function deleteAssignment(id: string) {
    if (!confirm("Remove this duty assignment?")) return;
    const { error } = await supabase.from("duty_assignments").delete().eq("id", id);
    if (error) return toast({ title: "Error", description: error.message, variant: "destructive" });
    load();
  }

  // ---- TEAM MEMBERS CRUD ----
  async function addMember() {
    if (!activeTeamId || !memberPickId) return;
    if (teamMembers.some((m) => m.prefect_id === memberPickId)) {
      return toast({ title: "Already a team member", variant: "destructive" });
    }
    const max = Math.max(0, ...teamMembers.map((m) => m.sort_order));
    const { error } = await supabase.from("duty_team_members" as any).insert({
      team_id: activeTeamId,
      prefect_id: memberPickId,
      sort_order: max + 1,
    } as any);
    if (error) return toast({ title: "Error", description: error.message, variant: "destructive" });
    setMemberPickId("");
    load();
  }
  async function removeMember(memberId: string, prefectId: string) {
    if (!confirm("Remove this prefect from the team? Their assignments in this team will also be removed.")) return;
    const { error: e1 } = await supabase.from("duty_team_members" as any).delete().eq("id", memberId);
    if (e1) return toast({ title: "Error", description: e1.message, variant: "destructive" });
    await supabase.from("duty_assignments").delete().eq("team_id", activeTeamId).eq("prefect_id", prefectId);
    load();
  }

  // ---- AUTO-FILL ----
  // Builds a roster for the active team using ONLY team members (the 12 names the leader picked).
  // Each member gets one duty per weekday, respecting gender restrictions, avoiding double-booking a duty point per day.
  async function autoFill(replace: boolean) {
    if (!activeTeamId) return;
    const roster = teamMembers
      .map((m) => prefects.find((p) => p.user_id === m.prefect_id))
      .filter(Boolean) as Prefect[];
    if (roster.length === 0) {
      return toast({ title: "Add team members first", description: "Use “Add member” to pick prefects for this team.", variant: "destructive" });
    }
    if (points.length === 0) {
      return toast({ title: "Add duty points first", variant: "destructive" });
    }
    if (replace && !confirm("Replace the current roster for this team with a new auto-generated one?")) return;

    setBusy(true);
    try {
      if (replace) {
        await supabase.from("duty_assignments").delete().eq("team_id", activeTeamId);
      }

      // Snapshot of existing assignments (after possible delete)
      const { data: existing } = await supabase.from("duty_assignments").select("*").eq("team_id", activeTeamId);
      const taken = new Set<string>(); // `${weekday}:${prefect_id}`
      const usedPointPerDay = new Map<number, Set<string>>(); // weekday -> set of point ids
      (existing || []).forEach((a) => {
        taken.add(`${a.weekday}:${a.prefect_id}`);
        if (!usedPointPerDay.has(a.weekday)) usedPointPerDay.set(a.weekday, new Set());
        usedPointPerDay.get(a.weekday)!.add(a.duty_point_id);
      });

      const inserts: any[] = [];
      // For each weekday, assign every team member to a point
      for (const day of DAYS) {
        const shuffledRoster = shuffle(roster);
        const usedPointsToday = usedPointPerDay.get(day.n) || new Set<string>();
        for (const pf of shuffledRoster) {
          if (taken.has(`${day.n}:${pf.user_id}`)) continue;
          // Pick eligible point not yet used today; if all used, allow reuse.
          const eligible = points.filter((p) => !p.gender_restriction || p.gender_restriction === pf.gender);
          if (eligible.length === 0) continue;
          let pick = eligible.find((p) => !usedPointsToday.has(p.id));
          if (!pick) pick = eligible[Math.floor(Math.random() * eligible.length)];
          usedPointsToday.add(pick.id);
          inserts.push({
            team_id: activeTeamId,
            prefect_id: pf.user_id,
            weekday: day.n,
            duty_point_id: pick.id,
          });
          taken.add(`${day.n}:${pf.user_id}`);
        }
        usedPointPerDay.set(day.n, usedPointsToday);
      }

      if (inserts.length > 0) {
        const { error } = await supabase.from("duty_assignments").insert(inserts);
        if (error) throw error;
      }
      toast({ title: replace ? "Roster regenerated" : "Roster filled in", description: `${inserts.length} duties assigned.` });
      load();
    } catch (e: any) {
      toast({ title: "Auto-fill failed", description: e.message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  }

  // ---- SHUFFLE NAMES ----
  // Keeps the (day, point) cells but rotates which prefect occupies them — respecting gender.
  async function shufflePrefects() {
    if (!activeTeamId || teamAssignments.length === 0) return;
    if (!confirm("Shuffle prefect names across the existing duty cells?")) return;
    setBusy(true);
    try {
      // Group by weekday
      for (const day of DAYS) {
        const dayAssignments = teamAssignments.filter((a) => a.weekday === day.n);
        if (dayAssignments.length === 0) continue;

        // Separate by gender restriction
        const restrictedM = dayAssignments.filter((a) => point(a.duty_point_id)?.gender_restriction === "male");
        const restrictedF = dayAssignments.filter((a) => point(a.duty_point_id)?.gender_restriction === "female");
        const open = dayAssignments.filter((a) => !point(a.duty_point_id)?.gender_restriction);

        const malePrefects = shuffle(dayAssignments.map((a) => a.prefect_id).filter((id) => prefectGender(id) === "male"));
        const femalePrefects = shuffle(dayAssignments.map((a) => a.prefect_id).filter((id) => prefectGender(id) === "female"));
        const otherPrefects = shuffle(dayAssignments.map((a) => a.prefect_id).filter((id) => !prefectGender(id)));

        // Assign restricted first
        const updates: { id: string; prefect_id: string }[] = [];
        const usedThisDay = new Set<string>();
        for (const a of restrictedM) {
          const pick = malePrefects.find((id) => !usedThisDay.has(id));
          if (pick) { updates.push({ id: a.id, prefect_id: pick }); usedThisDay.add(pick); }
        }
        for (const a of restrictedF) {
          const pick = femalePrefects.find((id) => !usedThisDay.has(id));
          if (pick) { updates.push({ id: a.id, prefect_id: pick }); usedThisDay.add(pick); }
        }
        // Open points get whoever is left (any gender)
        const remaining = shuffle([
          ...malePrefects.filter((id) => !usedThisDay.has(id)),
          ...femalePrefects.filter((id) => !usedThisDay.has(id)),
          ...otherPrefects,
        ]);
        for (let i = 0; i < open.length; i++) {
          const pick = remaining[i];
          if (pick) { updates.push({ id: open[i].id, prefect_id: pick }); usedThisDay.add(pick); }
        }

        // Apply
        for (const u of updates) {
          await supabase.from("duty_assignments").update({ prefect_id: u.prefect_id }).eq("id", u.id);
        }
      }
      toast({ title: "Prefects shuffled" });
      load();
    } catch (e: any) {
      toast({ title: "Shuffle failed", description: e.message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  }

  // ---- Sign-in ----
  async function signIn(a: Assignment) {
    if (a.prefect_id !== user?.id) {
      return toast({ title: "Only the assigned prefect can sign in", variant: "destructive" });
    }
    const { error } = await supabase.from("duty_signins").insert({
      assignment_id: a.id, prefect_id: user!.id, signed_date: today,
    });
    if (error) return toast({ title: "Error", description: error.message, variant: "destructive" });
    toast({ title: "Signed in for today's duty" });
    load();
  }
  function isSigned(assignmentId: string) {
    return signins.some((s) => s.assignment_id === assignmentId);
  }

  // ---- Leader: sign off ALL team members for today ----
  async function signAllForToday() {
    if (!isLeader || !activeTeamId || !todayN) return;
    const todays = teamAssignments.filter((a) => a.weekday === todayN);
    const pending = todays.filter((a) => !isSigned(a.id));
    if (pending.length === 0) {
      return toast({ title: "All prefects already signed for today" });
    }
    if (!confirm(`Sign off ${pending.length} prefect${pending.length > 1 ? "s" : ""} for today's duty?`)) return;
    setBusy(true);
    try {
      const rows = pending.map((a) => ({
        assignment_id: a.id, prefect_id: a.prefect_id, signed_date: today,
      }));
      const { error } = await supabase.from("duty_signins").insert(rows);
      if (error) throw error;
      toast({ title: "Signed off", description: `${pending.length} prefect${pending.length > 1 ? "s" : ""} marked as on duty today.` });
      load();
    } catch (e: any) {
      toast({ title: "Sign-off failed", description: e.message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Prefect Duty Roster</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Weekly duty points around the school. {isLeader ? "You can manage teams, points and assignments." : "Sign in for your duty each day."}
          </p>
        </div>
        {isLeader && (
          <Badge variant="outline" className="border-primary/40 bg-primary/10 text-primary">
            Leader access
          </Badge>
        )}
      </div>

      <Tabs defaultValue="roster" className="space-y-4">
        <TabsList className="grid w-full max-w-md grid-cols-3">
          <TabsTrigger value="roster" className="gap-2"><Users className="h-4 w-4" /> Roster</TabsTrigger>
          <TabsTrigger value="points" className="gap-2"><MapPin className="h-4 w-4" /> Duty Points</TabsTrigger>
          <TabsTrigger value="teams" className="gap-2"><Users className="h-4 w-4" /> Teams</TabsTrigger>
        </TabsList>

        {/* ---------- ROSTER ---------- */}
        <TabsContent value="roster" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Label className="text-xs text-muted-foreground">Team</Label>
              <Select value={activeTeamId} onValueChange={setActiveTeamId}>
                <SelectTrigger className="w-[180px]"><SelectValue placeholder="Select team" /></SelectTrigger>
                <SelectContent>
                  {teams.map((t) => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            {isLeader && activeTeamId && (
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => setMemberDlg(true)}>
                  <UserPlus className="mr-2 h-4 w-4" /> Add member
                </Button>
                <Button size="sm" variant="outline" onClick={() => autoFill(false)} disabled={busy}>
                  <Wand2 className="mr-2 h-4 w-4" /> Auto-fill empty
                </Button>
                <Button size="sm" variant="outline" onClick={() => autoFill(true)} disabled={busy}>
                  <Wand2 className="mr-2 h-4 w-4" /> Regenerate roster
                </Button>
                <Button size="sm" variant="outline" onClick={shufflePrefects} disabled={busy}>
                  <Shuffle className="mr-2 h-4 w-4" /> Shuffle names
                </Button>
                <Button size="sm" onClick={() => openNewAssignment()}>
                  <Plus className="mr-2 h-4 w-4" /> Add Assignment
                </Button>
                {todayN > 0 && (
                  <Button size="sm" variant="default" onClick={signAllForToday} disabled={busy} className="gap-2">
                    <CheckCircle2 className="h-4 w-4" /> Sign All for Today
                  </Button>
                )}
              </div>
            )}
          </div>

          {isLeader && activeTeamId && (
            <Card>
              <CardContent className="py-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div className="text-sm font-semibold">
                    Team Members <Badge variant="secondary" className="ml-1">{teamMembers.length}</Badge>
                  </div>
                  <span className="text-xs text-muted-foreground">Add up to 12 (or any number). Auto-fill places these names at the right duty points.</span>
                </div>
                {teamMembers.length === 0 ? (
                  <div className="rounded-md border border-dashed py-6 text-center text-sm text-muted-foreground">
                    No members yet. Click <strong>Add member</strong> to pick prefects from User Management.
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {teamMembers.map((m, idx) => {
                      const g = prefectGender(m.prefect_id);
                      return (
                        <div key={m.id} className="flex items-center gap-1.5 rounded-full border bg-muted/30 py-1 pl-2 pr-1 text-xs">
                          <span className="text-muted-foreground">{idx + 1}.</span>
                          <span className="font-medium">{prefectName(m.prefect_id)}</span>
                          {g && (
                            <Badge variant="outline" className={`px-1 py-0 text-[9px] ${g === "male" ? "border-blue-500/40 text-blue-600 dark:text-blue-400" : "border-pink-500/40 text-pink-600 dark:text-pink-400"}`}>
                              {g === "male" ? "M" : "F"}
                            </Badge>
                          )}
                          <Button variant="ghost" size="icon" className="h-5 w-5" onClick={() => removeMember(m.id, m.prefect_id)}>
                            <X className="h-3 w-3" />
                          </Button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {isLeader && conflicts.length > 0 && (
            <Card className="border-destructive/40 bg-destructive/5">
              <CardContent className="flex items-start gap-2 py-3 text-sm">
                <AlertTriangle className="mt-0.5 h-4 w-4 text-destructive" />
                <div>
                  <strong>{conflicts.length} gender conflict{conflicts.length > 1 ? "s" : ""}</strong> — a prefect is assigned to a duty point reserved for the opposite gender. Click a cell to reassign.
                </div>
              </CardContent>
            </Card>
          )}

          {!activeTeamId ? (
            <Card><CardContent className="py-10 text-center text-muted-foreground">Select or create a team to view its roster.</CardContent></Card>
          ) : (
            <Card><CardContent className="p-0 overflow-x-auto">
              <Table className="min-w-[760px]">
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-[200px]">Prefect</TableHead>
                    {DAYS.map((d) => (
                      <TableHead key={d.n} className={d.n === todayN ? "bg-primary/10 text-primary" : ""}>{d.label}</TableHead>
                    ))}
                    <TableHead className="w-[80px]">Sign</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rosterRows.length === 0 ? (
                    <TableRow><TableCell colSpan={7} className="py-10 text-center text-muted-foreground">No assignments yet for this team. Use <strong>Auto-fill</strong> to create one in a click.</TableCell></TableRow>
                  ) : rosterRows.map((row) => {
                    const todayAssign = todayN ? row.days[todayN] : undefined;
                    const signed = todayAssign ? isSigned(todayAssign.id) : false;
                    const g = prefectGender(row.prefectId);
                    return (
                      <TableRow key={row.prefectId}>
                        <TableCell className="font-medium">
                          <div className="flex flex-col">
                            <span className="flex items-center gap-1.5">
                              {prefectName(row.prefectId)}
                              {g && (
                                <Badge variant="outline" className={`px-1 py-0 text-[9px] ${g === "male" ? "border-blue-500/40 text-blue-600 dark:text-blue-400" : "border-pink-500/40 text-pink-600 dark:text-pink-400"}`}>
                                  {g === "male" ? "M" : "F"}
                                </Badge>
                              )}
                            </span>
                            {row.title !== "prefect" && (
                              <span className="text-[10px] uppercase tracking-wide text-muted-foreground">
                                {row.title.replace(/_/g, " ")}
                              </span>
                            )}
                          </div>
                        </TableCell>
                        {DAYS.map((d) => {
                          const a = row.days[d.n];
                          const conflict = a && !genderOk(a.prefect_id, a.duty_point_id);
                          return (
                            <TableCell key={d.n} className={d.n === todayN ? "bg-primary/5" : ""}>
                              {a ? (
                                <button
                                  type="button"
                                  disabled={!isLeader}
                                  onClick={() => isLeader && openEditAssignment(a)}
                                  className={`text-left text-xs ${isLeader ? "hover:underline" : "cursor-default"} ${conflict ? "text-destructive font-semibold" : ""}`}
                                  title={conflict ? "Gender mismatch — click to reassign" : (isLeader ? "Click to edit" : "")}
                                >
                                  {conflict && <AlertTriangle className="mr-1 inline h-3 w-3" />}
                                  {pointName_(a.duty_point_id)}
                                </button>
                              ) : (
                                isLeader ? (
                                  <Button variant="ghost" size="sm" className="h-7 px-2 text-xs text-muted-foreground" onClick={() => openNewAssignment(d.n, row.prefectId)}>
                                    <Plus className="mr-1 h-3 w-3" /> Add
                                  </Button>
                                ) : <span className="text-xs text-muted-foreground">—</span>
                              )}
                            </TableCell>
                          );
                        })}
                        <TableCell>
                          {todayAssign && todayAssign.prefect_id === user?.id ? (
                            signed ? (
                              <Badge className="gap-1 bg-emerald-500/15 text-emerald-600 border border-emerald-500/40"><CheckCircle2 className="h-3 w-3" /> Signed</Badge>
                            ) : (
                              <Button size="sm" variant="outline" onClick={() => signIn(todayAssign)}>
                                <Pen className="mr-1 h-3 w-3" /> Sign
                              </Button>
                            )
                          ) : todayAssign && isSigned(todayAssign.id) ? (
                            <Badge variant="secondary" className="gap-1"><CheckCircle2 className="h-3 w-3" /> Signed</Badge>
                          ) : <span className="text-xs text-muted-foreground">—</span>}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </CardContent></Card>
          )}
        </TabsContent>

        {/* ---------- DUTY POINTS ---------- */}
        <TabsContent value="points" className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold">Duty Points</h2>
            {isLeader && (
              <Button size="sm" onClick={() => { setEditPointId(null); setPointName(""); setPointGender("any"); setPointDlg(true); }}>
                <Plus className="mr-2 h-4 w-4" /> Add Point
              </Button>
            )}
          </div>
          <Card><CardContent className="p-0 overflow-x-auto">
            <Table>
              <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Restriction</TableHead>{isLeader && <TableHead className="w-24">Actions</TableHead>}</TableRow></TableHeader>
              <TableBody>
                {points.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell className="font-medium">{p.name}</TableCell>
                    <TableCell>
                      {p.gender_restriction === "male" ? (
                        <Badge variant="outline" className="border-blue-500/40 text-blue-600 dark:text-blue-400">Boys only</Badge>
                      ) : p.gender_restriction === "female" ? (
                        <Badge variant="outline" className="border-pink-500/40 text-pink-600 dark:text-pink-400">Girls only</Badge>
                      ) : <span className="text-xs text-muted-foreground">Any</span>}
                    </TableCell>
                    {isLeader && (
                      <TableCell className="flex gap-1">
                        <Button variant="ghost" size="icon" onClick={() => { setEditPointId(p.id); setPointName(p.name); setPointGender(p.gender_restriction || "any"); setPointDlg(true); }}><Pencil className="h-4 w-4" /></Button>
                        <Button variant="ghost" size="icon" onClick={() => deletePoint(p.id)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                      </TableCell>
                    )}
                  </TableRow>
                ))}
                {points.length === 0 && <TableRow><TableCell colSpan={3} className="py-8 text-center text-muted-foreground">No duty points yet</TableCell></TableRow>}
              </TableBody>
            </Table>
          </CardContent></Card>
        </TabsContent>

        {/* ---------- TEAMS ---------- */}
        <TabsContent value="teams" className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold">Teams</h2>
            {isLeader && (
              <Button size="sm" onClick={() => { setEditTeamId(null); setTeamName(""); setTeamDlg(true); }}>
                <Plus className="mr-2 h-4 w-4" /> Add Team
              </Button>
            )}
          </div>
          <Card><CardContent className="p-0 overflow-x-auto">
            <Table>
              <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Members</TableHead>{isLeader && <TableHead className="w-24">Actions</TableHead>}</TableRow></TableHeader>
              <TableBody>
                {teams.map((t) => {
                  const count = new Set(assignments.filter((a) => a.team_id === t.id).map((a) => a.prefect_id)).size;
                  return (
                    <TableRow key={t.id}>
                      <TableCell className="font-medium">{t.name}</TableCell>
                      <TableCell><Badge variant="secondary">{count}</Badge></TableCell>
                      {isLeader && (
                        <TableCell className="flex gap-1">
                          <Button variant="ghost" size="icon" onClick={() => { setEditTeamId(t.id); setTeamName(t.name); setTeamDlg(true); }}><Pencil className="h-4 w-4" /></Button>
                          <Button variant="ghost" size="icon" onClick={() => deleteTeam(t.id)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                        </TableCell>
                      )}
                    </TableRow>
                  );
                })}
                {teams.length === 0 && <TableRow><TableCell colSpan={3} className="py-8 text-center text-muted-foreground">No teams yet</TableCell></TableRow>}
              </TableBody>
            </Table>
          </CardContent></Card>
        </TabsContent>
      </Tabs>

      {/* Point dialog */}
      <Dialog open={pointDlg} onOpenChange={setPointDlg}>
        <DialogContent>
          <DialogHeader><DialogTitle>{editPointId ? "Edit Duty Point" : "Add Duty Point"}</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Name</Label>
              <Input value={pointName} onChange={(e) => setPointName(e.target.value)} placeholder="e.g. Block A" />
            </div>
            <div className="space-y-2">
              <Label>Gender restriction</Label>
              <Select value={pointGender} onValueChange={setPointGender}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="any">Any prefect</SelectItem>
                  <SelectItem value="male">Boys only (e.g. Boys Toilet)</SelectItem>
                  <SelectItem value="female">Girls only (e.g. Girls Toilet)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter><Button onClick={savePoint}>{editPointId ? "Update" : "Add"}</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Team dialog */}
      <Dialog open={teamDlg} onOpenChange={setTeamDlg}>
        <DialogContent>
          <DialogHeader><DialogTitle>{editTeamId ? "Edit Team" : "Add Team"}</DialogTitle></DialogHeader>
          <div className="space-y-2">
            <Label>Name</Label>
            <Input value={teamName} onChange={(e) => setTeamName(e.target.value)} placeholder="e.g. Team C" />
          </div>
          <DialogFooter><Button onClick={saveTeam}>{editTeamId ? "Update" : "Add"}</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Assignment dialog */}
      <Dialog open={assignDlg} onOpenChange={setAssignDlg}>
        <DialogContent>
          <DialogHeader><DialogTitle>{editAssignId ? "Edit Assignment" : "Add Assignment"}</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Duty Point</Label>
              <Select value={aPointId} onValueChange={(v) => { setAPointId(v); /* if current prefect not eligible, clear */ if (aPrefectId && !genderOk(aPrefectId, v)) setAPrefectId(""); }}>
                <SelectTrigger><SelectValue placeholder="Select duty point" /></SelectTrigger>
                <SelectContent>
                  {points.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name}{p.gender_restriction ? ` · ${p.gender_restriction === "male" ? "Boys only" : "Girls only"}` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Prefect {aPointId && point(aPointId)?.gender_restriction && (
                <span className="ml-1 text-xs text-muted-foreground">(filtered to {point(aPointId)?.gender_restriction === "male" ? "boys" : "girls"})</span>
              )}</Label>
              <Select value={aPrefectId} onValueChange={setAPrefectId}>
                <SelectTrigger><SelectValue placeholder="Select prefect" /></SelectTrigger>
                <SelectContent>
                  {(aPointId ? eligiblePrefects(aPointId) : prefects).map((p) => (
                    <SelectItem key={p.user_id} value={p.user_id}>
                      {(p.full_name || p.email)}{p.gender ? ` · ${p.gender === "male" ? "M" : "F"}` : ""}{p.prefect_title && p.prefect_title !== "prefect" ? ` · ${p.prefect_title.replace(/_/g, " ")}` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Day</Label>
              <Select value={aWeekday} onValueChange={setAWeekday}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {DAYS.map((d) => <SelectItem key={d.n} value={String(d.n)}>{d.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter className="gap-2">
            {editAssignId && (
              <Button variant="destructive" onClick={() => deleteAssignment(editAssignId)}>
                <Trash2 className="mr-2 h-4 w-4" /> Remove
              </Button>
            )}
            <Button onClick={saveAssignment}>{editAssignId ? "Update" : "Add"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add Member dialog */}
      <Dialog open={memberDlg} onOpenChange={setMemberDlg}>
        <DialogContent className="max-h-[90vh] max-h-[90dvh] w-[calc(100vw-2rem)] sm:max-w-lg overflow-hidden flex flex-col p-0 gap-0">
          <DialogHeader className="px-6 pt-6 pb-2 shrink-0">
            <DialogTitle>Add Team Member</DialogTitle>
          </DialogHeader>
          <div className="flex-1 min-h-0 overflow-y-auto px-6 py-2 space-y-4">
            <p className="text-sm text-muted-foreground">
              Pick a prefect from User Management to add to this team. Once 12 (or however many) names are added, use <strong>Auto-fill</strong> to place them at the correct duty points.
            </p>
            <div className="space-y-2">
              <Label>Prefect</Label>
              <Select value={memberPickId} onValueChange={setMemberPickId}>
                <SelectTrigger><SelectValue placeholder="Select prefect" /></SelectTrigger>
                <SelectContent className="max-h-[50vh] max-h-[50dvh]">
                  {prefects
                    .filter((p) => !teamMembers.some((m) => m.prefect_id === p.user_id))
                    .map((p) => (
                      <SelectItem key={p.user_id} value={p.user_id}>
                        {(p.full_name || p.email)}
                        {p.gender ? ` · ${p.gender === "male" ? "M" : "F"}` : " · gender unset"}
                        {p.prefect_title && p.prefect_title !== "prefect" ? ` · ${p.prefect_title.replace(/_/g, " ")}` : ""}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
              {prefects.filter((p) => !p.gender).length > 0 && (
                <p className="text-xs text-muted-foreground">
                  Tip: set each prefect's gender in <strong>User Management → Prefects</strong> so toilet duties are placed correctly.
                </p>
              )}
            </div>
          </div>
          <DialogFooter className="px-6 pb-6 pt-3 shrink-0 gap-2 border-t bg-background">
            <Button variant="outline" onClick={() => setMemberDlg(false)}>Close</Button>
            <Button onClick={async () => { await addMember(); }}>
              <Plus className="mr-2 h-4 w-4" /> Add to team
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
