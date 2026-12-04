import { supabase } from '@/lib/supabase';
import { staffRolesOf, type Role } from '@sunnydaleone/shared';

/**
 * The roles this account actually holds, from user_roles rather than the
 * profile's single `role` column.
 *
 * The profile holds one role, so the handful of admin+teacher accounts would
 * lose their second option and — worse for this screen — a teacher who last used
 * the app as something else could be denied the register portal they are entitled
 * to. RLS already limits this read to the caller's own rows.
 */
export async function fetchMyRoles(userId: string): Promise<Role[]> {
  const { data, error } = await supabase.from('user_roles').select('role').eq('user_id', userId);
  if (error) {
    if (__DEV__) console.warn('user_roles lookup failed', error.message);
    return [];
  }
  return ((data ?? []).map((r) => r.role as Role) ?? []);
}

/** True when the account holds at least one role that can use the register portal. */
export function isStaff(roles: Role[]): boolean {
  return staffRolesOf(roles).length > 0;
}