import { useEffect, useState, type FormEvent } from 'react';
import type { Announcement, Class, Profile } from '@sunnydaleone/shared';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/lib/supabase';
import { Button, Card, Empty, ErrorNote, Field, PageHeader, inputClass } from '@/components/ui';

interface AnnouncementRow extends Announcement {
  author?: Pick<Profile, 'full_name'> | null;
}

interface ReadRow {
  announcement_id: string;
  parent_id: string;
  read_at: string;
  acknowledged_at: string | null;
  ack_comment: string | null;
  parent?: Pick<Profile, 'full_name' | 'email'> | null;
}

function audienceLabel(classIds: string[] | null, classes: Class[]): string {
  if (!classIds?.length) return 'Whole school';
  const names = classIds.map((id) => classes.find((c) => c.id === id)?.name).filter((n): n is string => Boolean(n));
  return names.length ? names.join(', ') : 'Whole school';
}

function Modal({ open, onClose, children, title }: { open: boolean; onClose: () => void; children: React.ReactNode; title: string }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4" onClick={onClose}>
      <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-start justify-between gap-4">
          <h2 className="text-xl font-semibold text-slate-900">{title}</h2>
          <button onClick={onClose} className="rounded-md px-2 py-1 text-sm text-slate-500 hover:bg-slate-100">Close</button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function AnnouncementsPage() {
  const { role, profile } = useAuth();
  const [rows, setRows] = useState<AnnouncementRow[]>([]);
  const [classes, setClasses] = useState<Class[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [classIds, setClassIds] = useState<string[]>([]);
  const [requiresAck, setRequiresAck] = useState(false);
  const [reads, setReads] = useState<ReadRow[]>([]);
  const [active, setActive] = useState<AnnouncementRow | null>(null);
  const [ackComment, setAckComment] = useState('');
  const [savingAck, setSavingAck] = useState(false);
  const [tracker, setTracker] = useState<ReadRow[]>([]);
  const [trackerLoading, setTrackerLoading] = useState(false);
  const [audienceParents, setAudienceParents] = useState<Pick<Profile, 'id' | 'full_name' | 'email'>[]>([]);

  const canPost = role === 'admin' || role === 'teacher';
  const isStaff = role === 'admin' || role === 'teacher';

  async function load() {
    const [{ data }, readRes] = await Promise.all([
      supabase
        .from('announcements')
        .select('*, author:profiles!announcements_author_id_fkey(full_name)')
        .order('created_at', { ascending: false })
        .limit(50),
      supabase.from('announcement_reads').select('announcement_id, parent_id, read_at, acknowledged_at, ack_comment'),
    ]);
    setRows((data as AnnouncementRow[]) ?? []);
    setReads((readRes.data as ReadRow[]) ?? []);
  }

  useEffect(() => {
    void load();
    supabase.from('classes').select('*').order('name').then(({ data }) => setClasses((data as Class[]) ?? []));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role]);

  function myRead(announcementId: string): ReadRow | undefined {
    return reads.find((r) => r.announcement_id === announcementId && r.parent_id === profile?.id);
  }

  async function loadTracker(row: AnnouncementRow) {
    if (!isStaff) return;
    setTrackerLoading(true);
    const { data: readData } = await supabase
      .from('announcement_reads')
      .select('announcement_id, parent_id, read_at, acknowledged_at, ack_comment, parent:profiles!announcement_reads_parent_id_fkey(full_name, email)')
      .eq('announcement_id', row.id);
    setTracker((readData as unknown as ReadRow[]) ?? []);

    let parentIds: string[] = [];
    if (!row.class_ids?.length) {
      const { data: parents } = await supabase.from('profiles').select('id, full_name, email').eq('role', 'parent');
      setAudienceParents((parents as Pick<Profile, 'id' | 'full_name' | 'email'>[]) ?? []);
    } else {
      const { data: students } = await supabase.from('students').select('id, class_id').in('class_id', row.class_ids).eq('status', 'active');
      const studentIds = (students ?? []).map((s: any) => s.id);
      if (studentIds.length > 0) {
        const { data: links } = await supabase.from('parent_students').select('parent_id').in('student_id', studentIds);
        parentIds = [...new Set((links ?? []).map((l: any) => l.parent_id))];
      }
      if (parentIds.length > 0) {
        const { data: parents } = await supabase.from('profiles').select('id, full_name, email').in('id', parentIds);
        setAudienceParents((parents as Pick<Profile, 'id' | 'full_name' | 'email'>[]) ?? []);
      } else {
        setAudienceParents([]);
      }
    }
    setTrackerLoading(false);
  }

  async function openAnnouncement(row: AnnouncementRow) {
    setActive(row);
    setAckComment('');
    if (isStaff) await loadTracker(row);
    if (role === 'parent' && !myRead(row.id) && !row.requires_acknowledgement) {
      await markRead(row.id);
    }
  }

  async function onPost(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const { error } = await supabase.from('announcements').insert({
      author_id: profile!.id,
      class_ids: classIds.length ? classIds : null,
      title,
      body,
      requires_acknowledgement: requiresAck,
    } as any);
    if (error) { setError(error.message); return; }
    setTitle(''); setBody(''); setClassIds([]); setRequiresAck(false); setShowForm(false);
    await load();
  }

  async function markRead(id: string) {
    if (myRead(id)) return;
    const { error } = await supabase.from('announcement_reads').insert({ announcement_id: id, parent_id: profile!.id, acknowledged_at: new Date().toISOString() } as any);
    if (!error) await load();
  }

  async function acknowledge(row: AnnouncementRow) {
    if (!profile) return;
    setSavingAck(true);
    const existing = myRead(row.id);
    const payload = {
      announcement_id: row.id,
      parent_id: profile.id,
      read_at: existing?.read_at ?? new Date().toISOString(),
      acknowledged_at: new Date().toISOString(),
      ack_comment: ackComment.trim() || null,
    } as any;
    const { error } = existing
      ? await supabase.from('announcement_reads').update({ acknowledged_at: payload.acknowledged_at, ack_comment: payload.ack_comment }).eq('announcement_id', row.id).eq('parent_id', profile.id)
      : await supabase.from('announcement_reads').insert(payload);
    setSavingAck(false);
    if (error) { setError(error.message); return; }
    setAckComment('');
    await load();
  }

  async function remove(id: string) {
    await supabase.from('announcements').delete().eq('id', id);
    if (active?.id === id) setActive(null);
    await load();
  }

  const toggleClass = (id: string) => setClassIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const activeRead = active ? myRead(active.id) : undefined;
  const acked = !!activeRead?.acknowledged_at;
  const respondedIds = new Set(tracker.filter((t) => t.acknowledged_at).map((t) => t.parent_id));
  const missingParents = audienceParents.filter((p) => !respondedIds.has(p.id));

  return (
    <div>
      <PageHeader
        title="Announcements"
        action={canPost ? <Button onClick={() => setShowForm((v) => !v)}>{showForm ? 'Close' : 'New announcement'}</Button> : undefined}
      />

      {showForm && (
        <Card>
          <form onSubmit={onPost} className="space-y-3">
            {error && <ErrorNote message={error} />}
            <Field label="Title"><input className={inputClass} required value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
            <Field label="Message"><textarea className={inputClass} required rows={4} value={body} onChange={(e) => setBody(e.target.value)} /></Field>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={requiresAck} onChange={(e) => setRequiresAck(e.target.checked)} />
              Response required from parents (acknowledgement)
            </label>
            <Field label="Audience">
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => setClassIds([])} className={`rounded-full px-3 py-1 text-xs ${classIds.length === 0 ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>
                  {role === 'admin' ? 'Whole school' : 'Select classes'}
                </button>
                {classes.map((c) => {
                  const activeChip = classIds.includes(c.id);
                  return <button key={c.id} type="button" onClick={() => toggleClass(c.id)} className={`rounded-full px-3 py-1 text-xs ${activeChip ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>{c.name}</button>;
                })}
              </div>
            </Field>
            <Button type="submit">Post</Button>
          </form>
        </Card>
      )}

      <div className="mt-4 space-y-3">
        {rows.length === 0 && <Empty message="No announcements yet." />}
        {rows.map((row) => {
          const read = myRead(row.id);
          const isAcked = !!read?.acknowledged_at;
          const needsAck = !!row.requires_acknowledgement;
          return (
            <Card key={row.id}>
              <div className="flex flex-wrap items-start justify-between gap-4">
                <button className="min-w-0 flex-1 text-left" onClick={() => void openAnnouncement(row)}>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-medium text-slate-800">{row.title}</h2>
                    {needsAck && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800">Response required</span>}
                    {role === 'parent' && isAcked && <span className="rounded-full bg-green-100 px-2 py-0.5 text-[11px] font-medium text-green-800">Acknowledged</span>}
                    {role === 'parent' && needsAck && !isAcked && <span className="rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-medium text-red-700">Action needed</span>}
                  </div>
                  <p className="mt-1 line-clamp-2 whitespace-pre-wrap text-sm text-slate-600">{row.body}</p>
                  <p className="mt-2 text-xs text-slate-400">{row.author?.full_name ?? 'School'} · {audienceLabel(row.class_ids, classes)} · {new Date(row.created_at).toLocaleString()}</p>
                </button>
                <div className="flex shrink-0 flex-col items-end gap-2">
                  <Button variant="secondary" onClick={() => void openAnnouncement(row)}>View</Button>
                  {(role === 'admin' || row.author_id === profile?.id) && (
                    <button onClick={() => void remove(row.id)} className="text-xs text-red-500 hover:underline">Delete</button>
                  )}
                </div>
              </div>
            </Card>
          );
        })}
      </div>

      <Modal open={!!active} onClose={() => setActive(null)} title={active?.title ?? 'Announcement'}>
        {active && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2 text-xs text-slate-500">
              <span>{active.author?.full_name ?? 'School'}</span>
              <span>·</span>
              <span>{audienceLabel(active.class_ids, classes)}</span>
              <span>·</span>
              <span>{new Date(active.created_at).toLocaleString()}</span>
              {active.requires_acknowledgement && <span className="rounded-full bg-amber-100 px-2 py-0.5 font-medium text-amber-800">Response required</span>}
            </div>
            <div className="whitespace-pre-wrap text-sm leading-6 text-slate-700">{active.body}</div>

            {role === 'parent' && active.requires_acknowledgement && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                {acked ? (
                  <div className="space-y-1">
                    <p className="text-sm font-medium text-green-700">Acknowledged</p>
                    <p className="text-xs text-slate-500">{activeRead?.acknowledged_at ? new Date(activeRead.acknowledged_at).toLocaleString() : ''}</p>
                    {activeRead?.ack_comment && <p className="text-sm text-slate-700">Your comment: {activeRead.ack_comment}</p>}
                  </div>
                ) : (
                  <div className="space-y-3">
                    <p className="text-sm font-medium text-slate-800">Acknowledgement required</p>
                    <Field label="Comment (optional)">
                      <textarea className={inputClass} rows={3} value={ackComment} onChange={(e) => setAckComment(e.target.value)} placeholder="Optional comment for the school" />
                    </Field>
                    <Button onClick={() => void acknowledge(active)} disabled={savingAck}>{savingAck ? 'Saving…' : 'Acknowledge'}</Button>
                  </div>
                )}
              </div>
            )}

            {role === 'parent' && !active.requires_acknowledgement && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
                {acked ? 'Marked as read.' : 'Opening this announcement marks it as read.'}
              </div>
            )}

            {isStaff && (
              <div className="rounded-xl border border-slate-200 p-4">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-800">Response tracker</h3>
                  {trackerLoading && <span className="text-xs text-slate-400">Loading…</span>}
                </div>
                <div className="mb-3 flex flex-wrap gap-3 text-xs text-slate-600">
                  <span>Acknowledged: {tracker.filter((t) => t.acknowledged_at).length}</span>
                  <span>Pending: {missingParents.length}</span>
                  <span>Audience: {audienceParents.length} parent(s)</span>
                </div>
                <div className="grid gap-3 md:grid-cols-2">
                  <div>
                    <p className="mb-2 text-xs font-medium uppercase tracking-wide text-slate-500">Acknowledged</p>
                    <div className="space-y-2">
                      {tracker.filter((t) => t.acknowledged_at).map((t) => (
                        <div key={t.parent_id} className="rounded-lg bg-green-50 px-3 py-2 text-sm">
                          <div className="font-medium text-green-900">{(t.parent as any)?.full_name || (t.parent as any)?.email || t.parent_id}</div>
                          <div className="text-xs text-green-700">{t.acknowledged_at ? new Date(t.acknowledged_at).toLocaleString() : ''}</div>
                          {t.ack_comment && <div className="mt-1 text-xs text-slate-700">{t.ack_comment}</div>}
                        </div>
                      ))}
                      {tracker.filter((t) => t.acknowledged_at).length === 0 && <p className="text-xs text-slate-400">No acknowledgements yet.</p>}
                    </div>
                  </div>
                  <div>
                    <p className="mb-2 text-xs font-medium uppercase tracking-wide text-slate-500">Pending</p>
                    <div className="space-y-2">
                      {missingParents.map((p) => (
                        <div key={p.id} className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">
                          <div className="font-medium">{p.full_name || p.email || p.id}</div>
                          {p.email && <div className="text-xs text-slate-500">{p.email}</div>}
                        </div>
                      ))}
                      {missingParents.length === 0 && <p className="text-xs text-slate-400">Everyone in the audience has acknowledged.</p>}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
