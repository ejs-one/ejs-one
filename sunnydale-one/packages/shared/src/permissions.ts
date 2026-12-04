import type { Role } from './types';

/**
 * Does this role carry administrator powers?
 *
 * Mirrors `has_role()` in the database, where super_admin satisfies an admin
 * check and nothing else: it does not gain teacher, parent, clerk or prefect
 * powers. The rule lives here rather than at each call site for the same reason
 * the migration put the inheritance inside `has_role()` instead of rewriting
 * forty RLS policies — one place that owns it, and everything downstream
 * inherits it for free.
 *
 * Without this the highest-privileged account in the system is refused by every
 * gate written `role === 'admin'`, which is exactly what happened when the tier
 * shipped: the database said yes and the browser said no.
 */
export function isAdminRole(role: Role | null | undefined): boolean {
  return role === 'admin' || role === 'super_admin';
}

/**
 * Does any role in this set carry administrator powers?
 *
 * For the roles arrays the portal and the chooser work with. The two helpers
 * stay separate rather than one accepting `Role | Role[]`: a call site reading
 * `hasAdminRole(roles)` versus `isAdminRole(role)` says which shape it has, and
 * TypeScript catches the mix-up.
 */
export function hasAdminRole(roles: readonly Role[] | null | undefined): boolean {
  return roles?.some(isAdminRole) ?? false;
}
