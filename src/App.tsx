import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider, useAuth, isStaff } from "@/hooks/useAuth";
import ProtectedRoute from "@/components/ProtectedRoute";
// AppLayout is used inside ProtectedRoute
import Auth from "@/pages/Auth";
import ForgotPassword from "@/pages/ForgotPassword";
import ResetPassword from "@/pages/ResetPassword";
import AdminDashboard from "@/pages/admin/AdminDashboard";
import ClassManagement from "@/pages/admin/ClassManagement";
import StudentManagement from "@/pages/admin/StudentManagement";
import TeacherAssignment from "@/pages/admin/TeacherAssignment";
import PeriodManagement from "@/pages/admin/PeriodManagement";
import TimetableManagement from "@/pages/admin/TimetableManagement";
import AttendanceReports from "@/pages/admin/AttendanceReports";
import UserManagement from "@/pages/admin/UserManagement";
import SubjectManagement from "@/pages/admin/SubjectManagement";
import TeacherDashboard from "@/pages/teacher/TeacherDashboard";
import MarkAttendance from "@/pages/teacher/MarkAttendance";
import MyClasses from "@/pages/teacher/MyClasses";
import MyReports from "@/pages/teacher/MyReports";
import SmsHistory from "@/pages/teacher/SmsHistory";
import AdminSms from "@/pages/admin/AdminSms";
import FrequentAbsentees from "@/pages/admin/FrequentAbsentees";
import AdminMarkAttendance from "@/pages/admin/AdminMarkAttendance";
import AdminLearnerLogs from "@/pages/admin/AdminLearnerLogs";
import OffenceReports from "@/pages/admin/OffenceReports";
import LogLearner from "@/pages/teacher/LogLearner";
import LearnerGroups from "@/pages/teacher/LearnerGroups";
import ExtraLessons from "@/pages/teacher/ExtraLessons";
import StaffAttendance from "@/pages/teacher/StaffAttendance";
import AdminGeofence from "@/pages/admin/AdminGeofence";
import AdminStaffAttendanceReport from "@/pages/admin/AdminStaffAttendanceReport";
import AdminStaffDevices from "@/pages/admin/AdminStaffDevices";
import AdminStaffAnomalies from "@/pages/admin/AdminStaffAnomalies";
import PrefectDashboard from "@/pages/prefect/PrefectDashboard";
import UniformLog from "@/pages/prefect/UniformLog";
import LateComers from "@/pages/prefect/LateComers";
import DutyRoster from "@/pages/prefect/DutyRoster";
import ConductLog from "@/pages/prefect/ConductLog";
import AdminUniformLogs from "@/pages/admin/AdminUniformLogs";
import AdminLateComers from "@/pages/admin/AdminLateComers";
import AdminIntercom from "@/pages/admin/AdminIntercom";
import AIAnalyticsDashboard from "@/pages/admin/AIAnalyticsDashboard";
import AtRiskLearners from "@/pages/admin/AtRiskLearners";
import SmartAlerts from "@/pages/admin/SmartAlerts";
import AIReports from "@/pages/admin/AIReports";
import ParentLinkRequests from "@/pages/admin/ParentLinkRequests";
import AbsenceReports from "@/pages/admin/AbsenceReports";
import Messages from "@/pages/Messages";
import FeeImport from "@/pages/admin/FeeImport";
import FeePayments from "@/pages/admin/FeePayments";
import PaymentDetails from "@/pages/admin/PaymentDetails";
import LearnerLinks from "@/pages/admin/LearnerLinks";
import LearnerPromotions from "@/pages/admin/LearnerPromotions";
import NotFound from "./pages/NotFound";
import LoadingScreen from "@/components/LoadingScreen";
import StaffOnly from "@/pages/StaffOnly";
import ClerkHome from "@/pages/ClerkHome";
import { routerBasename } from "@/lib/basePath";
import RequireSignIn from "@/components/RequireSignIn";

const queryClient = new QueryClient();

