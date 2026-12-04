import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import type { Session } from '@supabase/supabase-js';
import { isAdminRole, type Profile, type Role } from '@sunnydaleone/shared';
import { supabase } from '@/lib/supabase';
import { unregisterPushToken } from '@/lib/push';

interface AuthState {
  session: Session | null;
  profile: Profile | null;
  role: Role | null;
  loading: boolean;
  /** True once the profile lookup for the current user has finished. */
  profileLoaded: boolean;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthState | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [profileLoaded, setProfileLoaded] = useState(false);

  async function loadProfile(userId: string | undefined) {
    if (!userId) {
      setProfile(null);
      setProfileLoaded(false);
      return;
    }
    const { data } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();
    setProfile((data as Profile | null) ?? null);
    setProfileLoaded(true);
  }

  useEffect(() => {
    supabase.auth
      .getSession()
      .then(async ({ data }) => {
        setSession(data.session);
        await loadProfile(data.session?.user.id);
      })
      .finally(() => setLoading(false));

    const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      void loadProfile(next?.user.id);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const value: AuthState = {
    session,
    profile,
    // super_admin carries every admin power — has_role() says so in the database —
    // but every gate below this is written `role === 'admin'`. Expose the powers
    // the role carries rather than its name. profile.role still holds the real
    // tier, so anything that needs to tell the two apart can read it there.
    role: isAdminRole(profile?.role) ? 'admin' : (profile?.role ?? null),
    loading,
    profileLoaded,
    signOut: async () => {
      // Remove this device's push token while its session can still write to
      // the row: a logged-out phone must stop receiving that family's
      // absences.
      await unregisterPushToken();
      await supabase.auth.signOut();
    },
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
