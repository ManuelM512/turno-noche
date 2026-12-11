// Pacing without a wall on the real course, two turns a day (see pacing.test.mjs and
// tests/helpers/pacing.mjs). Kept in its own file so node --test runs it in parallel.
import test from 'node:test';
import assert from 'node:assert/strict';
import { run, pacingTest } from './helpers/pacing.mjs';

pacingTest('good', 2);
pacingTest('mixed', 2);

test('two turns a day move about twice as fast as one', async () => {
  for (const name of ['good', 'mixed']) {
    const one = (await run(name, 1, 60)).snapshots[60].seen;
    const two = (await run(name, 2)).snapshots[60].seen;
    assert.ok(two >= 1.8 * one, `${name}: ${one} items at 1/day, ${two} at 2/day after 60 days`);
  }
});
