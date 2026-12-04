import { describe, it, expect } from 'vitest';
import { hasAdminRole, isAdminRole } from './permissions';

describe('isAdminRole', () => {
  it('accepts admin', () => {
    expect(isAdminRole('admin')).toBe(true);
  });

  // The whole point of the tier: the database's has_role() treats super_admin as
  // satisfying an admin check, so the browser must agree with it.
  it('accepts super_admin, which inherits admin in the database', () => {
    expect(isAdminRole('super_admin')).toBe(true);
  });

  // Stated narrowly in the migration: super_admin satisfies an admin check and
  // nothing else. Inheriting teacher or parent here would hand the tier powers
  // the database deliberately does not give it.
  it('refuses every role that does not carry admin powers', () => {
    for (const role of ['teacher', 'prefect', 'parent', 'clerk', 'ces', 'user'] as const) {
      expect(isAdminRole(role)).toBe(false);
    }
  });

  it('refuses a missing role rather than defaulting to true', () => {
    expect(isAdminRole(null)).toBe(false);
    expect(isAdminRole(undefined)).toBe(false);
  });
});

describe('hasAdminRole', () => {
  it('finds admin among several roles', () => {
    expect(hasAdminRole(['teacher', 'admin'])).toBe(true);
  });

  // The additive grant keeps an admin row alongside the tier today, but nothing
  // depends on that: an account holding only super_admin must still count.
  it('finds super_admin even with no admin row', () => {
    expect(hasAdminRole(['super_admin'])).toBe(true);
  });

  it('refuses a set with no admin-carrying role', () => {
    expect(hasAdminRole(['teacher', 'parent'])).toBe(false);
    expect(hasAdminRole([])).toBe(false);
    expect(hasAdminRole(null)).toBe(false);
  });
});
