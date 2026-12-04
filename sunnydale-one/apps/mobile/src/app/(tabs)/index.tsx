import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import type {
  Announcement,
  Assignment,
  Attendance,
  Class,
  Meeting,
  SchoolEvent,
  Student,
} from '@sunnydaleone/shared';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/lib/supabase';
import { formatShortDate, summarizeChildren, todaySAST, type ChildSummary } from '@/lib/attendance';
import { meetingTone, statusTone } from '@/lib/tones';
import { QuickActions } from '@/components/QuickActions';
import { Btn, Card, Empty, Heading, Meta, Pill, Screen, SectionTitle, uiStyles } from '@/components/ui';

function LinkRow({ label, href }: { label: string; href: string }) {
  return (
    <Pressable onPress={() => router.push(href)} hitSlop={6}>
      <Text style={uiStyles.link}>{label} →</Text>
    </Pressable>
  );
}

export default function HomeScreen() {
  const { profile, role, signOut } = useAuth();
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [events, setEvents] = useState<SchoolEvent[]>([]);
  const [meetings, setMeetings] = useState<Meeting[]>([]);

  // Parent: linked children and their attendance history, for the cards that
  // answer "how is my child doing?" without making them dig for it.
  const [children, setChildren] = useState<Student[]>([]);
  const [classes, setClasses] = useState<Class[]>([]);
  const [attendance, setAttendance] = useState<Attendance[]>([]);
  const [loadingChildren, setLoadingChildren] = useState(false);

  useEffect(() => {
    supabase
      .from('announcements')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(3)
      .then(({ data }) => setAnnouncements((data as Announcement[]) ?? []));

    supabase
      .from('assignments')
      .select('*')
      .order('due_date', { ascending: true })
      .limit(3)
      .then(({ data }) => setAssignments((data as Assignment[]) ?? []));

    supabase
      .from('events')
      .select('*')
      .gte('starts_at', new Date().toISOString())
      .order('starts_at', { ascending: true })
      .limit(3)
      .then(({ data }) => setEvents((data as SchoolEvent[]) ?? []));

    supabase
      .from('meetings')
      .select('*')
      .order('scheduled_at', { ascending: true })
      .limit(3)
      .then(({ data }) => setMeetings((data as Meeting[]) ?? []));
  }, []);

  useEffect(() => {
    if (role !== 'parent' || !profile) return;
    void (async () => {
      setLoadingChildren(true);
      const { data: links } = await supabase
        .from('parent_students')
        .select('student_id')
        .eq('parent_id', profile.id);
      const ids = (links ?? []).map((l: { student_id: string }) => l.student_id);
      if (ids.length === 0) {
        setChildren([]);
        setAttendance([]);
        setLoadingChildren(false);
        return;
      }
      // One query for the children, one for the classes that name them, and one
      // for every attendance day. The attendance view is already filtered by RLS
      // to this parent's linked learners, so a parent cannot read a row that is
      // not theirs by asking for it here.
      const [{ data: students }, { data: cls }, { data: att }] = await Promise.all([
        supabase.from('students').select('*').in('id', ids).order('full_name'),
        supabase.from('classes').select('*'),
        supabase
          .from('attendance')
          .select('*')
          .in('student_id', ids)
          .order('attendance_date', { ascending: false }),
      ]);
      setChildren((students as Student[]) ?? []);
      setClasses((cls as Class[]) ?? []);
      setAttendance((att as Attendance[]) ?? []);
      setLoadingChildren(false);
    })();
  }, [role, profile]);

  const summaries = useMemo(
    () => summarizeChildren(children, classes, attendance),
    [children, classes, attendance],
  );

  const greeting = role === 'teacher' ? 'Mr/Ms' : role === 'admin' ? 'Admin' : 'Parent';

  return (
    <Screen>
      <Heading>Hello, {profile?.full_name || greeting}</Heading>

      {/*
        First thing after the greeting on purpose. Everything this app is for is
        a two-or-three-tap errand through the tab bar and a More sheet, and the
        teacher marking a register between periods should not have to go looking.
        The "Jump to" card this replaced was the same list as grey text, which
        asked people to read before they could tap.
      */}
      <QuickActions />

      {role === 'parent' && (
        <View>
          <Text style={styles.childrenLabel}>Your children</Text>
          {loadingChildren ? (
            <Card>
              <Meta>{"Loading your children's attendance…"}</Meta>
            </Card>
          ) : summaries.length === 0 ? (
            <Card>
              <Empty message="No learners are linked to your account yet." />
              <Pressable onPress={() => router.push('/my-children')} hitSlop={6}>
                <Text style={uiStyles.link}>Claim a learner →</Text>
              </Pressable>
            </Card>
          ) : (
            summaries.map((s) => <ChildCard key={s.child.id} summary={s} />)
          )}
        </View>
      )}

      <Card>
        <LinkRow label="Latest announcements" href="/announcements" />
        {announcements.length === 0 ? (
          <Empty message="No announcements yet." />
        ) : (
          announcements.map((a) => (
            <Text key={a.id} style={uiStyles.body}>
              <Text style={styles.strong}>{a.title}</Text>
              {'  '}
              <Meta>{new Date(a.created_at).toLocaleDateString()}</Meta>
            </Text>
          ))
        )}
      </Card>

      <Card>
        <LinkRow label="Upcoming homework" href="/assignments" />
        {assignments.length === 0 ? (
          <Empty message="No homework posted." />
        ) : (
          assignments.map((a) => (
            <Text key={a.id} style={uiStyles.body}>
              <Text style={styles.strong}>{a.title}</Text>
              {'  '}
              <Meta>due {a.due_date}</Meta>
            </Text>
          ))
        )}
      </Card>

      <Card>
        <LinkRow label="Upcoming events" href="/events" />
        {events.length === 0 ? (
          <Empty message="No upcoming events." />
        ) : (
          events.map((ev) => (
            <Text key={ev.id} style={uiStyles.body}>
              <Text style={styles.strong}>{ev.title}</Text>
              {'  '}
              <Meta>{new Date(ev.starts_at).toLocaleDateString()}</Meta>
            </Text>
          ))
        )}
      </Card>

      <Card>
        <LinkRow label="Parent-teacher meetings" href="/meetings" />
        {meetings.length === 0 ? (
          <Empty message="No meetings scheduled." />
        ) : (
          meetings.map((m) => (
            <View key={m.id} style={styles.meetingRow}>
              <Text style={uiStyles.body}>
                {new Date(m.scheduled_at).toLocaleString([], {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                })}
              </Text>
              <Pill tone={meetingTone(m.status)} label={m.status} />
            </View>
          ))
        )}
      </Card>

      <Card>
        <SectionTitle>{profile?.full_name ?? greeting}</SectionTitle>
        <Meta>
          Signed in as {profile?.email ?? '—'} · {role ?? 'no role'}
        </Meta>
        <Btn label="Sign out" variant="secondary" onPress={() => void signOut()} />
      </Card>
    </Screen>
  );
}

