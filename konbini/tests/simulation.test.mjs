// Scripted learner over the fixture course: 60 days, 1-2 turns a day, per-item skill 0.70-0.97.
// Invariants are asserted on every task inside simulate() (tests/helpers/sim.mjs): one correct
// option, no unseen material, capabilities respected, retries never touch cards, JSON round trip
// at every step, double submits ignored, new-per-day cap, clock never goes back.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fixtureContent } from './helpers/fixture.mjs';
import { simulate, itemSkill } from './helpers/sim.mjs';

let report;
test('60 simulated days over the fixture course', async () => {
  const c = await fixtureContent();
  const t0 = Date.now();
  report = simulate(c, { seed: 'sim-60', days: 60 });
  const r = report;
  const st = r.state;
  const items = Object.values(c.items).filter((it) => it.unit);
  // every night finished, every item presented
  assert.deepEqual(Object.keys(r.unitsDoneDay).sort(), c.units.map((u) => u.id));
  assert.ok(items.every((it) => st.seen[it.id]), 'all items learned');
  // due cards get reviewed: nothing stays overdue for long
  assert.ok(r.maxOverdueDays < 3, `max overdue ${r.maxOverdueDays.toFixed(2)} days`);
  assert.ok(r.retriesChecked > 50);
  // stability grows for well-known items
  const strong = items.filter((it) => itemSkill(it.id) >= 0.9).map((it) => st.cards[it.id + '|r'].s).sort((a, b) => a - b);
  const median = strong[Math.floor(strong.length / 2)];
  assert.ok(median > 20, `median stability of well-known items ${median.toFixed(1)} d`);
  // production cards were unlocked and reviewed for most items
  const prod = items.filter((it) => !it.concept && st.cards[it.id + '|p'] && st.cards[it.id + '|p'].reps > 0).length;
  assert.ok(prod / items.length > 0.7, `production reviewed for ${prod}/${items.length}`);
  // the mix: every kind showed up, and three-in-a-row of one kind is rare
  for (const k of ['intro', 'mc-meaning', 'mc-form', 'type-kana', 'listen-pick', 'pairs', 'cloze', 'build', 'conjugate', 'kanji-parts', 'trucha', 'dialogue', 'translate-pick']) {
    assert.ok(r.kinds[k] > 0, `kind ${k} never used`);
  }
  assert.ok(r.triples / r.tasks < 0.01, `triples ${r.triples}`);
  const learnedBy = Math.max(...Object.values(r.unitsDoneDay));
  const kinds = Object.entries(r.kinds).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${(100 * n / r.tasks).toFixed(1)}%`).join(', ');
  console.log([
    `simulation: ${r.turns} turns, ${r.tasks} tasks, ${items.length} items learned (all nights done by day ${learnedBy + 1})`,
    `  mean accuracy ${(100 * r.correct / r.answered).toFixed(1)}% over ${r.answered} answers; median S of well-known items ${median.toFixed(0)} d`,
    `  max overdue ${r.maxOverdueDays.toFixed(1)} d; retries checked ${r.retriesChecked}; JSON round trips ${r.roundTrips}; triples ${r.triples}`,
    `  kinds: ${kinds}`,
    `  events: ${JSON.stringify(r.events)}`,
    `  (${Date.now() - t0} ms)`,
  ].join('\n'));
});

test('same seed, same task sequence; another seed differs', async () => {
  const c = await fixtureContent();
  const a = simulate(c, { seed: 'det', days: 12 });
  const b = simulate(c, { seed: 'det', days: 12 });
  assert.deepEqual(a.sequence, b.sequence);
  assert.deepEqual(a.state, b.state);
  const d = simulate(c, { seed: 'other', days: 12 });
  assert.notDeepEqual(a.sequence, d.sequence);
});

test('a weak learner (55-75 %) is slowed down, never stuck', async () => {
  const c = await fixtureContent();
  const r = simulate(c, { seed: 'weak', days: 60, skill: (id) => itemSkill(id, 0.55, 0.75) });
  assert.ok(r.events['new-paused'] > 0, 'new items paused when accuracy drops');
  assert.ok(Object.keys(r.unitsDoneDay).length >= 2, 'still progresses');
});
