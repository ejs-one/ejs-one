import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { FileText, Download, Sparkles, FileDown } from "lucide-react";
import ReactMarkdown from "react-markdown";

type Period = "daily" | "weekly" | "monthly" | "principal";

export default function AIReports() {
  const [period, setPeriod] = useState<Period>("weekly");
  const [loading, setLoading] = useState(false);
  const [markdown, setMarkdown] = useState<string>("");
  const [stats, setStats] = useState<any>(null);

  const generate = async () => {
    setLoading(true);
    setMarkdown("");
    const { data, error } = await supabase.functions.invoke("ai-report-generate", {
      body: { period },
    });
    setLoading(false);
    if (error) return toast.error(error.message);
    setMarkdown(data.markdown);
    setStats(data.stats);
    toast.success("Report generated");
  };

  const downloadMd = () => {
    const blob = new Blob([markdown], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `school-report-${period}-${new Date().toISOString().slice(0, 10)}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const escapeHtml = (s: string) =>
    s.replace(/[&<>"']/g, (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!)
    );

  const printPdf = () => {
    const w = window.open("", "_blank");
    if (!w) return;
    const safeBody = escapeHtml(markdown)
      .replace(/\n/g, "<br/>")
      .replace(/^# (.+)/gm, "<h1>$1</h1>")
      .replace(/^## (.+)/gm, "<h2>$1</h2>")
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/^- (.+)/gm, "<li>$1</li>");
    w.document.write(`
      <html><head><title>School Report</title>
      <style>
        body{font-family:system-ui,-apple-system,sans-serif;max-width:760px;margin:40px auto;padding:0 24px;color:#1a1a1a;line-height:1.6}
        h1{border-bottom:2px solid #e85d3a;padding-bottom:8px}
        h2{margin-top:28px;color:#1e3a5f}
        table{border-collapse:collapse;width:100%;margin:12px 0}
        td,th{border:1px solid #ddd;padding:8px;text-align:left}
        ul{padding-left:22px}
      </style></head><body>
      <h1>School Intelligence Report</h1>
      <p><em>${escapeHtml(period)} · generated ${new Date().toLocaleString()}</em></p>
      ${safeBody}
      </body></html>
    `);
    w.document.close();
    setTimeout(() => w.print(), 300);
  };

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div>
        <h1 className="text-2xl md:text-3xl font-bold tracking-tight flex items-center gap-2">
          <FileText className="h-7 w-7 text-primary" /> AI Reports
        </h1>
        <p className="text-muted-foreground text-sm mt-1">
          AI-generated narrative reports from your school's attendance and discipline data.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Generate Report</CardTitle>
          <CardDescription>Choose a period and let the AI summarize trends and recommendations.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col md:flex-row gap-3 md:items-center">
          <Select value={period} onValueChange={(v) => setPeriod(v as Period)}>
            <SelectTrigger className="md:w-[200px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="daily">Daily (1 day)</SelectItem>
              <SelectItem value="weekly">Weekly (7 days)</SelectItem>
              <SelectItem value="monthly">Monthly (30 days)</SelectItem>
              <SelectItem value="principal">Principal Briefing (30 days)</SelectItem>
            </SelectContent>
          </Select>
          <Button onClick={generate} disabled={loading}>
            <Sparkles className="h-4 w-4 mr-2" />
            {loading ? "Generating…" : "Generate"}
          </Button>
          {markdown && (
            <>
              <Button variant="outline" onClick={downloadMd}>
                <Download className="h-4 w-4 mr-2" /> Markdown
              </Button>
              <Button variant="outline" onClick={printPdf}>
                <FileDown className="h-4 w-4 mr-2" /> Print / PDF
              </Button>
            </>
          )}
        </CardContent>
      </Card>

      {stats && (
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          <StatCard label="Students" value={stats.total_students} />
          <StatCard label="Attendance Rate" value={`${stats.attendance_rate_pct}%`} />
          <StatCard label="Absences" value={stats.absences} />
          <StatCard label="Late Arrivals" value={stats.late_arrivals} />
          <StatCard label="Alerts" value={stats.alerts} />
        </div>
      )}

      {loading && (
        <div className="space-y-2">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-4 w-full" />
          ))}
        </div>
      )}

      {markdown && !loading && (
        <Card>
          <CardContent className="prose prose-sm dark:prose-invert max-w-none pt-6">
            <ReactMarkdown>{markdown}</ReactMarkdown>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function StatCard({ label, value }: { label: string; value: any }) {
  return (
    <Card>
      <CardContent className="pt-5 pb-4">
        <p className="text-xs text-muted-foreground uppercase tracking-wide">{label}</p>
        <p className="text-2xl font-bold mt-1">{value}</p>
      </CardContent>
    </Card>
  );
}