/**
 * A parent's per-child attendance summary on the home page.
 *
 * These numbers come from the same view the attendance screen reads, so the two
 * screens agree by construction.
 */
function ChildCard({ summary }: { summary: ChildSummary }) {
  const { child, className, pct, absent, late, latest, lastAbsent } = summary;

  // A child with no attendance yet has no latest day. Without this guard the
  // render throws on the status line and the whole home page goes blank —
  // exactly what a newly-linked parent sees.
  if (!latest) {
    return (
      <Card>
        <Text style={styles.childName}>{child.full_name}</Text>
        <Meta>{className}</Meta>
        <Meta>No attendance recorded yet.</Meta>
      </Card>
    );
  }

  const isToday = latest.attendance_date === todaySAST();

  return (
    <Card>
      <View style={styles.childHead}>
        <View style={styles.childWho}>
          <Text style={styles.childName}>{child.full_name}</Text>
          <Meta>{className}</Meta>
        </View>
        <Pill tone={statusTone(latest.status)} label={latest.status} />
      </View>

      <View style={styles.statRow}>
        <Stat label="Attendance" value={pct === null ? '—' : `${pct}%`} />
        <Stat label="Absent" value={String(absent)} />
        <Stat label="Late" value={String(late)} />
      </View>

      <Meta>
        {isToday ? 'Today' : formatShortDate(latest.attendance_date)}: {latest.status}
        {lastAbsent ? ` · last absent ${formatShortDate(lastAbsent.attendance_date)}` : ''}
      </Meta>
    </Card>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  quickLabel: { fontSize: 13, fontWeight: '600', color: '#64748b' },
  childrenLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#64748b',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 6,
  },
  childHead: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 },
  childWho: { flex: 1, gap: 1 },
  childName: { fontSize: 15, fontWeight: '700', color: '#0f172a' },
  statRow: { flexDirection: 'row', gap: 8 },
  stat: {
    flex: 1,
    backgroundColor: '#f1f5f9',
    paddingVertical: 8,
    paddingHorizontal: 6,
    alignItems: 'center',
    gap: 2,
  },
  statValue: { fontSize: 17, fontWeight: '700', color: '#0f172a' },
  statLabel: { fontSize: 11, color: '#64748b' },
  strong: { fontWeight: '600', color: '#0f172a' },
  meetingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
    paddingTop: 8,
    gap: 8,
  },
});
