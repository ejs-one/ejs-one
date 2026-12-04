import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { CheckCircle2, Link2, UserCheck, XCircle } from "lucide-react";

// Derived from the generated schema rather than written out by hand. The status is
// narrowed locally because the column is a text CHECK, which the generator cannot
// know, and a decision screen that renders an unexpected status as "approved" would
// be the wrong kind of optimistic.
type Tables = Database["public"]["Tables"];

type LinkRequest = Tables["parent_link_requests"]["Row"] & {
  // The column is a text CHECK, which the generator cannot see, so the three legal
  // values are restated here. A screen that rendered an unexpected status as
  // "approved" would be the wrong kind of optimistic.
  status: RequestStatus;
};
type Account = Pick<Tables["profiles"]["Row"], "id" | "email" | "full_name" | "account_status">;
type Learner = Pick<
  Tables["students"]["Row"],
  "id" | "full_name" | "first_name" | "last_name" | "student_number" | "class_id" | "parent_phone"
>;
type RequestStatus = "pending" | "approved" | "rejected";

/** Only the last four digits. The deciding officer has the roll in front of them. */
function maskPhone(raw: string | null): string {
  if (!raw) return "—";
  const digits = raw.replace(/\D/g, "");
  return digits.length >= 4 ? `•••• ${digits.slice(-4)}` : raw;
}

/** Compares the number a parent claimed against the number on file, last four only. */
function sameNumber(a: string | null, b: string | null): boolean | null {
  if (!a || !b) return null;
  const norm = (v: string) => v.replace(/\D/g, "").replace(/^27/, "0").slice(-9);
  return norm(a) === norm(b);
}

