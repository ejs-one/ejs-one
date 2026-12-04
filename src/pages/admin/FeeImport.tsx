import { useMemo, useRef, useState } from "react";
import * as XLSX from "xlsx";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";
import { FileUp, Upload, CheckCircle2, AlertTriangle, Loader2 } from "lucide-react";

/**
 * Import the SA-SAMS fee ledger.
 *
 * SA-SAMS exports one section per class, each with its own header row:
 *
 *   Class: 8A,,,Educator: XULU Sbusisiwe Nontokozo,,,,
 *   Surname,,,First Name,,Account No,Total Amount Owing,,Paid/Exemptions/Journals,Balance Due,
 *   BUTHELEZI,,Andiswa,,,3411,,5250.00 ,7 700.00 ,,(2450.00)
 *
 * The header row and the data rows are offset by one column (the header carries
 * an empty column the data does not), so the data is read positionally — the
 * header row is only used to detect where a section's data begins. Amounts use
 * spaces as thousand separators and parentheses for negatives.
 *
 * Data column positions in the SA-SAMS export (verified against a real file):
 *   [0] surname  [2] first name  [5] account no  [7] owing  [8] paid  [10] balance
 *
 * The parsed rows go straight into refresh_learner_balances(), which is
 * SECURITY DEFINER and callable from the browser, so no edge function is needed.
 * That function preserves payments already captured and links rows to enrolled
 * learners by account number.
 */

interface FeeRow {
  account_no: string;
  surname: string;
  first_name: string;
  grade: string;
  class_name: string;
  educator: string;
  total_owing: number;
  total_paid: number;
  source_file: string;
  warnings: string[];
}

/** "7 700.00 " -> 7700, "(2450.00)" -> -2450, "5250.00" -> 5250 */
function cleanAmount(raw: string): number | null {
  if (!raw) return null;
  let s = raw.replace(/\s+/g, "");
  let neg = false;
  if (s.startsWith("(") && s.endsWith(")")) {
    neg = true;
    s = s.slice(1, -1);
  }
  const n = parseFloat(s);
  if (Number.isNaN(n)) return null;
  return neg ? -n : n;
}

/** "Grade 08" -> "8" (the ledger stores grade as a bare number) */
function gradeNumber(label: string): string {
  const m = label.match(/(\d+)/);
  return m ? String(parseInt(m[1], 10)) : "";
}

function parseSaSamsCsv(data: ArrayBuffer | Uint8Array, fileName: string): FeeRow[] {
  const wb = XLSX.read(data, { type: "array" });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const grid = XLSX.utils.sheet_to_json<string[]>(ws, { header: 1, defval: "" });

  const rows: FeeRow[] = [];
  let grade = "";
  let className = "";
  let educator = "";
  let inData = false;

  for (const raw of grid) {
    const r = raw.map((c) => String(c ?? "").trim());
    const first = r[0] ?? "";

    const gMatch = first.match(/^Grade:\s*(.+)/i);
    if (gMatch) {
      grade = gradeNumber(gMatch[1]);
      inData = false;
      continue;
    }

    const cMatch = first.match(/^Class:\s*([^,]+)/i);
    if (cMatch) {
      className = cMatch[1].trim();
      const edCell = r.find((c) => /^Educator:/i.test(c)) ?? "";
      educator = edCell.replace(/^Educator:\s*/i, "").trim();
      inData = false;
      continue;
    }

    if (/^Surname/i.test(first) && r.some((c) => /Account\s*No/i.test(c))) {
      inData = true;
      continue;
    }

    if (!inData) continue;
    if (/^Sub\s*Total/i.test(first) || /^\*/.test(first) || /^Total Amount Owing/i.test(first)) {
      inData = false;
      continue;
    }
    if (r.every((c) => c === "")) continue;

    const surname = r[0] ?? "";
    const firstName = r[2] ?? "";
    const accountNo = r[5] ?? "";
    const owing = cleanAmount(r[7] ?? "");
    const paid = cleanAmount(r[8] ?? "");

    if (!accountNo && !surname) continue; // not a learner row

    const warnings: string[] = [];
    if (!accountNo) warnings.push("No account number");
    if (!surname) warnings.push("No surname");
    if (!firstName) warnings.push("No first name");
    if (owing === null) warnings.push("Invalid owing amount");
    if (paid === null) warnings.push("Invalid paid amount");

    rows.push({
      account_no: accountNo,
      surname,
      first_name: firstName,
      grade,
      class_name: className,
      educator,
      total_owing: owing ?? 0,
      total_paid: paid ?? 0,
      source_file: fileName,
      warnings,
    });
  }

  return rows;
}

