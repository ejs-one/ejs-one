import { describe, it, expect } from 'vitest';
import {
  resolveLanding,
  isRegisterPath,
  safeNext,
  staffRolesOf,
  roleLabel,
  CHOOSE_PATH,
} from './landing';
import type { Role } from './types';

describe('safeNext', () => {
  it('keeps plain same-origin paths', () => {
    expect(safeNext('/register/admin')).toBe('/register/admin');
    expect(safeNext('/register/admin?tab=users#top')).toBe('/register/admin?tab=users#top');
    expect(safeNext('/')).toBe('/');
  });

  it('drops anything that is not a local path', () => {
    // A `next` value comes from the URL, so it must never become an off-site hop.
    expect(safeNext('//evil.example/phish')).toBeNull();
    expect(safeNext('/\\evil.example')).toBeNull();
    expect(safeNext('https://evil.example')).toBeNull();
    expect(safeNext('javascript:alert(1)')).toBeNull();
    expect(safeNext('register/admin')).toBeNull();
    expect(safeNext('/register\\admin')).toBeNull();
    expect(safeNext('')).toBeNull();
    expect(safeNext(undefined)).toBeNull();
    expect(safeNext(42)).toBeNull();
    expect(safeNext(['/register'])).toBeNull();
  });
});

describe('staffRolesOf', () => {
  it('orders roles by preference and drops non-staff roles', () => {
    expect(staffRolesOf(['teacher', 'admin'])).toEqual(['admin', 'teacher']);
    expect(staffRolesOf(['clerk', 'prefect'])).toEqual(['prefect', 'clerk']);
    expect(staffRolesOf(['parent', 'ces'])).toEqual([]);
  });

  // super_admin is offered as admin rather than as a second, near-identical
  // choice, and an account holding only the new tier still counts as staff —
  // otherwise the most privileged account would be sent to the parent portal.
  it('offers super_admin as admin', () => {
    expect(staffRolesOf(['admin', 'super_admin'])).toEqual(['admin']);
    expect(staffRolesOf(['super_admin'])).toEqual(['admin']);
    expect(staffRolesOf(['super_admin', 'teacher'])).toEqual(['admin', 'teacher']);
  });
});

describe('resolveLanding', () => {
  it('asks every staff account to choose, whatever role it holds', () => {
    for (const roles of [['admin'], ['teacher'], ['prefect'], ['clerk']] as Role[][]) {
      expect(resolveLanding(roles)).toEqual({
        kind: 'choose',
        path: CHOOSE_PATH,
        roles: staffRolesOf(roles),
      });
    }
  });

  // The failure this guards: a super_admin whose staff set came back empty fell
  // into the non-staff branch and was handed the parent portal.
  it('keeps a super_admin on the staff side', () => {
    expect(resolveLanding(['super_admin'])).toEqual({
      kind: 'choose',
      path: CHOOSE_PATH,
      roles: ['admin'],
    });
  });

  it('asks again on every sign-in rather than remembering a side', () => {
    const first = resolveLanding(['admin', 'teacher']);
    expect(first).toEqual({ kind: 'choose', path: CHOOSE_PATH, roles: ['admin', 'teacher'] });

    // A remembered role must not skip the chooser: wanting the register yesterday
    // does not mean wanting it today, and a teacher who wants announcements has
    // no other way to reach them.
    const second = resolveLanding(['admin', 'teacher'], { activeRole: 'teacher' });
    expect(second).toEqual({ kind: 'choose', path: CHOOSE_PATH, roles: ['admin', 'teacher'] });
  });

  it('sends anyone without a staff role to the parent portal', () => {
    for (const roles of [[], ['parent'], ['ces'], ['parent', 'ces']] as Role[][]) {
      expect(resolveLanding(roles)).toEqual({ kind: 'portal', path: '/' });
    }
  });

  it('honours a deep link into the register instead of asking', () => {
    const landing = resolveLanding(['admin', 'teacher'], { next: '/register/admin/users' });
    expect(landing).toEqual({
      kind: 'register',
      path: '/register/admin/users',
      role: 'admin',
    });
  });

  it('sends a deep link into this app to the portal, not the register', () => {
    // ?next= is attacker-shaped, so a path that is not the register must never be
    // treated as a reason to open the register.
    expect(resolveLanding(['teacher'], { next: '/announcements' })).toEqual({
      kind: 'portal',
      path: '/announcements',
    });
  });

  it('never sends a non-staff account into the staff portal via next', () => {
    // A parent who clicked a staff link belongs on the parent portal, not on a page
    // telling them they are in the wrong place.
    expect(resolveLanding(['parent'], { next: '/register/admin' })).toEqual({
      kind: 'portal',
      path: '/',
    });
  });

  it('ignores an unsafe next rather than following it', () => {
    // Falls back to the chooser rather than straight into the register.
    expect(resolveLanding(['admin'], { next: '//evil.example' })).toEqual({
      kind: 'choose',
      path: CHOOSE_PATH,
      roles: ['admin'],
    });
  });

  it('ignores a remembered role the account no longer holds', () => {
    const landing = resolveLanding(['teacher'], { activeRole: 'admin', next: '/register/reports' });
    expect(landing).toEqual({ kind: 'register', path: '/register/reports', role: 'teacher' });
  });
});

describe('isRegisterPath', () => {
  it('recognises the register and its sub-paths, and nothing else', () => {
    expect(isRegisterPath('/register')).toBe(true);
    expect(isRegisterPath('/register/admin/users')).toBe(true);
    expect(isRegisterPath('/registering')).toBe(false);
    expect(isRegisterPath('/')).toBe(false);
    expect(isRegisterPath('/admissions')).toBe(false);
  });
});

describe('roleLabel', () => {
  it('labels every role a chooser can offer', () => {
    expect(roleLabel('admin')).toBe('Administrator');
    expect(roleLabel('teacher')).toBe('Teacher');
    expect(roleLabel('prefect')).toBe('Prefect');
    expect(roleLabel('clerk')).toBe('Clerk');
  });
});
