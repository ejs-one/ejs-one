import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { LearnerMatch, ParentLinkRequest, Student } from '@sunnydaleone/shared';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/lib/supabase';
import {
  Btn,
  Card,
  Empty,
  ErrorNote,
  Field,
  Input,
  Meta,
  Note,
  Pill,
  Screen,
  SectionTitle,
} from '@/components/ui';

/**
 * Everything a parent can do about a child who is not yet linked to them.
 *
 * The link is what grants access to attendance, so this is the only thing on
 * the parent side that touches access at all — and the reason it cannot be a
 * claim that someone merely taps to accept.
 *
 * Linking is confirmed by the child's ID number, checked in the database and
 * never in the app: this screen sends the number it wants checked and is told
 * back either that the child is now linked, or exactly why not. The contact
 * number on file is checked first, so both are needed before anyone gets
 * anywhere. Where the school holds no ID number — 88 of 522 learners — and
 * after three wrong attempts, the answer is to phone the office, which links
 * the child directly.
 */

const APPROVED_TONE = { bg: '#e6f7ee', fg: '#16a249' };
const REJECTED_TONE = { bg: '#e2e8f0', fg: '#475569' };

export default function MyChildrenScreen() {
  const { profile, role } = useAuth();

  const [children, setChildren] = useState<Student[]>([]);
  const [requests, setRequests] = useState<ParentLinkRequest[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!profile) return;
    const [linksRes, reqRes] = await Promise.all([
      supabase.from('parent_students').select('student_id').eq('parent_id', profile.id),
      supabase
        .from('parent_link_requests')
        .select('*')
        .eq('parent_id', profile.id)
        .order('created_at', { ascending: false }),
    ]);

    const ids = (linksRes.data ?? []).map((l: { student_id: string }) => l.student_id);
    if (ids.length > 0) {
      const { data } = await supabase.from('students').select('*').in('id', ids).order('full_name');
      setChildren((data as Student[]) ?? []);
    } else {
      setChildren([]);
    }
    setRequests((reqRes.data ?? []) as ParentLinkRequest[]);
    setLoading(false);
  }, [profile]);

  useEffect(() => {
    void (async () => {
      await load();
    })();
  }, [load]);

  // An office decision lands in the table, not in the phone, so nothing here
  // will change until we ask again. Poll while something is outstanding, and
  // stop as soon as there is nothing left to wait for rather than leaving a
  // timer running for the rest of the session.
  const outstanding = requests.filter((r) => r.status === 'pending');
  useEffect(() => {
    if (outstanding.length === 0) return;
    const t = setInterval(() => void load(), 20000);
    return () => clearInterval(t);
  }, [outstanding.length, load]);

  async function withdraw(id: string) {
    setError(null);
    // A pending request is a claim the parent made, and they may take it back.
    // Once decided it becomes the record of why a child has access, and the
    // database refuses the delete — which is the intended behaviour, not an
    // obstacle to route around.
    const { error: err } = await supabase.from('parent_link_requests').delete().eq('id', id);
    if (err) setError(err.message);
    else void load();
  }

  if (role !== 'parent') {
    return (
      <Screen>
        <Card>
          <Empty message="This screen is for parent accounts." />
        </Card>
      </Screen>
    );
  }

  const decided = requests.filter((r) => r.status !== 'pending');

  return (
    <Screen>
      <SectionTitle>My children</SectionTitle>

      {error ? <ErrorNote message={error} /> : null}

      <Card>
        <SectionTitle>Linked to your account</SectionTitle>
        {loading ? (
          <Meta>Loading…</Meta>
        ) : children.length === 0 ? (
          <Empty message="No learners are linked to your account yet." />
        ) : (
          children.map((c) => (
            <View key={c.id} style={styles.linkedRow}>
              <Text style={styles.name}>{c.full_name}</Text>
              <Meta>
                {c.date_of_birth
                  ? new Date(c.date_of_birth).toLocaleDateString(undefined, {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })
                  : ''}
              </Meta>
            </View>
          ))
        )}
      </Card>

      <LinkRequestForm
        alreadyLinked={new Set(children.map((c) => c.id))}
        pending={new Set(outstanding.map((r) => r.student_id))}
        onDone={() => void load()}
      />

      {outstanding.length > 0 && (
        <Card>
          <SectionTitle>Waiting for the office</SectionTitle>
          <Meta>
            A member of staff still has to confirm these. Nothing is visible to you until they do.
          </Meta>
          {outstanding.map((r) => (
            <View key={r.id} style={styles.decidedRow}>
              <Text style={styles.claimName}>{r.learner_name ?? 'A learner'}</Text>
              <Btn label="Withdraw" variant="secondary" onPress={() => void withdraw(r.id)} />
            </View>
          ))}
        </Card>
      )}

      {decided.length > 0 && (
        <Card>
          <SectionTitle>Earlier requests</SectionTitle>
          {decided.map((r) => (
            <View key={r.id} style={styles.decidedRow}>
              <View style={styles.claimMain}>
                <Text style={styles.claimName}>{r.learner_name ?? 'A learner'}</Text>
                <Pill
                  tone={r.status === 'approved' ? APPROVED_TONE : REJECTED_TONE}
                  label={r.status}
                />
              </View>
              {r.status === 'rejected' && r.rejection_reason ? (
                <Meta>Reason: {r.rejection_reason}</Meta>
              ) : null}
            </View>
          ))}
        </Card>
      )}
    </Screen>
  );
}

