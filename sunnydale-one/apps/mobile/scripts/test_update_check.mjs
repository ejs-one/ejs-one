#!/usr/bin/env node
/**
 * Checks the update decision, including the case that is easy to get wrong.
 *
 * Run: node scripts/test_update_check.mjs
 *
 * The comparison is on versionCode, not the version string, because Android
 * refuses an install whose versionCode is not higher. That makes the
 * "newer version string but lower versionCode" case a real trap rather than a
 * theoretical one, and it is the thing this asserts most directly.
 */

import assert from 'node:assert/strict';
import { decideUpdate } from '../src/lib/updateDecision.ts';

const cases = [
  {
    name: 'same build: silent',
    args: { installed: 1, latest: { version: '1.0.0', versionCode: 1 }, dismissed: null },
    expect: { show: false },
  },
  {
    name: 'newer build: offered',
    args: { installed: 1, latest: { version: '1.1.0', versionCode: 2 }, dismissed: null },
    expect: { show: true },
  },
  {
    name: 'older published (rolled back): silent',
    args: { installed: 3, latest: { version: '1.0.0', versionCode: 1 }, dismissed: null },
    expect: { show: false },
  },
  {
    name: 'dismissed that version: silent',
    args: { installed: 1, latest: { version: '1.1.0', versionCode: 2 }, dismissed: 2 },
    expect: { show: false },
  },
  {
    name: 'dismissed an older one, newer shipped: offered again',
    args: { installed: 1, latest: { version: '1.2.0', versionCode: 3 }, dismissed: 2 },
    expect: { show: true },
  },
  {
    name: 'offline (no release info): silent, not an error',
    args: { installed: 1, latest: null, dismissed: null },
    expect: { show: false },
  },
  {
    name: 'installed version unknown: silent rather than wrong',
    args: { installed: null, latest: { version: '1.1.0', versionCode: 2 }, dismissed: null },
    expect: { show: false },
  },
  {
    // The trap: the label reads newer, the install would be refused.
    name: 'version string says newer but versionCode is lower: silent',
    args: { installed: 2, latest: { version: '1.10.0', versionCode: 1 }, dismissed: null },
    expect: { show: false },
  },
];

let failed = 0;
for (const { name, args, expect } of cases) {
  const got = decideUpdate(args);
  const ok = got.show === expect.show;
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : ` — got show=${got.show}`}`);
}

console.log(`\n${cases.length - failed}/${cases.length} passed`);
process.exit(failed === 0 ? 0 : 1);