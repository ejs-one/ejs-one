import { useEffect, useState } from 'react';
import type { Class, Profile, Student } from '@sunnydaleone/shared';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/lib/supabase';
import { Card, Empty, ErrorNote, PageHeader } from '@/components/ui';

export function AdminPage() {
  const { role } = useAuth();
  const [tab, setTab] = useState<'people' | 'classes' | 'students'>('people');
  if (role !== 'admin') {
    return <Empty message="You need administrator access to view this page." />;
  }
  return (
    <div>
      <PageHeader title="School administration" />
      <div className="mb-4 flex gap-2">
        {(
          [
            ['people', 'People'],
            ['classes', 'Classes'],
            ['students', 'Learners'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`rounded-lg px-3 py-1.5 text-sm ${
              tab === key ? 'bg-brand-600 text-white' : 'bg-white text-slate-600 border border-slate-200'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === 'people' && <PeopleTab />}
      {tab === 'classes' && <ClassesTab />}
      {tab === 'students' && <StudentsTab />}
    </div>
  );
}

function PeopleTab() {
  const [rows, setRows] = useState<Profile[]>([]);

  async function load() {
    const { data } = await supabase.from('profiles').select('*').order('full_name');
    setRows(data ?? []);
  }
  useEffect(() => {
    void load();
  }, []);

  // Learner linking is not offered here. It is a deliberate grant of access to a
  // child's attendance, so it belongs in the register portal's queue, where a
  // request is visible and a decision is recorded — not behind a two-dropdown form
  // in a different app that wrote the row with no validation and no record of who
  // decided anything. Parents request a link from My Children; staff handle it at
  // /admin/parent-links.

  return (
    <div className="space-y-4">
      <Card>
        <p className="mb-2 text-xs text-slate-400">
          Roles and approvals are managed in the School Register app (User Management).
        </p>
        <h2 className="mb-2 text-sm font-semibold text-slate-700">Accounts</h2>
        <p className="mb-3 text-xs text-slate-400">
          Learner links are handled in the School Register app under Parent–Learner Links.
        </p>
        {rows.length === 0 ? (
          <Empty message="No accounts yet." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-400">
                  <th className="py-2">Name</th>
                  <th className="py-2">Email</th>
                  <th className="py-2">Role</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => (
                  <tr key={p.id} className="border-b border-slate-100">
                    <td className="py-2 font-medium text-slate-700">{p.full_name || '—'}</td>
                    <td className="py-2 text-slate-500">{p.email}</td>
                    <td className="py-2">
                      <span className="rounded bg-slate-100 px-2 py-1 text-xs capitalize text-slate-600">
                        {p.role}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

function ClassesTab() {
  const [rows, setRows] = useState<Class[]>([]);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    const { data, error } = await supabase.from('classes').select('*').order('name');
    if (error) setError(error.message);
    setRows(data ?? []);
  }

  useEffect(() => {
    void load();
  }, []);

  return (
    <div className="space-y-4">
      {error && <ErrorNote message={error} />}
      <Card>
        <p className="mb-2 text-xs text-slate-400">
          Classes are managed in the School Register app — read-only here.
        </p>
        {rows.length === 0 ? (
          <Empty message="No classes yet." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-400">
                  <th className="py-2">Class</th>
                  <th className="py-2">Description</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.id} className="border-b border-slate-100">
                    <td className="py-2 font-medium text-slate-700">{c.name}</td>
                    <td className="py-2 text-slate-500">{c.description ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

function StudentsTab() {
  const [rows, setRows] = useState<(Student & { klass: Pick<Class, 'name'> | null })[]>([]);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    const { data, error } = await supabase
      .from('students')
      .select('*, klass:classes!students_class_id_fkey(name)')
      .order('full_name');
    if (error) setError(error.message);
    setRows((data as (Student & { klass: Pick<Class, 'name'> | null })[]) ?? []);
  }

  useEffect(() => {
    void load();
  }, []);

  return (
    <div className="space-y-4">
      {error && <ErrorNote message={error} />}
      <Card>
        <p className="mb-2 text-xs text-slate-400">
          Learners are managed in the School Register app — read-only here.
        </p>
        {rows.length === 0 ? (
          <Empty message="No learners yet." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-400">
                  <th className="py-2">Learner</th>
                  <th className="py-2">Class</th>
                  <th className="py-2">Born</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((s) => (
                  <tr key={s.id} className="border-b border-slate-100">
                    <td className="py-2 font-medium text-slate-700">{s.full_name}</td>
                    <td className="py-2 text-slate-500">{s.klass?.name ?? '—'}</td>
                    <td className="py-2 text-slate-500">
                      {s.date_of_birth ? new Date(s.date_of_birth).toLocaleDateString() : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
