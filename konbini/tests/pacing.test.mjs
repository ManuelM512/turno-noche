// Pacing without a wall ("dosificación sin pared", docs/API.md) on the REAL course (data/units),
// one turn a day. Learners: tests/helpers/sim.mjs with the hidden-memory model (opts.memory), so
// recall depends on how late each review comes. Criteria and baseline: tests/helpers/pacing.mjs.
// Before this change (binary gate "backlog > 2x size => nothing new") the same learners met walls of
// 17-29 turns without anything new; the 2-turns-a-day runs are in pacing-2.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { simulate } from './helpers/sim.mjs';
import { course, LEARNERS, pacingTest } from './helpers/pacing.mjs';
import { fixtureContent } from './helpers/fixture.mjs';
import { migrate, defaultState } from '../js/core/store.js';
import { composeTurn, postponeOverflow, PACING, POSTPONE_MAX_DAYS } from '../js/core/scheduler.js';
import { balanceRange, retentionFor, MATURE_RETENTION } from '../js/core/srs.js';
import * as E from '../js/core/engine.js';

pacingTest('good', 1);
pacingTest('mixed', 1);

test('coming back after 8 days away: a normal-sized turn with something new, no wall', async () => {
  const content = await course();
  for (const [name, skill] of Object.entries(LEARNERS)) {
    const rep = simulate(content, {
      seed: `back-${name}`, days: 39, skill, memory: true, check: false,
      turnsPerDay: (d) => (d >= 21 && d < 29 ? 0 : 1), // 21 days of play, 8 away, 10 back
    });
    const back = rep.perTurn.filter((t) => t.day >= 29);
    assert.equal(back.length, 10);
    assert.ok(back[0].scored <= 22, `${name}: comeback turn has ${back[0].scored} tasks`);
    assert.ok(back.slice(0, 2).some((t) => t.newItems > 0 || t.episode), `${name}: nothing new in the first two turns back`);
    for (const t of back) assert.ok(t.scored <= 26, `${name}: ${t.scored} tasks on day ${t.day}`);
  }
});

test('pacing keeps every simulation invariant on the real course; state and saves round-trip', async () => {
  const content = await course();
  // full checks on every task (one correct option, no unseen material, retries never touch cards,
  // double submits ignored, JSON round trip at each step, clock never goes back)
  const opts = { seed: 'pace-check', days: 30, skill: LEARNERS.mixed, turnsPerDay: (d) => 1 + (d % 3 === 0), memory: true };
  const rep = simulate(content, opts);
  assert.ok(rep.roundTrips > 500);
  // deterministic
  const again = simulate(content, { ...opts, check: false });
  assert.deepEqual(again.state, rep.state);
  assert.deepEqual(again.perTurn, rep.perTurn);
  // the save shape did not change: a save loads back identical and composes the same turn
  const now = new Date(2026, 5, 1, 21, 0).getTime() + 30 * 86400000;
  const loaded = migrate(JSON.parse(JSON.stringify(rep.state)), now);
  assert.deepEqual(loaded.cards, rep.state.cards);
  assert.deepEqual(composeTurn(loaded, content, now, { seed: 'x' }), composeTurn(rep.state, content, now, { seed: 'x' }));
  // an older save without play history paces as one turn a day
  const bare = migrate({ ...JSON.parse(JSON.stringify(rep.state)), meta: undefined }, now);
  const plan = composeTurn(bare, content, now, { seed: 'x' });
  assert.equal(plan.pace.turnsPerDay, 1);
  assert.ok(plan.newItems.length >= PACING.minNew);
});

// ---------------------------------------------------------------- the pieces, one by one
const DAY = 86400000;
const NOW = new Date(2026, 5, 10, 21, 0).getTime();

test('load balancing range and mature retention', () => {
  assert.equal(balanceRange(2.5), null);
  assert.deepEqual(balanceRange(5), [4, 6]);
  assert.deepEqual(balanceRange(10), [9, 11]);
  const [lo, hi] = balanceRange(60);
  assert.ok(lo >= 55 && lo < 60 && hi > 60 && hi <= 63);
  assert.equal(retentionFor({ state: 'review', s: 30 }), MATURE_RETENTION);
  assert.equal(retentionFor({ state: 'review', s: 10 }), 0.9);
  assert.equal(retentionFor({ state: 'learning', s: 30 }), 0.9);
});

test('a production success also refreshes recognition; successes land on day starts', async () => {
  const c = await fixtureContent();
  const st = defaultState(NOW - 20 * DAY);
  for (const id of c.unitById.u01.order) {
    st.seen[id] = NOW - 20 * DAY;
    st.cards[id + '|r'] = { s: 12, d: 5, last: NOW - 5 * DAY, due: NOW + 6 * DAY, reps: 3, lapses: 0, state: 'review' };
  }
  st.units.u01 = { episodeDone: true, testedOut: false, completedAt: NOW - 20 * DAY };
  st.cards['k:あ|p'] = { s: 4, d: 5, last: NOW - 5 * DAY, due: NOW - DAY, reps: 2, lapses: 0, state: 'review' };
  let s = E.startTurn(st, c, NOW, { seed: 'couple', mode: 'review' }).state;
  let t;
  while ((t = E.currentTask(s))) s = E.submit(s, c, { correct: true, ms: 3000, n: t.n }, NOW + 1000).state;
  const r = s.cards['k:あ|r'];
  assert.equal(r.last, NOW + 1000, 'recognition credited by the production success');
  assert.ok(r.s > 12 && r.due >= st.cards['k:あ|r'].due);
  assert.ok(!('k:あ|r' in s.turn.scored), 'the recognition card itself was not reviewed');
  const p = s.cards['k:あ|p'];
  assert.equal(p.last, NOW + 1000);
  assert.equal(new Date(p.due).getHours(), 4, 'balanced due starts at the game day');
});

test('graceful overflow postpones only mature cards that can wait', async () => {
  const c = await fixtureContent();
  const st = defaultState(NOW - 90 * DAY);
  const [a, b, d] = c.unitById.u01.order;
  for (const id of [a, b, d]) st.seen[id] = NOW - 90 * DAY;
  st.cards[a + '|r'] = { s: 60, d: 5, last: NOW - 62 * DAY, due: NOW - DAY, reps: 5, lapses: 0, state: 'review' }; // R ~ 0.89
  st.cards[b + '|r'] = { s: 25, d: 5, last: NOW - 150 * DAY, due: NOW - 120 * DAY, reps: 4, lapses: 0, state: 'review' }; // R ~ 0.74
  st.cards[d + '|r'] = { s: 6, d: 5, last: NOW - 7 * DAY, due: NOW - DAY, reps: 2, lapses: 0, state: 'review' }; // young
  const out = postponeOverflow(st, c, NOW, [a, b, d]);
  assert.deepEqual(out.map((x) => x.cardId), [a + '|r']);
  const days = (out[0].due - NOW) / DAY;
  assert.ok(days > 0 && days <= POSTPONE_MAX_DAYS);
});

test('previewTomorrow tells what one turn will bring at the current pace', async () => {
  const content = await course();
  const st = defaultState(NOW);
  const pv = E.previewTomorrow(st, content, NOW);
  assert.ok(pv.newPerTurn >= 1 && pv.newPerTurn <= pv.newItems);
});
