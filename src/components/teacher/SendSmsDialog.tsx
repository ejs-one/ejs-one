import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { cn } from "@/lib/utils";
import { MessageSquare, Send, UserX, Clock, AlertTriangle, Pencil } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

interface SendSmsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  studentName: string;
  studentId: string;
  parentPhone: string;
  defaultReason?: "absence" | "incident";
  date?: string;
}

const TEMPLATES: Record<string, string> = {
  absence: "Your child {name} was absent from school today ({date}). Please contact the school if you have any concerns.",
  late: "Your child {name} arrived late to school today ({date}). Please ensure punctuality.",
  misbehaviour: "We wish to inform you that your child {name} was involved in a behavioural incident at school today ({date}). Please contact the school to discuss this matter.",
  custom: "",
};

export default function SendSmsDialog({ open, onOpenChange, studentName, studentId, parentPhone, defaultReason = "incident", date }: SendSmsDialogProps) {
  const { toast } = useToast();
  const { user } = useAuth();
  const [reason, setReason] = useState(defaultReason === "absence" ? "absence" : "misbehaviour");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);

  const today = date || new Date().toISOString().slice(0, 10);

  function applyTemplate(key: string) {
    setReason(key);
    const tpl = TEMPLATES[key] || "";
    setMessage(tpl.replace("{name}", studentName).replace("{date}", today));
  }

  async function handleSend() {
    if (!message.trim()) {
      toast({ title: "Message is empty", variant: "destructive" });
      return;
    }
    setSending(true);
    try {
      const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
      const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
      const { data: sessionData } = await supabase.auth.getSession();
      const jwt = sessionData.session?.access_token;
      if (!jwt) throw new Error("Not authenticated");

      const res = await fetch(`${SUPABASE_URL}/functions/v1/send-custom-sms`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${jwt}`,
          "apikey": SUPABASE_KEY,
        },
        body: JSON.stringify({
          parent_phone: parentPhone,
          message: message.trim(),
          student_id: studentId,
          teacher_id: user?.id,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to send SMS");
      }
      toast({ title: "SMS sent successfully!" });
      onOpenChange(false);
      setMessage("");
    } catch (err: any) {
      toast({ title: "SMS failed", description: err.message, variant: "destructive" });
    } finally {
      setSending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <MessageSquare className="h-5 w-5" /> Send SMS to Parent
          </DialogTitle>
          <DialogDescription>
            Send a message to <strong>{studentName}</strong>'s parent ({parentPhone})
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label className="text-xs font-medium">Choose a category</Label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => applyTemplate("absence")}
                className={cn(
                  "flex items-start gap-2 rounded-lg border p-3 text-left transition-all hover:border-primary/50",
                  reason === "absence" ? "border-primary bg-primary/5 ring-1 ring-primary" : "border-border"
                )}
              >
                <UserX className="h-4 w-4 mt-0.5 text-destructive shrink-0" />
                <div>
                  <div className="text-sm font-medium">Absence</div>
                  <div className="text-xs text-muted-foreground">Student was absent</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => applyTemplate("late")}
                className={cn(
                  "flex items-start gap-2 rounded-lg border p-3 text-left transition-all hover:border-primary/50",
                  reason === "late" ? "border-primary bg-primary/5 ring-1 ring-primary" : "border-border"
                )}
              >
                <Clock className="h-4 w-4 mt-0.5 text-amber-500 shrink-0" />
                <div>
                  <div className="text-sm font-medium">Late</div>
                  <div className="text-xs text-muted-foreground">Late arrival</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => applyTemplate("misbehaviour")}
                className={cn(
                  "flex items-start gap-2 rounded-lg border p-3 text-left transition-all hover:border-primary/50",
                  reason === "misbehaviour" ? "border-primary bg-primary/5 ring-1 ring-primary" : "border-border"
                )}
              >
                <AlertTriangle className="h-4 w-4 mt-0.5 text-orange-500 shrink-0" />
                <div>
                  <div className="text-sm font-medium">Behavioural</div>
                  <div className="text-xs text-muted-foreground">Incident report</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => applyTemplate("custom")}
                className={cn(
                  "flex items-start gap-2 rounded-lg border p-3 text-left transition-all hover:border-primary/50",
                  reason === "custom" ? "border-primary bg-primary/5 ring-1 ring-primary" : "border-border"
                )}
              >
                <Pencil className="h-4 w-4 mt-0.5 text-primary shrink-0" />
                <div>
                  <div className="text-sm font-medium">Custom</div>
                  <div className="text-xs text-muted-foreground">Write your own</div>
                </div>
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-medium">Message</Label>
            <Textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Type your message here..."
              rows={4}
              maxLength={480}
            />
            <p className="text-xs text-muted-foreground text-right">{message.length}/480</p>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={sending}>Cancel</Button>
          <Button onClick={handleSend} disabled={sending || !message.trim()}>
            <Send className="mr-1 h-4 w-4" />
            {sending ? "Sending..." : "Send SMS"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
