import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { Link2, Search, CheckCircle2 } from "lucide-react";

type Tables = Database["public"]["Tables"];
type Enrolled = Tables["enrolled_learners"]["Row"];
type Student = Tables["students"]["Row"];

interface StudentOption {
  id: string;
  label: string;
  grade: string;
  surname: string;
  first: string;
}

/** Grade implied by a register class name ("8A" -> "8"). */
function gradeOfClass(className: string | null | undefined): string {
  const m = (className ?? "").match(/^(\d+)/);
  return m ? m[1] : "";
}

/**
 * Connect an admissions record to the register.
 *
 * Parents are linked to `students` (register); fee balances hang off
 * `enrolled_learners` (admissions). The migration matched 204 of them by name
 * and grade; the rest need a person to say which is which. Until a learner is
 * linked here, a parent linked to that learner sees no balance at all — the
 * fees page comes back empty for them.
 */
export default function LearnerLinks() {
  const { toast } = useToast();
  const [enrolled, setEnrolled] = useState<Enrolled[]>([]);
  const [options, setOptions] = useState<StudentOption[]>([]);
  const [linkedCount, setLinkedCount] = useState(0);
  const [picks, setPicks] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [openId, setOpenId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [unlinkedRes, allEnrolledRes, studentsRes, classesRes] = await Promise.all([
      supabase.from("enrolled_learners").select("*").is("student_id", null).order("surname"),
      supabase.from("enrolled_learners").select("id").not("student_id", "is", null),
      supabase.from("students").select("id, first_name, last_name, full_name, class_id"),
      supabase.from("classes").select("id, name"),
    ]);

    const classNames = new Map((classesRes.data ?? []).map((c) => [c.id, c.name as string]));
    setEnrolled((unlinkedRes.data ?? []) as Enrolled[]);
    setLinkedCount(allEnrolledRes.data?.length ?? 0);
    setOptions(
      (studentsRes.data ?? []).map((s) => {
        const className = s.class_id ? (classNames.get(s.class_id) ?? null) : null;
        return {
          id: s.id,
          label: `${s.full_name || `${s.first_name} ${s.last_name}`}${className ? ` (${className})` : ""}`,
          grade: gradeOfClass(className),
          surname: (s.last_name ?? "").toLowerCase(),
          first: (s.first_name ?? "").toLowerCase(),
        };
      }),
    );
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  /**
   * Candidates for one learner, best first: same surname, then same first
   * name, then same grade, then everyone else alphabetically. The office
   * usually confirms a match in two taps rather than scrolling a list.
   *
   * Computed once per learner when the data changes. Sorting the whole student
   * list on every render — for every unlinked row — was what made this page
   * grind, and the dropdown items are only built for the one select that is
   * actually open.
   */
  const candidatesById = useMemo(() => {
    const byLearner: Record<string, StudentOption[]> = {};
    for (const el of enrolled) {
      const surname = (el.surname ?? "").toLowerCase();
      const first = (el.first_name ?? "").toLowerCase();
      const grade = el.current_grade ?? "";
      byLearner[el.id] = [...options].sort((a, b) => {
        const score = (o: StudentOption) => {
          let s = 0;
          if (o.surname === surname) s -= 100;
          else if (surname && o.surname.startsWith(surname.slice(0, 3))) s -= 40;
          if (o.first === first) s -= 50;
          if (grade && o.grade === grade) s -= 20;
          return s;
        };
        return score(a) - score(b) || a.label.localeCompare(b.label);
      });
    }
    return byLearner;
  }, [enrolled, options]);

  const shown = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return enrolled;
    return enrolled.filter(
      (e) =>
        (e.surname ?? "").toLowerCase().includes(q) ||
        (e.first_name ?? "").toLowerCase().includes(q) ||
        (e.account_no ?? "").toLowerCase().includes(q) ||
        (e.id_number ?? "").toLowerCase().includes(q),
    );
  }, [enrolled, filter]);

  async function link(el: Enrolled) {
    const studentId = picks[el.id];
    if (!studentId) return;
    setSaving(el.id);
    const { error } = await supabase
      .from("enrolled_learners")
      .update({ student_id: studentId })
      .eq("id", el.id);
    setSaving(null);
    if (error) {
      toast({ title: "Could not link learner", description: error.message, variant: "destructive" });
      return;
    }
    toast({ title: "Learner linked", description: `${el.surname} ${el.first_name} can now show a fee balance to their parent.` });
    setPicks((p) => {
      const next = { ...p };
      delete next[el.id];
      return next;
    });
    void load();
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Link learners</h1>
        <p className="text-sm text-muted-foreground">
          Connect an admissions record to the register so a parent can see that child's fee balance.
          {linkedCount > 0 && <> {linkedCount} of {linkedCount + enrolled.length} are already linked.</>}
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Search className="h-4 w-4" /> Find a learner
          </CardTitle>
          <CardDescription>
            Filter by surname, first name, fee account number or ID number.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Input
            placeholder="Search unlinked learners…"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Link2 className="h-4 w-4" /> Unlinked admissions records
            {enrolled.length > 0 && <Badge>{enrolled.length}</Badge>}
          </CardTitle>
          <CardDescription>
            A parent sees no balance for an unlinked learner. Pick the matching register record.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : shown.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {enrolled.length === 0
                ? "Every admissions record is linked. Nothing to do here."
                : "No learner matches that filter."}
            </p>
          ) : (
            <div className="max-h-[60vh] overflow-y-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Admissions record</TableHead>
                    <TableHead>Grade</TableHead>
                    <TableHead>Account</TableHead>
                    <TableHead>Register record</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {shown.map((el) => (
                    <TableRow key={el.id}>
                      <TableCell>
                        <p className="font-medium">{el.surname} {el.first_name}</p>
                        {el.id_number && (
                          <p className="text-xs text-muted-foreground">ID {el.id_number}</p>
                        )}
                      </TableCell>
                      <TableCell>{el.current_grade || "—"}</TableCell>
                      <TableCell>{el.account_no || "—"}</TableCell>
                      <TableCell className="min-w-[18rem]">
                        <Select
                          value={picks[el.id] ?? ""}
                          onOpenChange={(o) => setOpenId(o ? el.id : null)}
                          onValueChange={(v) => setPicks((p) => ({ ...p, [el.id]: v }))}
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Choose the register record…" />
                          </SelectTrigger>
                          <SelectContent>
                            {openId === el.id
                              ? (candidatesById[el.id] ?? []).map((o) => (
                                  <SelectItem key={o.id} value={o.id}>
                                    {o.label}
                                  </SelectItem>
                                ))
                              : null}
                          </SelectContent>
                        </Select>
                      </TableCell>
                      <TableCell>
                        <Button
                          size="sm"
                          disabled={!picks[el.id] || saving === el.id}
                          onClick={() => void link(el)}
                        >
                          <CheckCircle2 className="mr-2 h-4 w-4" />
                          Link
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}