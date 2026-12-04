import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { AppShell } from '@/components/AppShell';
import { Card } from '@/components/ui';
import { LoginPage } from '@/pages/LoginPage';
import { ResetPasswordPage } from '@/pages/ResetPasswordPage';
import { SignupPage } from '@/pages/SignupPage';
import { ChoosePage } from '@/pages/ChoosePage';
import { DownloadPage } from '@/pages/DownloadPage';
import { AnnouncementsPage } from '@/pages/AnnouncementsPage';
import { MessagesPage } from '@/pages/MessagesPage';
import { AttendancePage } from '@/pages/AttendancePage';
import { AssignmentsPage } from '@/pages/AssignmentsPage';
import { EventsPage } from '@/pages/EventsPage';
import { MeetingsPage } from '@/pages/MeetingsPage';
import { AdminPage } from '@/pages/AdminPage';
import { MyChildrenPage } from '@/pages/MyChildrenPage';
import { ReportAbsencePage } from '@/pages/ReportAbsencePage';
import { FeesPage } from '@/pages/FeesPage';
import { LearnerLogPage } from '@/pages/LearnerLogPage';
import { HomePage } from '@/pages/HomePage';

export default function App() {
  const { session, profile, role, profileLoaded, signOut, loading, isRecovering } = useAuth();

  if (loading || (session && !profileLoaded)) {
    return (
      <div className="flex min-h-screen items-center justify-center text-slate-500">
        Loading…
      </div>
    );
  }

  // A password-recovery link trades for a temporary session and fires
  // PASSWORD_RECOVERY; force the new-password form before showing any app UI.
  if (isRecovering) {
    return <ResetPasswordPage />;
  }

  if (!session) {
    return (
      <Routes>
        {/* Public, and deliberately outside AppShell: someone handed this link has
            no account yet, and making them sign in before they can get the app is a
            wall in front of the thing they came for. */}
        <Route path="/download" element={<DownloadPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/signup" element={<SignupPage />} />
        {/* Not a catch-all redirect to /login: that would bounce the download page
            away the moment it is added above, and a lost download link is a parent
            who never installs the app. */}
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    );
  }

  // Staff still need approval: teacher and prefect accounts are created by the
  // school, not by signing up, and the register is where they are approved.
  // Parents are approved the moment they sign up, so nothing stands between a
  // parent and linking their child — the account itself was never the control
  // there, the code sent to the number on file is.
  const approved =
    role === 'admin' || role === 'parent' || profile?.account_status === 'approved';
  if (!approved) {
    return <PendingApproval profileName={profile?.full_name} onSignOut={() => void signOut()} />;
  }

  return (
    <AppShell>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/choose" element={<ChoosePage />} />
        <Route path="/announcements" element={<AnnouncementsPage />} />
        <Route path="/messages" element={<MessagesPage />} />
        <Route path="/attendance" element={<AttendancePage />} />
        <Route path="/assignments" element={<AssignmentsPage />} />
        <Route path="/events" element={<EventsPage />} />
        <Route path="/meetings" element={<MeetingsPage />} />
        <Route path="/my-children" element={<MyChildrenPage />} />
        <Route path="/report-absence" element={<ReportAbsencePage />} />
        <Route path="/fees" element={<FeesPage />} />
        <Route path="/learner-log" element={<LearnerLogPage />} />
        <Route path="/admin" element={<AdminPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AppShell>
  );
}

function PendingApproval({ profileName, onSignOut }: { profileName?: string; onSignOut: () => void }) {
  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <Card>
        <div className="space-y-3 text-center">
          <h1 className="text-lg font-semibold text-slate-800">Account pending approval</h1>
          <p className="text-sm text-slate-500">
            {profileName ? `Hi ${profileName}. ` : ''}
            Staff accounts are set up by the school and approved by an administrator before they
            can be used. Contact the school office if you are expecting access.
          </p>
          <button
            onClick={onSignOut}
            className="rounded border border-slate-200 px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-50"
          >
            Sign out
          </button>
        </div>
      </Card>
    </div>
  );
}
