import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { Announcement, Class } from '@sunnydaleone/shared';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/lib/supabase';
import { Btn, Card, Empty, ErrorNote, Field, Input, Meta, MultiSelectChips, Screen, TextArea } from '@/components/ui';

interface AnnouncementRow extends Announcement {
  author?: { full_name: string } | { full_name: string }[] | null;
}

interface ReadRow {
  announcement_id: string;
  parent_id: string;
  read_at: string;
  acknowledged_at: string | null;
  ack_comment: string | null;
  parent?: { full_name: string | null; email: string | null } | { full_name: string | null; email: string | null }[] | null;
}

function authorName(v: AnnouncementRow['author']): string | null {
  const obj = Array.isArray(v) ? (v[0] ?? null) : v;
  return obj?.full_name ?? null;
}

function readParentName(v: ReadRow['parent']): string {
  const obj = Array.isArray(v) ? (v[0] ?? null) : v;
  return obj?.full_name || obj?.email || 'Parent';
}

function audienceLabel(classIds: string[] | null, classes: Class[]): string {
  if (!classIds?.length) return 'Whole school';
  const names = classIds.map((id) => classes.find((c) => c.id === id)?.name).filter((n): n is string => Boolean(n));
  return names.length ? names.join(', ') : 'Whole school';
}

