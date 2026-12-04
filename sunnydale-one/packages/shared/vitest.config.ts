import { defineConfig } from 'vitest/config';

// landing.ts is pure routing logic with no DOM, so node is the correct
// environment and the suite runs in milliseconds. This config exists because the
// test file was previously unrunnable: there was no config and no script, so
// `vitest run` inside this package walked up the tree, picked up the register
// app's setup file by a relative path that does not exist here, and failed to
// collect. Tests that cannot be run without undocumented flags are tests that
// quietly stop being run.
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});