function RootRedirect() {
  const { user, role, roles, loading } = useAuth();
  if (loading) return <LoadingScreen />;
  if (!user) {
    return <RequireSignIn />;
  }
  // Signed in, but not staff (e.g. a parent arriving from Sunnydale One).
  if (!isStaff(roles)) return <StaffOnly />;
  const target =
    role === "admin"
      ? "/admin"
      : role === "prefect"
      ? "/prefect"
      : role === "clerk"
      ? "/clerk"
      : "/teacher";
  return <Navigate to={target} replace />;
}

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter basename={routerBasename(import.meta.env.BASE_URL, window.location.pathname)}>
        <AuthProvider>
          <Routes>
            <Route path="/" element={<RootRedirect />} />
            <Route path="/auth" element={<Auth />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route element={<ProtectedRoute requiredRole="admin" />}>
              <Route path="/admin" element={<AdminDashboard />} />
              <Route path="/admin/classes" element={<ClassManagement />} />
              <Route path="/admin/students" element={<StudentManagement />} />
              <Route path="/admin/promotions" element={<LearnerPromotions />} />
              <Route path="/admin/teachers" element={<TeacherAssignment />} />
              <Route path="/admin/subjects" element={<SubjectManagement />} />
              <Route path="/admin/periods" element={<PeriodManagement />} />
              <Route path="/admin/timetable" element={<TimetableManagement />} />
              <Route path="/admin/reports" element={<AttendanceReports />} />
              <Route path="/admin/users" element={<UserManagement />} />
          <Route path="/admin/parent-links" element={<ParentLinkRequests />} />
              <Route path="/admin/absence-reports" element={<AbsenceReports />} />
              <Route path="/admin/messages" element={<Messages />} />
              <Route path="/admin/fee-import" element={<FeeImport />} />
              <Route path="/admin/fee-payments" element={<FeePayments />} />
              <Route path="/admin/payment-details" element={<PaymentDetails />} />
              <Route path="/admin/learner-links" element={<LearnerLinks />} />
              <Route path="/admin/sms" element={<AdminSms />} />
              <Route path="/admin/sms-history" element={<SmsHistory />} />
              <Route path="/admin/frequent-absentees" element={<FrequentAbsentees />} />
              <Route path="/admin/mark-attendance" element={<AdminMarkAttendance />} />
              <Route path="/admin/learner-logs" element={<AdminLearnerLogs />} />
              <Route path="/admin/offence-reports" element={<OffenceReports />} />
              <Route path="/admin/log-learner" element={<LogLearner />} />
              <Route path="/admin/uniform-logs" element={<AdminUniformLogs />} />
              <Route path="/admin/late-comers" element={<AdminLateComers />} />
              <Route path="/admin/log-late-comer" element={<LateComers />} />
              <Route path="/admin/log-uniform" element={<UniformLog />} />
              <Route path="/admin/duty-roster" element={<DutyRoster />} />
              <Route path="/admin/intercom" element={<AdminIntercom />} />
              <Route path="/admin/geofence" element={<AdminGeofence />} />
              <Route path="/admin/staff-attendance" element={<StaffAttendance />} />
              <Route path="/admin/staff-attendance-records" element={<AdminStaffAttendanceReport />} />
              <Route path="/admin/staff-devices" element={<AdminStaffDevices />} />
              <Route path="/admin/staff-anomalies" element={<AdminStaffAnomalies />} />
              <Route path="/admin/ai-analytics" element={<AIAnalyticsDashboard />} />
              <Route path="/admin/at-risk-learners" element={<AtRiskLearners />} />
              <Route path="/admin/smart-alerts" element={<SmartAlerts />} />
              <Route path="/admin/ai-reports" element={<AIReports />} />
              <Route path="/admin/extra-lessons" element={<ExtraLessons />} />
            </Route>
            <Route element={<ProtectedRoute requiredRole="teacher" />}>
              <Route path="/teacher" element={<TeacherDashboard />} />
              <Route path="/teacher/messages" element={<Messages />} />
              <Route path="/teacher/attendance" element={<MarkAttendance />} />
              <Route path="/teacher/my-classes" element={<MyClasses />} />
              <Route path="/teacher/reports" element={<MyReports />} />
              <Route path="/teacher/sms-history" element={<SmsHistory />} />
              <Route path="/teacher/log-learner" element={<LogLearner />} />
              <Route path="/teacher/learner-groups" element={<LearnerGroups />} />
              <Route path="/teacher/extra-lessons" element={<ExtraLessons />} />
              <Route path="/teacher/staff-attendance" element={<StaffAttendance />} />
            </Route>
            <Route element={<ProtectedRoute requiredRole="prefect" />}>
              <Route path="/prefect" element={<PrefectDashboard />} />
              <Route path="/prefect/uniform-log" element={<UniformLog />} />
              <Route path="/prefect/late-comers" element={<LateComers />} />
              <Route path="/prefect/duty-roster" element={<DutyRoster />} />
              <Route path="/prefect/conduct-log" element={<ConductLog />} />
            </Route>
            <Route element={<ProtectedRoute requiredRole="clerk" />}>
              <Route path="/clerk" element={<ClerkHome />} />
            </Route>
            <Route path="*" element={<NotFound />} />
          </Routes>
        </AuthProvider>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
