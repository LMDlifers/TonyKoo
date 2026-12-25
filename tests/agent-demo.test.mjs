import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { demo } from '../data/agent-demo.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));

test('demo numbers are the ones on the page', () => {
  assert.equal(demo.total, 412);
  assert.equal(demo.today, 335);
  assert.deepEqual(demo.open, { total: 57, South: 37 });
  assert.deepEqual(demo.first.days, { North: 35, East: 43, South: 30, West: 37 });
  assert.deepEqual(demo.rerun.days, { North: 36, East: 49, South: 54, West: 41 });
  for (const run of [demo.first, demo.rerun]) assert.ok(run.sql.includes(run.mark));
});

test('the committed file matches a fresh run', () => {
  execFileSync('python3', ['scripts/build-demo-data.py', '--check'], { cwd: root });
});
