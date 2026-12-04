import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { Banknote, CheckCircle2, History, Search } from "lucide-react";

/**
 * Take a payment at the office.
 *
 * Writes through record_fee_payment(), which appends to fee_payments and moves
 * the balance in the same transaction. Nothing here touches learner_balances
 * directly: a balance is never edited by hand, only moved by a recorded
 * payment, so the history always explains the number.
 */

type Method = "cash" | "eft" | "card" | "debit_order" | "cheque" | "exemption" | "adjustment" | "writeoff";

const METHODS: { value: Method; label: string }[] = [
  { value: "cash", label: "Cash" },
  { value: "eft", label: "EFT" },
  { value: "card", label: "Card" },
  { value: "debit_order", label: "Debit order" },
  { value: "cheque", label: "Cheque" },
  { value: "exemption", label: "Exemption" },
  { value: "adjustment", label: "Adjustment" },
  { value: "writeoff", label: "Write-off" },
];

interface BalanceRow {
  enrolled_learner_id: string;
  account_no: string | null;
  surname: string | null;
  first_name: string | null;
  grade: string | null;
  total_owing: number;
  total_paid: number;
  balance: number;
  as_of_date: string;
}

interface PaymentRow {
  id: string;
  account_no: string | null;
  amount: number;
  method: string;
  reference: string | null;
  note: string | null;
  recorded_by_name: string | null;
  gateway: string | null;
  payment_date: string;
  created_at: string;
  enrolled_learner_id: string | null;
}

const rand = (n: number) =>
  n.toLocaleString("en-ZA", { style: "currency", currency: "ZAR", minimumFractionDigits: 2 });

const formatDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, {
  day: "numeric", month: "short", year: "numeric",
});

