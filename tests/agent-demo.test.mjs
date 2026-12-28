import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { demo } from '../data/agent-demo.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));

test('demo numbers are the ones on the page', () => {
  assert.deepEqual(demo, {
    small: { tasks: 20, old: 14, new: 17, oldPct: 70, newPct: 85, diff: 15, low: -6, high: 36 },
    full: { tasks: 200, old: 158, new: 142, oldPct: 79, newPct: 71, diff: -8, low: -14, high: -2 },
  });
});

test('the committed file matches a fresh run', () => {
  execFileSync('python3', ['scripts/build-demo-data.py', '--check'], { cwd: root });
});
