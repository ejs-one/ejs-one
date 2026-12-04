import { useAuth } from "@/hooks/useAuth";
import { SCHOOL } from "@/lib/school.config";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import {
  LayoutDashboard, School, Users, BookOpen, Clock,
  ClipboardList, UserCog, LogOut, CheckSquare,
  ChevronRight, X, Library, BarChart3, MessageSquare, MessageCircle, Send, KeyRound, UserX, FileWarning,
  ShieldCheck, GraduationCap, Repeat, Shirt, Clock3, MapPin, Megaphone, Fingerprint, Smartphone, ShieldAlert,
  Brain, Sparkles, BellRing, FileBarChart, Link2, FileText, Wallet, Banknote, Landmark,
  CalendarDays,
} from "lucide-react";
import { useState } from "react";
import ChangePasswordDialog from "@/components/ChangePasswordDialog";
import { useUnreadMessages } from "@/hooks/useUnreadMessages";
import schoolBadge from "@/assets/school-badge.png";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

interface NavSection {
  label: string;
  links: { to: string; icon: typeof LayoutDashboard; label: string }[];
}

const adminSections: NavSection[] = [
  {
    label: "AI Intelligence",
    links: [
      { to: "/admin/ai-analytics", icon: Brain, label: "AI Analytics" },
      { to: "/admin/at-risk-learners", icon: Sparkles, label: "At-Risk Learners" },
      { to: "/admin/smart-alerts", icon: BellRing, label: "Smart Alerts" },
      { to: "/admin/ai-reports", icon: FileBarChart, label: "AI Reports" },
    ],
  },
  {
    label: "Overview",
    links: [
      { to: "/admin/staff-attendance", icon: Fingerprint, label: "Staff Check-In" },
      { to: "/admin", icon: LayoutDashboard, label: "Dashboard" },
      { to: "/admin/reports", icon: ClipboardList, label: "Reports" },
      { to: "/admin/frequent-absentees", icon: UserX, label: "Frequent Absentees" },
      { to: "/admin/learner-logs", icon: FileWarning, label: "Learner Logs" },
      { to: "/admin/offence-reports", icon: FileWarning, label: "Offence Reports" },
      { to: "/admin/log-learner", icon: FileWarning, label: "Log a Learner" },
      { to: "/admin/mark-attendance", icon: CheckSquare, label: "Mark Attendance" },
      { to: "/admin/extra-lessons", icon: GraduationCap, label: "Extra Lessons" },
    ],
  },
  {
    label: "Academic",
    links: [
      { to: "/admin/classes", icon: School, label: "Classes" },
      { to: "/admin/students", icon: Users, label: "Students" },
      { to: "/admin/promotions", icon: GraduationCap, label: "Promotions" },
      { to: "/admin/subjects", icon: Library, label: "Subjects" },
      { to: "/admin/periods", icon: Clock, label: "Periods" },
      { to: "/admin/timetable", icon: CalendarDays, label: "Timetable" },
    ],
  },
  {
    label: "Prefects",
    links: [
      { to: "/admin/uniform-logs", icon: Shirt, label: "Uniform Logs" },
      { to: "/admin/late-comers", icon: Clock3, label: "Late Comers" },
      { to: "/admin/log-late-comer", icon: Clock3, label: "Log Late Comer" },
      { to: "/admin/log-uniform", icon: Shirt, label: "Log Uniform" },
      { to: "/admin/duty-roster", icon: MapPin, label: "Duty Roster" },
    ],
  },
  {
    label: "Staff",
    links: [
      { to: "/admin/teachers", icon: BookOpen, label: "Teacher Assignment" },
      { to: "/admin/users", icon: UserCog, label: "User Management" },
      // Adjacent to User Management on purpose: approving a parent account and
      // linking it to a learner are the two steps of admitting a family, and
      // splitting them across sections is how a half-onboarded parent gets missed.
      { to: "/admin/parent-links", icon: Link2, label: "Parent–Learner Links" },
      // Next to Parent–Learner Links on purpose: both are about a parent's
      // relationship to a learner, and a family that has just been linked is the
      // most likely to start reporting absences. Splitting them across sections
      // is how a new report gets missed.
      { to: "/admin/absence-reports", icon: FileText, label: "Absence Reports" },
      // Where parents actually reach a member of staff: the conversation channel,
      // sitting beside the two channels it replaces or complements.
      { to: "/admin/messages", icon: MessageCircle, label: "Messages" },
      { to: "/admin/sms", icon: Send, label: "Send SMS" },
      { to: "/admin/sms-history", icon: MessageSquare, label: "SMS History" },
      { to: "/admin/intercom", icon: Megaphone, label: "Intercom" },
      { to: "/admin/staff-attendance-records", icon: Fingerprint, label: "Staff Attendance Records" },
      { to: "/admin/staff-devices", icon: Smartphone, label: "Staff Devices" },
      { to: "/admin/staff-anomalies", icon: ShieldAlert, label: "Check-in Anomalies" },
      { to: "/admin/geofence", icon: MapPin, label: "School Geofence" },
    ],
  },
  {
    label: "Fees",
    links: [
      // The office works in SA-SAMS and exports the ledger; this is where that
      // file comes in. Sitting on its own because it is the one admin task that
      // writes money data parents will later be shown.
      { to: "/admin/fee-import", icon: Wallet, label: "Import Fees" },
      // Cash and EFT land here. It writes a payment record rather than editing
      // a balance, so "why is this number what it is" always has an answer.
      { to: "/admin/fee-payments", icon: Banknote, label: "Take a Payment" },
      // Ahead of Take a Payment: this is where the account money arrives, so it
      // is the setting that has to be right before any payment is recorded.
      { to: "/admin/payment-details", icon: Landmark, label: "EFT Details" },
      // Next to Import Fees because they are two halves of the same task: the
      // import writes balances onto admissions records, and a record only
      // reaches a parent once it is linked to their register child.
      { to: "/admin/learner-links", icon: Link2, label: "Link Learners" },
    ],
  },
];

