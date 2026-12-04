import { useEffect, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Message } from '@sunnydaleone/shared';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/lib/supabase';
import { Btn, Empty, Input } from '@/components/ui';

export default function ThreadScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useAuth();
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState('');
  // The composer is pinned to the bottom edge, which is exactly where the
  // gesture bar is. Pad it by the inset so the Send button stays tappable.
  const insets = useSafeAreaInsets();
  const scrollRef = useRef<ScrollView>(null);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;

    supabase
      .from('messages')
      .select('*')
      .eq('conversation_id', id)
      .order('created_at', { ascending: true })
      .then(({ data }) => {
        if (!cancelled) setMessages((data as Message[]) ?? []);
      });

    const channel = supabase
      .channel(`messages-${id}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages', filter: `conversation_id=eq.${id}` },
        (payload) => {
          setMessages((prev) => {
            const next = payload.new as Message;
            return prev.some((m) => m.id === next.id) ? prev : [...prev, next];
          });
        }
      )
      .subscribe();

    return () => {
      cancelled = true;
      void supabase.removeChannel(channel);
    };
  }, [id]);

  useEffect(() => {
    const t = setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 50);
    return () => clearTimeout(t);
  }, [messages.length]);

  async function send() {
    const body = draft.trim();
    if (!body || !id || !profile) return;
    setDraft('');
    const { error } = await supabase
      .from('messages')
      .insert({ conversation_id: id, sender_id: profile.id, body });
    if (error) {
      // Put the text back so the user can retry.
      setDraft(body);
    }
  }

  if (!id) {
    return (
      <View style={styles.missing}>
        <Empty message="Conversation not found." />
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 88 : 0}
    >
      <ScrollView
        ref={scrollRef}
        style={styles.flex}
        contentContainerStyle={styles.list}
      >
        {messages.length === 0 ? <Empty message="No messages yet. Say hello!" /> : null}
        {messages.map((m) => {
          const mine = m.sender_id === profile?.id;
          return (
            <View key={m.id} style={[styles.bubble, mine ? styles.mine : styles.theirs]}>
              <Text style={mine ? styles.mineText : styles.theirsText}>{m.body}</Text>
              <Text style={[styles.time, mine ? styles.timeMine : styles.timeTheirs]}>
                {new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </Text>
            </View>
          );
        })}
      </ScrollView>
      <View style={[styles.composer, { paddingBottom: insets.bottom + 10 }]}>
        <View style={styles.composerInput}>
          <Input
            placeholder="Type a message…"
            value={draft}
            onChangeText={setDraft}
            onSubmitEditing={() => void send()}
          />
        </View>
        <Btn label="Send" onPress={() => void send()} disabled={!draft.trim()} />
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: '#f1f5f9' },
  missing: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  list: { padding: 14, gap: 8, paddingBottom: 20 },
  bubble: { maxWidth: '80%', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8 },
  mine: { alignSelf: 'flex-end', backgroundColor: '#36404f' },
  theirs: { alignSelf: 'flex-start', backgroundColor: '#e8edf4' },
  mineText: { color: '#ffffff', fontSize: 14, lineHeight: 19 },
  theirsText: { color: '#0f172a', fontSize: 14, lineHeight: 19 },
  time: { fontSize: 10, marginTop: 3 },
  timeMine: { color: '#c7d0dc' },
  timeTheirs: { color: '#94a3b8' },
  composer: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 10,
    paddingTop: 10,
    backgroundColor: '#ffffff',
    borderTopWidth: 1,
    borderTopColor: '#e2e8f0',
    alignItems: 'center',
  },
  composerInput: { flex: 1 },
});
