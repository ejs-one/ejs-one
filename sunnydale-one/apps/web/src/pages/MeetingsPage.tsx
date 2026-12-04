import { useEffect, useState, type FormEvent } from 'react';
import type { Meeting, MeetingStatus, Profile, Student } from '@sunnydaleone/shared';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/lib/supabase';
import { Button, Card, Empty, ErrorNote, Field, PageHeader, inputClass } from '@/components/ui';

interface MeetingRow extends Meeting {
  student?: Pick<Student, 'full_name'> | null;
  teacher?: Pick<Profile, 'full_name'> | null;
  parent?: Pick<Profile, 'full_name'> | null;
}

const STATUS_STYLE: Record<MeetingStatus, string> = {
  requested: 'bg-amber-50 text-amber-700',
  confirmed: 'bg-green-50 text-green-700',
  declined: 'bg-red-50 text-red-700',
  cancelled: 'bg-slate-100 text-slate-500',
  completed: 'bg-slate-100 text-slate-600',
};

export function MeetingsPage() {
  const { role, profile } = useAuth();
  const [rows, setRows] = useState<MeetingRow[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [contacts, setContacts] = useState<Profile[]>([]);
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
    setRows((data as MeetingRow[]) ?? []);
  }

  useEffect(() => {
    void load();
    if (role === 'parent') {
      void (async () => {
        const { data: links } = await supabase
          .from('parent_students')
          .select('student_id')
          .eq('parent_id', profile!.id);
        const ids = (links ?? []).map((l) => l.student_id);
        if (ids.length > 0) {
          const { data } = await supabase.from('students').select('*').in('id', ids).order('full_name');
          setStudents(data ?? []);
        }
        const { data: teachers } = await supabase
          .from('profiles')
          .select('*')
          .eq('role', 'teacher')
          .order('full_name');
        setContacts(teachers ?? []);
      })();
    }
  }, [role, profile?.id]);

  async function onRequest(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const { error } = await supabase.from('meetings').insert({
      student_id: studentId,
      teacher_id: teacherId,
      parent_id: profile!.id,
      scheduled_at: new Date(when).toISOString(),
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
    <div>
      <PageHeader
        title="Parent-teacher meetings"
        action={
          role === 'parent' ? (
            <Button onClick={() => setShowForm((v) => !v)}>{showForm ? 'Close' : 'Request a meeting'}</Button>
          ) : undefined
        }
      />

      {showForm && (
        <Card>
          <form onSubmit={onRequest} className="space-y-3">
            {error && <ErrorNote message={error} />}
            <Field label="Learner">
              <select className={inputClass} required value={studentId} onChange={(e) => setStudentId(e.target.value)}>
                <option value="">Select child…</option>
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.full_name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Teacher">
              <select className={inputClass} required value={teacherId} onChange={(e) => setTeacherId(e.target.value)}>
                <option value="">Select teacher…</option>
                {contacts.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.full_name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Preferred time">
              <input
                className={inputClass}
                type="datetime-local"
                required
                value={when}
                onChange={(e) => setWhen(e.target.value)}
              />
            </Field>
            <Field label="Notes (optional)">
              <textarea className={inputClass} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </Field>
            <Button type="submit">Send request</Button>
          </form>
        </Card>
      )}

      <div className="mt-4 space-y-3">
        {rows.length === 0 && <Empty message="No meetings requested yet." />}
        {rows.map((row) => (
          <Card key={row.id}>
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="font-medium text-slate-800">
                    {new Date(row.scheduled_at).toLocaleString([], {
                      dateStyle: 'full',
                      timeStyle: 'short',
                    })}
                  </h2>
                  <span className={`rounded-full px-2 py-0.5 text-xs capitalize ${STATUS_STYLE[row.status]}`}>
                    {row.status}
                  </span>
                </div>
                <p className="mt-1 text-sm text-slate-600">
                  {row.student?.full_name ?? 'Learner'} with {row.teacher?.full_name ?? 'Teacher'} · requested by{' '}
                  {row.parent?.full_name ?? 'Parent'} · {row.duration_minutes} min
                </p>
                {row.notes && <p className="mt-1 text-sm italic text-slate-500">“{row.notes}”</p>}
              </div>
              {row.status === 'requested' && (role === 'teacher' || role === 'admin') && (
                <div className="flex gap-2">
                  <Button onClick={() => void setStatus(row.id, 'confirmed')}>Confirm</Button>
                  <Button variant="secondary" onClick={() => void setStatus(row.id, 'declined')}>
                    Decline
                  </Button>
                </div>
              )}
              {row.status === 'confirmed' && (role === 'teacher' || role === 'admin') && (
                <Button variant="secondary" onClick={() => void setStatus(row.id, 'completed')}>
                  Mark completed
                </Button>
              )}
              {row.status === 'requested' && (role === 'parent' || role === 'admin') && (
                <Button variant="danger" onClick={() => void setStatus(row.id, 'cancelled')}>
                  Cancel
                </Button>
              )}
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
