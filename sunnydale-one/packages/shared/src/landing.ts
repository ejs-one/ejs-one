import type { Role } from './types';
import { hasAdminRole } from './permissions';

/**
 * Where an account belongs, and the one place that decides it.
 *
 * There is a single Supabase auth store behind every app, so a person has exactly
 * one set of roles. The register portal is served under /register on the Sunnydale
 * One origin, so both apps share the session and this routing is all that is left to
 * get right.
 */

/** The staff/prefect side of the register portal. */
export const STAFF_ROLES: Role[] = ['admin', 'super_admin', 'teacher', 'prefect', 'clerk'];

/** Path the register portal is served at, relative to the shared origin. */
export const REGISTER_APP_PATH = '/register';

/** The chooser shown to someone who could go either way. */
export const CHOOSE_PATH = '/choose';

/**
 * localStorage key holding the role someone last chose.
 *
 * Deliberately the same key the register app's useAuth reads: both apps share an
 * origin, so a choice made at login is already there when the portal boots. It is
 * validated against the roles the account actually holds before it is trusted.
 */
export const ACTIVE_ROLE_KEY = 'active_role';

export type Landing =
  /** Send them to the register portal, at a specific page if they asked for one. */
  | { kind: 'register'; path: string; role: Role }
  /** Send them to the parent-facing portal. */
  | { kind: 'portal'; path: string }
  /** They hold more than one role and have not picked: ask. */
  | { kind: 'choose'; path: string; roles: Role[] };

/**
 * Only same-origin absolute paths are honoured as a post-login destination.
 *
 * A `next` value arrives from a URL, so it is attacker-controlled: "//evil.example"
 * and "/\evil.example" are absolute URLs to another host, and "javascript:..." is
 * not a path at all. Anything that is not a plain path within this app is dropped
 * and the caller falls back to the role-based landing.
 */
export function safeNext(next: unknown): string | null {
  if (typeof next !== 'string' || next === '') return null;
  if (!next.startsWith('/')) return null;
  // "//host" and "/\host" are protocol-relative URLs, not local paths.
  if (next.startsWith('//') || next.startsWith('/\\')) return null;
  if (next.includes('\\')) return null;
  return next;
}

/** Roles that can use the register portal, in the order we prefer to offer them. */
export function staffRolesOf(roles: Role[]): Role[] {
  const order: Role[] = ['admin', 'teacher', 'prefect', 'clerk'];

  // super_admin carries every admin power, so it is offered as admin rather than
  // as a second, near-identical choice on the chooser. Without this an account
  // holding only the new tier would produce an empty staff set here, and
  // resolveLanding would send the most privileged account in the system to the
  // parent portal.
  const held = hasAdminRole(roles) ? [...roles, 'admin'] : roles;

  return order.filter((r) => held.includes(r));
}

/** The role a single-role account should be treated as, or null if it has none. */
function primaryRole(roles: Role[]): Role | null {
  return staffRolesOf(roles)[0] ?? null;
}

/** True when a path points into the register portal rather than this app. */
export function isRegisterPath(path: string): boolean {
  return path === REGISTER_APP_PATH || path.startsWith(`${REGISTER_APP_PATH}/`);
}

/**
 * Decide where someone goes after signing in.
 *
 * `next` is the page they were trying to reach, if any. It is honoured for staff
 * only: a parent following a link into the staff portal would otherwise land on a
 * page telling them they are in the wrong place.
 *
 * Staff are asked every time, and told the truth about why: holding the register
 * role is not the same as wanting to work in the register this session. Sending
 * every teacher straight to /register made the choice for them, and the portal is
 * a different product from the one they signed into — a staff member who wanted
 * announcements or messages had no way to reach them without backing out.
 *
 * A deep link still wins over the chooser. The register portal hands back
 * `next=/register/...` when it bounces someone to sign in, so asking them where
 * they want to go at that point would strand a link that already said.
 */
export function resolveLanding(
  roles: Role[],
  options: { next?: unknown; activeRole?: Role | null } = {},
): Landing {
  const next = safeNext(options.next);
  const staff = staffRolesOf(roles);

  if (staff.length === 0) {
    // A non-staff account never follows `next` into the staff portal, even when the
    // path is well formed: the register portal would only tell them they are in the
    // wrong place. They belong on the parent portal.
    return { kind: 'portal', path: '/' };
  }

  const remembered =
    options.activeRole && staff.includes(options.activeRole) ? options.activeRole : null;
  const role = remembered ?? primaryRole(staff)!;

  if (next) {
    return isRegisterPath(next)
      ? { kind: 'register', path: next, role }
      : { kind: 'portal', path: next };
  }

  return { kind: 'choose', path: CHOOSE_PATH, roles: staff };
}

/** Human label for a role, for the chooser. */
export function roleLabel(role: Role): string {
  switch (role) {
    case 'admin':
      return 'Administrator';
    case 'super_admin':
      return 'Super administrator';
    case 'teacher':
      return 'Teacher';
    case 'prefect':
      return 'Prefect';
    case 'clerk':
      return 'Clerk';
    case 'ces':
      return 'Department official';
    case 'parent':
      return 'Parent / guardian';
    default:
      return role;
  }
}
