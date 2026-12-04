import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Class, EventRsvp, RsvpStatus, SchoolEvent } from '@sunnydaleone/shared';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/lib/supabase';
import { Btn, Card, Empty, ErrorNote, Field, Input, Meta, Screen, SectionTitle, SelectChips, TextArea } from '@/components/ui';

interface EventRow extends SchoolEvent {
  klass?: { name: string } | { name: string }[] | null;
  rsvp?: { response: RsvpStatus; user_id: string }[] | { response: RsvpStatus; user_id: string } | null;
  mine?: Pick<EventRsvp, 'response'> | null;
}

const RSVP_OPTIONS: { value: RsvpStatus; label: string }[] = [
  { value: 'going', label: 'Going' },
  { value: 'maybe', label: 'Maybe' },
  { value: 'not_going', label: "Can't" },
];

export default function EventsScreen() {
  const { role, profile } = useAuth();
  const [rows, setRows] = useState<EventRow[]>([]);
  const [classes, setClasses] = useState<Class[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [location, setLocation] = useState('');
  const [startsAt, setStartsAt] = useState('');
  const [classId, setClassId] = useState('');

  const canPost = role === 'teacher' || role === 'admin';

  async function load() {
    const { data } = await supabase
      .from('events')
      .select(
        '*, klass:classes!events_class_id_fkey(name), rsvp:event_rsvps!event_rsvps_event_id_fkey(response, user_id)'
      )
      .order('starts_at', { ascending: true });
    const shaped = ((data ?? []) as unknown as EventRow[]).map((e) => {
      const list = Array.isArray(e.rsvp) ? e.rsvp : e.rsvp ? [e.rsvp] : [];
      const mine = list.find((r) => r.user_id === profile?.id) ?? null;
      return { ...e, mine };
    });
    setRows(shaped);
  }

  useEffect(() => {
    void (async () => {
      const { data } = await supabase
        .from('events')
        .select(
          '*, klass:classes!events_class_id_fkey(name), rsvp:event_rsvps!event_rsvps_event_id_fkey(response, user_id)'
        )
        .order('starts_at', { ascending: true });
      const shaped = ((data ?? []) as unknown as EventRow[]).map((e) => {
        const list = Array.isArray(e.rsvp) ? e.rsvp : e.rsvp ? [e.rsvp] : [];
        const mine = list.find((r) => r.user_id === profile?.id) ?? null;
        return { ...e, mine };
      });
      setRows(shaped);
    })();
    if (canPost) {
      supabase
        .from('classes')
        .select('*')
        .order('name')
        .then(({ data }) => setClasses((data as Class[]) ?? []));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role, profile?.id]);

  async function onPost() {
    setError(null);
    if (!title.trim()) {
      setError('Title is required.');
      return;
    }
    const parsed = new Date(startsAt.replace(' ', 'T'));
    if (!startsAt || Number.isNaN(parsed.getTime())) {
      setError('Enter the start as YYYY-MM-DD HH:MM.');
      return;
    }
    const { error } = await supabase.from('events').insert({
      title,
      description,
      location,
      starts_at: parsed.toISOString(),
      class_id: classId || null,
      created_by: profile!.id,
    });
    if (error) {
      setError(error.message);
      return;
    }
    setTitle('');
    setDescription('');
    setLocation('');
    setStartsAt('');
    setClassId('');
    setShowForm(false);
    await load();
  }

  async function respond(eventId: string, response: RsvpStatus) {
    const { error } = await supabase
      .from('event_rsvps')
      .upsert({ event_id: eventId, user_id: profile!.id, response }, { onConflict: 'event_id,user_id' });
    if (!error) await load();
  }

  async function remove(id: string) {
    await supabase.from('events').delete().eq('id', id);
    await load();
  }

  return (
    <Screen>
      {canPost ? (
        <Btn label={showForm ? 'Close' : 'New event'} variant="secondary" onPress={() => setShowForm((v) => !v)} />
      ) : null}

      {showForm && (
        <Card>
          {error ? <ErrorNote message={error} /> : null}
          <Field label="Title">
            <Input value={title} onChangeText={setTitle} />
          </Field>
          <Field label="Description">
            <TextArea value={description} onChangeText={setDescription} />
          </Field>
          <Field label="Location">
            <Input value={location} onChangeText={setLocation} placeholder="Optional" />
          </Field>
          <Field label="Starts">
            <Input value={startsAt} onChangeText={setStartsAt} placeholder="YYYY-MM-DD HH:MM" />
          </Field>
          <SelectChips
            label="Audience"
            value={classId}
            onChange={setClassId}
            options={classes.map((c) => ({ value: c.id, label: c.name }))}
            allowClear={role === 'admin' ? 'Whole school' : 'Select a class'}
          />
          <Btn label="Create event" onPress={() => void onPost()} />
        </Card>
      )}

      <Card>
        <SectionTitle>Events</SectionTitle>
        {rows.length === 0 ? (
          <Empty message="No events scheduled." />
        ) : (
          rows.map((row) => {
            const klass = Array.isArray(row.klass) ? row.klass[0] : row.klass;
            return (
              <View key={row.id} style={styles.row}>
                <View style={styles.rowMain}>
                  <Text style={styles.title}>{row.title}</Text>
                  {row.description ? <Text style={styles.desc}>{row.description}</Text> : null}
                  <Meta>
                    {new Date(row.starts_at).toLocaleString([], { dateStyle: 'full', timeStyle: 'short' })}
                    {row.location ? ` · ${row.location}` : ''} · {klass?.name ?? 'Whole school'}
                  </Meta>
                  <SelectChips
                    value={row.mine?.response ?? ''}
                    onChange={(v) => void respond(row.id, v as RsvpStatus)}
                    options={RSVP_OPTIONS}
                    allowClear="No response"
                  />
                </View>
                {(role === 'admin' || row.created_by === profile?.id) && (
                  <Pressable onPress={() => void remove(row.id)} hitSlop={6}>
                    <Text style={styles.delete}>Delete</Text>
                  </Pressable>
                )}
              </View>
            );
          })
        )}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: {
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
    paddingTop: 8,
    gap: 6,
  },
  rowMain: { flex: 1, gap: 6 },
  title: { fontSize: 15, fontWeight: '600', color: '#0f172a' },
  desc: { fontSize: 13, color: '#475569', lineHeight: 18 },
  delete: { fontSize: 12, color: '#dc2626', fontWeight: '600', alignSelf: 'flex-end' },
});
