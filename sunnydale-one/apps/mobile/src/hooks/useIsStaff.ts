import { useEffect, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { fetchMyRoles, isStaff } from '@/lib/roles';

export interface StaffStatus {
  /** The signed-in account holds a role that can use the register portal. */
  staff: boolean;
  /** The answer is final for the current user — safe to stop showing a spinner. */
  checked: boolean;
}

/**
 * Whether the signed-in account holds a role that can use the register portal.
 *
 * `staff` is false until the lookup lands and whenever nobody is signed in, so a
 * caller never renders a staff-only affordance speculatively — a parent should
 * not see a register portal flash before the answer arrives.
 *
 * The result is keyed by user id rather than held as a bare boolean. A plain
 * boolean survives an account switch long enough to show the previous person's
 * answer, which is exactly the mistake the register screen cannot afford.
 * Deriving it also keeps the effect free of synchronous setState, which cascades
 * a render on every mount for no gain.
 */
export function useStaffStatus(): StaffStatus {
  const { profile } = useAuth();
  const userId = profile?.id;
  const [result, setResult] = useState<{ userId: string; staff: boolean } | null>(null);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    void fetchMyRoles(userId).then((roles) => {
      if (!cancelled) setResult({ userId, staff: isStaff(roles) });
    });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  if (!userId) return { staff: false, checked: true };
  return {
    staff: result?.userId === userId ? result.staff : false,
    checked: result?.userId === userId,
  };
}