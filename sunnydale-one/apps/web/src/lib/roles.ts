import { supabase } from '@/lib/supabase';
import { ACTIVE_ROLE_KEY, type Role } from '@sunnydaleone/shared';

/**
 * The roles a signed-in account actually holds.
 *
 * Read from user_roles rather than the profile's `role` column: the profile holds a
 * single role, so the handful of admin+teacher accounts would lose their second
 * option and be sent somewhere they did not choose. RLS already lets a signed-in
 * user read their own rows and nothing else.
 */
export async function fetchMyRoles(userId: string): Promise<Role[]> {
  const { data, error } = await supabase
    .from('user_roles')
    .select('role')
    .eq('user_id', userId);

  if (error) {
    // Never block sign-in on this lookup: fall back to the profile's single role.
    console.error('Could not load roles:', error.message);
    return [];
  }
  return ((data ?? []).map((r) => r.role as Role) ?? []);
}

/**
 * The role this browser last chose here.
 *
 * The register app reads the same key, so a choice made at login is already in place
 * when the portal boots. Returns null when unset or when storage is unavailable.
 */
export function readActiveRole(): Role | null {
  try {
    // Not validated here: resolveLanding checks it against the roles the account
    // actually holds before trusting it, so a stale or hand-edited value is inert.
    return localStorage.getItem(ACTIVE_ROLE_KEY) as Role | null;
  } catch {
    return null;
  }
}

/** Remember a role choice for the register portal to pick up. */
export function writeActiveRole(role: Role): void {
  try {
    localStorage.setItem(ACTIVE_ROLE_KEY, role);
  } catch {
    /* private mode or storage disabled: the portal will just ask again */
  }
}
