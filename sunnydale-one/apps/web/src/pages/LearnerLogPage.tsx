import { useEffect, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/lib/supabase';
import { Card, Empty, ErrorNote, PageHeader } from '@/components/ui';

type LearnerLogRow = {
  id: string;
  student_id: string;
  category: string;
  description: string;
  incident_date: string;
  created_at: string;
};

type StudentName = { full_name: string | null; first_name: string | null; last_name: string | null };

const CATEGORY_LABELS: Record<string, string> = {
  homework: 'Homework',
  behaviour: 'Behaviour',
  bunking: 'Bunking',
  misconduct: 'Misconduct',
  uniform: 'Uniform',
  late: 'Late',
  fighting: 'Fighting',
  bullying: 'Bullying',
  vaping_smoking: 'Vaping / smoking',
  smoking: 'Smoking',
  dangerous_behaviour: 'Dangerous behaviour',
  public_misconduct: 'Public misconduct',
  unauthorized_visitors: 'Unauthorised visitors',
  vandalism: 'Vandalism',
  other: 'Other',
};

function categoryLabel(value: string): string {
  return CATEGORY_LABELS[value] ?? value.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function studentName(student: StudentName | undefined): string {
  if (!student) return 'Learner';
  const full = student.full_name?.trim();
  if (full) return full;
  return [student.first_name, student.last_name].filter(Boolean).join(' ').trim() || 'Learner';
}

export function LearnerLogPage() {
  const { role } = useAuth();
  const [rows, setRows] = useState<LearnerLogRow[]>([]);
  const [studentsById, setStudentsById] = useState<Record<string, StudentName>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (role !== 'parent') {
      setLoading(false);
      return;
    }
    void (async () => {
      setLoading(true);
      const { data, error: err } = await supabase
        .from('learner_logs')
        .select('id, student_id, category, description, incident_date, created_at')
        .order('incident_date', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(200);

      if (err) {
        setError(err.message);
        setLoading(false);
        return;
      }

      const logs = (data ?? []) as LearnerLogRow[];
      setRows(logs);

      const ids = [...new Set(logs.map((r) => r.student_id).filter(Boolean))];
      if (ids.length > 0) {
        const { data: students, error: studentErr } = await supabase
          .from('students')
          .select('id, full_name, first_name, last_name')
          .in('id', ids);
        if (studentErr) {
          setError(studentErr.message);
        } else {
          const map: Record<string, StudentName> = {};
          for (const s of (students ?? []) as Array<StudentName & { id: string }>) {
            map[s.id] = { full_name: s.full_name, first_name: s.first_name, last_name: s.last_name };
          }
          setStudentsById(map);
        }
      } else {
        setStudentsById({});
      }

      setLoading(false);
    })();
  }, [role]);

  if (role !== 'parent') {
    return <Empty message="This page is for parent accounts." />;
  }

  return (
    <div>
      <PageHeader title="Learner log" />
      <div className="space-y-3">
        <p className="text-sm text-slate-500">
          Conduct and learner log entries recorded by the school for children linked to your account.
        </p>
        {error && <ErrorNote message={error} />}
        {loading ? (
          <p className="text-sm text-slate-400">Loading…</p>
        ) : rows.length === 0 ? (
          <Empty message="No learner log entries have been recorded for your linked children." />
        ) : (
          rows.map((row) => (
            <Card key={row.id}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-slate-800">{studentName(studentsById[row.student_id])}</p>
                  <p className="text-xs text-slate-500">
                    {categoryLabel(row.category)} ·{' '}
                    {new Date(row.incident_date).toLocaleDateString(undefined, {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </p>
                </div>
                <span className="rounded-full bg-slate-100 px-3 py-1 text-xs text-slate-600">
                  {categoryLabel(row.category)}
                </span>
              </div>
              <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{row.description}</p>
            </Card>
          ))
        )}
      </div>
    </div>
  );
}
