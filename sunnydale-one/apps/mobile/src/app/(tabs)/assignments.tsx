import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Assignment, Class } from '@sunnydaleone/shared';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/lib/supabase';
import { Btn, Card, Empty, ErrorNote, Field, Input, Meta, Screen, SectionTitle, SelectChips, TextArea } from '@/components/ui';

interface AssignmentRow extends Assignment {
  klass?: { name: string } | { name: string }[] | null;
  teacher?: { full_name: string } | { full_name: string }[] | null;
}

function joinName(v: AssignmentRow['klass'] | AssignmentRow['teacher']): string | null {
  if (Array.isArray(v)) return v[0] && 'name' in v[0] ? v[0].name : v[0] && 'full_name' in v[0] ? v[0].full_name : null;
  if (v && 'name' in v) return v.name;
  if (v && 'full_name' in v) return v.full_name;
  return null;
}

export default function AssignmentsScreen() {
  const { role, profile } = useAuth();
  const [rows, setRows] = useState<AssignmentRow[]>([]);
  const [classes, setClasses] = useState<Class[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [classId, setClassId] = useState('');

  const canPost = role === 'teacher' || role === 'admin';

  async function load() {
    const { data } = await supabase
      .from('assignments')
      .select('*, klass:classes!assignments_class_id_fkey(name), teacher:profiles!assignments_teacher_id_fkey(full_name)')
      .order('due_date', { ascending: true });
    setRows((data as unknown as AssignmentRow[]) ?? []);
  }

  useEffect(() => {
    // Inline fetch (first statement awaited) so no setState runs synchronously
    // in the effect body; `load()` remains for refresh calls from handlers.
    void (async () => {
      const { data } = await supabase
        .from('assignments')
        .select('*, klass:classes!assignments_class_id_fkey(name), teacher:profiles!assignments_teacher_id_fkey(full_name)')
        .order('due_date', { ascending: true });
      setRows((data as unknown as AssignmentRow[]) ?? []);
    })();
    if (canPost) {
      supabase
        .from('classes')
        .select('*')
        .order('name')
        .then(({ data }) => setClasses((data as Class[]) ?? []));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role]);

  async function onPost() {
    setError(null);
    if (!classId) {
      setError('Choose a class first.');
      return;
    }
    if (!dueDate) {
      setError('Set a due date (YYYY-MM-DD).');
      return;
    }
    const { error } = await supabase.from('assignments').insert({
      class_id: classId,
      teacher_id: profile!.id,
      title,
      description,
      due_date: dueDate,
    });
    if (error) {
      setError(error.message);
      return;
    }
    setTitle('');
    setDescription('');
    setDueDate('');
    setClassId('');
    setShowForm(false);
    await load();
  }

  async function remove(id: string) {
    await supabase.from('assignments').delete().eq('id', id);
    await load();
  }

  return (
    <Screen>
      {canPost ? (
        <Btn
          label={showForm ? 'Close' : 'Set homework'}
          variant="secondary"
          onPress={() => setShowForm((v) => !v)}
        />
      ) : null}

      {showForm && (
        <Card>
          {error ? <ErrorNote message={error} /> : null}
          <SelectChips
            label="Class"
            value={classId}
            onChange={setClassId}
            options={classes.map((c) => ({ value: c.id, label: c.name }))}
            allowClear="Select…"
          />
          <Field label="Title">
            <Input value={title} onChangeText={setTitle} />
          </Field>
          <Field label="Instructions">
            <TextArea value={description} onChangeText={setDescription} />
          </Field>
          <Field label="Due date">
            <Input value={dueDate} onChangeText={setDueDate} placeholder="YYYY-MM-DD" />
          </Field>
          <Btn label="Post homework" onPress={() => void onPost()} />
        </Card>
      )}

      <Card>
        <SectionTitle>Homework</SectionTitle>
        {rows.length === 0 ? (
          <Empty message="No homework posted yet." />
        ) : (
          rows.map((row) => (
            <View key={row.id} style={styles.row}>
              <View style={styles.rowMain}>
                <Text style={styles.title}>{row.title}</Text>
                {row.description ? <Text style={styles.desc}>{row.description}</Text> : null}
                <Meta>
                  {joinName(row.klass) ?? 'Class'} · {joinName(row.teacher) ?? 'Teacher'} · due{' '}
                  {new Date(row.due_date).toLocaleDateString()}
                </Meta>
              </View>
              {(role === 'admin' || row.teacher_id === profile?.id) && (
                <Pressable onPress={() => void remove(row.id)} hitSlop={6}>
                  <Text style={styles.delete}>Delete</Text>
                </Pressable>
              )}
            </View>
          ))
        )}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
    paddingTop: 8,
  },
  rowMain: { flex: 1, gap: 3 },
  title: { fontSize: 15, fontWeight: '600', color: '#0f172a' },
  desc: { fontSize: 13, color: '#475569', lineHeight: 18 },
  delete: { fontSize: 12, color: '#dc2626', fontWeight: '600' },
});
