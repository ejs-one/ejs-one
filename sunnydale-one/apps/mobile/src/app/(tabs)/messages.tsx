import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import type { Conversation, Profile } from '@sunnydaleone/shared';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/lib/supabase';
import { newId } from '@/lib/id';
import { Btn, Card, Empty, Screen, SectionTitle, SelectChips, uiStyles } from '@/components/ui';

interface ParticipantRow {
  user_id: string;
  profile: { full_name: string } | { full_name: string }[] | null;
}

interface ConversationRow extends Conversation {
  participants?: { user_id: string; full_name: string | null }[];
}

function participantName(p: ParticipantRow['profile']): string | null {
  if (Array.isArray(p)) return p[0]?.full_name ?? null;
  return p?.full_name ?? null;
}

export default function MessagesScreen() {
  const { profile } = useAuth();
  const [conversations, setConversations] = useState<ConversationRow[]>([]);
  const [contacts, setContacts] = useState<Profile[]>([]);
  const [contactId, setContactId] = useState('');

  async function loadConversations() {
    if (!profile) return;
    const { data } = await supabase
      .from('conversation_participants')
      .select('conversation_id, user_id, profile:profiles!conversation_participants_user_id_fkey(full_name)')
      .eq('user_id', profile.id);
    const convIds = [...new Set((data ?? []).map((r) => r.conversation_id as string))];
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
          .eq('conversation_id', c.id as string)
          .neq('user_id', profile.id);
        return {
          ...(c as Conversation),
          participants: (parts ?? []).map((p) => ({
            user_id: p.user_id as string,
            full_name: participantName(p.profile as ParticipantRow['profile']),
          })),
        };
      })
    );
    setConversations(withParts);
  }

  useEffect(() => {
    if (!profile) return;
    void (async () => {
      const { data } = await supabase
        .from('conversation_participants')
        .select('conversation_id, user_id, profile:profiles!conversation_participants_user_id_fkey(full_name)')
        .eq('user_id', profile.id);
      const convIds = [...new Set((data ?? []).map((r) => r.conversation_id as string))];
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
            .eq('conversation_id', c.id as string)
            .neq('user_id', profile.id);
          return {
            ...(c as Conversation),
            participants: (parts ?? []).map((p) => ({
              user_id: p.user_id as string,
              full_name: participantName(p.profile as ParticipantRow['profile']),
            })),
          };
        })
      );
      setConversations(withParts);
    })();
    supabase
      .from('profiles')
      .select('*')
      .neq('id', profile.id)
      .order('full_name')
      .then(({ data }) => setContacts((data as Profile[]) ?? []));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.id]);

  async function startConversation() {
    if (!contactId || !profile) return;
    // Reuse an existing 1:1 thread if one exists.
    const existing = conversations.find(
      (c) => c.participants?.length === 1 && c.participants[0].user_id === contactId
    );
    if (existing) {
      setContactId('');
      router.push(`/thread/${existing.id}`);
      return;
    }
    const convId = newId();
    const { error: convErr } = await supabase.from('conversations').insert({
      id: convId,
      created_by: profile.id,
    });
    if (convErr) return;
    await supabase.from('conversation_participants').insert([
      { conversation_id: convId, user_id: profile.id },
      { conversation_id: convId, user_id: contactId },
    ]);
    setContactId('');
    await loadConversations();
    router.push(`/thread/${convId}`);
  }

  return (
    <Screen>
      <Card>
        <SectionTitle>Start a chat</SectionTitle>
        <SelectChips
          label="Someone"
          value={contactId}
          onChange={setContactId}
          options={contacts.map((c) => ({
            value: c.id,
            label: `${c.full_name || c.email || 'Unknown'} (${c.role})`,
          }))}
        />
        <Btn label="Start" onPress={() => void startConversation()} disabled={!contactId} />
      </Card>

      <Card>
        <SectionTitle>Conversations</SectionTitle>
        {conversations.length === 0 ? (
          <Empty message="No conversations yet." />
        ) : (
          conversations.map((c) => (
            <Pressable
              key={c.id}
              onPress={() => router.push(`/thread/${c.id}`)}
              style={({ pressed }) => [styles.row, pressed && { backgroundColor: '#f1f5f9' }]}
            >
              <View style={styles.rowText}>
                <Text style={uiStyles.body}>
                  {c.participants?.map((p) => p.full_name).filter(Boolean).join(', ') || 'Conversation'}
                </Text>
                {c.last_message_at ? (
                  <Text style={uiStyles.meta}>
                    {new Date(c.last_message_at).toLocaleString([], {
                      dateStyle: 'short',
                      timeStyle: 'short',
                    })}
                  </Text>
                ) : null}
              </View>
              <Text style={uiStyles.link}>Open →</Text>
            </Pressable>
          ))
        )}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
    gap: 8,
  },
  rowText: { flex: 1, gap: 2 },
});