export default function FeePayments() {
  const { toast } = useToast();
  const [balances, setBalances] = useState<BalanceRow[]>([]);
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [filter, setFilter] = useState("");
  const [selected, setSelected] = useState<BalanceRow | null>(null);
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<Method>("cash");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const [balRes, payRes] = await Promise.all([
      supabase
        .from("learner_balances")
        .select("enrolled_learner_id, account_no, surname, first_name, grade, total_owing, total_paid, balance, as_of_date")
        .not("enrolled_learner_id", "is", null)
        .not("account_no", "is", null)
        .order("surname"),
      supabase
        .from("fee_payments")
        .select("id, account_no, amount, method, reference, note, recorded_by_name, gateway, payment_date, created_at, enrolled_learner_id")
        .order("created_at", { ascending: false })
        .limit(40),
    ]);
    setBalances((balRes.data ?? []) as BalanceRow[]);
    setPayments((payRes.data ?? []) as PaymentRow[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const shown = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return balances;
    return balances.filter(
      (b) =>
        (b.surname ?? "").toLowerCase().includes(q) ||
        (b.first_name ?? "").toLowerCase().includes(q) ||
        (b.account_no ?? "").toLowerCase().includes(q),
    );
  }, [balances, filter]);

  const owed = useMemo(() => balances.filter((b) => b.balance > 0), [balances]);
  const owedTotal = useMemo(() => owed.reduce((a, b) => a + b.balance, 0), [owed]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!selected || !selected.account_no) return;
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) {
      toast({ title: "Enter an amount", description: "The amount must be greater than zero.", variant: "destructive" });
      return;
    }

    setSaving(true);
    const { data, error } = await supabase.rpc("record_fee_payment", {
      p_account_no: selected.account_no,
      p_amount: value,
      p_method: method,
      p_notes: note || null,
      p_reference: reference || null,
    });
    setSaving(false);

    if (error) {
      toast({ title: "Payment not recorded", description: error.message, variant: "destructive" });
      return;
    }

    const result = (data ?? {}) as { balance?: number | null; learner?: string | null };

    // These come before the toast on purpose. If rendering the confirmation
    // ever throws, the form must still clear and the list must still refresh.
    // Placed after the toast, a throw suppressed the confirmation, left the
    // amount filled in and skipped the refetch while the button was already
    // re-enabled -- which reads as "nothing happened" and invites a second
    // click that appends a duplicate row to an append-only ledger.
    setSelected(null);
    setAmount("");
    setReference("");
    setNote("");
    void load();

    // A payload field can be absent; leave that clause out of the sentence
    // rather than throwing while building the string and losing the
    // confirmation entirely. One || chain, not ?? mixed with ||: esbuild
    // rejects that combination outright, and || also falls through on an
    // empty string where ?? would not.
    const fromSelection = `${selected.first_name ?? ""} ${selected.surname ?? ""}`.trim();
    const who = result.learner || fromSelection || "Learner";
    const balanceClause =
      typeof result.balance === "number" && Number.isFinite(result.balance)
        ? ` Balance now ${rand(result.balance)}.`
        : "";

    toast({
      title: "Payment recorded",
      description: `${who} — ${rand(value)} by ${METHODS.find((m) => m.value === method)?.label}.${balanceClause}`,
    });
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Fee payments</h1>
        <p className="text-sm text-muted-foreground">
          Take a payment at the office, or record one that arrived by EFT. Every payment is kept as its
          own record, so a balance can always be explained.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2"><CardDescription>Learners owing</CardDescription></CardHeader>
          <CardContent><p className="text-2xl font-semibold">{owed.length}</p></CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2"><CardDescription>Total outstanding</CardDescription></CardHeader>
          <CardContent><p className="text-2xl font-semibold text-destructive">{rand(owedTotal)}</p></CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2"><CardDescription>Payments recorded</CardDescription></CardHeader>
          <CardContent><p className="text-2xl font-semibold">{payments.length}</p></CardContent>
        </Card>
      </div>

      {selected && (
        <Card className="border-primary">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Banknote className="h-4 w-4" /> Record a payment
            </CardTitle>
            <CardDescription>
              {selected.first_name} {selected.surname} — account {selected.account_no},{" "}
              {selected.grade ? `grade ${selected.grade}, ` : ""}outstanding {rand(selected.balance)}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={submit} className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-4">
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground" htmlFor="amount">
                    Amount (R)
                  </label>
                  <Input
                    id="amount"
                    type="number"
                    step="0.01"
                    min="0.01"
                    placeholder="0.00"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    autoFocus
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground" htmlFor="method">
                    Method
                  </label>
                  <select
                    id="method"
                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    value={method}
                    onChange={(e) => setMethod(e.target.value as Method)}
                  >
                    {METHODS.map((m) => (
                      <option key={m.value} value={m.value}>{m.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground" htmlFor="reference">
                    Reference
                  </label>
                  <Input
                    id="reference"
                    placeholder="receipt no, cheque no…"
                    value={reference}
                    onChange={(e) => setReference(e.target.value)}
                  />
                </div>
                <div className="flex items-end gap-2">
                  <Button type="submit" disabled={saving}>
                    <CheckCircle2 className="mr-2 h-4 w-4" />
                    {saving ? "Saving…" : "Record"}
                  </Button>
                  <Button type="button" variant="secondary" onClick={() => setSelected(null)}>
                    Cancel
                  </Button>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground" htmlFor="note">
                  Note
                </label>
                <Input
                  id="note"
                  placeholder="optional — who paid, instalment plan, anything worth remembering"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </div>
              {Number(amount) > selected.balance && (
                <p className="text-sm text-muted-foreground">
                  That is more than the outstanding {rand(selected.balance)} — the balance will go into credit.
                </p>
              )}
            </form>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Search className="h-4 w-4" /> Find a learner
          </CardTitle>
          <CardDescription>Search by surname, first name or fee account number.</CardDescription>
        </CardHeader>
        <CardContent>
          <Input
            placeholder="Search learners…"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Learner balances</CardTitle>
          <CardDescription>Pick a learner to record a payment against them.</CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : shown.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {balances.length === 0
                ? "No fee balances found. Import the SA-SAMS ledger first."
                : "No learner matches that filter."}
            </p>
          ) : (
            <div className="max-h-[50vh] overflow-y-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Learner</TableHead>
                    <TableHead>Account</TableHead>
                    <TableHead className="text-right">Owing</TableHead>
                    <TableHead className="text-right">Paid</TableHead>
                    <TableHead className="text-right">Balance</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {shown.slice(0, 200).map((b) => (
                    <TableRow key={b.enrolled_learner_id}>
                      <TableCell>
                        <p className="font-medium">{b.surname} {b.first_name}</p>
                        {b.grade && <p className="text-xs text-muted-foreground">Grade {b.grade}</p>}
                      </TableCell>
                      <TableCell>{b.account_no}</TableCell>
                      <TableCell className="text-right">{rand(b.total_owing)}</TableCell>
                      <TableCell className="text-right">{rand(b.total_paid)}</TableCell>
                      <TableCell className={`text-right font-medium ${b.balance > 0 ? "text-destructive" : b.balance < 0 ? "text-green-700" : ""}`}>
                        {rand(b.balance)}
                      </TableCell>
                      <TableCell>
                        <Button size="sm" variant="secondary" onClick={() => setSelected(b)}>
                          Take payment
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {shown.length > 200 && (
                <p className="mt-2 text-xs text-muted-foreground">
                  Showing the first 200 of {shown.length}. Search to narrow the list.
                </p>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <History className="h-4 w-4" /> Recent payments
          </CardTitle>
          <CardDescription>Every payment recorded, newest first.</CardDescription>
        </CardHeader>
        <CardContent>
          {payments.length === 0 ? (
            <p className="text-sm text-muted-foreground">No payments recorded yet.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Account</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead>Method</TableHead>
                  <TableHead>Reference</TableHead>
                  <TableHead>Recorded by</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {payments.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell>{formatDate(p.payment_date)}</TableCell>
                    <TableCell>{p.account_no}</TableCell>
                    <TableCell className="text-right font-medium">{rand(p.amount)}</TableCell>
                    <TableCell>
                      <Badge variant="secondary">
                        {METHODS.find((m) => m.value === p.method)?.label ?? p.method}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {p.reference ?? (p.gateway ? `${p.gateway} payment` : "—")}
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {p.recorded_by_name ?? "system"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}