export default function AnnouncementsScreen() {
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
  const [audienceParents, setAudienceParents] = useState<{ id: string; full_name: string | null; email: string | null }[]>([]);
  const [trackerLoading, setTrackerLoading] = useState(false);

  const canPost = role === 'admin' || role === 'teacher';
  const isStaff = role === 'admin' || role === 'teacher';

  async function load() {
    const [{ data }, readRes] = await Promise.all([
      supabase.from('announcements').select('*, author:profiles!announcements_author_id_fkey(full_name)').order('created_at', { ascending: false }).limit(50),
      supabase.from('announcement_reads').select('announcement_id, parent_id, read_at, acknowledged_at, ack_comment'),
    ]);
    setRows((data as unknown as AnnouncementRow[]) ?? []);
    setReads((readRes.data as unknown as ReadRow[]) ?? []);
  }

  useEffect(() => {
    void load();
    supabase.from('classes').select('*').order('name').then(({ data }) => setClasses((data as Class[]) ?? []));
  }, [role]);

  function myRead(announcementId: string) { return reads.find((r) => r.announcement_id === announcementId && r.parent_id === profile?.id); }

  async function loadTracker(row: AnnouncementRow) {
    if (!isStaff) return;
    setTrackerLoading(true);
    const { data: readData } = await supabase
      .from('announcement_reads')
      .select('announcement_id, parent_id, read_at, acknowledged_at, ack_comment, parent:profiles!announcement_reads_parent_id_fkey(full_name, email)')
      .eq('announcement_id', row.id);
    setTracker((readData as unknown as ReadRow[]) ?? []);

    if (!row.class_ids?.length) {
      const { data: parents } = await supabase.from('profiles').select('id, full_name, email').eq('role', 'parent');
      setAudienceParents((parents as any[]) ?? []);
    } else {
      const { data: students } = await supabase.from('students').select('id').in('class_id', row.class_ids).eq('status', 'active');
      const studentIds = (students ?? []).map((s: any) => s.id);
      if (studentIds.length > 0) {
        const { data: links } = await supabase.from('parent_students').select('parent_id').in('student_id', studentIds);
        const parentIds = [...new Set((links ?? []).map((l: any) => l.parent_id))];
        if (parentIds.length > 0) {
          const { data: parents } = await supabase.from('profiles').select('id, full_name, email').in('id', parentIds);
          setAudienceParents((parents as any[]) ?? []);
        } else setAudienceParents([]);
      } else setAudienceParents([]);
    }
    setTrackerLoading(false);
  }

  async function openAnnouncement(row: AnnouncementRow) {
    setActive(row);
    setAckComment('');
    if (isStaff) await loadTracker(row);
    if (role === 'parent' && !myRead(row.id) && !row.requires_acknowledgement) {
      await supabase.from('announcement_reads').insert({ announcement_id: row.id, parent_id: profile!.id, acknowledged_at: new Date().toISOString() } as any);
      await load();
    }
  }

  async function onPost() {
    setError(null);
    if (!title.trim() || !body.trim()) { setError('Title and message are required.'); return; }
    const { error } = await supabase.from('announcements').insert({ author_id: profile!.id, class_ids: classIds.length ? classIds : null, title, body, requires_acknowledgement: requiresAck } as any);
    if (error) { setError(error.message); return; }
    setTitle(''); setBody(''); setClassIds([]); setRequiresAck(false); setShowForm(false);
    await load();
  }

  async function acknowledge(row: AnnouncementRow) {
    if (!profile) return;
    setSavingAck(true);
    const existing = myRead(row.id);
    const payload = { announcement_id: row.id, parent_id: profile.id, read_at: existing?.read_at ?? new Date().toISOString(), acknowledged_at: new Date().toISOString(), ack_comment: ackComment.trim() || null } as any;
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

  const activeRead = active ? myRead(active.id) : undefined;
  const acked = !!activeRead?.acknowledged_at;
  const respondedIds = new Set(tracker.filter((t) => t.acknowledged_at).map((t) => t.parent_id));
  const missingParents = audienceParents.filter((p) => !respondedIds.has(p.id));

  return (
    <Screen>
      {canPost ? <Btn label={showForm ? 'Close' : 'New announcement'} onPress={() => setShowForm((v) => !v)} /> : null}

      {showForm && (
        <Card>
          {error ? <ErrorNote message={error} /> : null}
          <Field label="Title"><Input value={title} onChangeText={setTitle} /></Field>
          <Field label="Message"><TextArea value={body} onChangeText={setBody} /></Field>
          <Pressable onPress={() => setRequiresAck((v) => !v)} style={styles.toggleRow}>
            <View style={[styles.checkbox, requiresAck && styles.checkboxOn]} />
            <Text style={styles.toggleLabel}>Response required from parents (acknowledgement)</Text>
          </Pressable>
          <MultiSelectChips label="Audience" value={classIds} onChange={setClassIds} options={classes.map((c) => ({ value: c.id, label: c.name }))} clearLabel={role === 'admin' ? 'Whole school' : 'Select classes'} />
          <Btn label="Post" onPress={() => void onPost()} />
        </Card>
      )}

      {rows.length === 0 ? <Card><Empty message="No announcements yet." /></Card> : rows.map((row) => {
        const read = myRead(row.id);
        const isAcked = !!read?.acknowledged_at;
        const needsAck = !!row.requires_acknowledgement;
        return (
          <Card key={row.id}>
            <Pressable onPress={() => void openAnnouncement(row)} style={styles.row}>
              <View style={styles.rowMain}>
                <View style={styles.badges}>
                  <Text style={styles.title}>{row.title}</Text>
                  {needsAck ? <Text style={styles.badgeWarn}>Response required</Text> : null}
                  {role === 'parent' && isAcked ? <Text style={styles.badgeOk}>Acknowledged</Text> : null}
                  {role === 'parent' && needsAck && !isAcked ? <Text style={styles.badgeDanger}>Action needed</Text> : null}
                </View>
                <Text style={styles.body} numberOfLines={2}>{row.body}</Text>
                <Meta>{authorName(row.author) ?? 'School'} · {audienceLabel(row.class_ids, classes)} · {new Date(row.created_at).toLocaleString()}</Meta>
              </View>
            </Pressable>
            <View style={styles.actions}>
              <Btn label="View" onPress={() => void openAnnouncement(row)} />
              {(role === 'admin' || row.author_id === profile?.id) ? <Pressable onPress={() => void remove(row.id)} hitSlop={6}><Text style={styles.delete}>Delete</Text></Pressable> : null}
            </View>
          </Card>
        );
      })}

      <Modal visible={!!active} animationType="slide" onRequestClose={() => setActive(null)}>
        <View style={styles.modalWrap}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>{active?.title ?? 'Announcement'}</Text>
            <Pressable onPress={() => setActive(null)} hitSlop={8}><Text style={styles.close}>Close</Text></Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.modalContent}>
            {active ? (
              <View style={{ gap: 14 }}>
                <Meta>{authorName(active.author) ?? 'School'} · {audienceLabel(active.class_ids, classes)} · {new Date(active.created_at).toLocaleString()}</Meta>
                {active.requires_acknowledgement ? <Text style={styles.badgeWarn}>Response required</Text> : null}
                <Text style={styles.fullBody}>{active.body}</Text>

                {role === 'parent' && active.requires_acknowledgement ? (
                  <Card>
                    {acked ? (
                      <View style={{ gap: 4 }}>
                        <Text style={styles.ackDone}>Acknowledged</Text>
                        <Meta>{activeRead?.acknowledged_at ? new Date(activeRead.acknowledged_at).toLocaleString() : ''}</Meta>
                        {activeRead?.ack_comment ? <Text style={styles.body}>Your comment: {activeRead.ack_comment}</Text> : null}
                      </View>
                    ) : (
                      <View style={{ gap: 10 }}>
                        <Text style={styles.sectionTitle}>Acknowledgement required</Text>
                        <Field label="Comment (optional)"><TextArea value={ackComment} onChangeText={setAckComment} /></Field>
                        <Btn label={savingAck ? 'Saving…' : 'Acknowledge'} onPress={() => void acknowledge(active)} disabled={savingAck} />
                      </View>
                    )}
                  </Card>
                ) : null}

                {role === 'parent' && !active.requires_acknowledgement ? <Card><Meta>{acked ? 'Marked as read.' : 'Opening this announcement marks it as read.'}</Meta></Card> : null}

                {isStaff ? (
                  <Card>
                    <Text style={styles.sectionTitle}>Response tracker</Text>
                    {trackerLoading ? <Meta>Loading…</Meta> : null}
                    <Meta>Acknowledged: {tracker.filter((t) => t.acknowledged_at).length} · Pending: {missingParents.length} · Audience: {audienceParents.length} parent(s)</Meta>
                    <Text style={styles.subhead}>Acknowledged</Text>
                    {tracker.filter((t) => t.acknowledged_at).map((t) => (
                      <View key={t.parent_id} style={styles.ackRow}>
                        <Text style={styles.ackName}>{readParentName(t.parent)}</Text>
                        <Meta>{t.acknowledged_at ? new Date(t.acknowledged_at).toLocaleString() : ''}</Meta>
                        {t.ack_comment ? <Text style={styles.body}>{t.ack_comment}</Text> : null}
                      </View>
                    ))}
                    {tracker.filter((t) => t.acknowledged_at).length === 0 ? <Meta>No acknowledgements yet.</Meta> : null}
                    <Text style={styles.subhead}>Pending</Text>
                    {missingParents.map((p) => (
                      <View key={p.id} style={styles.pendingRow}>
                        <Text style={styles.ackName}>{p.full_name || p.email || p.id}</Text>
                        {p.email ? <Meta>{p.email}</Meta> : null}
                      </View>
                    ))}
                    {missingParents.length === 0 ? <Meta>Everyone in the audience has acknowledged.</Meta> : null}
                  </Card>
                ) : null}
              </View>
            ) : null}
          </ScrollView>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 10 },
  rowMain: { flex: 1, gap: 4 },
  title: { fontSize: 15, fontWeight: '600', color: '#0f172a' },
  body: { fontSize: 14, color: '#334155', lineHeight: 20 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' },
  badgeWarn: { fontSize: 11, color: '#92400e', backgroundColor: '#fef3c7', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, overflow: 'hidden', alignSelf: 'flex-start' },
  badgeOk: { fontSize: 11, color: '#166534', backgroundColor: '#dcfce7', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, overflow: 'hidden' },
  badgeDanger: { fontSize: 11, color: '#991b1b', backgroundColor: '#fee2e2', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, overflow: 'hidden' },
  actions: { marginTop: 10, gap: 8, alignItems: 'flex-start' },
  delete: { fontSize: 12, color: '#dc2626', fontWeight: '600' },
  modalWrap: { flex: 1, backgroundColor: '#f8fafc' },
  modalHeader: { paddingTop: 56, paddingHorizontal: 16, paddingBottom: 12, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#e2e8f0', flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  modalTitle: { flex: 1, fontSize: 20, fontWeight: '700', color: '#0f172a' },
  close: { color: '#2563eb', fontWeight: '600', fontSize: 15 },
  modalContent: { padding: 16, gap: 12 },
  fullBody: { fontSize: 15, color: '#334155', lineHeight: 24 },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: '#0f172a' },
  subhead: { marginTop: 10, fontSize: 12, fontWeight: '700', color: '#64748b', textTransform: 'uppercase' },
  ackRow: { backgroundColor: '#f0fdf4', padding: 10, borderRadius: 10, gap: 2 },
  pendingRow: { backgroundColor: '#f8fafc', padding: 10, borderRadius: 10, gap: 2 },
  ackName: { fontSize: 14, fontWeight: '600', color: '#0f172a' },
  ackDone: { fontSize: 14, fontWeight: '700', color: '#166534' },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  checkbox: { width: 20, height: 20, borderRadius: 4, borderWidth: 2, borderColor: '#94a3b8' },
  checkboxOn: { backgroundColor: '#0f172a', borderColor: '#0f172a' },
  toggleLabel: { flex: 1, fontSize: 14, color: '#334155' },
});
