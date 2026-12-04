import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Conversation, Message, Profile } from '@sunnydaleone/shared';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/lib/supabase';
import { Button, Card, Empty, Field, PageHeader, inputClass } from '@/components/ui';

interface ConversationRow extends Conversation {
  participants?: { user_id: string; profile: Pick<Profile, 'full_name'> | null }[];
}

export function MessagesPage() {
  const { profile } = useAuth();
  const [conversations, setConversations] = useState<ConversationRow[]>([]);
  const [contacts, setContacts] = useState<Profile[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState('');
  const [contactId, setContactId] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);

  async function loadConversations() {
    const { data } = await supabase
      .from('conversation_participants')
      .select('conversation_id, user_id, profile:profiles!conversation_participants_user_id_fkey(full_name)')
      .eq('user_id', profile!.id);
    const convIds = [...new Set((data ?? []).map((r) => r.conversation_id))];
    if (convIds.length === 0) {
      setConversations([]);
      return;
    }
    const { data: convs } = await supabase
      .from('conversations')
      .select('id, created_by, last_message_at, created_at')
      .in('id', convIds)
      .order('last_message_at', { ascending: false, nullsFirst: false });

    const withParts: ConversationRow[] = await Promise.all(
      (convs ?? []).map(async (c) => {
        const { data: parts } = await supabase
          .from('conversation_participants')
          .select('user_id, profile:profiles!conversation_participants_user_id_fkey(full_name)')
          .eq('conversation_id', c.id)
          .neq('user_id', profile!.id);
        return {
          ...c,
          participants: (parts ?? []).map((p) => ({
            user_id: p.user_id as string,
            profile: Array.isArray(p.profile) ? (p.profile[0] ?? null) : (p.profile as Pick<Profile, 'full_name'> | null),
          })),
        };
      })
    );
    setConversations(withParts);
  }

  useEffect(() => {
    if (!profile) return;
    void loadConversations();
    supabase
      .from('profiles')
      .select('*')
      .neq('id', profile.id)
      .order('full_name')
      .then(({ data }) => setContacts(data ?? []));
  }, [profile?.id]);

  useEffect(() => {
    if (!active) return;
    async function load() {
      const { data } = await supabase
        .from('messages')
        .select('*')
        .eq('conversation_id', active)
        .order('created_at', { ascending: true });
      setMessages(data ?? []);
    }
    void load();

    const channel = supabase
      .channel(`messages-${active}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages', filter: `conversation_id=eq.${active}` },
        (payload) => {
          setMessages((prev) => {
            const next = payload.new as Message;
            return prev.some((m) => m.id === next.id) ? prev : [...prev, next];
          });
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [active]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  // On a phone the conversation list is stacked above the thread, so tapping a
  // conversation leaves the thread below the fold. Bring it into view — but only
  // below md, where the columns are stacked; on desktop it is already visible.
  useEffect(() => {
    if (!active) return;
    if (window.matchMedia('(min-width: 768px)').matches) return;
    document
      .getElementById('thread')
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [active]);

  async function startConversation(e: FormEvent) {
    e.preventDefault();
    if (!contactId) return;
    // Reuse an existing 1:1 thread if one exists.
    const existing = conversations.find(
      (c) => c.participants?.length === 1 && c.participants[0].user_id === contactId
    );
    if (existing) {
      setActive(existing.id);
      setContactId('');
      return;
    }
    const convId = crypto.randomUUID();
    const { error: convErr } = await supabase.from('conversations').insert({
      id: convId,
      created_by: profile!.id,
    });
    if (convErr) return;
    await supabase.from('conversation_participants').insert([
      { conversation_id: convId, user_id: profile!.id },
      { conversation_id: convId, user_id: contactId },
    ]);
    setContactId('');
    await loadConversations();
    setActive(convId);
  }

  async function send(e: FormEvent) {
    e.preventDefault();
    if (!draft.trim() || !active) return;
    const body = draft.trim();
    setDraft('');
    await supabase
      .from('messages')
      .insert({ conversation_id: active, sender_id: profile!.id, body });
  }

  return (
    <div>
      <PageHeader title="Messages" />
      <div className="grid gap-4 md:grid-cols-3">
        <div className="space-y-3">
          <Card>
            <form onSubmit={startConversation} className="space-y-2">
              <Field label="Start a chat">
                <select className={inputClass} value={contactId} onChange={(e) => setContactId(e.target.value)}>
                  <option value="">Choose someone…</option>
                  {contacts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.full_name || c.email} ({c.role})
                    </option>
                  ))}
                </select>
              </Field>
              <Button type="submit" disabled={!contactId}>
                Start
              </Button>
            </form>
          </Card>
          <Card>
            {conversations.length === 0 ? (
              <Empty message="No conversations yet." />
            ) : (
              <ul className="divide-y divide-slate-100">
                {conversations.map((c) => (
                  <li key={c.id}>
                    <button
                      onClick={() => setActive(c.id)}
                      className={`w-full px-2 py-2 text-left text-sm ${
                        active === c.id ? 'rounded bg-brand-50 font-medium text-brand-700' : 'hover:bg-slate-50'
                      }`}
                    >
                      {c.participants?.map((p) => p.profile?.full_name).join(', ') || 'Conversation'}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

            <div className="md:col-span-2">
          <Card>
            {!active ? (
              <Empty message="Select or start a conversation." />
            ) : (
              <div id="thread" className="flex h-[60vh] flex-col">
                <div className="flex-1 space-y-2 overflow-y-auto p-2">
                  {messages.map((m) => (
                    <div
                      key={m.id}
                      className={`max-w-[75%] rounded-xl px-3 py-2 text-sm ${
                        m.sender_id === profile?.id
                          ? 'ml-auto bg-brand-600 text-white'
                          : 'bg-slate-100 text-slate-800'
                      }`}
                    >
                      <p className="whitespace-pre-wrap">{m.body}</p>
                      <p className={`mt-1 text-[10px] ${m.sender_id === profile?.id ? 'text-brand-100' : 'text-slate-400'}`}>
                        {new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </p>
                    </div>
                  ))}
                  <div ref={bottomRef} />
                </div>
                <form onSubmit={send} className="flex gap-2 border-t border-slate-100 pt-3">
                  <input
                    className={inputClass}
                    placeholder="Type a message…"
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                  />
                  <Button type="submit" disabled={!draft.trim()}>
                    Send
                  </Button>
                </form>
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
