import { useCallback, useEffect, useState } from "react";
import { SCHOOL } from "@/lib/school.config";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { Landmark, Save, Eye, EyeOff } from "lucide-react";

/**
 * The school's banking details for EFT fee payments.
 *
 * Admin-only, because a wrong account number sends real money to the wrong
 * place. Nothing is shown to parents until it is published: the unpublished
 * state is the guard against a half-filled form going live.
 */

interface Details {
  bank_name: string;
  account_name: string;
  account_number: string;
  branch_code: string;
  account_type: string;
  swift: string;
  instructions: string;
  published: boolean;
}

const EMPTY: Details = {
  bank_name: "",
  account_name: "",
  account_number: "",
  branch_code: "",
  account_type: "cheque",
  swift: "",
  instructions: "",
  published: false,
};

export default function PaymentDetails() {
  const { toast } = useToast();
  const [form, setForm] = useState<Details>(EMPTY);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const { data } = await supabase
      .from("school_payment_details")
      .select("bank_name, account_name, account_number, branch_code, account_type, swift, instructions, published")
      .maybeSingle();
    if (data) {
      setForm({
        bank_name: data.bank_name ?? "",
        account_name: data.account_name ?? "",
        account_number: data.account_number ?? "",
        branch_code: data.branch_code ?? "",
        account_type: data.account_type ?? "cheque",
        swift: data.swift ?? "",
        instructions: data.instructions ?? "",
        published: data.published ?? false,
      });
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const set = <K extends keyof Details>(key: K, value: Details[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const complete = form.bank_name && form.account_name && form.account_number;

  async function save(publish?: boolean) {
    setSaving(true);
    const payload = {
      id: true,
      bank_name: form.bank_name.trim(),
      account_name: form.account_name.trim(),
      account_number: form.account_number.trim(),
      branch_code: form.branch_code.trim() || null,
      account_type: form.account_type || null,
      swift: form.swift.trim() || null,
      instructions: form.instructions.trim() || null,
      published: publish ?? form.published,
    };
    const { error } = await supabase
      .from("school_payment_details")
      .upsert(payload, { onConflict: "id" });
    setSaving(false);
    if (error) {
      toast({ title: "Could not save", description: error.message, variant: "destructive" });
      return;
    }
    setForm((f) => ({ ...f, published: payload.published }));
    toast({
      title: "Saved",
      description: payload.published
        ? "Parents can now see these payment details."
        : "Saved. Parents cannot see these details yet.",
    });
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">EFT payment details</h1>
        <p className="text-sm text-muted-foreground">
          The account parents pay school fees into by EFT. Each child quotes their own fee account
          number as the reference, so money arriving can be matched to a learner.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Landmark className="h-4 w-4" /> Bank details
          </CardTitle>
          <CardDescription>
            {form.published
              ? "Published. Parents see these details on their Fees page."
              : "Not published. Parents see nothing until you publish."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground" htmlFor="bank_name">
                    Bank
                  </label>
                  <Input
                    id="bank_name"
                    placeholder="e.g. Standard Bank"
                    value={form.bank_name}
                    onChange={(e) => set("bank_name", e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground" htmlFor="account_name">
                    Account name
                  </label>
                  <Input
                    id="account_name"
                    placeholder={`e.g. ${SCHOOL.name}`}
                    value={form.account_name}
                    onChange={(e) => set("account_name", e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground" htmlFor="account_number">
                    Account number
                  </label>
                  <Input
                    id="account_number"
                    inputMode="numeric"
                    placeholder="e.g. 012 345 6789"
                    value={form.account_number}
                    onChange={(e) => set("account_number", e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground" htmlFor="branch_code">
                    Branch code
                  </label>
                  <Input
                    id="branch_code"
                    inputMode="numeric"
                    placeholder="e.g. 051001"
                    value={form.branch_code}
                    onChange={(e) => set("branch_code", e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground" htmlFor="account_type">
                    Account type
                  </label>
                  <select
                    id="account_type"
                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    value={form.account_type}
                    onChange={(e) => set("account_type", e.target.value)}
                  >
                    <option value="cheque">Cheque / current</option>
                    <option value="transmission">Transmission</option>
                    <option value="savings">Savings</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground" htmlFor="swift">
                    SWIFT / BIC
                    <span className="ml-1 font-normal">(only for parents paying from abroad)</span>
                  </label>
                  <Input
                    id="swift"
                    placeholder="e.g. SBKZAJJXXX"
                    value={form.swift}
                    onChange={(e) => set("swift", e.target.value)}
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground" htmlFor="instructions">
                  Instructions for parents
                </label>
                <Textarea
                  id="instructions"
                  rows={3}
                  placeholder="e.g. Use your child's fee account number as the reference. Allow 2 working days. Send proof of payment to the office."
                  value={form.instructions}
                  onChange={(e) => set("instructions", e.target.value)}
                />
              </div>

              <div className="flex flex-wrap gap-2">
                <Button onClick={() => void save()} disabled={saving || !complete}>
                  <Save className="mr-2 h-4 w-4" />
                  {saving ? "Saving…" : "Save"}
                </Button>
                {form.published ? (
                  <Button variant="secondary" onClick={() => void save(false)} disabled={saving}>
                    <EyeOff className="mr-2 h-4 w-4" />
                    Hide from parents
                  </Button>
                ) : (
                  <Button onClick={() => void save(true)} disabled={saving || !complete}>
                    <Eye className="mr-2 h-4 w-4" />
                    Publish to parents
                  </Button>
                )}
              </div>

              {!complete && (
                <p className="text-sm text-muted-foreground">
                  Bank, account name and account number are needed before publishing.
                </p>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">What a parent sees</CardTitle>
          <CardDescription>
            The reference is each child's own fee account number, quoted per child so an incoming
            transfer identifies the learner.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <pre className="overflow-x-auto rounded border border-border bg-muted p-3 text-xs">
{`Bank:            ${form.bank_name || "—"}
Account name:    ${form.account_name || "—"}
Account number:  ${form.account_number || "—"}
Branch code:     ${form.branch_code || "—"}
Account type:    ${form.account_type || "—"}

Reference:       your child's fee account number

${form.instructions || "No instructions set."}`}
          </pre>
        </CardContent>
      </Card>
    </div>
  );
}