const teacherSections: NavSection[] = [
  {
    label: "Overview",
    links: [
      { to: "/teacher/staff-attendance", icon: Fingerprint, label: "Staff Check-In" },
      { to: "/teacher", icon: LayoutDashboard, label: "Dashboard" },
      // Beside the dashboard on purpose: a parent waiting for an answer is the one
      // thing on this screen that cannot wait until the register is done.
      { to: "/teacher/messages", icon: MessageCircle, label: "Messages" },
    ],
  },
  {
    label: "Attendance",
    links: [
      { to: "/teacher/attendance", icon: CheckSquare, label: "Daily & Period Register" },
      { to: "/teacher/my-classes", icon: School, label: "My Classes" },
      { to: "/teacher/learner-groups", icon: Users, label: "Learner Groups" },
      { to: "/teacher/extra-lessons", icon: GraduationCap, label: "Extra Lessons" },
      { to: "/teacher/log-learner", icon: FileWarning, label: "Log Learner" },
      { to: "/teacher/reports", icon: BarChart3, label: "My Reports" },
      { to: "/teacher/sms-history", icon: MessageSquare, label: "SMS History" },
    ],
  },
];

const prefectSections: NavSection[] = [
  {
    label: "Overview",
    links: [
      { to: "/prefect", icon: LayoutDashboard, label: "Dashboard" },
    ],
  },
  {
    label: "Logs",
    links: [
      { to: "/prefect/uniform-log", icon: Shirt, label: "Uniform Log" },
      { to: "/prefect/late-comers", icon: Clock3, label: "Late Comers" },
      { to: "/prefect/conduct-log", icon: FileWarning, label: "Conduct Log" },
      { to: "/prefect/duty-roster", icon: MapPin, label: "Duty Roster" },
    ],
  },
];

interface AppSidebarProps {
  collapsed?: boolean;
  onClose?: () => void;
  onToggleCollapse?: () => void;
}

