import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { User, Session } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { adoptHostSession } from "@/lib/nativeHostSession";
import type { Database } from "@/integrations/supabase/types";

type AppRole = Database["public"]["Enums"]["app_role"];
type AccountStatus = "pending" | "approved" | "rejected";

const ACTIVE_ROLE_KEY = "active_role";

/**
 * Roles that grant access to the staff/prefect side of this app.
 *
 * 'clerk' counts as staff: the school clerk registers learners. 'ces' (department
 * officials handling learner referrals) deliberately does not - that belongs to the
 * admissions portal, which is not linked up yet.
 */
const STAFF_ROLES: AppRole[] = ["admin", "teacher", "prefect", "clerk"];

/** True when the user holds at least one role that can use the register portal. */
export function isStaff(roles: AppRole[]): boolean {
  return roles.some((r) => STAFF_ROLES.includes(r));
}

interface AuthContextType {
  user: User | null;
  session: Session | null;
  /** The currently active role (used to render dashboard/nav). */
  role: AppRole | null;
  /** All roles the user holds. */
  roles: AppRole[];
  /** Switch the active role (only allowed if user holds it). */
  setActiveRole: (r: AppRole) => void;
  accountStatus: AccountStatus | null;
  /** True when the user must set their own password before continuing. */
  mustChangePassword: boolean;
  clearMustChangePassword: () => void;
  loading: boolean;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  session: null,
  role: null,
  roles: [],
  setActiveRole: () => {},
  accountStatus: null,
  mustChangePassword: false,
  clearMustChangePassword: () => {},
  loading: true,
  signOut: async () => {},
});


export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [roles, setRoles] = useState<AppRole[]>([]);
  const [role, setRole] = useState<AppRole | null>(null);
  const [accountStatus, setAccountStatus] = useState<AccountStatus | null>(null);
  const [mustChangePassword, setMustChangePassword] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (event, session) => {
        setSession(session);
        setUser(session?.user ?? null);
        if (session?.user) {
          const uid = session.user.id;
          if (event === "SIGNED_IN") {
            setTimeout(async () => {
              await supabase.rpc("record_login");
              fetchUserData(uid);
            }, 0);
          } else {
            setTimeout(() => fetchUserData(uid), 0);
          }
        } else {
          setRoles([]);
          setRole(null);
          setAccountStatus(null);
          setMustChangePassword(false);
          setLoading(false);
        }
      }
    );

    supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (session) {
        setSession(session);
        setUser(session.user);
        fetchUserData(session.user.id);
        return;
      }

      // No session in this WebView. Inside the Sunnydale One app the native side
      // already holds one, and the person signed in there; asking them to sign in
      // again mid-app would be a wall in front of the register. adoptHostSession
      // resolves null in a plain browser, where this is the normal login path and
      // nothing changes. On success setSession fires SIGNED_IN, which the listener
      // above already turns into state and a profile load.
      const hostSession = await adoptHostSession();
      if (hostSession) {
        const { error } = await supabase.auth.setSession(hostSession);
        if (!error) return;
      }

      // No session anywhere. Release the screen rather than leaving it spinning.
      const { data: retry } = await supabase.auth.getSession();
      if (retry.session) {
        setSession(retry.session);
        setUser(retry.session.user);
        fetchUserData(retry.session.user.id);
      } else {
        setSession(null);
        setUser(null);
        setLoading(false);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  async function fetchUserData(userId: string) {
    const [{ data: roleData }, { data: profileData }] = await Promise.all([
      supabase.from("user_roles").select("role").eq("user_id", userId),
      supabase.from("profiles").select("account_status, must_change_password").eq("user_id", userId).maybeSingle(),
    ]);
    setMustChangePassword(!!(profileData as any)?.must_change_password);

    const userRoles = (roleData?.map((r) => r.role) ?? []) as AppRole[];
    // No implied fallback role: an account with no user_roles row has no staff
    // access. Defaulting to "teacher" would hand teacher rights to anyone who
    // simply lacks a role row (e.g. a parent account), which is reachable now
    // that this app shares an origin and session with Sunnydale One.
    const finalRoles: AppRole[] = userRoles;
    setRoles(finalRoles);

    // Choose active role: persisted choice (if still valid), else admin > teacher
    const persisted = localStorage.getItem(ACTIVE_ROLE_KEY) as AppRole | null;
    const active: AppRole | null =
      persisted && finalRoles.includes(persisted)
        ? persisted
        : finalRoles.includes("admin")
        ? "admin"
        : finalRoles.includes("teacher")
        ? "teacher"
        : finalRoles[0] ?? null;
    setRole(active);
    if (active) {
      localStorage.setItem(ACTIVE_ROLE_KEY, active);
    } else {
      localStorage.removeItem(ACTIVE_ROLE_KEY);
    }

    setAccountStatus((profileData?.account_status as AccountStatus) ?? "pending");
    setLoading(false);
  }

  function setActiveRole(r: AppRole) {
    if (!roles.includes(r)) return;
    setRole(r);
    localStorage.setItem(ACTIVE_ROLE_KEY, r);
  }

  async function signOut() {
    await supabase.auth.signOut();
    setUser(null);
    setSession(null);
    setRoles([]);
    setRole(null);
    setAccountStatus(null);
    // ACTIVE_ROLE_KEY is deliberately left in place so the handful of people who
    // hold two roles are not asked to choose again every time they sign in. It is
    // safe to keep: every reader checks it against the roles the account actually
    // holds, so on a shared machine the next person's sign-in cannot inherit it, and
    // the effect above overwrites it with their own role once they load.
  }

  return (
    <AuthContext.Provider value={{ user, session, role, roles, setActiveRole, accountStatus, mustChangePassword, clearMustChangePassword: () => setMustChangePassword(false), loading, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
