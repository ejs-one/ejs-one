import { useCallback, useEffect, useState, type FormEvent } from "react";
import { SCHOOL } from "@/lib/school.config";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { NOTIFICATIONS_READ } from "@/hooks/useUnreadMessages";
import { MessageCircle, Send } from "lucide-react";

type Tables = Database["public"]["Tables"];
type AppRole = Database["public"]["Enums"]["app_role"];
type Conversation = Tables["conversations"]["Row"];
type MessageRow = Tables["messages"]["Row"];
type ProfileRow = Tables["profiles"]["Row"];

/**
 * Who a member of staff may start a thread with.
 *
 * Learner accounts (the 28 prefects) are deliberately left out: this is the
 * parent-teacher channel, and a directory that offers every learner in the school
 * as a contact is a directory nobody trusts. Staff and families only.
 */
const CONTACT_ROLES: AppRole[] = ["parent", "admin", "teacher", "clerk"];

/** Only accounts the office has admitted are offered as a contact. */
const APPROVED = "approved";

type Contact = Pick<ProfileRow, "id" | "full_name" | "email" | "role">;

interface Participant {
  user_id: string;
  full_name: string | null;
  role: AppRole | null;
}

interface ConversationItem extends Conversation {
  participants: Participant[];
}

function roleLabel(role: AppRole | null): string {
  switch (role) {
    case "admin":
      return "Administrator";
    case "teacher":
      return "Teacher";
    case "clerk":
      return "Clerk";
    case "parent":
      return "Parent / guardian";
    default:
      return "";
  }
}

