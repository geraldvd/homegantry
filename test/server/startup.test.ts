/** An option that is neither yes nor no stops HomeGantry before it answers anything. */
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { makeTempDir } from '../helpers.js';

function start(env: Record<string, string>) {
  return spawnSync(path.resolve('node_modules/.bin/tsx'), ['server/index.ts'], {
    env: {
      PATH: process.env.PATH,
      HOMEGANTRY_DEMO: 'true',
      HOMEGANTRY_PORT: '18470',
      HOMEGANTRY_DATA_DIR: makeTempDir(),
      ...env,
    },
    encoding: 'utf-8',
    timeout: 20_000,
  });
}

describe('start with an unknown yes/no value', () => {
  it('stops with a message that names every wrong option, without its value', () => {
    const run = start({ HOMEGANTRY_READONLY: 'ture', HOMEGANTRY_SHOW_STOPPED: 'maybe' });
    expect(run.status).toBe(1);
    expect(run.stderr).toContain('HOMEGANTRY_READONLY');
    expect(run.stderr).toContain('HOMEGANTRY_SHOW_STOPPED');
    expect(run.stderr).toContain('true, yes, on, 1');
    expect(run.stderr).not.toMatch(/ture|maybe|\n\s+at /);
    expect(run.stdout).not.toContain('listening');
  }, 30_000);
});
