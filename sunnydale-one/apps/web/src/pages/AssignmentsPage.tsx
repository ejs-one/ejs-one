import { useEffect, useState, type FormEvent } from 'react';
import type { Assignment, Class, Profile } from '@sunnydaleone/shared';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/lib/supabase';
import { Button, Card, Empty, ErrorNote, Field, PageHeader, inputClass } from '@/components/ui';

interface AssignmentRow extends Assignment {
  klass?: Pick<Class, 'name'> | null;
  teacher?: Pick<Profile, 'full_name'> | null;
}

export function AssignmentsPage() {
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
    setRows((data as AssignmentRow[]) ?? []);
  }

  useEffect(() => {
    void load();
    if (canPost) {
      supabase
        .from('classes')
        .select('*')
        .order('name')
        .then(({ data }) => setClasses(data ?? []));
    }
  }, [role]);

  async function onPost(e: FormEvent) {
    e.preventDefault();
    setError(null);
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
    setShowForm(false);
    await load();
  }

  async function remove(id: string) {
    await supabase.from('assignments').delete().eq('id', id);
    await load();
  }

  return (
    <div>
      <PageHeader
        title="Homework"
        action={
          canPost ? (
            <Button onClick={() => setShowForm((v) => !v)}>{showForm ? 'Close' : 'Set homework'}</Button>
          ) : undefined
        }
      />

      {showForm && (
        <Card>
          <form onSubmit={onPost} className="space-y-3">
            {error && <ErrorNote message={error} />}
            <Field label="Class">
              <select className={inputClass} required value={classId} onChange={(e) => setClassId(e.target.value)}>
                <option value="">Select a class…</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Title">
              <input className={inputClass} required value={title} onChange={(e) => setTitle(e.target.value)} />
            </Field>
            <Field label="Instructions">
              <textarea
                className={inputClass}
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </Field>
            <Field label="Due date">
              <input
                className={inputClass}
                type="date"
                required
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </Field>
            <Button type="submit">Post homework</Button>
          </form>
        </Card>
      )}

      <div className="mt-4 space-y-3">
        {rows.length === 0 && <Empty message="No homework posted yet." />}
        {rows.map((row) => (
          <Card key={row.id}>
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="font-medium text-slate-800">{row.title}</h2>
                {row.description && (
                  <p className="mt-1 whitespace-pre-wrap text-sm text-slate-600">{row.description}</p>
                )}
                <p className="mt-2 text-xs text-slate-400">
                  {row.klass?.name ?? 'Class'} · {row.teacher?.full_name ?? 'Teacher'} · due{' '}
                  {new Date(row.due_date).toLocaleDateString()}
                </p>
              </div>
              {(role === 'admin' || row.teacher_id === profile?.id) && (
                <button onClick={() => void remove(row.id)} className="text-xs text-red-500 hover:underline">
                  Delete
                </button>
              )}
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