interface ClassSummary {
  class_name: string;
  educator: string;
  learners: number;
  owing: number;
  paid: number;
  balance: number;
}

export default function FeeImport() {
  const { toast } = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState("");
  const [rows, setRows] = useState<FeeRow[]>([]);
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState<{ rows: number; linked: number } | null>(null);

  const summary = useMemo<ClassSummary[]>(() => {
    const byClass = new Map<string, ClassSummary>();
    for (const r of rows) {
      const key = r.class_name || "(no class)";
      const s = byClass.get(key) ?? {
        class_name: key,
        educator: r.educator,
        learners: 0,
        owing: 0,
        paid: 0,
        balance: 0,
      };
      s.learners += 1;
      s.owing += r.total_owing;
      s.paid += r.total_paid;
      s.balance += r.total_owing - r.total_paid;
      byClass.set(key, s);
    }
    return [...byClass.values()];
  }, [rows]);

  const totalOwing = rows.reduce((a, r) => a + r.total_owing, 0);
  const totalPaid = rows.reduce((a, r) => a + r.total_paid, 0);
  const warningCount = rows.filter((r) => r.warnings.length > 0).length;

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setParsing(true);
    setResult(null);
    try {
      const parsed = parseSaSamsCsv(await file.arrayBuffer(), file.name);
      if (parsed.length === 0) {
        toast({ title: "Nothing to import", description: "No learner rows found in that file.", variant: "destructive" });
        setRows([]);
      } else {
        setRows(parsed);
        setFileName(file.name);
      }
    } catch (err) {
      toast({ title: "Could not read file", description: err instanceof Error ? err.message : "Unknown error", variant: "destructive" });
    } finally {
      setParsing(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function runImport() {
    setImporting(true);
    setResult(null);
    try {
      const payload = rows.map((r) => ({
        account_no: r.account_no,
        surname: r.surname,
        first_name: r.first_name,
        grade: r.grade,
        id_number: null,
        total_owing: r.total_owing,
        total_paid: r.total_paid,
        source_file: r.source_file,
      }));
      const { data, error } = await supabase.rpc("refresh_learner_balances", {
        p_rows: payload,
        p_snapshot_date: new Date().toISOString().slice(0, 10),
      });
      if (error) throw error;
      setResult(data as { rows: number; linked: number });
      toast({
        title: "Fees imported",
        description: `${(data as { rows: number }).rows} rows written, ${(data as { linked: number }).linked} linked to learners.`,
      });
    } catch (err) {
      toast({ title: "Import failed", description: err instanceof Error ? err.message : "Unknown error", variant: "destructive" });
    } finally {
      setImporting(false);
    }
  }

  const money = (n: number) =>
    n.toLocaleString("en-ZA", { style: "currency", currency: "ZAR", minimumFractionDigits: 2 });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Import school fees</h1>
        <p className="text-sm text-muted-foreground">
          Upload the SA-SAMS fee ledger export. It is written straight into the balances the office and
          parents see, preserving any payments already recorded.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <FileUp className="h-4 w-4" /> Upload ledger
          </CardTitle>
          <CardDescription>
            One file per grade, with a section per class. CSV, .xls and .xlsx are all accepted.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <input
            ref={fileRef}
            type="file"
            accept=".csv,.xls,.xlsx"
            className="hidden"
            onChange={handleFile}
          />
          <div className="flex items-center gap-3">
            <Button type="button" onClick={() => fileRef.current?.click()} disabled={parsing}>
              {parsing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />}
              {parsing ? "Reading…" : "Choose file"}
            </Button>
            {fileName && <span className="text-sm text-muted-foreground">{fileName}</span>}
          </div>
        </CardContent>
      </Card>

      {rows.length > 0 && (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <Card>
              <CardHeader className="pb-2"><CardDescription>Learners</CardDescription></CardHeader>
              <CardContent><p className="text-2xl font-semibold">{rows.length}</p></CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2"><CardDescription>Total owing</CardDescription></CardHeader>
              <CardContent><p className="text-2xl font-semibold">{money(totalOwing)}</p></CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2"><CardDescription>Balance</CardDescription></CardHeader>
              <CardContent>
                <p className={`text-2xl font-semibold ${totalOwing - totalPaid > 0 ? "text-destructive" : ""}`}>
                  {money(totalOwing - totalPaid)}
                </p>
              </CardContent>
            </Card>
          </div>

          {warningCount > 0 && (
            <div className="flex items-start gap-2 rounded-md border border-yellow-500/40 bg-yellow-500/10 p-3 text-sm">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-yellow-600" />
              <span>
                {warningCount} of {rows.length} rows have warnings (missing account number, invalid amount).
                They are still imported — check the table below before confirming.
              </span>
            </div>
          )}

          <Card>
            <CardHeader>
              <CardTitle className="text-base">By class</CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Class</TableHead>
                    <TableHead>Educator</TableHead>
                    <TableHead className="text-right">Learners</TableHead>
                    <TableHead className="text-right">Owing</TableHead>
                    <TableHead className="text-right">Paid</TableHead>
                    <TableHead className="text-right">Balance</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {summary.map((s) => (
                    <TableRow key={s.class_name}>
                      <TableCell className="font-medium">{s.class_name}</TableCell>
                      <TableCell>{s.educator || "—"}</TableCell>
                      <TableCell className="text-right">{s.learners}</TableCell>
                      <TableCell className="text-right">{money(s.owing)}</TableCell>
                      <TableCell className="text-right">{money(s.paid)}</TableCell>
                      <TableCell className={`text-right ${s.balance > 0 ? "text-destructive" : ""}`}>
                        {money(s.balance)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Learners</CardTitle>
              <CardDescription>Every row that will be written. Warnings are shown per row.</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="max-h-[50vh] overflow-y-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Account</TableHead>
                      <TableHead>Surname</TableHead>
                      <TableHead>First name</TableHead>
                      <TableHead>Class</TableHead>
                      <TableHead className="text-right">Owing</TableHead>
                      <TableHead className="text-right">Paid</TableHead>
                      <TableHead className="text-right">Balance</TableHead>
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((r, i) => (
                      <TableRow key={`${r.account_no}-${i}`}>
                        <TableCell>{r.account_no || "—"}</TableCell>
                        <TableCell>{r.surname || "—"}</TableCell>
                        <TableCell>{r.first_name || "—"}</TableCell>
                        <TableCell>{r.class_name || "—"}</TableCell>
                        <TableCell className="text-right">{money(r.total_owing)}</TableCell>
                        <TableCell className="text-right">{money(r.total_paid)}</TableCell>
                        <TableCell className={`text-right ${r.total_owing - r.total_paid > 0 ? "text-destructive" : ""}`}>
                          {money(r.total_owing - r.total_paid)}
                        </TableCell>
                        <TableCell>
                          {r.warnings.length === 0 ? (
                            <Badge className="bg-green-600/20 text-green-700 hover:bg-green-600/20">
                              <CheckCircle2 className="mr-1 h-3 w-3" /> OK
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="text-yellow-700">
                              <AlertTriangle className="mr-1 h-3 w-3" /> {r.warnings.join(", ")}
                            </Badge>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>

          <div className="flex items-center gap-3">
            <Button onClick={runImport} disabled={importing || rows.length === 0}>
              {importing && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Import {rows.length} rows
            </Button>
            {result && (
              <span className="text-sm text-muted-foreground">
                {result.rows} rows written, {result.linked} linked to learners.
              </span>
            )}
          </div>
        </>
      )}
    </div>
  );
}
