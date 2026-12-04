import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { CheckCircle2, FileText } from "lucide-react";

// Derived from the generated schema rather than written out by hand. The status is
// narrowed locally because the column is a text CHECK, which the generator cannot
// know, and a queue that rendered an unexpected status as "noted" would be the
// wrong kind of optimistic.
type Tables = Database["public"]["Tables"];

type AbsenceReport = Tables["absence_reports"]["Row"] & {
  status: ReportStatus;
};
type Account = Pick<Tables["profiles"]["Row"], "id" | "email" | "full_name">;
type Learner = Pick<Tables["students"]["Row"], "id" | "full_name" | "class_id">;
type ReportStatus = "pending" | "noted";

function waitedFor(iso: string): string {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min`;
  const hrs = Math.round(mins / 60);
  if (hrs < 48) return `${hrs} hr`;
  return `${Math.round(hrs / 24)} days`;
}

function onDay(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

/**
 * The office queue for parent-submitted absence reports.
 *
 * A report is a parent's explanation of a specific day. It is information for a
 * human to act on, not a change to the register — acknowledging it records that
 * someone saw it, which is the whole point of the queue. A report nobody
 * acknowledges is a message into the void.
 */
export default function AbsenceReports() {
  const { toast } = useToast();
  const [reports, setReports] = useState<AbsenceReport[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [learners, setLearners] = useState<Learner[]>([]);
  const [classNames, setClassNames] = useState<Record<string, string>>({});
  // SMS state per (learner, day): 'sent' a text actually went out, 'suppressed'
  // the parent reported first so the daily batch will skip them. Keyed by
  // student_id|date because that pair is the whole question being answered.
  const [smsByDay, setSmsByDay] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [repRes, accRes, stuRes, clsRes] = await Promise.all([
      supabase.from("absence_reports").select("*").order("created_at", { ascending: false }),
      supabase.from("profiles").select("id, email, full_name"),
      supabase.from("students").select("id, full_name, class_id"),
      supabase.from("classes").select("id, name"),
    ]);

    if (repRes.error) toast({ title: "Could not load reports", description: repRes.error.message, variant: "destructive" });
    if (stuRes.error) toast({ title: "Could not load learners", description: stuRes.error.message, variant: "destructive" });
    const repRows = (repRes.data ?? []) as AbsenceReport[];
    setReports(repRows);
    setAccounts((accRes.data ?? []) as Account[]);
    setLearners((stuRes.data ?? []) as Learner[]);
    setClassNames(Object.fromEntries(((clsRes.data ?? []) as { id: string; name: string }[]).map((c) => [c.id, c.name])));

    // What did or will happen to the family's SMS for those exact days.
    const studentIds = [...new Set(repRows.map((r) => r.student_id))];
    const dates = [...new Set(repRows.map((r) => r.report_date))];
    if (studentIds.length > 0 && dates.length > 0) {
      const { data: smsRows } = await supabase
        .from("sms_logs")
        .select("student_id, sent_date, kind")
        .in("student_id", studentIds)
        .in("sent_date", dates);
      setSmsByDay(
        Object.fromEntries(
          (smsRows ?? []).map((s) => [`${s.student_id}|${s.sent_date}`, s.kind]),
        ),
      );
    } else {
      setSmsByDay({});
    }
    setLoading(false);
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const byId = useMemo(() => {
    const acc = new Map(accounts.map((a) => [a.id, a]));
    const stu = new Map(learners.map((s) => [s.id, s]));
    return { acc, stu };
  }, [accounts, learners]);

  const pending = reports.filter((r) => r.status === "pending");
  const noted = reports.filter((r) => r.status === "noted").slice(0, 25);

  // Refetch while anything is outstanding. An officer works through a queue, and a
  // second officer acknowledging the top row should not leave the first looking at
  // a stale card they are about to click. Stops once the queue is empty.
  useEffect(() => {
    if (pending.length === 0) return;
    const t = setInterval(() => void load(), 30000);
    return () => clearInterval(t);
  }, [pending.length, load]);

  async function note(report: AbsenceReport) {
    setWorking(report.id);
    // Goes through the database function rather than an UPDATE. The function is
    // what writes the audit fields — who acknowledged it, when — and what refuses a
    // report that is already noted. An UPDATE from here would bypass all of it.
    const { error } = await supabase.rpc("review_absence_report", {
      p_report_id: report.id,
      p_status: "noted",
    });
    setWorking(null);
    if (error) {
      toast({ title: "Could not acknowledge", description: error.message, variant: "destructive" });
      return;
    }
    toast({
      title: "Noted",
      description: `${byId.stu.get(report.student_id)?.full_name ?? "The learner"} — ${onDay(report.report_date)}.`,
    });
    void load();
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Absence reports</h1>
        <p className="text-sm text-muted-foreground">
          What parents said about a specific day. Acknowledging a report records that someone here saw it.
          It does not change the attendance record.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileText className="h-5 w-5" /> Waiting for the office
            {pending.length > 0 && <Badge>{pending.length}</Badge>}
          </CardTitle>
          <CardDescription>
            A parent's explanation of an absence. Read it, then acknowledge it so the parent knows it was seen.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : pending.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing waiting. New reports appear here.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Learner</TableHead>
                  <TableHead>Day</TableHead>
                  <TableHead>What the parent said</TableHead>
                  <TableHead>Reported</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pending.map((r) => {
                  const learner = byId.stu.get(r.student_id);
                  const parent = byId.acc.get(r.parent_id);
                  const sms = smsByDay[`${r.student_id}|${r.report_date}`];
                  return (
                    <TableRow key={r.id}>
                      <TableCell className="font-medium">
                        {learner?.full_name ?? "—"}
                        {learner?.class_id && (
                          <span className="block text-xs font-normal text-muted-foreground">
                            {classNames[learner.class_id] ?? ""}
                          </span>
                        )}
                      </TableCell>
                      <TableCell>
                        {onDay(r.report_date)}
                        {sms === "suppressed" && (
                          <span className="block text-xs text-muted-foreground">
                            No absence SMS — parent reported first
                          </span>
                        )}
                        {sms === "sent" && (
                          <span className="block text-xs text-muted-foreground">
                            Absence SMS already sent that day
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="max-w-md">
                        <span className="line-clamp-2">{r.reason}</span>
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {parent?.full_name ?? parent?.email ?? "—"}
                        <span className="block text-xs">{waitedFor(r.created_at)}</span>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button size="sm" onClick={() => void note(r)} disabled={working === r.id}>
                          <CheckCircle2 className="mr-1 h-4 w-4" />
                          {working === r.id ? "…" : "Noted"}
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {noted.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Noted</CardTitle>
            <CardDescription>Reports the office has acknowledged. The most recent twenty-five.</CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Learner</TableHead>
                  <TableHead>Day</TableHead>
                  <TableHead>What the parent said</TableHead>
                  <TableHead>Noted by</TableHead>
                  <TableHead>When</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {noted.map((r) => {
                  const learner = byId.stu.get(r.student_id);
                  const reviewer = byId.acc.get(r.reviewed_by ?? "");
                  return (
                    <TableRow key={r.id}>
                      <TableCell className="font-medium">{learner?.full_name ?? "—"}</TableCell>
                      <TableCell>{onDay(r.report_date)}</TableCell>
                      <TableCell className="max-w-md">
                        <span className="line-clamp-2">{r.reason}</span>
                      </TableCell>
                      <TableCell>{reviewer?.full_name ?? reviewer?.email ?? "—"}</TableCell>
                      <TableCell className="text-muted-foreground">
                        {r.reviewed_at ? waitedFor(r.reviewed_at) : "—"}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
