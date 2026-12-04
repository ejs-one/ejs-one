import { useCallback, useEffect, useState } from 'react';
import type { LearnerMatch, ParentLinkRequest, Student } from '@sunnydaleone/shared';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/lib/supabase';
import { Button, Card, Empty, ErrorNote, Field, PageHeader, inputClass } from '@/components/ui';

/**
 * Everything a parent can do about a child who is not yet linked to them.
 *
 * The link is what grants access to attendance, so this is the only thing on
 * the parent side that touches access at all — and the reason it cannot be a
 * claim that someone merely clicks to accept.
 *
 * Linking is confirmed by the child's ID number, checked in the database and
 * never in the browser: this screen sends the number it wants checked and is
 * told back either that the child is now linked, or exactly why not. The
 * contact number on file is checked first, so both are needed before anyone
 * gets anywhere. Where the school holds no ID number — 88 of 522 learners —
 * and after three wrong attempts, the answer is to phone the office, which
 * links the child directly.
 */
export function MyChildrenPage() {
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
      setChildren(data ?? []);
    } else {
      setChildren([]);
    }
    setRequests((reqRes.data ?? []) as ParentLinkRequest[]);
    setLoading(false);
  }, [profile]);

  useEffect(() => {
    void load();
  }, [load]);

  // An office decision lands in the table, not in the browser, so nothing here
  // will change until we ask again. Poll while something is outstanding, and
  // stop as soon as there is nothing left to wait for rather than leaving a timer
  // running for the rest of the session.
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
    return <Empty message="This page is for parent accounts." />;
  }

  const decided = requests.filter((r) => r.status !== 'pending');

  return (
    <div>
      <PageHeader title="My children" />
      <div className="space-y-4">
        {error && <ErrorNote message={error} />}

        <Card>
          <h2 className="mb-2 text-sm font-semibold text-slate-700">Linked to your account</h2>
          {loading ? (
            <p className="text-sm text-slate-400">Loading…</p>
          ) : children.length === 0 ? (
            <Empty message="No learners are linked to your account yet." />
          ) : (
            <ul className="divide-y divide-slate-100">
              {children.map((c) => (
                <li key={c.id} className="flex items-center justify-between py-2 text-sm">
                  <span className="font-medium text-slate-700">{c.full_name}</span>
                  <span className="text-xs text-slate-400">
                    {c.date_of_birth
                      ? new Date(c.date_of_birth).toLocaleDateString(undefined, {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        })
                      : null}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <LinkRequestForm
          alreadyLinked={new Set(children.map((c) => c.id))}
          pending={new Set(outstanding.map((r) => r.student_id))}
          onDone={() => void load()}
        />

        {outstanding.length > 0 && (
          <Card>
            <h2 className="mb-2 text-sm font-semibold text-slate-700">Waiting for the office</h2>
            <p className="mb-3 text-xs text-slate-400">
              A member of staff still has to confirm these. Nothing is visible to you until they do.
            </p>
            <ul className="divide-y divide-slate-100">
              {outstanding.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <span className="text-slate-600">{r.learner_name ?? 'A learner'}</span>
                  <Button variant="secondary" onClick={() => void withdraw(r.id)}>
                    Withdraw
                  </Button>
                </li>
              ))}
            </ul>
          </Card>
        )}

        {decided.length > 0 && (
          <Card>
            <h2 className="mb-2 text-sm font-semibold text-slate-700">Earlier requests</h2>
            <ul className="divide-y divide-slate-100">
              {decided.map((r) => (
                <li key={r.id} className="py-2 text-sm">
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-medium text-slate-700">
                      {r.learner_name ?? 'A learner'}
                    </span>
                    <span
                      className={`rounded-full px-3 py-1 text-xs capitalize ${
                        r.status === 'approved'
                          ? 'bg-green-50 text-green-700'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {r.status}
                    </span>
                  </div>
                  {r.status === 'rejected' && r.rejection_reason && (
                    <p className="mt-1 text-xs text-slate-500">Reason: {r.rejection_reason}</p>
                  )}
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>
    </div>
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
  // time: a confirmed child leaves the list, and two open forms would mean two
  // numbers on screen with nothing to say which is which.
  const [confirming, setConfirming] = useState<string | null>(null);
  const [idNumber, setIdNumber] = useState('');

  async function find(e: React.FormEvent) {
    e.preventDefault();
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
      <h2 className="mb-2 text-sm font-semibold text-slate-700">Link another child</h2>
      <p className="mb-3 text-xs text-slate-400">
        Enter the contact number the school has on file, then confirm the child with their ID
        number. Both have to match before a child is linked.
      </p>

      {error && <ErrorNote message={error} />}
      {notice && (
        <p className="mb-3 rounded-none bg-green-50 px-3 py-2 text-sm text-green-700">{notice}</p>
      )}

      <form onSubmit={find} className="flex flex-wrap items-end gap-3">
        <div className="min-w-[14rem] flex-1">
          <Field label="Contact number on file">
            <input
              className={inputClass}
              type="tel"
              inputMode="tel"
              placeholder="071 234 5678"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              required
            />
          </Field>
        </div>
        <Button type="submit" disabled={busy || phone.trim().length < 9}>
          Find learners
        </Button>
      </form>

      {searched && matches.length === 0 && (
        <div className="mt-3">
          <Empty message="No learners are registered to that number. Please check it, or contact the school office." />
        </div>
      )}

      {matches.length > 0 && (
        <ul className="mt-4 divide-y divide-slate-100">
          {matches.map((m) => {
            const linked = alreadyLinked.has(m.student_id);
            const waiting = pending.has(m.student_id);
            const open = confirming === m.student_id;
            return (
              <li key={m.student_id} className="py-2 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <span>
                    <span className="font-medium text-slate-700">{m.full_name}</span>
                    <span className="ml-2 text-xs text-slate-400">
                      {m.student_number}
                      {m.class_name ? ` · ${m.class_name}` : ''}
                    </span>
                  </span>
                  {linked ? (
                    <span className="text-xs text-green-700">Already linked</span>
                  ) : waiting ? (
                    <span className="text-xs text-amber-700">Already requested</span>
                  ) : (
                    <Button
                      variant="secondary"
                      disabled={busy}
                      onClick={() => {
                        setConfirming(open ? null : m.student_id);
                        setIdNumber('');
                        setError(null);
                        setNotice(null);
                      }}
                    >
                      {open ? 'Cancel' : 'Confirm with ID'}
                    </Button>
                  )}
                </div>

                {open && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void confirm(m);
                    }}
                    className="mt-3 flex flex-wrap items-end gap-3 border-t border-slate-100 pt-3"
                  >
                    <div className="min-w-[14rem] flex-1">
                      <Field label={`ID number for ${m.full_name}`}>
                        <input
                          className={inputClass}
                          type="text"
                          inputMode="numeric"
                          autoComplete="off"
                          placeholder="9001015009083"
                          value={idNumber}
                          onChange={(e) => setIdNumber(e.target.value)}
                          required
                        />
                      </Field>
                      <p className="mt-1 text-xs text-slate-400">
                        Checked on the server against the records the school holds. It is never
                        stored on this device or shown back to you.
                      </p>
                    </div>
                    <Button type="submit" disabled={busy || idNumber.trim().length < 6}>
                      Link this child
                    </Button>
                  </form>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <p className="mt-4 text-xs text-slate-400">
        If the ID number keeps being refused, or the school holds no ID number for your child,
        phone the school office and they will link the child for you.
      </p>
    </Card>
  );
}
