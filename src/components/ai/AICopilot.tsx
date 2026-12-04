import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Sparkles, X, Send, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/useAuth";

type Msg = { role: "user" | "assistant"; content: string };

const SUGGESTED = [
  "Which learners are at risk?",
  "Summarize this month's attendance.",
  "Which class has the worst attendance?",
  "Who has 3 consecutive absences?",
];

export default function AICopilot() {
  const { role } = useAuth();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<Msg[]>([
    { role: "assistant", content: "Hi! I'm your AI Copilot. Ask me about attendance, at-risk learners, classes or trends." },
  ]);
  const [loading, setLoading] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, loading]);

  if (role !== "admin") return null;

  const send = async (text: string) => {
    const q = text.trim();
    if (!q || loading) return;
    setInput("");
    const next: Msg[] = [...messages, { role: "user", content: q }];
    setMessages(next);
    setLoading(true);

    try {
      const { data: sess } = await (await import("@/integrations/supabase/client")).supabase.auth.getSession();
      const token = sess.session?.access_token;
      const resp = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/ai-copilot-chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ messages: next.filter((m) => m.role !== "assistant" || messages.indexOf(m) !== 0) }),
      });

      if (resp.status === 429) {
        setMessages([...next, { role: "assistant", content: "Rate limit hit. Try again in a moment." }]);
        setLoading(false);
        return;
      }
      if (resp.status === 402) {
        setMessages([...next, { role: "assistant", content: "AI credits exhausted. Add credits in Settings → Workspace → Usage." }]);
        setLoading(false);
        return;
      }
      if (!resp.ok || !resp.body) throw new Error("Stream failed");

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let acc = "";
      setMessages([...next, { role: "assistant", content: "" }]);

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let nl: number;
        while ((nl = buffer.indexOf("\n")) !== -1) {
          let line = buffer.slice(0, nl);
          buffer = buffer.slice(nl + 1);
          if (line.endsWith("\r")) line = line.slice(0, -1);
          if (line.startsWith(":") || !line.startsWith("data: ")) continue;
          const payload = line.slice(6).trim();
          if (payload === "[DONE]") { buffer = ""; break; }
          try {
            const parsed = JSON.parse(payload);
            const delta = parsed.choices?.[0]?.delta?.content;
            if (delta) {
              acc += delta;
              setMessages((m) => {
                const c = [...m];
                c[c.length - 1] = { role: "assistant", content: acc };
                return c;
              });
            }
          } catch {
            buffer = line + "\n" + buffer;
            break;
          }
        }
      }
    } catch (e: any) {
      setMessages([...next, { role: "assistant", content: "Sorry, something went wrong: " + (e.message ?? "unknown error") }]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      {/* Floating button */}
      <button
        onClick={() => setOpen(true)}
        className={cn(
          "fixed bottom-6 right-6 z-40 flex h-14 w-14 items-center justify-center rounded-full shadow-2xl",
          "bg-gradient-to-br from-primary to-purple-500 text-white",
          "hover:scale-110 transition-transform",
          open && "scale-0"
        )}
        aria-label="Open AI Copilot"
      >
        <Sparkles className="h-6 w-6" />
        <span className="absolute -top-1 -right-1 h-3 w-3 rounded-full bg-green-500 animate-pulse" />
      </button>

      {/* Panel */}
      {open && (
        <>
          <div className="fixed inset-0 z-40 bg-black/40 backdrop-blur-sm md:hidden" onClick={() => setOpen(false)} />
          <aside className={cn(
            "fixed z-50 bg-card border-l border-border shadow-2xl flex flex-col",
            "inset-x-0 bottom-0 top-14 md:inset-y-0 md:right-0 md:left-auto md:top-0 md:w-[420px]"
          )}>
            <header className="flex items-center justify-between gap-2 px-4 py-3 border-b bg-gradient-to-r from-primary/10 to-purple-500/10">
              <div className="flex items-center gap-2">
                <div className="rounded-md bg-gradient-to-br from-primary to-purple-500 p-1.5">
                  <Sparkles className="h-4 w-4 text-white" />
                </div>
                <div>
                  <p className="text-sm font-semibold">AI Copilot</p>
                  <p className="text-[10px] text-muted-foreground">School intelligence assistant</p>
                </div>
              </div>
              <Button variant="ghost" size="icon" onClick={() => setOpen(false)}><X className="h-4 w-4" /></Button>
            </header>

            <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-3">
              {messages.map((m, i) => (
                <div key={i} className={cn("flex", m.role === "user" ? "justify-end" : "justify-start")}>
                  <div className={cn(
                    "max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm whitespace-pre-wrap",
                    m.role === "user" ? "bg-primary text-primary-foreground rounded-br-sm" : "bg-muted rounded-bl-sm"
                  )}>
                    {m.content || (loading && i === messages.length - 1 ? <Loader2 className="h-4 w-4 animate-spin" /> : null)}
                  </div>
                </div>
              ))}
              {messages.length <= 1 && (
                <div className="pt-2 space-y-1.5">
                  <p className="text-xs text-muted-foreground px-1">Try asking:</p>
                  {SUGGESTED.map((s) => (
                    <button key={s} onClick={() => send(s)} className="block w-full text-left text-xs rounded-md border border-border/50 bg-background hover:bg-muted px-3 py-2 transition">
                      {s}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <form
              onSubmit={(e) => { e.preventDefault(); send(input); }}
              className="border-t p-3 flex gap-2"
            >
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask about attendance, risks, classes…"
                className="flex-1 rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                disabled={loading}
              />
              <Button type="submit" size="icon" disabled={loading || !input.trim()}>
                {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              </Button>
            </form>
          </aside>
        </>
      )}
    </>
  );
}
