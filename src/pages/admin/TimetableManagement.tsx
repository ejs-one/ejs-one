import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { CalendarDays, Plus, Trash2 } from "lucide-react";
import { WEEKDAYS, type TimetableEntry } from "@/lib/timetable";
import { formatTimeRange } from "@/lib/periodTime";

interface PeriodRow {
  id: string;
  name: string;
  sort_order: number;
  start_time: string | null;
  end_time: string | null;
  is_roll_call: boolean;
}
interface TeacherOption { userId: string; fullName: string; email: string }
interface Named { id: string; name: string }

const ENTRY_SELECT = "id, teacher_id, period_id, class_id, subject_id, weekday";

/**
 * Weekly timetable editor: pick a teacher, then click a period×day slot to
 * set the class and subject they teach then. The period register reads these
 * rows to auto-select the right register for the current time.
 */
export default function TimetableManagement() {
  const { toast } = useToast();

  const [teachers, setTeachers] = useState<TeacherOption[]>([]);
  const [teacherId, setTeacherId] = useState("");
  const [periods, setPeriods] = useState<PeriodRow[]>([]);
  const [allClasses, setAllClasses] = useState<Named[]>([]);
  const [allSubjects, setAllSubjects] = useState<Named[]>([]);
  const [pairs, setPairs] = useState<{ class_id: string; subject_id: string }[]>([]);
  const [entries, setEntries] = useState<TimetableEntry[]>([]);
  const [loading, setLoading] = useState(true);

  // Slot dialog
  const [open, setOpen] = useState(false);
  const [cell, setCell] = useState<{ periodId: string; weekday: number } | null>(null);
  const [entryId, setEntryId] = useState<string | null>(null);
  const [classId, setClassId] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    (async () => {
      const [{ data: ur }, { data: p }, { data: cl }, { data: subj }] = await Promise.all([
        supabase.from("user_roles").select("user_id").eq("role", "teacher"),
        supabase.from("periods").select("id, name, sort_order, start_time, end_time, is_roll_call").order("sort_order"),
        supabase.from("classes").select("id, name").order("sort_order"),
        supabase.from("subjects").select("id, name").order("name"),
      ]);
      const ids = (ur || []).map((r) => r.user_id);
      let list: TeacherOption[] = [];
      if (ids.length > 0) {
        const { data: prof } = await supabase.from("profiles").select("user_id, full_name, email").in("user_id", ids);
        list = (prof || [])
          .map((x) => ({ userId: x.user_id, fullName: x.full_name || "Unknown", email: x.email || "" }))
          .sort((a, b) => a.fullName.localeCompare(b.fullName));
      }
      setTeachers(list);
      setPeriods(((p || []) as PeriodRow[]));
      setAllClasses((cl || []) as Named[]);
      setAllSubjects((subj || []) as Named[]);
      setLoading(false);
    })();
  }, []);

  const loadEntries = async (tid: string) => {
    const { data } = await supabase.from("timetable_entries").select(ENTRY_SELECT).eq("teacher_id", tid);
    setEntries((data || []) as TimetableEntry[]);
  };

  useEffect(() => {
    if (!teacherId) { setEntries([]); setPairs([]); return; }
    (async () => {
      const [{ data: cst }] = await Promise.all([
        supabase.from("class_subject_teachers").select("class_id, subject_id").eq("teacher_id", teacherId),
        loadEntries(teacherId),
      ]);
      setPairs(cst || []);
    })();
  }, [teacherId]);

  // Classes this teacher actually teaches (falls back to every class when no
  // subject assignments exist yet, so a timetable can still be built).
  const classOptions = useMemo(() => {
    if (pairs.length === 0) return allClasses;
    const ids = new Set(pairs.map((p) => p.class_id));
    return allClasses.filter((c) => ids.has(c.id));
  }, [pairs, allClasses]);

  function subjectOptionsFor(cid: string): Named[] {
    if (!cid) return allSubjects;
    const ids = new Set(pairs.filter((p) => p.class_id === cid).map((p) => p.subject_id));
    if (ids.size === 0) return allSubjects;
    return allSubjects.filter((s) => ids.has(s.id));
  }

  // Lesson periods only: registration/roll-call is the daily register's job
  // (and the "extra" slot is picked as multi-class, not timetabled).
  const lessonPeriods = periods.filter(
    (p) => !(p.is_roll_call || p.name.toLowerCase().includes("registration")),
  );

  function openCell(periodId: string, weekday: number) {
    const existing = entries.find((e) => e.period_id === periodId && e.weekday === weekday);
    const cid = existing?.class_id ?? classOptions[0]?.id ?? "";
    setCell({ periodId, weekday });
    setEntryId(existing?.id ?? null);
    setClassId(cid);
    setSubjectId(existing?.subject_id ?? subjectOptionsFor(cid)[0]?.id ?? "");
    setOpen(true);
  }

  function onClassChange(cid: string) {
    setClassId(cid);
    const opts = subjectOptionsFor(cid);
    if (!opts.some((s) => s.id === subjectId)) setSubjectId(opts[0]?.id || "");
  }

  async function save() {
    if (!teacherId || !cell) return;
    if (!classId) { toast({ title: "Choose a class", variant: "destructive" }); return; }
    if (!subjectId) { toast({ title: "Choose a subject", variant: "destructive" }); return; }
    setSaving(true);

    // A class sits in one lesson at a time — check first so the message is
    // human rather than a constraint name.
    const { data: clash } = await supabase
      .from("timetable_entries")
      .select("id, teacher_id")
      .eq("class_id", classId)
      .eq("period_id", cell.periodId)
      .eq("weekday", cell.weekday)
      .neq("teacher_id", teacherId)
      .limit(1);
    if ((clash || []).length > 0) {
      setSaving(false);
      const other = teachers.find((t) => t.userId === clash![0].teacher_id);
      toast({
        title: "Class is already timetableized",
        description: `That class already has ${other ? other.fullName + " " : ""}at this time. Change that lesson first.`,
        variant: "destructive",
      });
      return;
    }

    // One lesson per teacher per slot: replace whatever was there before.
    await supabase
      .from("timetable_entries")
      .delete()
      .eq("teacher_id", teacherId)
      .eq("period_id", cell.periodId)
      .eq("weekday", cell.weekday);

    const { error } = await supabase.from("timetable_entries").insert({
      teacher_id: teacherId,
      period_id: cell.periodId,
      class_id: classId,
      subject_id: subjectId,
      weekday: cell.weekday,
    });
    setSaving(false);
    if (error) { toast({ title: "Error", description: error.message, variant: "destructive" }); return; }
    toast({ title: entryId ? "Lesson updated" : "Lesson added" });
    setOpen(false);
    await loadEntries(teacherId);
  }

  async function removeEntry() {
    if (!entryId || !teacherId) return;
    await supabase.from("timetable_entries").delete().eq("id", entryId);
    toast({ title: "Lesson removed" });
    setOpen(false);
    await loadEntries(teacherId);
  }

  const cellPeriod = cell ? periods.find((p) => p.id === cell.periodId) : undefined;
  const cellDay = cell ? WEEKDAYS.find((d) => d.value === cell.weekday) : undefined;

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold">Teacher Timetables</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Set each teacher's weekly lessons. The period register reads this and auto-selects the
          class and subject a teacher is in at the current time — pick a teacher below, then click
          a slot to fill it in.
        </p>
      </div>

      <Card className="mb-5 shadow-sm">
        <CardContent className="pt-6">
          <div className="max-w-md space-y-1.5">
            <Label className="text-xs font-medium">Teacher</Label>
            <Select value={teacherId} onValueChange={setTeacherId}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder={loading ? "Loading…" : "Select a teacher"} />
              </SelectTrigger>
              <SelectContent>
                {teachers.map((t) => (
                  <SelectItem key={t.userId} value={t.userId}>
                    {t.fullName}{t.email ? ` — ${t.email}` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {teachers.length === 0 && !loading && (
              <p className="text-xs text-muted-foreground">No teacher accounts found yet.</p>
            )}
          </div>
        </CardContent>
      </Card>

      {teacherId && (
        <Card className="shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center justify-between gap-2 text-base">
              <span className="flex items-center gap-2">
                <CalendarDays className="h-4 w-4 text-primary" />
                Weekly timetable
              </span>
              <span className="text-sm font-normal text-muted-foreground">
                {entries.length} lesson{entries.length === 1 ? "" : "s"} configured
              </span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {lessonPeriods.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No lesson periods yet.{" "}
                <Link to="/admin/periods" className="text-primary hover:underline">
                  Set up periods and their times
                </Link>{" "}
                first — the register auto-selects the current period from them.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[680px] border-collapse text-sm">
                  <thead>
                    <tr className="border-b">
                      <th className="p-2 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        Period
                      </th>
                      {WEEKDAYS.map((d) => (
                        <th key={d.value} className="p-2 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                          {d.short}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {lessonPeriods.map((p) => (
                      <tr key={p.id} className="border-b last:border-0">
                        <td className="p-2 align-top">
                          <div className="font-medium">{p.name}</div>
                          <div className="text-xs text-muted-foreground">
                            {formatTimeRange(p.start_time, p.end_time)}
                          </div>
                        </td>
                        {WEEKDAYS.map((d) => {
                          const entry = entries.find((e) => e.period_id === p.id && e.weekday === d.value);
                          const cls = entry ? allClasses.find((c) => c.id === entry.class_id)?.name : undefined;
                          const sub = entry ? allSubjects.find((s) => s.id === entry.subject_id)?.name : undefined;
                          return (
                            <td key={d.value} className="p-1.5 align-top">
                              {entry ? (
                                <button
                                  type="button"
                                  onClick={() => openCell(p.id, d.value)}
                                  className="w-full rounded-md border border-primary/20 bg-primary/5 px-2 py-1.5 text-left transition-colors hover:bg-primary/10"
                                  title="Edit lesson"
                                >
                                  <span className="block truncate text-xs font-semibold">{cls || "Class"}</span>
                                  <span className="block truncate text-xs text-muted-foreground">{sub || "Subject"}</span>
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => openCell(p.id, d.value)}
                                  className="flex w-full items-center justify-center rounded-md border border-dashed px-2 py-1.5 text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary"
                                  title={`Add lesson — ${d.long}`}
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="mt-3 text-xs text-muted-foreground">
              One lesson per teacher and per class in any slot. Registration and extra lessons stay
              on the daily register flow and are not timetabled here.
            </p>
          </CardContent>
        </Card>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {entryId ? "Edit lesson" : "Add lesson"}
              {cellDay ? ` — ${cellDay.long}` : ""}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            {cellPeriod && (
              <p className="text-sm text-muted-foreground">
                {cellPeriod.name}
                {cellPeriod.start_time && cellPeriod.end_time
                  ? ` (${formatTimeRange(cellPeriod.start_time, cellPeriod.end_time)})`
                  : ""}
              </p>
            )}
            <div className="space-y-2">
              <Label>Class</Label>
              <Select value={classId} onValueChange={onClassChange}>
                <SelectTrigger className="w-full"><SelectValue placeholder="Select class" /></SelectTrigger>
                <SelectContent>
                  {classOptions.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                </SelectContent>
              </Select>
              {pairs.length === 0 && (
                <p className="text-xs text-muted-foreground">
                  No subject assignments for this teacher yet — showing all classes and subjects.
                  Assign subjects in Teacher Assignment for tighter options.
                </p>
              )}
            </div>
            <div className="space-y-2">
              <Label>Subject</Label>
              <Select value={subjectId} onValueChange={setSubjectId}>
                <SelectTrigger className="w-full"><SelectValue placeholder="Select subject" /></SelectTrigger>
                <SelectContent>
                  {subjectOptionsFor(classId).map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="flex gap-2">
              {entryId && (
                <Button variant="destructive" onClick={removeEntry} className="gap-1.5">
                  <Trash2 className="h-4 w-4" /> Remove
                </Button>
              )}
              <Button onClick={save} className="flex-1" disabled={saving}>
                {saving ? "Saving..." : "Save"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