export default function AppSidebar({ collapsed = false, onClose }: AppSidebarProps) {
  const { role, roles, setActiveRole, user, signOut } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [changePasswordOpen, setChangePasswordOpen] = useState(false);
  const unreadMessages = useUnreadMessages();
  const sections = role === "admin" ? adminSections : role === "prefect" ? prefectSections : teacherSections;
  const hasDualRole = roles.includes("admin") && roles.includes("teacher");

  function switchRole(target: "admin" | "teacher") {
    setActiveRole(target);
    navigate(target === "admin" ? "/admin" : "/teacher");
    onClose?.();
  }

  return (
    <aside className={cn(
      "flex h-full flex-col bg-sidebar transition-all duration-300 overflow-hidden",
      // Mobile: fixed wider drawer (85vw, max 320px). Desktop: respects collapsed state.
      collapsed ? "w-[85vw] max-w-[320px] md:w-[60px]" : "w-[85vw] max-w-[320px] md:w-[260px]"
    )}>
      {/* Brand */}
      <div className="flex items-center gap-3 px-4 py-5 shrink-0 border-b border-sidebar-border/50">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg overflow-hidden bg-sidebar-accent/30">
          <img src={schoolBadge} alt={SCHOOL.shortName} className="h-9 w-9 object-contain" />
        </div>
        {/* On mobile (drawer), always show brand text. On desktop, hide when collapsed. */}
        <div className={cn(
          "flex-1 overflow-hidden",
          collapsed ? "block md:hidden" : "block"
        )}>
          <span className="block text-sm font-bold leading-tight tracking-tight text-sidebar-primary-foreground">
            {SCHOOL.shortName}
          </span>
          <p className="text-[11px] text-sidebar-muted mt-0.5">Attendance System</p>
        </div>
        {onClose && (
          <Button
            variant="ghost"
            size="icon"
            className="ml-auto md:hidden h-9 w-9 text-sidebar-muted hover:bg-sidebar-accent hover:text-sidebar-primary-foreground"
            onClick={onClose}
            aria-label="Close menu"
          >
            <X className="h-5 w-5" />
          </Button>
        )}
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto overflow-x-hidden px-2 py-3 space-y-5">
        {sections.map((section) => (
          <div key={section.label}>
            {/* Section label: shown on mobile always, on desktop hidden when collapsed */}
            <p className={cn(
              "mb-2 px-3 text-[10px] font-semibold uppercase tracking-widest text-sidebar-muted",
              collapsed ? "block md:hidden" : "block"
            )}>
              {section.label}
            </p>
            {collapsed && <div className="hidden md:block mx-auto mb-1 h-px w-6 bg-sidebar-border" />}
            <div className="space-y-1">
              {section.links.map((link) => {
                const isStaffCheckIn = link.label === "Staff Check-In";
                // A message nobody has read is the one item here with a clock
                // running, so it carries its count instead of waiting to be opened.
                const isMessages = link.to.endsWith("/messages");
                const staffCheckInRoutes = [
                  "/admin/staff-attendance",
                  "/admin/staff-attendance-records",
                  "/admin/staff-devices",
                  "/admin/staff-anomalies",
                  "/admin/geofence",
                  "/teacher/staff-attendance",
                ];
                const active =
                  location.pathname === link.to ||
                  (isStaffCheckIn && staffCheckInRoutes.some((r) => location.pathname.startsWith(r)));
                return (
                  <NavLink
                    key={link.to}
                    to={link.to}
                    onClick={onClose}
                    title={collapsed ? link.label : undefined}
                    className={cn(
                      "group flex items-center gap-3 rounded-lg px-3 text-[14px] font-medium transition-all duration-150",
                      // Larger touch targets on mobile (44px+), tighter on desktop
                      "py-3 md:py-2.5 md:text-[13px]",
                      // Center icons only when collapsed on desktop
                      collapsed ? "md:justify-center" : "",
                      active
                        ? "bg-sidebar-primary text-sidebar-primary-foreground shadow-md"
                        : "text-sidebar-muted hover:bg-sidebar-accent hover:text-sidebar-primary-foreground active:bg-sidebar-accent/70"
                    )}
                  >
                    <link.icon className={cn(
                      "h-5 w-5 md:h-[18px] md:w-[18px] shrink-0",
                      active ? "text-sidebar-primary-foreground" : "text-sidebar-muted group-hover:text-sidebar-primary-foreground"
                    )} />
                    {/* Label: shown on mobile always, on desktop hidden when collapsed */}
                    <span className={cn(
                      "flex-1 truncate",
                      collapsed ? "block md:hidden" : "block"
                    )}>{link.label}</span>
                    {isMessages && unreadMessages > 0 && (
                      <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-destructive px-1.5 text-[10px] font-bold text-destructive-foreground">
                        {unreadMessages > 99 ? "99+" : unreadMessages}
                      </span>
                    )}
                    {active && (
                      <ChevronRight className={cn(
                        "h-4 w-4 opacity-60 shrink-0",
                        collapsed ? "block md:hidden" : "block"
                      )} />
                    )}
                  </NavLink>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* User section */}
      <div className="border-t border-sidebar-border p-3 shrink-0 space-y-1">
        {/* User info: shown on mobile always, on desktop hidden when collapsed */}
        <div className={cn(
          "mb-3 flex items-center gap-3 px-1",
          collapsed ? "flex md:hidden" : "flex"
        )}>
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sidebar-accent text-sm font-bold text-sidebar-primary-foreground">
            {user?.email?.charAt(0).toUpperCase() || "U"}
          </div>
          <div className="flex-1 overflow-hidden">
            <p className="truncate text-xs font-medium text-sidebar-primary-foreground">{user?.email}</p>
            <p className="text-[10px] capitalize text-sidebar-muted">{role}{hasDualRole ? " · dual-role" : ""}</p>
          </div>
        </div>

        {/* Role switcher — sits just above Change Password */}
        {hasDualRole && (
          <>
            {/* Expanded view (mobile always; desktop when not collapsed) */}
            <div className={cn(
              "mb-2 rounded-lg border border-sidebar-border/50 bg-sidebar-accent/20 p-2",
              collapsed ? "block md:hidden" : "block"
            )}>
              <p className="mb-1.5 px-1 text-[10px] font-semibold uppercase tracking-widest text-primary flex items-center gap-1.5">
                <Repeat className="h-3 w-3" /> Switch Role
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => switchRole("admin")}
                  className={cn(
                    "flex items-center justify-center gap-1.5 rounded-md px-2 py-2 text-[11px] font-semibold transition-all",
                    role === "admin"
                      ? "bg-gradient-to-br from-amber-500 to-orange-600 text-white shadow-md ring-2 ring-amber-400/50"
                      : "bg-amber-500/15 text-amber-300 hover:bg-amber-500/25 hover:text-amber-200 border border-amber-500/30"
                  )}
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Admin
                </button>
                <button
                  type="button"
                  onClick={() => switchRole("teacher")}
                  className={cn(
                    "flex items-center justify-center gap-1.5 rounded-md px-2 py-2 text-[11px] font-semibold transition-all",
                    role === "teacher"
                      ? "bg-gradient-to-br from-sky-500 to-blue-600 text-white shadow-md ring-2 ring-sky-400/50"
                      : "bg-sky-500/15 text-sky-300 hover:bg-sky-500/25 hover:text-sky-200 border border-sky-500/30"
                  )}
                >
                  <GraduationCap className="h-3.5 w-3.5" />
                  Teacher
                </button>
              </div>
            </div>

            {/* Compact view (desktop collapsed) */}
            <div className={cn(
              "mb-2 hidden flex-col items-center gap-1",
              collapsed ? "md:flex" : ""
            )}>
              <button
                type="button"
                onClick={() => switchRole("admin")}
                title="Switch to Admin"
                className={cn(
                  "flex h-9 w-9 items-center justify-center rounded-md transition-all",
                  role === "admin"
                    ? "bg-gradient-to-br from-amber-500 to-orange-600 text-white shadow-md"
                    : "bg-amber-500/15 text-amber-300 hover:bg-amber-500/25 border border-amber-500/30"
                )}
              >
                <ShieldCheck className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => switchRole("teacher")}
                title="Switch to Teacher"
                className={cn(
                  "flex h-9 w-9 items-center justify-center rounded-md transition-all",
                  role === "teacher"
                    ? "bg-gradient-to-br from-sky-500 to-blue-600 text-white shadow-md"
                    : "bg-sky-500/15 text-sky-300 hover:bg-sky-500/25 border border-sky-500/30"
                )}
              >
                <GraduationCap className="h-4 w-4" />
              </button>
            </div>
          </>
        )}

        <Button
          variant="ghost"
          title={collapsed ? "Change Password" : undefined}
          className={cn(
            "text-sidebar-muted hover:bg-sidebar-accent hover:text-sidebar-primary-foreground h-11 md:h-9",
            "w-full justify-start gap-3 md:gap-2",
            collapsed ? "md:justify-center md:px-0" : ""
          )}
          onClick={() => setChangePasswordOpen(true)}
        >
          <KeyRound className="h-4 w-4 shrink-0" />
          <span className={cn(collapsed ? "block md:hidden" : "block")}>Change Password</span>
        </Button>
        <Button
          variant="ghost"
          title={collapsed ? "Sign Out" : undefined}
          className={cn(
            "text-sidebar-muted hover:bg-sidebar-accent hover:text-sidebar-primary-foreground h-11 md:h-9",
            "w-full justify-start gap-3 md:gap-2",
            collapsed ? "md:justify-center md:px-0" : ""
          )}
          onClick={signOut}
        >
          <LogOut className="h-4 w-4 shrink-0" />
          <span className={cn(collapsed ? "block md:hidden" : "block")}>Sign Out</span>
        </Button>
        <ChangePasswordDialog open={changePasswordOpen} onOpenChange={setChangePasswordOpen} />
      </div>
    </aside>
  );
}
