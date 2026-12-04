import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { Plus, Trash2, Pencil, Clock } from "lucide-react";
import { formatTimeRange } from "@/lib/periodTime";

interface PeriodRow {
  id: string;
  name: string;
  sort_order: number;
  is_roll_call: boolean;
  start_time: string | null;
  end_time: string | null;
}

export default function PeriodManagement() {
  const [periods, setPeriods] = useState<PeriodRow[]>([]);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<PeriodRow | null>(null);
  const [name, setName] = useState("");
  const [sortOrder, setSortOrder] = useState(0);
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [saving, setSaving] = useState(false);
  const { toast } = useToast();

  async function load() {
    const { data } = await supabase.from("periods").select("*").order("sort_order");
    setPeriods((data || []) as PeriodRow[]);
  }
  useEffect(() => { load(); }, []);

  function openNew() {
    setEditing(null);
    setName("");
    setSortOrder((periods[periods.length - 1]?.sort_order ?? periods.length) + 1);
    setStartTime("");
    setEndTime("");
    setOpen(true);
  }

  function openEdit(p: PeriodRow) {
    setEditing(p);
    setName(p.name);
    setSortOrder(p.sort_order);
    setStartTime(p.start_time ? p.start_time.slice(0, 5) : "");
    setEndTime(p.end_time ? p.end_time.slice(0, 5) : "");
    setOpen(true);
  }

  async function save() {
    if (!name.trim()) { toast({ title: "Name required", variant: "destructive" }); return; }
    if ((startTime && !endTime) || (!startTime && endTime)) {
      toast({ title: "Set both start and end time", description: "Provide both times or leave both blank.", variant: "destructive" });
      return;
    }
    if (startTime && endTime && startTime >= endTime) {
      toast({ title: "Invalid time range", description: "Start time must be before end time.", variant: "destructive" });
      return;
    }
    setSaving(true);
    const payload = {
      name: name.trim(),
      sort_order: sortOrder,
      start_time: startTime || null,
      end_time: endTime || null,
    };
    const { error } = editing
      ? await supabase.from("periods").update(payload).eq("id", editing.id)
      : await supabase.from("periods").insert(payload as any);
    setSaving(false);
    if (error) { toast({ title: "Error", description: error.message, variant: "destructive" }); return; }
    toast({ title: editing ? "Period updated" : "Period added" });
    setOpen(false);
    setEditing(null);
    load();
  }

  async function remove(id: string) {
    await supabase.from("periods").delete().eq("id", id);
    toast({ title: "Period removed" });
    load();
  }

  return (
    <div>
      <div className="mb-6 flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Period Configuration</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Set the order and time window for each period. The app auto-selects the current period using the device’s local time (SAST/UTC+2).
          </p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button onClick={openNew}>
              <Plus className="mr-2 h-4 w-4" /> Add Period
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>{editing ? "Edit Period" : "New Period"}</DialogTitle></DialogHeader>
            <div className="space-y-4">
              <div className="space-y-2">
                <Label>Name</Label>
                <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Registration, Period 1" />
              </div>
              <div className="space-y-2">
                <Label>Order</Label>
                <Input type="number" value={sortOrder} onChange={(e) => setSortOrder(Number(e.target.value))} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label>Start time</Label>
                  <Input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} />
                </div>
                <div className="space-y-2">
                  <Label>End time</Label>
                  <Input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} />
                </div>
              </div>
              <p className="text-xs text-muted-foreground">Leave times blank if this period should not be auto-selected. Use 24-hour local school time.</p>
              <Button onClick={save} className="w-full" disabled={saving}>{saving ? "Saving..." : "Save"}</Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2"><Clock className="h-4 w-4" /> Periods &amp; times</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-20">Order</TableHead>
                <TableHead>Name</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Time window</TableHead>
                <TableHead className="w-28">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {periods.map((p) => (
                <TableRow key={p.id}>
                  <TableCell>{p.sort_order}</TableCell>
                  <TableCell className="font-medium">{p.name}</TableCell>
                  <TableCell>
                    {p.is_roll_call ? (
                      <Badge variant="secondary" className="bg-primary/10 text-primary">Daily roll call</Badge>
                    ) : (
                      <Badge variant="outline">Period register</Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-sm">{formatTimeRange(p.start_time, p.end_time)}</TableCell>
                  <TableCell>
                    <div className="flex gap-1">
                      <Button variant="ghost" size="icon" onClick={() => openEdit(p)} title="Edit period">
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button variant="ghost" size="icon" onClick={() => remove(p.id)} title="Remove period">
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
              {periods.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} className="text-center text-muted-foreground py-8">No periods configured</TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