/**
 * Finds learners by the contact number on file, then confirms one with that
 * child's ID number.
 *
 * The number is what stops this being a search box over the school roll: the
 * database only returns learners registered to it. On its own it proves nothing
 * — a grandparent, an aunt, a stepparent and a recycled number all know it. The
 * ID number is the proof, and it is compared on the server against
 * enrolled_learners, a table neither parents nor teachers can read. Three wrong
 * attempts on one child and that child stops being confirmable from here.
 */
function LinkRequestForm({
  alreadyLinked,
  pending,
  onDone,
}: {
  alreadyLinked: Set<string>;
  pending: Set<string>;
  onDone: () => void;
}) {
  const [phone, setPhone] = useState('');
  const [matches, setMatches] = useState<LearnerMatch[]>([]);
  const [searched, setSearched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // Which learner the parent is currently typing an ID number for. One at a
  // time: on a phone screen two open forms would crowd each other out, and
  // there would be nothing to say which number belongs to which child.
  const [confirming, setConfirming] = useState<string | null>(null);
  const [idNumber, setIdNumber] = useState('');

  async function find() {
    setError(null);
    setNotice(null);
    setMatches([]);
    setSearched(false);
    setConfirming(null);
    setIdNumber('');
    setBusy(true);
    try {
      const { data, error: err } = await supabase.rpc('find_learners_by_phone', {
        phone: phone.trim(),
      });
      if (err) setError(err.message);
      else {
        setMatches((data ?? []) as LearnerMatch[]);
        setSearched(true);
      }
    } finally {
      setBusy(false);
    }
  }

  async function confirm(m: LearnerMatch) {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const { data, error: err } = await supabase.rpc('request_parent_link', {
        p_student: m.student_id,
        p_phone: phone.trim(),
        p_id_number: idNumber.trim(),
      });
      if (err) {
        setError(err.message);
        return;
      }
      // A refusal comes back as a value rather than as an error, because the
      // attempt counter it records has to outlive the refusal: a raised
      // exception would roll that write back and the cap would never build.
      // So '' is the only success. Anything else is the sentence to show the
      // parent, and nothing was linked.
      const refusal = data == null ? '' : String(data);
      if (refusal) {
        setError(refusal);
        return;
      }
      setNotice(`${m.full_name} is linked to your account.`);
      setMatches([]);
      setSearched(false);
      setPhone('');
      setConfirming(null);
      setIdNumber('');
      onDone();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <SectionTitle>Link another child</SectionTitle>
      <Meta>
        Enter the contact number the school has on file, then confirm the child with their ID
        number. Both have to match before a child is linked.
      </Meta>

      {error ? <ErrorNote message={error} /> : null}
      {notice ? <Note tone="good" message={notice} /> : null}

      <View style={styles.findRow}>
        <View style={styles.findField}>
          <Field label="Contact number on file">
            <Input
              keyboardType="phone-pad"
              value={phone}
              onChangeText={setPhone}
              placeholder="071 234 5678"
            />
          </Field>
        </View>
        <Btn
          label={busy ? 'Working…' : 'Find learners'}
          onPress={() => void find()}
          disabled={busy || phone.trim().length < 9}
        />
      </View>

      {searched && matches.length === 0 ? (
        <Empty message="No learners are registered to that number. Please check it, or contact the school office." />
      ) : null}

      {matches.length > 0 &&
        matches.map((m) => {
          const linked = alreadyLinked.has(m.student_id);
          const waiting = pending.has(m.student_id);
          const open = confirming === m.student_id;
          return (
            <View key={m.student_id}>
              <View style={styles.matchRow}>
                <View style={styles.claimMain}>
                  <Text style={styles.claimName}>{m.full_name}</Text>
                  <Meta>
                    {m.student_number}
                    {m.class_name ? ` · ${m.class_name}` : ''}
                  </Meta>
                </View>
                {linked ? (
                  <Meta>Already linked</Meta>
                ) : waiting ? (
                  <Meta>Already requested</Meta>
                ) : (
                  <Btn
                    label={open ? 'Cancel' : 'Confirm with ID'}
                    variant="secondary"
                    disabled={busy}
                    onPress={() => {
                      setConfirming(open ? null : m.student_id);
                      setIdNumber('');
                      setError(null);
                      setNotice(null);
                    }}
                  />
                )}
              </View>

              {open ? (
                <View style={styles.idForm}>
                  <Field label={`ID number for ${m.full_name}`}>
                    <Input
                      keyboardType="number-pad"
                      value={idNumber}
                      onChangeText={setIdNumber}
                      placeholder="9001015009083"
                    />
                  </Field>
                  <Meta>
                    Checked on the server against the records the school holds. It is never
                    stored on this device or shown back to you.
                  </Meta>
                  <Btn
                    label={busy ? 'Working…' : 'Link this child'}
                    onPress={() => void confirm(m)}
                    disabled={busy || idNumber.trim().length < 6}
                  />
                </View>
              ) : null}
            </View>
          );
        })}

      <Meta>
        If the ID number keeps being refused, or the school holds no ID number for your child,
        phone the school office and they will link the child for you.
      </Meta>
    </Card>
  );
}

const styles = StyleSheet.create({
  linkedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
    paddingVertical: 8,
    gap: 8,
  },
  name: { fontSize: 14, fontWeight: '600', color: '#0f172a' },
  decidedRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
    paddingVertical: 8,
  },
  claimMain: { flex: 1, gap: 2, minWidth: 140 },
  claimName: { fontSize: 14, fontWeight: '600', color: '#0f172a' },
  matchRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
    paddingVertical: 8,
  },
  findRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'flex-end' },
  findField: { flexGrow: 1, flexBasis: 160 },
  idForm: { paddingHorizontal: 4, paddingBottom: 10, gap: 8 },
});