function waitedFor(iso: string): string {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min`;
  const hrs = Math.round(mins / 60);
  if (hrs < 48) return `${hrs} hr`;
  return `${Math.round(hrs / 24)} days`;
}

export default function ParentLinkRequests() {
  const { toast } = useToast();
  const [requests, setRequests] = useState<LinkRequest[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [learners, setLearners] = useState<Learner[]>([]);
  const [classNames, setClassNames] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<LinkRequest | null>(null);
  const [reason, setReason] = useState("");

  // Fetched as separate queries and joined in JS, rather than with PostgREST
  // embeds. Four flat reads over a school this size are cheap, and this keeps the
  // shape independent of the generated foreign key names — which is also why the
  // comment on the type above is worth having.
  const load = useCallback(async () => {
    const [reqRes, accRes, stuRes, clsRes] = await Promise.all([
      supabase.from("parent_link_requests").select("*").order("created_at", { ascending: false }),
      supabase.from("profiles").select("id, email, full_name, account_status"),
      supabase
        .from("students")
        .select("id, full_name, first_name, last_name, student_number, class_id, parent_phone"),
      supabase.from("classes").select("id, name"),
    ]);

    if (reqRes.error) toast({ title: "Could not load requests", description: reqRes.error.message, variant: "destructive" });
    if (stuRes.error) toast({ title: "Could not load learners", description: stuRes.error.message, variant: "destructive" });
    setRequests((reqRes.data ?? []) as LinkRequest[]);
    setAccounts((accRes.data ?? []) as Account[]);
    setLearners((stuRes.data ?? []) as Learner[]);
    setClassNames(Object.fromEntries(((clsRes.data ?? []) as { id: string; name: string }[]).map((c) => [c.id, c.name])));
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

  const pending = requests.filter((r) => r.status === "pending");
  const decided = requests.filter((r) => r.status !== "pending").slice(0, 25);

  // Refetch while anything is outstanding. An office officer works through a
  // queue, and a second officer approving the top row should not leave the first
  // looking at a stale card they are about to click. Stops once the queue is empty
  // rather than polling for the life of the page.
  useEffect(() => {
    if (pending.length === 0) return;
    const t = setInterval(() => void load(), 30000);
    return () => clearInterval(t);
  }, [pending.length, load]);

  async function decide(req: LinkRequest, decision: "approved" | "rejected", why?: string) {
    setWorking(req.id);
    // Every decision goes through the database function rather than an UPDATE.
    // The function is what writes the audit fields — who decided, when, by which
    // channel — and what refuses a rejection with no reason. An UPDATE from here
    // would bypass all of it.
    const { error } = await supabase.rpc("decide_parent_link_request", {
      request_id: req.id,
      decision,
      reason: why ?? null,
    });
    setWorking(null);
    if (error) {
      toast({ title: "Could not save that decision", description: error.message, variant: "destructive" });
      return;
    }
    toast({
      title: decision === "approved" ? "Linked" : "Request rejected",
      description:
        decision === "approved"
          ? `${byId.stu.get(req.student_id)?.full_name ?? "The learner"} can now be seen by this parent.`
          : "The parent can see the reason and try again.",
    });
    setRejecting(null);
    setReason("");
    void load();
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Parent–learner links</h1>
        <p className="text-sm text-muted-foreground">
          A parent claims a learner using the contact number the school holds. Approving here gives that
          account read-only access to the learner's attendance, announcements and events.
        </p>
      </div>

      <DirectLink onLinked={() => void load()} />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <UserCheck className="h-5 w-5" /> Waiting for a decision
            {pending.length > 0 && <Badge>{pending.length}</Badge>}
          </CardTitle>
          <CardDescription>
            Check the learner's number on file against the one the parent gave, then approve or reject.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : pending.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing waiting.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Learner</TableHead>
                  <TableHead>Parent account</TableHead>
                  <TableHead>Number on file</TableHead>
                  <TableHead>Code</TableHead>
                  <TableHead>Waiting</TableHead>
                  <TableHead className="text-right">Decision</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pending.map((r) => {
                  const learner = byId.stu.get(r.student_id);
                  const account = byId.acc.get(r.parent_id);
                  const match = sameNumber(r.evidence_phone, learner?.parent_phone ?? null);
                  const nameMismatch =
                    r.learner_name && learner && r.learner_name.trim().toLowerCase() !== learner.full_name.trim().toLowerCase();
                  const notApproved = account?.account_status && account.account_status !== "approved";

                  return (
                    <TableRow key={r.id}>
                      <TableCell>
                        <div className="font-medium">{learner?.full_name ?? r.learner_name ?? "Unknown learner"}</div>
                        <div className="text-xs text-muted-foreground">
                          {learner?.student_number ?? r.evidence_student_number ?? "—"}
                          {learner?.class_id && classNames[learner.class_id]
                            ? ` · ${classNames[learner.class_id]}`
                            : ""}
                        </div>
                        {nameMismatch && (
                          <div className="mt-1 text-xs text-amber-700">
                            Parent called this learner “{r.learner_name}”
                          </div>
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="text-sm">{account?.email ?? r.parent_id}</div>
                        <div className="text-xs text-muted-foreground">
                          {account?.full_name || "no name on file"}
                        </div>
                        {notApproved && (
                          <Badge variant="destructive" className="mt-1">
                            account {account?.account_status}
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="font-mono text-xs">{maskPhone(learner?.parent_phone ?? null)}</div>
                        <div className="mt-1 flex items-center gap-1 text-xs">
                          {match === true ? (
                            <span className="text-emerald-700">matches what they gave</span>
                          ) : match === false ? (
                            <span className="text-red-700">differs from what they gave</span>
                          ) : (
                            <span className="text-muted-foreground">no number on file</span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {r.otp_sent_at ? (
                          <>
                            sent {waitedFor(r.otp_sent_at)}
                            {r.otp_attempts > 0 && ` · ${r.otp_attempts} wrong`}
                          </>
                        ) : (
                          "not sent"
                        )}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">{waitedFor(r.created_at)}</TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-2">
                          <Button
                            size="sm"
                            disabled={working === r.id}
                            onClick={() => void decide(r, "approved")}
                          >
                            <CheckCircle2 className="mr-1 h-4 w-4" /> Approve
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={working === r.id}
                            onClick={() => {
                              setRejecting(r);
                              setReason("");
                            }}
                          >
                            <XCircle className="mr-1 h-4 w-4" /> Reject
                          </Button>
                        </div>
                        {rejecting?.id === r.id && (
                          <div className="mt-3 text-left">
                            <Label htmlFor={`reason-${r.id}`} className="text-xs">
                              Reason shown to the parent
                            </Label>
                            <Textarea
                              id={`reason-${r.id}`}
                              className="mt-1"
                              rows={2}
                              value={reason}
                              onChange={(e) => setReason(e.target.value)}
                              placeholder="Why this cannot be linked"
                            />
                            <div className="mt-2 flex justify-end gap-2">
                              <Button size="sm" variant="ghost" onClick={() => setRejecting(null)}>
                                Cancel
                              </Button>
                              <Button
                                size="sm"
                                variant="destructive"
                                // The database refuses a reasonless rejection, so the
                                // button is disabled rather than letting the officer
                                // discover that through an error.
                                disabled={reason.trim().length === 0 || working === r.id}
                                onClick={() => void decide(r, "rejected", reason.trim())}
                              >
                                Reject with this reason
                              </Button>
                            </div>
                          </div>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Decided</CardTitle>
          <CardDescription>
            Kept as the record of why a parent does or does not have access. These cannot be deleted —
            a decision about a child's access is the audit trail, not something to tidy away.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {decided.length === 0 ? (
            <p className="text-sm text-muted-foreground">No decisions yet.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Learner</TableHead>
                  <TableHead>Parent</TableHead>
                  <TableHead>Outcome</TableHead>
                  <TableHead>Decided by</TableHead>
                  <TableHead>When</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {decided.map((r) => {
                  const learner = byId.stu.get(r.student_id);
                  const account = byId.acc.get(r.parent_id);
                  const reviewer = r.reviewed_by ? byId.acc.get(r.reviewed_by) : null;
                  return (
                    <TableRow key={r.id}>
                      <TableCell>{learner?.full_name ?? r.learner_name ?? "—"}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">{account?.email ?? "—"}</TableCell>
                      <TableCell>
                        <Badge variant={r.status === "approved" ? "default" : "secondary"}>
                          {r.status}
                        </Badge>
                        {r.status === "approved" && (
                          <div className="mt-1 text-xs text-muted-foreground">
                            {r.decision_channel === "sms" ? "proved by code sent to the number on file" : "decided here"}
                          </div>
                        )}
                        {r.status === "rejected" && r.rejection_reason && (
                          <div className="mt-1 text-xs text-muted-foreground">{r.rejection_reason}</div>
                        )}
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {r.decision_channel === "sms" ? "the parent, by SMS" : reviewer?.email ?? "—"}
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {r.reviewed_at ? new Date(r.reviewed_at).toLocaleString() : "—"}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

/**
 * Links an account straight to a learner, with no request in between.
 *
 * This is the route for a parent the self-service flow cannot serve: one whose
 * number on file is wrong, who has no handset on it, or who cannot use the app.
 * It writes the authority directly rather than a claim, so there is no decision to
 * review afterwards — which is why it is a deliberate act by staff rather than
 * something the request queue covers.
 */
function DirectLink({ onLinked }: { onLinked: () => void }) {
  const { toast } = useToast();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [learners, setLearners] = useState<Learner[]>([]);
  const [classNames, setClassNames] = useState<Record<string, string>>({});
  const [filter, setFilter] = useState("");
  const [accountQuery, setAccountQuery] = useState("");
  const [accountId, setAccountId] = useState("");
  const [studentId, setStudentId] = useState("");
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    let live = true;
    void (async () => {
      const [accRes, stuRes, clsRes] = await Promise.all([
        supabase.from("profiles").select("id, email, full_name, account_status"),
        supabase
          .from("students")
          .select("id, full_name, first_name, last_name, student_number, class_id, parent_phone")
          .order("full_name"),
        supabase.from("classes").select("id, name"),
      ]);
      // The panel can be closed while these are still in flight; without the guard
      // a late response would populate a form nobody is looking at.
      if (!live) return;
      setAccounts((accRes.data ?? []) as Account[]);
      setLearners((stuRes.data ?? []) as Learner[]);
      setClassNames(Object.fromEntries(((clsRes.data ?? []) as { id: string; name: string }[]).map((c) => [c.id, c.name])));
    })();
    return () => {
      live = false;
    };
  }, [open]);

  const needle = filter.trim().toLowerCase();
  const shown = useMemo(() => {
    if (!needle) return [];
    return learners
      .filter(
        (s) =>
          s.full_name.toLowerCase().includes(needle) ||
          s.student_number.toLowerCase().includes(needle),
      )
      .slice(0, 50);
  }, [learners, needle]);

  const chosenLearner = learners.find((s) => s.id === studentId) ?? null;
  const chosenAccount = accounts.find((a) => a.id === accountId) ?? null;

  async function link() {
    if (!chosenAccount || !chosenLearner) return;
    setBusy(true);
    // Inserted directly rather than via a request, because an officer has already
    // established the answer. 23505 is the duplicate: the link already exists.
    const { error } = await supabase
      .from("parent_students")
      .insert({ parent_id: chosenAccount.id, student_id: chosenLearner.id });
    setBusy(false);
    if (error && error.code !== "23505") {
      toast({ title: "Could not link", description: error.message, variant: "destructive" });
      return;
    }
    toast({
      title: error ? "Already linked" : "Linked",
      description: `${chosenAccount.email} can now see ${chosenLearner.full_name}.`,
    });
    setStudentId("");
    setFilter("");
    setAccountQuery("");
    setAccountId("");
    onLinked();
  }

  if (!open) {
    return (
      <Button variant="outline" onClick={() => setOpen(true)}>
        <Link2 className="mr-2 h-4 w-4" /> Link an account to a learner directly
      </Button>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Link directly</CardTitle>
        <CardDescription>
          For a parent the request flow cannot serve — a number on file that is wrong, or a handset
          nobody answers. This grants access immediately and leaves no request to review, so check the
          account is really that person's.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="link-account">Parent account</Label>
          <Input
            id="link-account"
            list="link-accounts"
            placeholder="Type an email address"
            value={accountQuery}
            onChange={(e) => {
              const next = e.target.value;
              setAccountQuery(next);
              const hit = accounts.find((a) => a.email?.toLowerCase() === next.trim().toLowerCase());
              setAccountId(hit?.id ?? "");
            }}
          />
          <datalist id="link-accounts">
            {accounts.map((a) => (
              <option key={a.id} value={a.email ?? ""} />
            ))}
          </datalist>
          {chosenAccount && (
            <p className="text-xs text-muted-foreground">
              {chosenAccount.full_name || "no name on file"}
              {chosenAccount.account_status && ` · ${chosenAccount.account_status}`}
            </p>
          )}
        </div>

        <div className="space-y-2">
          <Label htmlFor="link-learner">Learner</Label>
          <Input
            id="link-learner"
            placeholder="Name or student number"
            value={filter}
            onChange={(e) => {
              setFilter(e.target.value);
              setStudentId("");
            }}
          />
          {needle && shown.length === 0 && (
            <p className="text-xs text-muted-foreground">No learner matches that.</p>
          )}
          {shown.length > 0 && (
            <div className="max-h-56 overflow-y-auto rounded border">
              {shown.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setStudentId(s.id);
                    setFilter(s.full_name);
                  }}
                  className="flex w-full items-center justify-between border-b px-3 py-2 text-left text-sm last:border-b-0 hover:bg-muted"
                >
                  <span>{s.full_name}</span>
                  <span className="text-xs text-muted-foreground">
                    {s.student_number}
                    {s.class_id && classNames[s.class_id] ? ` · ${classNames[s.class_id]}` : ""}
                  </span>
                </button>
              ))}
            </div>
          )}
          {needle && shown.length === 50 && (
            <p className="text-xs text-muted-foreground">Showing the first 50 — refine the search.</p>
          )}
        </div>

        <div className="flex gap-2">
          <Button
            disabled={!chosenAccount || !chosenLearner || busy}
            onClick={() => void link()}
          >
            Link them
          </Button>
          <Button
            variant="ghost"
            onClick={() => {
              setOpen(false);
              setAccountQuery("");
              setAccountId("");
              setStudentId("");
              setFilter("");
            }}
          >
            Cancel
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
