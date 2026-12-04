import { Navigate } from "react-router-dom";
import { useAuth, isStaff } from "@/hooks/useAuth";
import RequireSignIn from "@/components/RequireSignIn";
import AppLayout from "@/components/layout/AppLayout";
import PendingApproval from "@/pages/PendingApproval";
import StaffOnly from "@/pages/StaffOnly";
import LoadingScreen from "@/components/LoadingScreen";
import ChangePasswordDialog from "@/components/ChangePasswordDialog";

interface Props {
  requiredRole?: "admin" | "teacher" | "prefect" | "clerk";
}

function defaultPathFor(role: string | null) {
  if (role === "admin") return "/admin";
  if (role === "prefect") return "/prefect";
  // A clerk has no dashboard of its own yet; /teacher would bounce straight back,
  // because the teacher route requires the teacher role.
  if (role === "clerk") return "/clerk";
  return "/teacher";
}

export default function ProtectedRoute({ requiredRole }: Props) {
  const { user, role, roles, accountStatus, loading, mustChangePassword, clearMustChangePassword } = useAuth();

  if (loading) {
    return <LoadingScreen />;
  }

  if (!user) {
    // Keep the page they were after, so signing in returns them to it.
    return <RequireSignIn />;
  }

  // Admins bypass status check; teachers & prefects must be approved
  if (!roles.includes("admin") && accountStatus !== "approved") {
    return <PendingApproval />;
  }

  // Signed in and approved, but holds no staff role (a parent who followed a
  // link from Sunnydale One). Stop here: the requiredRole redirect below would
  // otherwise send them to /teacher and bounce straight back.
  if (!isStaff(roles)) {
    return <StaffOnly />;
  }

  // Allow access if the user holds the required role (even if it's not the active one).
  if (requiredRole && !roles.includes(requiredRole)) {
    return <Navigate to={defaultPathFor(role)} replace />;
  }

  return (
    <>
      <AppLayout />
      <ChangePasswordDialog
        open={mustChangePassword}
        onOpenChange={() => {}}
        forced
        onChanged={clearMustChangePassword}
      />
    </>
  );
}

