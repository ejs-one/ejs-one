import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { Meeting, MeetingStatus, Profile, Student } from '@sunnydaleone/shared';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/lib/supabase';
import { meetingTone } from '@/lib/tones';
import { Btn, Card, Empty, ErrorNote, Field, Input, Meta, Pill, Screen, SectionTitle, SelectChips, TextArea } from '@/components/ui';

interface MeetingRow extends Meeting {
  student?: { full_name: string } | { full_name: string }[] | null;
  teacher?: { full_name: string } | { full_name: string }[] | null;
  parent?: { full_name: string } | { full_name: string }[] | null;
}

function nameOf(v: MeetingRow['student']): string | null {
  const obj = Array.isArray(v) ? (v[0] ?? null) : v;
  return obj?.full_name ?? null;
}

export default function MeetingsScreen() {
  const { role, profile } = useAuth();
  const [rows, setRows] = useState<MeetingRow[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [teachers, setTeachers] = useState<Profile[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [studentId, setStudentId] = useState('');
  const [teacherId, setTeacherId] = useState('');
  const [when, setWhen] = useState('');
  const [notes, setNotes] = useState('');

  async function load() {
    const { data } = await supabase
      .from('meetings')
      .select(
        '*, student:students!meetings_student_id_fkey(full_name), teacher:profiles!meetings_teacher_id_fkey(full_name), parent:profiles!meetings_parent_id_fkey(full_name)'
      )
      .order('scheduled_at', { ascending: true });
    setRows((data as unknown as MeetingRow[]) ?? []);
  }

  useEffect(() => {
    void (async () => {
      const { data } = await supabase
        .from('meetings')
        .select(
          '*, student:students!meetings_student_id_fkey(full_name), teacher:profiles!meetings_teacher_id_fkey(full_name), parent:profiles!meetings_parent_id_fkey(full_name)'
        )
        .order('scheduled_at', { ascending: true });
      setRows((data as unknown as MeetingRow[]) ?? []);
    })();
    if (role === 'parent' && profile) {
      void (async () => {
        const { data: links } = await supabase
          .from('parent_students')
          .select('student_id')
          .eq('parent_id', profile.id);
        const ids = (links ?? []).map((l) => l.student_id as string);
        if (ids.length > 0) {
          const { data } = await supabase.from('students').select('*').in('id', ids).order('full_name');
          setStudents((data as Student[]) ?? []);
        }
        const { data: staff } = await supabase
          .from('profiles')
          .select('*')
          .eq('role', 'teacher')
          .order('full_name');
        setTeachers((staff as Profile[]) ?? []);
      })();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role, profile?.id]);

  async function onRequest() {
    setError(null);
    if (!studentId || !teacherId) {
      setError('Choose a learner and a teacher.');
      return;
    }
    const parsed = new Date(when.replace(' ', 'T'));
    if (!when || Number.isNaN(parsed.getTime())) {
      setError('Enter the preferred time as YYYY-MM-DD HH:MM.');
      return;
    }
    const { error } = await supabase.from('meetings').insert({
      student_id: studentId,
      teacher_id: teacherId,
      parent_id: profile!.id,
      scheduled_at: parsed.toISOString(),
      notes,
      created_by: profile!.id,
    });
    if (error) {
      setError(error.message);
      return;
    }
    setShowForm(false);
    setWhen('');
    setNotes('');
    await load();
  }

  async function setStatus(id: string, status: MeetingStatus) {
    const { error } = await supabase.from('meetings').update({ status }).eq('id', id);
    if (error) setError(error.message);
    await load();
  }

  return (
    <Screen>
      {role === 'parent' ? (
        <Btn
          label={showForm ? 'Close' : 'Request a meeting'}
          onPress={() => setShowForm((v) => !v)}
        />
      ) : null}

      {showForm && (
        <Card>
          {error ? <ErrorNote message={error} /> : null}
          <SelectChips
            label="Learner"
            value={studentId}
            onChange={setStudentId}
            options={students.map((s) => ({ value: s.id, label: s.full_name }))}
            allowClear="Select…"
          />
          <SelectChips
            label="Teacher"
            value={teacherId}
            onChange={setTeacherId}
            options={teachers.map((t) => ({ value: t.id, label: t.full_name }))}
            allowClear="Select…"
          />
          <Field label="Preferred time">
            <Input value={when} onChangeText={setWhen} placeholder="YYYY-MM-DD HH:MM" />
          </Field>
          <Field label="Notes (optional)">
            <TextArea value={notes} onChangeText={setNotes} />
          </Field>
          <Btn label="Send request" onPress={() => void onRequest()} />
        </Card>
      )}

      <Card>
        <SectionTitle>Meetings</SectionTitle>
        {rows.length === 0 ? (
          <Empty message="No meetings requested yet." />
        ) : (
          rows.map((row) => (
            <View key={row.id} style={styles.row}>
              <View style={styles.rowMain}>
                <View style={styles.rowHeader}>
                  <Text style={styles.when}>
                    {new Date(row.scheduled_at).toLocaleString([], {
                      dateStyle: 'full',
                      timeStyle: 'short',
                    })}
                  </Text>
                  <Pill tone={meetingTone(row.status)} label={row.status} />
                </View>
                <Meta>
                  {nameOf(row.student) ?? 'Learner'} with {nameOf(row.teacher) ?? 'Teacher'} · requested by{' '}
                  {nameOf(row.parent) ?? 'Parent'} · {row.duration_minutes} min
                </Meta>
                {row.notes ? <Text style={styles.notes}>“{row.notes}”</Text> : null}
                <View style={styles.actions}>
                  {row.status === 'requested' && (role === 'teacher' || role === 'admin') ? (
                    <>
                      <Btn label="Confirm" onPress={() => void setStatus(row.id, 'confirmed')} />
                      <Btn label="Decline" variant="secondary" onPress={() => void setStatus(row.id, 'declined')} />
                    </>
                  ) : null}
                  {row.status === 'confirmed' && (role === 'teacher' || role === 'admin') ? (
                    <Btn label="Mark completed" variant="secondary" onPress={() => void setStatus(row.id, 'completed')} />
                  ) : null}
                  {row.status === 'requested' && (role === 'parent' || role === 'admin') ? (
                    <Btn label="Cancel" variant="danger" onPress={() => void setStatus(row.id, 'cancelled')} />
                  ) : null}
                </View>
              </View>
            </View>
          ))
        )}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { borderTopWidth: 1, borderTopColor: '#f1f5f9', paddingTop: 8 },
  rowMain: { gap: 6 },
  rowHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  when: { fontSize: 15, fontWeight: '600', color: '#0f172a', flexShrink: 1 },
  notes: { fontSize: 13, fontStyle: 'italic', color: '#64748b' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
});
