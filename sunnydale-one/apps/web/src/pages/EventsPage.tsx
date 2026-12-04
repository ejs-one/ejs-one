import { useEffect, useState, type FormEvent } from 'react';
import type { Class, EventRsvp, RsvpStatus, SchoolEvent } from '@sunnydaleone/shared';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/lib/supabase';
import { Button, Card, Empty, ErrorNote, Field, PageHeader, inputClass } from '@/components/ui';

interface EventRow extends SchoolEvent {
  klass?: Pick<Class, 'name'> | null;
  rsvp?: Pick<EventRsvp, 'response'> | null;
}

export function EventsPage() {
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
      const mine = Array.isArray(e.rsvp)
        ? (e.rsvp as unknown as { response: RsvpStatus; user_id: string }[]).find(
            (r) => r.user_id === profile?.id
          )
        : null;
      return { ...e, rsvp: mine ?? null };
    });
    setRows(shaped);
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
  }, [role, profile?.id]);

  async function onPost(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const { error } = await supabase.from('events').insert({
      title,
      description,
      location,
      starts_at: new Date(startsAt).toISOString(),
      class_id: role === 'admin' && !classId ? null : classId || null,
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
    <div>
      <PageHeader
        title="Events"
        action={
          canPost ? (
            <Button onClick={() => setShowForm((v) => !v)}>{showForm ? 'Close' : 'New event'}</Button>
          ) : undefined
        }
      />

      {showForm && (
        <Card>
          <form onSubmit={onPost} className="space-y-3">
            {error && <ErrorNote message={error} />}
            <Field label="Title">
              <input className={inputClass} required value={title} onChange={(e) => setTitle(e.target.value)} />
            </Field>
            <Field label="Description">
              <textarea
                className={inputClass}
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Location">
                <input className={inputClass} value={location} onChange={(e) => setLocation(e.target.value)} />
              </Field>
              <Field label="Starts">
                <input
                  className={inputClass}
                  type="datetime-local"
                  required
                  value={startsAt}
                  onChange={(e) => setStartsAt(e.target.value)}
                />
              </Field>
            </div>
            <Field label="Audience">
              <select className={inputClass} value={classId} onChange={(e) => setClassId(e.target.value)}>
                <option value="">{role === 'admin' ? 'Whole school' : 'Select a class'}</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>
            <Button type="submit">Create event</Button>
          </form>
        </Card>
      )}

      <div className="mt-4 space-y-3">
        {rows.length === 0 && <Empty message="No events scheduled." />}
        {rows.map((row) => (
          <Card key={row.id}>
            {/* flex-wrap: RSVP buttons drop below the text on a narrow screen
                instead of squeezing the title into a stub column. */}
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="font-medium text-slate-800">{row.title}</h2>
                {row.description && <p className="mt-1 text-sm text-slate-600">{row.description}</p>}
                <p className="mt-2 text-xs text-slate-400">
                  {new Date(row.starts_at).toLocaleString([], {
                    dateStyle: 'full',
                    timeStyle: 'short',
                  })}
                  {row.location ? ` · ${row.location}` : ''} · {row.klass?.name ?? 'Whole school'}
                </p>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-2">
                <div className="flex gap-1">
                  {(['going', 'maybe', 'not_going'] as RsvpStatus[]).map((r) => (
                    <button
                      key={r}
                      onClick={() => void respond(row.id, r)}
                      className={`rounded-full px-2.5 py-1 text-xs ${
                        row.rsvp?.response === r
                          ? 'bg-brand-600 text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {r === 'not_going' ? 'can’t' : r}
                    </button>
                  ))}
                </div>
                {(role === 'admin' || row.created_by === profile?.id) && (
                  <button onClick={() => void remove(row.id)} className="text-xs text-red-500 hover:underline">
                    Delete
                  </button>
                )}
              </div>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
