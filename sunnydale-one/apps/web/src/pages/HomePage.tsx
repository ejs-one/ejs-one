import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ROUTES,
  SCHOOL,
  type Announcement,
  type Assignment,
  type Attendance,
  type Class,
  type Meeting,
  type SchoolEvent,
  type Student,
} from '@sunnydaleone/shared';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/lib/supabase';
import { Card, Empty, PageHeader } from '@/components/ui';
import { APP_DOWNLOAD_PAGE } from '@/lib/appRelease';

/**
 * A parent's per-child attendance summary, computed from the daily roll-up view.
 *
 * The register records attendance per period and the school texts a parent when
 * their child misses roll call. The home page is where a parent looks first, so
 * it should answer "how is my child doing?" without making them dig for it.
 * These numbers come from the same view the attendance page reads, so they
 * agree with it by construction.
 */
interface ChildSummary {
  child: Student;
  className: string;
  total: number;
  present: number;
  late: number;
  absent: number;
  /** Percentage of days present or late. Null when there is no history yet. */
  pct: number | null;
  /** The most recent day on file — what the status pill shows. Null when the child has no attendance yet. */
  latest: Attendance | null;
  /** The most recent day absent, if any. */
  lastAbsent: Attendance | null;
}

/** SAST is UTC+2; the register's dates are local, not UTC. */
function todaySAST(): string {
  return new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export function HomePage() {
  const { profile, role } = useAuth();
  const isParent = role === 'parent';

  // Content cards. These are what staff see, and what a parent sees as a
  // secondary section — the school's news and calendar, which is thin today.
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [events, setEvents] = useState<SchoolEvent[]>([]);
  const [meetings, setMeetings] = useState<Meeting[]>([]);

  // Parent: linked children and their attendance history.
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
      .then(({ data }) => setAnnouncements(data ?? []));

    supabase
      .from('assignments')
      .select('*')
      .order('due_date', { ascending: true })
      .limit(3)
      .then(({ data }) => setAssignments(data ?? []));

    supabase
      .from('events')
      .select('*')
      .gte('starts_at', new Date().toISOString())
      .order('starts_at', { ascending: true })
      .limit(3)
      .then(({ data }) => setEvents(data ?? []));

    supabase
      .from('meetings')
      .select('*')
      .order('scheduled_at', { ascending: true })
      .limit(3)
      .then(({ data }) => setMeetings(data ?? []));
  }, []);

  useEffect(() => {
    if (!isParent || !profile) return;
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
      setChildren(students ?? []);
      setClasses(cls ?? []);
      setAttendance(att ?? []);
      setLoadingChildren(false);
    })();
  }, [isParent, profile]);

  const summaries = useMemo<ChildSummary[]>(() => {
    const classNames = new Map(classes.map((c) => [c.id, c.name]));
    return children.map((child) => {
      // Newest first, so the first row is the latest day and the first absent
      // row is the most recent absence.
      const rows = attendance.filter((a) => a.student_id === child.id);
      const present = rows.filter((r) => r.status === 'present').length;
      const late = rows.filter((r) => r.status === 'late').length;
      const absent = rows.filter((r) => r.status === 'absent').length;
      const total = rows.length;
      return {
        child,
        className: child.class_id ? classNames.get(child.class_id) ?? '—' : '—',
        total,
        present,
        late,
        absent,
        pct: total > 0 ? Math.round(((present + late) / total) * 100) : null,
        latest: rows[0] ?? null,
        lastAbsent: rows.find((r) => r.status === 'absent') ?? null,
      };
    });
  }, [children, classes, attendance]);

  const greeting = role === 'teacher' ? 'Mr/Ms' : role === 'admin' ? 'Admin' : 'Parent';

  return (
    <div>
      <PageHeader title={`Hello, ${profile?.full_name || greeting}`} />

      {/*
        For the parents already using this portal every day. The sign-in page
        catches new signups; this catches the far larger group who signed up
        before the app existed and have no reason to go looking for one. A link
        only on /download is a link only people already know about reach.
      */}
      <div className="mb-6 rounded-none border border-slate-300 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-800">
              {SCHOOL.appName} on your phone
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Attendance, messages and fees, without opening a browser.
            </p>
          </div>
          <Link
            to={APP_DOWNLOAD_PAGE}
            className="bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700"
          >
            Get the app
          </Link>
        </div>
      </div>

      {isParent && (
        <section className="mb-6">
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-500">
            Your children
          </h2>
          {loadingChildren ? (
            <Empty message="Loading your children's attendance…" />
          ) : summaries.length === 0 ? (
            <Card>
              <Empty message="No learners are linked to your account yet." />
              <Link
                to={ROUTES.myChildren}
                className="mt-2 inline-block text-sm font-medium text-brand-700 hover:underline"
              >
                Claim a learner →
              </Link>
            </Card>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {summaries.map((s) => (
                <ChildCard key={s.child.id} summary={s} />
              ))}
            </div>
          )}
          <Link
            to={ROUTES.fees}
            className="mt-3 inline-block text-sm font-medium text-brand-700 hover:underline"
          >
            School fees →
          </Link>
        </section>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <SectionLink to={ROUTES.announcements} label="Latest announcements" />
          {announcements.length === 0 ? (
            <Empty message="No announcements yet." />
          ) : (
            <ul className="mt-2 space-y-2">
              {announcements.map((a) => (
                <li key={a.id} className="text-sm">
                  <span className="font-medium text-slate-700">{a.title}</span>
                  <span className="ml-2 text-xs text-slate-400">
                    {new Date(a.created_at).toLocaleDateString()}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <SectionLink to={ROUTES.assignments} label="Upcoming homework" />
          {assignments.length === 0 ? (
            <Empty message="No homework posted." />
          ) : (
            <ul className="mt-2 space-y-2">
              {assignments.map((a) => (
                <li key={a.id} className="flex justify-between text-sm">
                  <span className="font-medium text-slate-700">{a.title}</span>
                  <span className="text-xs text-slate-500">due {a.due_date}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <SectionLink to={ROUTES.events} label="Upcoming events" />
          {events.length === 0 ? (
            <Empty message="No upcoming events." />
          ) : (
            <ul className="mt-2 space-y-2">
              {events.map((ev) => (
                <li key={ev.id} className="flex justify-between text-sm">
                  <span className="font-medium text-slate-700">{ev.title}</span>
                  <span className="text-xs text-slate-500">
                    {new Date(ev.starts_at).toLocaleDateString()}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <SectionLink to={ROUTES.meetings} label="Parent-teacher meetings" />
          {meetings.length === 0 ? (
            <Empty message="No meetings scheduled." />
          ) : (
            <ul className="mt-2 space-y-2">
              {meetings.map((m) => (
                <li key={m.id} className="flex justify-between text-sm">
                  <span className="font-medium text-slate-700">
                    {new Date(m.scheduled_at).toLocaleString([], {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })}
                  </span>
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                    {m.status}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}

function ChildCard({ summary }: { summary: ChildSummary }) {
  const { child, className, pct, absent, late, latest, lastAbsent } = summary;

  // A child with no attendance yet has no latest day. Without this guard the
  // render throws on `latest.attendance_date` and the whole page goes blank —
  // which is exactly what a newly-linked parent sees.
  if (!latest) {
    return (
      <Card>
        <h3 className="font-semibold text-slate-900">{child.full_name}</h3>
        <p className="text-sm text-slate-500">{className}</p>
        <p className="mt-2 text-xs text-slate-500">No attendance recorded yet.</p>
      </Card>
    );
  }

  const isToday = latest.attendance_date === todaySAST();

  return (
    <Card>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold text-slate-900">{child.full_name}</h3>
          <p className="text-sm text-slate-500">{className}</p>
        </div>
        <StatusPill status={latest.status} />
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2 text-center">
        <Stat label="Attendance" value={pct === null ? '—' : `${pct}%`} />
        <Stat label="Absent" value={String(absent)} />
        <Stat label="Late" value={String(late)} />
      </div>

      <p className="mt-2 text-xs text-slate-500">
        {isToday ? 'Today' : new Date(latest.attendance_date).toLocaleDateString(undefined, {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
        })}
        : {latest.status}
        {lastAbsent &&
          ` · last absent ${new Date(lastAbsent.attendance_date).toLocaleDateString(undefined, {
            day: 'numeric',
            month: 'short',
          })}`}
      </p>
    </Card>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded bg-slate-50 px-2 py-2">
      <div className="text-lg font-semibold text-slate-900">{value}</div>
      <div className="text-xs text-slate-500">{label}</div>
    </div>
  );
}

function StatusPill({ status }: { status: Attendance['status'] }) {
  const styles: Record<Attendance['status'], string> = {
    present: 'bg-green-50 text-green-700',
    absent: 'bg-red-50 text-red-700',
    late: 'bg-amber-50 text-amber-700',
    excused: 'bg-blue-50 text-blue-700',
  };
  return (
    <span className={`rounded-full px-3 py-1 text-xs capitalize ${styles[status]}`}>
      {status}
    </span>
  );
}

function SectionLink({ to, label }: { to: string; label: string }) {
  return (
    <Link to={to} className="text-sm font-semibold text-brand-700 hover:underline">
      {label} →
    </Link>
  );
}