function timeOf(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function whenOf(iso: string | null): string {
  if (!iso) return "";
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const d = new Date(iso);
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  if (sameDay) return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
}

/**
 * Parent <-> staff messaging, in the app staff are already signed in to.
 *
 * Staff are routed here by landing logic and previously had no way to reach this
 * data at all: the conversation tables have always allowed them, only the page was
 * missing. Everything below is the same flow the parent portal uses, so both sides
 * read and write the same rows.
 */
export default function Messages() {
  const { user } = useAuth();
  const { toast } = useToast();
  const me = user?.id ?? null;

  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const [messages, setMessages] = useState<MessageRow[]>([]);
  const [draft, setDraft] = useState("");
  const [contactId, setContactId] = useState("");
  const [loading, setLoading] = useState(true);

  const loadConversations = useCallback(async () => {
    if (!me) return;
    const { data: mine, error: mineErr } = await supabase
      .from("conversation_participants")
      .select("conversation_id")
      .eq("user_id", me);
    if (mineErr) {
      toast({ title: "Could not load conversations", description: mineErr.message, variant: "destructive" });
      return;
    }
    const convIds = [...new Set((mine ?? []).map((r) => r.conversation_id))];
    if (convIds.length === 0) {
      setConversations([]);
      return;
    }

    // Two round trips instead of one per conversation: the list is ordered by the
    // last message, so every thread's participants are needed before anything is
    // drawn anyway.
    const [{ data: convs, error: convErr }, { data: partRows, error: partErr }] = await Promise.all([
      supabase
        .from("conversations")
        .select("id, created_by, last_message_at, created_at")
        .in("id", convIds)
        .order("last_message_at", { ascending: false, nullsFirst: false }),
      supabase
        .from("conversation_participants")
        .select("conversation_id, user_id")
        .in("conversation_id", convIds)
        .neq("user_id", me),
    ]);
    if (convErr || partErr) {
      toast({
        title: "Could not load conversations",
        description: convErr?.message ?? partErr?.message,
        variant: "destructive",
      });
      return;
    }

    const otherIds = [...new Set((partRows ?? []).map((p) => p.user_id))];
    const { data: profRows } = otherIds.length
      ? await supabase.from("profiles").select("id, full_name, role").in("id", otherIds)
      : { data: [] as { id: string; full_name: string | null; role: AppRole | null }[] };
    const byId = new Map((profRows ?? []).map((p) => [p.id, p]));

    setConversations(
      (convs ?? []).map((c) => ({
        ...c,
        participants: (partRows ?? [])
          .filter((p) => p.conversation_id === c.id)
          .map((p) => {
            const prof = byId.get(p.user_id);
            return { user_id: p.user_id, full_name: prof?.full_name ?? null, role: prof?.role ?? null };
          }),
      })),
    );
  }, [me, toast]);

  useEffect(() => {
    if (!me) return;
    let cancelled = false;
    void (async () => {
      await loadConversations();
      const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name, email, role")
        .neq("id", me)
        .in("role", CONTACT_ROLES)
        .eq("account_status", APPROVED)
        .order("full_name");
      if (cancelled) return;
      if (error) {
        toast({ title: "Could not load contacts", description: error.message, variant: "destructive" });
      } else {
        setContacts((data ?? []) as Contact[]);
      }
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [me, loadConversations, toast]);

  // Opening the inbox means the person has seen what was waiting: the sidebar
  // count is the notification, and a count that stays up after the page is open
  // would be a bell that never stops ringing.
  useEffect(() => {
    if (!me) return;
    let cancelled = false;
    void (async () => {
      const { error } = await supabase
        .from("notifications")
        .update({ read_at: new Date().toISOString() })
        .eq("user_id", me)
        .eq("type", "message")
        .is("read_at", null);
      if (!cancelled && !error) window.dispatchEvent(new Event(NOTIFICATIONS_READ));
    })();
    return () => {
      cancelled = true;
    };
  }, [me]);

  // Open thread + live updates. The INSERT handler dedupes by id, so a row that
  // arrived through the select above and again through realtime is drawn once.
  useEffect(() => {
    if (!active) {
      setMessages([]);
      return;
    }
    let cancelled = false;
    void (async () => {
      const { data, error } = await supabase
        .from("messages")
        .select("*")
        .eq("conversation_id", active)
        .order("created_at", { ascending: true });
      if (!cancelled && error) {
        toast({ title: "Could not load messages", description: error.message, variant: "destructive" });
      } else if (!cancelled) {
        setMessages(data ?? []);
      }
    })();

    const channel = supabase
      .channel(`staff-messages-${active}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages", filter: `conversation_id=eq.${active}` },
        (payload) => {
          const next = payload.new as MessageRow;
          setMessages((prev) => (prev.some((m) => m.id === next.id) ? prev : [...prev, next]));
        },
      )
      .subscribe();

    return () => {
      cancelled = true;
      void supabase.removeChannel(channel);
    };
  }, [active, toast]);

  async function startConversation(e: FormEvent) {
    e.preventDefault();
    if (!contactId || !me) return;

    // Reuse an existing 1:1 thread if one exists.
    const existing = conversations.find(
      (c) => c.participants.length === 1 && c.participants[0].user_id === contactId,
    );
    if (existing) {
      setActive(existing.id);
      setContactId("");
      return;
    }

    const convId = crypto.randomUUID();
    const { error: convErr } = await supabase.from("conversations").insert({ id: convId, created_by: me });
    if (convErr) {
      toast({ title: "Could not start a chat", description: convErr.message, variant: "destructive" });
      return;
    }
    // One statement for both rows, exactly as the parent portal does it.
    const { error: partErr } = await supabase.from("conversation_participants").insert([
      { conversation_id: convId, user_id: me },
      { conversation_id: convId, user_id: contactId },
    ]);
    if (partErr) {
      toast({ title: "Could not start a chat", description: partErr.message, variant: "destructive" });
      return;
    }
    setContactId("");
    await loadConversations();
    setActive(convId);
  }

  async function send(e: FormEvent) {
    e.preventDefault();
    const body = draft.trim();
    if (!body || !active || !me) return;
    setDraft("");
    const { data, error } = await supabase
      .from("messages")
      .insert({ conversation_id: active, sender_id: me, body })
      .select()
      .single();
    if (error) {
      // Put the text back: a message that vanished is worse than a failed send.
      setDraft(body);
      toast({ title: "Message not sent", description: error.message, variant: "destructive" });
      return;
    }
    setMessages((prev) => (prev.some((m) => m.id === data.id) ? prev : [...prev, data]));
    void loadConversations();
  }

  const selected = conversations.find((c) => c.id === active) ?? null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Messages</h1>
        <p className="text-sm text-muted-foreground">
          What parents and colleagues send you. Replies land in the parent's {SCHOOL.appName} app straight away.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <MessageCircle className="h-4 w-4" /> Start a chat
              </CardTitle>
              <CardDescription>Pick a parent or a colleague. The thread stays private to the two of you.</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={startConversation} className="flex flex-col gap-3 sm:flex-row sm:items-end">
                <div className="flex-1">
                  <Select value={contactId} onValueChange={setContactId}>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Choose someone…" />
                    </SelectTrigger>
                    <SelectContent>
                      {contacts.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.full_name || c.email || "Unknown"} ({roleLabel(c.role) || c.role})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <Button type="submit" disabled={!contactId} className="sm:w-auto">
                  <Send className="mr-2 h-4 w-4" /> Start
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                Conversations
                {conversations.length > 0 && <Badge>{conversations.length}</Badge>}
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              {loading ? (
                <p className="px-4 pb-4 text-sm text-muted-foreground">Loading…</p>
              ) : conversations.length === 0 ? (
                <p className="px-4 pb-4 text-sm text-muted-foreground">No conversations yet.</p>
              ) : (
                <ul className="max-h-[50vh] divide-y divide-border overflow-y-auto">
                  {conversations.map((c) => (
                    <li key={c.id}>
                      <button
                        type="button"
                        onClick={() => setActive(c.id)}
                        className={`flex w-full flex-col gap-0.5 px-4 py-3 text-left transition-colors ${
                          active === c.id ? "bg-accent font-medium" : "hover:bg-accent/60"
                        }`}
                      >
                        <span className="truncate text-sm">
                          {c.participants.map((p) => p.full_name).filter(Boolean).join(", ") || "Conversation"}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {c.last_message_at ? `Last message ${whenOf(c.last_message_at)}` : "No messages yet"}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="md:col-span-2">
          <Card>
            {!active ? (
              <CardContent className="flex h-[60vh] items-center justify-center">
                <p className="text-sm text-muted-foreground">Select or start a conversation.</p>
              </CardContent>
            ) : (
              <CardContent className="flex h-[60vh] flex-col p-0">
                <div className="border-b border-border px-4 py-3">
                  <p className="text-sm font-medium">
                    {selected?.participants.map((p) => p.full_name).filter(Boolean).join(", ") || "Conversation"}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {selected?.participants.map((p) => roleLabel(p.role)).filter(Boolean).join(" · ")}
                  </p>
                </div>

                <div className="flex-1 space-y-2 overflow-y-auto p-4">
                  {messages.length === 0 && (
                    <p className="text-sm text-muted-foreground">No messages yet. Say hello.</p>
                  )}
                  {messages.map((m) => {
                    const mine = m.sender_id === me;
                    return (
                      <div key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                        <div
                          className={`max-w-[75%] rounded-xl px-3 py-2 text-sm ${
                            mine ? "bg-primary text-primary-foreground" : "bg-muted text-foreground"
                          }`}
                        >
                          <p className="whitespace-pre-wrap break-words">{m.body}</p>
                          <p className={`mt-1 text-[10px] ${mine ? "opacity-70" : "text-muted-foreground"}`}>
                            {timeOf(m.created_at)}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <form onSubmit={send} className="flex gap-2 border-t border-border p-3">
                  <Input
                    placeholder="Type a message…"
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                  />
                  <Button type="submit" disabled={!draft.trim()}>
                    <Send className="mr-2 h-4 w-4" /> Send
                  </Button>
                </form>
              </CardContent>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
