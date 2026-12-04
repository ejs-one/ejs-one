import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { Class, Profile, Student } from '@sunnydaleone/shared';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/lib/supabase';
import { Btn, Card, Empty, ErrorNote, Meta, Screen, SectionTitle, SelectChips } from '@/components/ui';

type Tab = 'people' | 'classes' | 'students';

export default function AdminScreen() {
  const { role } = useAuth();
  const [tab, setTab] = useState<Tab>('people');

  if (role !== 'admin') {
    return (
      <Screen>
        <Card>
          <Empty message="You need administrator access to view this screen." />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen>
      <SelectChips
        value={tab}
        onChange={(v) => setTab(v as Tab)}
        options={[
          { value: 'people', label: 'People' },
          { value: 'classes', label: 'Classes' },
          { value: 'students', label: 'Learners' },
        ]}
      />
      {tab === 'people' ? <PeopleSection /> : null}
      {tab === 'classes' ? <ClassesSection /> : null}
      {tab === 'students' ? <StudentsSection /> : null}
    </Screen>
  );
}

function PeopleSection() {
  const [rows, setRows] = useState<Profile[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [parentId, setParentId] = useState('');
  const [studentId, setStudentId] = useState('');

  useEffect(() => {
    void (async () => {
      const { data } = await supabase.from('profiles').select('*').order('full_name');
      setRows((data as Profile[]) ?? []);
    })();
    supabase
      .from('students')
      .select('*')
      .order('full_name')
      .then(({ data }) => setStudents((data as Student[]) ?? []));
  }, []);

  async function linkChild() {
    setError(null);
    if (!parentId || !studentId) {
      setError('Choose a parent and a learner.');
      return;
    }
    const { error } = await supabase
      .from('parent_students')
      .insert({ parent_id: parentId, student_id: studentId });
    if (error && error.code !== '23505') setError(error.message);
    setParentId('');
    setStudentId('');
  }

  const parents = rows.filter((r) => r.role === 'parent');

  return (
    <View style={styles.section}>
      {error ? <ErrorNote message={error} /> : null}
      <Card>
        <SectionTitle>Link a parent to a learner</SectionTitle>
        <SelectChips
          label="Parent"
          value={parentId}
          onChange={setParentId}
          options={parents.map((p) => ({ value: p.id, label: p.full_name || p.email || 'Unknown' }))}
          allowClear="Choose…"
        />
        <SelectChips
          label="Learner"
          value={studentId}
          onChange={setStudentId}
          options={students.map((s) => ({ value: s.id, label: s.full_name }))}
          allowClear="Choose…"
        />
        <Btn label="Link" onPress={() => void linkChild()} />
      </Card>

      <Card>
        <SectionTitle>Accounts</SectionTitle>
        <Meta>Roles and approvals are managed in the School Register app (User Management).</Meta>
        {rows.length === 0 ? (
          <Empty message="No accounts yet." />
        ) : (
          rows.map((p) => (
            <View key={p.id} style={styles.personRow}>
              <View style={styles.personMain}>
                <Text style={styles.name}>{p.full_name || '—'}</Text>
                <Meta>{p.email}</Meta>
              </View>
              <Meta>{p.role}</Meta>
            </View>
          ))
        )}
      </Card>
    </View>
  );
}

function ClassesSection() {
  const [rows, setRows] = useState<Class[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      const { data, error } = await supabase.from('classes').select('*').order('name');
      if (error) setError(error.message);
      setRows((data as Class[]) ?? []);
    })();
  }, []);

  return (
    <View style={styles.section}>
      {error ? <ErrorNote message={error} /> : null}
      <Card>
        <SectionTitle>Classes</SectionTitle>
        <Meta>Classes are managed in the School Register app — read-only here.</Meta>
        {rows.length === 0 ? (
          <Empty message="No classes yet." />
        ) : (
          rows.map((c) => (
            <View key={c.id} style={styles.listRow}>
              <Text style={styles.name}>{c.name}</Text>
              <Meta>{c.description ?? '—'}</Meta>
            </View>
          ))
        )}
      </Card>
    </View>
  );
}

function StudentsSection() {
  const [rows, setRows] = useState<(Student & { klass: { name: string } | { name: string }[] | null })[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      const { data, error } = await supabase
        .from('students')
        .select('*, klass:classes!students_class_id_fkey(name)')
        .order('full_name');
      if (error) setError(error.message);
      setRows((data as unknown as StudentsSectionProps[]) ?? []);
    })();
  }, []);

  return (
    <View style={styles.section}>
      {error ? <ErrorNote message={error} /> : null}
      <Card>
        <SectionTitle>Learners</SectionTitle>
        <Meta>Learners are managed in the School Register app — read-only here.</Meta>
        {rows.length === 0 ? (
          <Empty message="No learners yet." />
        ) : (
          rows.map((s) => {
            const klass = Array.isArray(s.klass) ? s.klass[0] : s.klass;
            return (
              <View key={s.id} style={styles.listRow}>
                <Text style={styles.name}>{s.full_name}</Text>
                <Meta>
                  {klass?.name ?? 'Unassigned'}
                  {s.date_of_birth ? ` · born ${new Date(s.date_of_birth).toLocaleDateString()}` : ''}
                </Meta>
              </View>
            );
          })
        )}
      </Card>
    </View>
  );
}

type StudentsSectionProps = Student & { klass: { name: string } | { name: string }[] | null };

const styles = StyleSheet.create({
  section: { gap: 12 },
  personRow: {
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
    paddingTop: 8,
    gap: 6,
  },
  personMain: { gap: 1 },
  listRow: { borderTopWidth: 1, borderTopColor: '#f1f5f9', paddingTop: 8, gap: 1 },
  name: { fontSize: 14, fontWeight: '600', color: '#0f172a' },
});
