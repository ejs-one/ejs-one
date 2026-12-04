import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { Search, MessageSquare, Send, Users, CheckCircle, AlertTriangle, Clock, RefreshCw } from "lucide-react";

interface Student {
  id: string;
  first_name: string;
  last_name: string;
  student_number: string;
  parent_phone: string | null;
  class_id: string;
}

interface ClassOption {
  id: string;
  name: string;
}

const TEMPLATES: Record<string, string> = {
  custom: "",
  absence: "Dear Parent, your child {name} was absent from school today ({date}). Please contact the school if you have any concerns.",
  late: "Dear Parent, your child {name} arrived late to school today ({date}). Please ensure punctuality.",
  misbehaviour: "Dear Parent, we wish to inform you that your child {name} was involved in a behavioural incident at school today ({date}). Please contact the school to discuss this matter.",
  general: "Dear Parent of {name}, this is a message from the school. Please contact us regarding your child. Thank you.",
};

export default function AdminSms() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [students, setStudents] = useState<Student[]>([]);
  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [filterClass, setFilterClass] = useState("all");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());

  // SMS dialog
  const [smsOpen, setSmsOpen] = useState(false);
  const [template, setTemplate] = useState("custom");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [sendResults, setSendResults] = useState<{ sent: number; failed: number; skipped: number } | null>(null);

  async function load() {
    const [{ data: cl }, { data: st }] = await Promise.all([
      supabase.from("classes").select("id, name").order("sort_order"),
      supabase.from("students").select("id, first_name, last_name, student_number, parent_phone, class_id").order("last_name"),
    ]);
    setClasses(cl || []);
    setStudents(st || []);
  }

  useEffect(() => { load(); }, []);

  const filteredStudents = students.filter((s) => {
    if (filterClass !== "all" && s.class_id !== filterClass) return false;
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return s.last_name.toLowerCase().includes(q) || s.first_name.toLowerCase().includes(q) || s.student_number.toLowerCase().includes(q);
  });

  const getClassName = (id: string) => classes.find((c) => c.id === id)?.name || "";

  function toggleSelect(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  function toggleSelectAll() {
    const withPhone = filteredStudents.filter((s) => s.parent_phone);
    if (withPhone.every((s) => selected.has(s.id))) {
      setSelected((prev) => {
        const next = new Set(prev);
        withPhone.forEach((s) => next.delete(s.id));
        return next;
      });
    } else {
      setSelected((prev) => {
        const next = new Set(prev);
        withPhone.forEach((s) => next.add(s.id));
        return next;
      });
    }
  }

  function applyTemplate(key: string) {
    setTemplate(key);
    const tpl = TEMPLATES[key] || "";
    // For bulk, use placeholder; individual name will be replaced at send time
    setMessage(tpl);
  }

  function openSmsDialog() {
    if (selected.size === 0) {
      toast({ title: "No students selected", description: "Select at least one student with a phone number.", variant: "destructive" });
      return;
    }
    setTemplate("custom");
    setMessage("");
    setSendResults(null);
    setSmsOpen(true);
  }

  async function handleSend() {
    if (!message.trim()) {
      toast({ title: "Message is empty", variant: "destructive" });
      return;
    }
    setSending(true);
    setSendResults(null);

    const selectedStudents = students.filter((s) => selected.has(s.id) && s.parent_phone);
    const today = new Date().toISOString().slice(0, 10);
    let sent = 0, failed = 0, skipped = 0;

    const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
    const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
    const { data: sessionData } = await supabase.auth.getSession();
    const jwt = sessionData.session?.access_token;
    if (!jwt) return;

    for (const s of selectedStudents) {
      const personalizedMsg = message
        .replace(/\{name\}/g, `${s.first_name} ${s.last_name}`)
        .replace(/\{date\}/g, today);

      try {
        const res = await fetch(`${SUPABASE_URL}/functions/v1/send-custom-sms`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${jwt}`,
            apikey: SUPABASE_KEY,
          },
          body: JSON.stringify({
            parent_phone: s.parent_phone,
            message: personalizedMsg,
            student_id: s.id,
            teacher_id: user?.id,
          }),
        });

        const data = await res.json();
        if (!res.ok) {
          failed++;
        } else if (data.skipped) {
          skipped++;
        } else {
          sent++;
        }
      } catch {
        failed++;
      }
    }

    setSendResults({ sent, failed, skipped });
    setSending(false);
    if (sent > 0) {
      toast({ title: `${sent} SMS sent successfully${failed > 0 ? `, ${failed} failed` : ""}` });
    } else if (failed > 0) {
      toast({ title: `All ${failed} SMS failed`, variant: "destructive" });
    }
  }

  const selectedWithPhone = students.filter((s) => selected.has(s.id) && s.parent_phone);
  const withPhoneFiltered = filteredStudents.filter((s) => s.parent_phone);
  const allFilteredSelected = withPhoneFiltered.length > 0 && withPhoneFiltered.every((s) => selected.has(s.id));

  // ===== SMS Queue (pending 10:10 batch) =====
  const [queue, setQueue] = useState<Array<Student & { className?: string }>>([]);
  const [queueLoading, setQueueLoading] = useState(false);

  async function loadQueue() {
    setQueueLoading(true);
    try {
      const today = new Date().toISOString().slice(0, 10);
      const { data: periods } = await supabase.from("periods").select("id, name");
      const reg = (periods || []).find((p) => p.name.toLowerCase().includes("registration"));
      if (!reg) { setQueue([]); return; }

      const { data: absent } = await supabase
        .from("attendance_records")
        .select("student_id")
        .eq("period_id", reg.id)
        .eq("date", today)
        .eq("status", "absent");
      const absentIds = Array.from(new Set((absent || []).map((r) => r.student_id)));
      if (absentIds.length === 0) { setQueue([]); return; }

      const [{ data: lateRows }, { data: sentRows }] = await Promise.all([
        supabase.from("late_comers").select("student_id").eq("incident_date", today).in("student_id", absentIds),
        supabase.from("sms_logs").select("student_id").eq("sent_date", today).in("student_id", absentIds),
      ]);
      const exclude = new Set([...(lateRows || []).map((r) => r.student_id), ...(sentRows || []).map((r) => r.student_id)]);
      const pending = absentIds.filter((id) => !exclude.has(id));
      const map = new Map(students.map((s) => [s.id, s]));
      const list = pending
        .map((id) => map.get(id))
        .filter((s): s is Student => !!s)
        .map((s) => ({ ...s, className: getClassName(s.class_id) }));
      setQueue(list);
    } finally {
      setQueueLoading(false);
    }
  }

  useEffect(() => { if (students.length) loadQueue(); }, [students]);

  return (
    <div className="animate-fade-in">
      <div className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight">Parent SMS</h1>
        <p className="mt-1 text-sm text-muted-foreground">Send messages directly or review the daily 10:10 absence batch queue</p>
      </div>

      <Tabs defaultValue="send" className="w-full">
        <TabsList>
          <TabsTrigger value="send" className="gap-1.5"><Send className="h-3.5 w-3.5" /> Send SMS</TabsTrigger>
          <TabsTrigger value="queue" className="gap-1.5"><Clock className="h-3.5 w-3.5" /> SMS in Queue {queue.length > 0 && <Badge variant="secondary" className="ml-1 h-5">{queue.length}</Badge>}</TabsTrigger>
        </TabsList>

        <TabsContent value="send" className="mt-4">
      {/* Filters */}
      <div className="mb-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1 min-w-0">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input placeholder="Search by name or accession #..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9" />
        </div>
        <Select value={filterClass} onValueChange={setFilterClass}>
          <SelectTrigger className="w-full sm:w-44"><SelectValue placeholder="Filter by class" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Classes</SelectItem>
            {classes.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      {/* Action bar */}
      <div className="mb-4 flex items-center gap-3">
        <Badge variant="secondary" className="gap-1">
          <Users className="h-3 w-3" /> {selected.size} selected
        </Badge>
        <Button onClick={openSmsDialog} disabled={selected.size === 0} size="sm" className="gap-1.5">
          <Send className="h-4 w-4" /> Send SMS to Selected
        </Button>
      </div>

      {/* Student table */}
      <Card className="shadow-sm overflow-hidden">
        <CardContent className="p-0 overflow-x-auto">
          <Table className="min-w-[600px]">
            <TableHeader>
              <TableRow className="bg-muted/50">
                <TableHead className="w-10">
                  <Checkbox checked={allFilteredSelected} onCheckedChange={toggleSelectAll} />
                </TableHead>
                <TableHead className="font-semibold">Name</TableHead>
                <TableHead className="font-semibold">Acc. #</TableHead>
                <TableHead className="font-semibold">Class</TableHead>
                <TableHead className="font-semibold">Parent Phone</TableHead>
                <TableHead className="w-20 font-semibold">SMS</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredStudents.map((s) => (
                <TableRow key={s.id} className={`transition-colors hover:bg-muted/30 ${selected.has(s.id) ? "bg-primary/5" : ""}`}>
                  <TableCell>
                    <Checkbox
                      checked={selected.has(s.id)}
                      onCheckedChange={() => toggleSelect(s.id)}
                      disabled={!s.parent_phone}
                    />
                  </TableCell>
                  <TableCell className="font-medium whitespace-nowrap">{s.last_name}, {s.first_name}</TableCell>
                  <TableCell className="font-mono text-sm text-muted-foreground">{s.student_number}</TableCell>
                  <TableCell>
                    <span className="inline-flex items-center rounded-md bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                      {getClassName(s.class_id)}
                    </span>
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {s.parent_phone ? <span className="font-mono">{s.parent_phone}</span> : <span className="italic opacity-50">No phone</span>}
                  </TableCell>
                  <TableCell>
                    {s.parent_phone && (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        title="Send SMS"
                        onClick={() => {
                          setSelected(new Set([s.id]));
                          setTemplate("custom");
                          setMessage("");
                          setSendResults(null);
                          setSmsOpen(true);
                        }}
                      >
                        <MessageSquare className="h-3.5 w-3.5 text-primary" />
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
              {filteredStudents.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} className="py-12 text-center text-muted-foreground">
                    <Users className="mx-auto mb-2 h-8 w-8 opacity-30" />
                    No students found
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
        </TabsContent>

        <TabsContent value="queue" className="mt-4">
          <Card className="shadow-sm">
            <CardContent className="p-4 sm:p-6">
              <div className="mb-4 flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <h2 className="text-base font-semibold flex items-center gap-2"><Clock className="h-4 w-4 text-primary" /> Queued for 10:10 batch</h2>
                  <p className="text-xs text-muted-foreground mt-0.5">Students currently marked absent today who will be SMSed at 10:10 SAST unless flagged late or already notified.</p>
                </div>
                <Button variant="outline" size="sm" onClick={loadQueue} disabled={queueLoading} className="gap-1.5">
                  <RefreshCw className={`h-3.5 w-3.5 ${queueLoading ? "animate-spin" : ""}`} /> Refresh
                </Button>
              </div>
              <div className="overflow-x-auto">
                <Table className="min-w-[500px]">
                  <TableHeader>
                    <TableRow className="bg-muted/50">
                      <TableHead className="font-semibold">Name</TableHead>
                      <TableHead className="font-semibold">Acc. #</TableHead>
                      <TableHead className="font-semibold">Class</TableHead>
                      <TableHead className="font-semibold">Parent Phone</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {queue.map((s) => (
                      <TableRow key={s.id}>
                        <TableCell className="font-medium whitespace-nowrap">{s.last_name}, {s.first_name}</TableCell>
                        <TableCell className="font-mono text-sm text-muted-foreground">{s.student_number}</TableCell>
                        <TableCell><span className="inline-flex items-center rounded-md bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">{s.className}</span></TableCell>
                        <TableCell className="text-sm text-muted-foreground">{s.parent_phone ? <span className="font-mono">{s.parent_phone}</span> : <span className="italic opacity-50">No phone</span>}</TableCell>
                      </TableRow>
                    ))}
                    {queue.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={4} className="py-12 text-center text-muted-foreground">
                          <CheckCircle className="mx-auto mb-2 h-8 w-8 opacity-30" />
                          No SMS in queue
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* SMS Dialog */}
      <Dialog open={smsOpen} onOpenChange={setSmsOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <MessageSquare className="h-5 w-5" /> Send SMS
            </DialogTitle>
            <DialogDescription>
              Sending to <strong>{selectedWithPhone.length}</strong> parent(s). Use <code>{"{name}"}</code> and <code>{"{date}"}</code> as placeholders.
            </DialogDescription>
          </DialogHeader>

          {sendResults ? (
            <div className="space-y-3 py-4">
              <div className="flex items-center gap-2 text-sm">
                <CheckCircle className="h-5 w-5 text-success" />
                <span><strong>{sendResults.sent}</strong> sent successfully</span>
              </div>
              {sendResults.failed > 0 && (
                <div className="flex items-center gap-2 text-sm text-destructive">
                  <AlertTriangle className="h-5 w-5" />
                  <span><strong>{sendResults.failed}</strong> failed</span>
                </div>
              )}
              {sendResults.skipped > 0 && (
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <AlertTriangle className="h-5 w-5" />
                  <span><strong>{sendResults.skipped}</strong> skipped (already sent today)</span>
                </div>
              )}
              <DialogFooter>
                <Button onClick={() => { setSmsOpen(false); setSelected(new Set()); }}>Done</Button>
              </DialogFooter>
            </div>
          ) : (
            <>
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium">Message Template</Label>
                  <Select value={template} onValueChange={applyTemplate}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="custom">Custom message</SelectItem>
                      <SelectItem value="absence">Absence notification</SelectItem>
                      <SelectItem value="late">Late arrival</SelectItem>
                      <SelectItem value="misbehaviour">Misbehaviour / Incident</SelectItem>
                      <SelectItem value="general">General notice</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-medium">Message</Label>
                  <Textarea
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="Type your message here... Use {name} for student name, {date} for today's date."
                    rows={5}
                    maxLength={480}
                  />
                  <p className="text-xs text-muted-foreground text-right">{message.length}/480</p>
                </div>

                {selectedWithPhone.length > 5 && (
                  <p className="text-xs text-muted-foreground flex items-center gap-1">
                    <AlertTriangle className="h-3 w-3" />
                    Sending {selectedWithPhone.length} messages may take a moment.
                  </p>
                )}
              </div>

              <DialogFooter>
                <Button variant="outline" onClick={() => setSmsOpen(false)} disabled={sending}>Cancel</Button>
                <Button onClick={handleSend} disabled={sending || !message.trim()}>
                  <Send className="mr-1 h-4 w-4" />
                  {sending ? "Sending..." : `Send ${selectedWithPhone.length} SMS`}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
