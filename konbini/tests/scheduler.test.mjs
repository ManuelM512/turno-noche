import test from 'node:test';
import assert from 'node:assert/strict';
import { fixtureContent } from './helpers/fixture.mjs';
import { defaultState } from '../js/core/store.js';
import {
  composeTurn, unitStates, dueCards, newAllowance, frontierUnit, arrange, planBatches, packReviews,
  backlogSlots, PILOT_MIN_TASKS, SEEDED_PER_TURN, FRESH_PER_TURN, DUE_SHARE, NEW_PER_TURN_SHARE, PACING,
} from '../js/core/scheduler.js';
import { review, newCard, seedKnown } from '../js/core/srs.js';
import { dayKey } from '../js/core/dates.js';
import { rngFrom } from '../js/core/rng.js';

const DAY = 86400000;
const NOW = new Date(2026, 5, 10, 21, 0).getTime();

/** Make every card mature (s >= 21) so it is reviewed on its own, not on a shared board. */
function mature(s) { for (const id of Object.keys(s.cards)) s.cards[id] = { ...s.cards[id], s: 40 }; return s; }

function withSeen(c, unitIds, now = NOW - 10 * DAY) {
  const s = defaultState(now);
  for (const uid of unitIds) {
    for (const id of c.unitById[uid].order) {
      s.seen[id] = now;
      s.cards[id + '|r'] = review(newCard(), 3, now);
    }
    s.units[uid] = { episodeDone: true, testedOut: false, completedAt: now };
  }
  return s;
}

/** Night 1 finished just now (nothing due): past the pilot night, normal dosing applies. */
function afterPilot(c) { return withSeen(c, ['u01'], NOW - 60000); }

test('first turn: kana in order; intros together, a shared pairs board, then one check per item', async () => {
  const c = await fixtureContent();
  const plan = composeTurn(defaultState(NOW), c, NOW, { seed: 's' });
  // the pilot night: half of night 1 now (12 items -> 6), the rest next turn
  assert.equal(plan.pilot, true);
  assert.equal(plan.newItems.length, Math.ceil(c.unitById.u01.order.length / 2));
  assert.deepEqual(plan.newItems, c.unitById.u01.order.slice(0, plan.newItems.length));
  const seq = plan.slots;
  for (const b of planBatches(plan.newItems, c)) {
    const intros = b.ids.map((id) => seq.findIndex((x) => x.itemId === id && x.phase === 'intro'));
    // the batch's intros are consecutive
    for (let i = 1; i < intros.length; i++) assert.equal(intros[i], intros[i - 1] + 1);
    const board = seq.findIndex((x, i) => i > intros.at(-1) && x.phase === 'batch');
    assert.equal(board, intros.at(-1) + 1, 'shared pairs right after the intros');
    assert.deepEqual(seq[board].items, b.ids);
    for (const id of b.ids) {
      const l = seq.findIndex((x) => x.itemId === id && x.phase === 'learn');
      assert.ok(l > board, `individual check of ${id} after the board`);
    }
  }
  // rechecks only pad a pilot turn to PILOT_MIN_TASKS, after every individual check
  const lastLearn = seq.map((x) => x.phase).lastIndexOf('learn');
  assert.ok(seq.every((x, i) => x.phase !== 'recheck' || i > lastLearn));
  // size counts scored exercises: intros are extra
  assert.equal(seq.filter((x) => x.phase !== 'intro').length, PILOT_MIN_TASKS);
});

test('new items come in mini-batches of 3-4, each with its board and checks', () => {
  const seq = arrange([], ['a', 'b', 'c', 'd', 'e', 'f', 'g']);
  const phases = seq.map((x) => x.phase).join(' ');
  assert.equal(phases, 'intro intro intro intro batch learn learn learn learn intro intro intro batch learn learn learn');
  assert.deepEqual(planBatches(['a', 'b', 'c', 'd', 'e', 'f', 'g']).map((b) => b.cost), [5, 4]);
});

test('daily new cap is respected and resets the next game day', async () => {
  const c = await fixtureContent();
  const s = afterPilot(c);
  assert.equal(s.settings.newPerDay, 12);
  s.meta.newToday = { dayKey: dayKey(NOW), count: 11 };
  assert.equal(newAllowance(s, NOW), 1);
  assert.equal(composeTurn(s, c, NOW).newItems.length, 1);
  s.meta.newToday.count = 12;
  assert.equal(composeTurn(s, c, NOW).newItems.length, 0);
  assert.equal(newAllowance(s, NOW + DAY), 12);
  s.settings.newPerDay = 6;
  s.meta.newToday.count = 0;
  assert.ok(composeTurn(s, c, NOW, { size: 40 }).newItems.length <= 6);
});

test('per-turn cap: with nothing to review, about 36 % of the turn size in new items', async () => {
  const c = await fixtureContent();
  const s = afterPilot(c);
  s.settings.newPerDay = 24;
  const ceil = (size) => Math.min(Math.round(size * NEW_PER_TURN_SHARE), Math.round(size * PACING.maxNewShare));
  assert.equal(composeTurn(s, c, NOW, { size: 14 }).newItems.length, ceil(14));
  assert.equal(ceil(14), 5);
  assert.equal(composeTurn(s, c, NOW, { size: 7 }).newItems.length, 3);
});

test('due cards take at most 50 % when new items exist; most overdue first; no padding', async () => {
  const c = await fixtureContent();
  const s = mature(withSeen(c, ['u01']));
  // all 12 kana due, at different overdue levels
  c.unitById.u01.order.forEach((id, i) => { s.cards[id + '|r'] = { ...s.cards[id + '|r'], due: NOW - i * DAY, last: NOW - (i + 3) * DAY }; });
  const plan = composeTurn(s, c, NOW, { size: 14 });
  const reviews = plan.slots.filter((x) => x.phase === 'review');
  assert.ok(plan.newItems.length > 0);
  const newCost = planBatches(plan.newItems, c).reduce((a, b) => a + b.cost, 0);
  // at least half for reviews; leftover slots go to more due cards only
  assert.ok(reviews.length >= Math.floor(14 * DUE_SHARE) || reviews.length === 12, `reviews ${reviews.length}`);
  assert.ok(reviews.length + newCost <= 14 + plan.pace.flex, 'a turn grows only by its review flex');
  assert.ok(plan.pace.flex <= PACING.flexMax);
  const due = dueCards(s, c, NOW);
  for (let i = 1; i < due.length; i++) assert.ok(due[i - 1].r <= due[i].r);
  assert.equal(due[0].itemId, 'k:し', 'lowest retrievability first');

  // nothing due: never padded with not-yet-due practice while new material exists
  for (const id of Object.keys(s.cards)) s.cards[id].due = NOW + 3 * DAY;
  const p2 = composeTurn(s, c, NOW, { size: 14 });
  assert.ok(p2.newItems.length > 0);
  assert.equal(p2.slots.filter((x) => x.phase === 'review').length, 0);
});

test('big backlog (> 2x turn size, in exercises): no wall, one new item and a few extra reviews', async () => {
  const c = await fixtureContent();
  const s = mature(withSeen(c, ['u01', 'u02']));
  for (const id of Object.keys(s.cards)) s.cards[id].due = NOW - DAY;
  const plan = composeTurn(s, c, NOW, { size: 8 });
  assert.ok(plan.backlog > 16);
  assert.equal(plan.newItems.length, 1, 'the pace floor: something new every turn');
  assert.equal(plan.pace.perTurn, PACING.minNew);
  assert.ok(plan.pace.flex > 0 && plan.pace.flex <= PACING.flexMax);
  const scored = plan.slots.filter((x) => x.phase !== 'intro').length;
  assert.equal(scored, 8 + plan.pace.flex, 'the rest of the turn (plus its flex) goes to reviews');
  // the new item comes early, before the accuracy rule could stop it
  assert.ok(plan.slots.findIndex((x) => x.phase === 'intro') <= 2);
  // young recognition cards share boards: the same backlog costs few exercises
  const young = withSeen(c, ['u01', 'u02']);
  for (const id of Object.keys(young.cards)) young.cards[id].due = NOW - DAY;
  assert.ok(backlogSlots(young, c, dueCards(young, c, NOW)) <= 16);
  assert.ok(composeTurn(young, c, NOW, { size: 8 }).newItems.length > 0);
});

test('one card per item, paused and unknown cards ignored, |p new cards count as due', async () => {
  const c = await fixtureContent();
  const s = withSeen(c, ['u01']);
  for (const id of Object.keys(s.cards)) s.cards[id].due = NOW + DAY;
  s.cards['k:あ|r'].due = NOW - DAY;
  s.cards['k:あ|p'] = newCard();
  s.cards['k:い|r'] = { ...s.cards['k:い|r'], due: NOW - DAY, pausedUntil: NOW + DAY };
  s.cards['v:ghost|r'] = { ...newCard(), state: 'review', due: 0, s: 1, last: 1 };
  s.cards['k:う|p'] = newCard();
  const due = dueCards(s, c, NOW);
  assert.deepEqual(due.map((x) => x.itemId).sort(), ['k:あ', 'k:う']);
  assert.equal(due.find((x) => x.itemId === 'k:あ').cardId, 'k:あ|r', 'the weaker facet');
});

test('confusable kana are scheduled next to each other', async () => {
  const c = await fixtureContent();
  const s = mature(withSeen(c, ['u01']));
  for (const id of Object.keys(s.cards)) s.cards[id].due = NOW + 5 * DAY;
  for (const id of ['k:あ', 'k:か', 'k:う', 'k:お']) s.cards[id + '|r'].due = NOW - DAY;
  s.cards['k:お|r'].last = NOW - 30 * DAY; // most overdue goes first, あ should follow it
  const plan = composeTurn(s, c, NOW, { mode: 'review' });
  const ids = plan.slots.map((x) => x.itemId);
  assert.equal(Math.abs(ids.indexOf('k:あ') - ids.indexOf('k:お')), 1, ids.join(' '));
});

test('review mode never introduces; unit mode stays inside the unit', async () => {
  const c = await fixtureContent();
  const s = withSeen(c, ['u01', 'u02']);
  for (const id of Object.keys(s.cards)) s.cards[id].due = NOW - DAY;
  const r = composeTurn(s, c, NOW, { mode: 'review', size: 8 });
  assert.equal(r.newItems.length, 0);
  assert.ok(r.slots.every((x) => x.phase === 'review' || x.phase === 'review-pairs'));
  const items = (x) => (x.phase === 'review-pairs' ? x.items : [x.itemId]);
  const u = composeTurn(s, c, NOW, { mode: 'unit:u01', size: 8 });
  assert.ok(u.slots.flatMap(items).every((id) => c.items[id].unit === 'u01'));
  const locked = composeTurn(s, c, NOW, { mode: 'unit:u04' });
  assert.equal(locked.mode, 'normal', 'locked unit falls back to a normal turn');
});

test('young due recognition cards share pairs boards (3-5 per board); mature ones do not', async () => {
  const c = await fixtureContent();
  const s = withSeen(c, ['u01', 'u02']);
  for (const id of Object.keys(s.cards)) s.cards[id].due = NOW - DAY;
  const list = dueCards(s, c, NOW);
  const pack = packReviews(s, c, list, 6);
  const boards = pack.units.flat().filter((x) => x.phase === 'review-pairs');
  assert.ok(boards.length >= 2);
  for (const b of boards) {
    assert.ok(b.cards.length >= 3 && b.cards.length <= 5);
    assert.ok(b.cards.every((id) => id.endsWith('|r')));
    const kana = b.items.map((id) => c.items[id].type === 'kana');
    assert.ok(kana.every((k) => k === kana[0]), 'kana and words never share a board');
  }
  assert.ok(pack.units.flat().length <= 6);
  assert.ok(pack.chosen.length > 6, 'more cards reviewed than slots used');
  const m = mature(withSeen(c, ['u01']));
  for (const id of Object.keys(m.cards)) m.cards[id].due = NOW - DAY;
  assert.ok(!packReviews(m, c, dueCards(m, c, NOW), 6).units.flat().some((x) => x.phase === 'review-pairs'));
});

test('placement-seeded and fresh production cards: a few per turn, outside the backlog rule', async () => {
  const c = await fixtureContent();
  const s = mature(withSeen(c, ['u01', 'u02']));
  for (const id of Object.keys(s.cards)) s.cards[id] = { ...s.cards[id], due: NOW - DAY, seeded: true };
  for (const id of c.unitById.u02.order) {
    s.cards[id + '|r'] = { ...s.cards[id + '|r'], due: NOW + DAY, seeded: false }; // one card per item: the fresh |p
    s.cards[id + '|p'] = newCard();
  }
  const plan = composeTurn(s, c, NOW, { size: 14 });
  assert.equal(plan.dueTotal, 0);
  assert.ok(plan.seededDue >= 12 && plan.freshDue > 3, `${plan.seededDue} ${plan.freshDue}`);
  assert.ok(plan.newItems.length > 0, 'seeded / fresh cards never block new items');
  const reviewed = plan.slots.filter((x) => x.phase === 'review');
  assert.ok(reviewed.filter((x) => s.cards[x.cardId].seeded).length <= SEEDED_PER_TURN);
  assert.ok(reviewed.filter((x) => x.cardId.endsWith('|p')).length <= FRESH_PER_TURN);
});

test('fills a short turn with practice of not-due cards', async () => {
  const c = await fixtureContent();
  const s = withSeen(c, ['u01', 'u02', 'u03', 'u04']);
  for (const id of Object.keys(s.cards)) s.cards[id].due = NOW + 3 * DAY;
  const plan = composeTurn(s, c, NOW, { size: 8 });
  assert.equal(plan.slots.length, 8);
  assert.equal(plan.newItems.length, 0);
});

test('deterministic', async () => {
  const c = await fixtureContent();
  const s = withSeen(c, ['u01']);
  const a = composeTurn(s, c, NOW, { seed: 'x' });
  const b = composeTurn(JSON.parse(JSON.stringify(s)), c, NOW, { seed: 'x' });
  assert.deepEqual(a, b);
});

test('unitStates: locked / available / progress / done and the episode', async () => {
  const c = await fixtureContent();
  const s = defaultState(NOW);
  let st = unitStates(s, c);
  assert.deepEqual(st.map((x) => x.status), ['available', 'locked', 'locked', 'locked']);
  for (const id of c.unitById.u01.order) s.seen[id] = NOW;
  st = unitStates(s, c);
  assert.equal(st[0].status, 'done', 'kana night without an episode is done once all presented');
  assert.equal(st[1].status, 'available');
  for (const id of c.unitById.u02.order.slice(0, 3)) s.seen[id] = NOW;
  st = unitStates(s, c);
  assert.equal(st[1].status, 'progress');
  assert.equal(st[1].introduced, 3);
  for (const id of c.unitById.u02.order) s.seen[id] = NOW;
  st = unitStates(s, c);
  assert.equal(st[1].status, 'progress');
  assert.ok(st[1].episodeReady);
  assert.equal(st[2].status, 'locked', 'next night waits for the episode');
  assert.equal(composeTurn(s, c, NOW).episode, 'u02');
  assert.equal(composeTurn(s, c, NOW).newItems.length, 0, 'no new items from a locked night');
  s.units.u02 = { episodeDone: true, completedAt: NOW };
  assert.equal(unitStates(s, c)[2].status, 'available');
  s.units.u03 = { testedOut: true };
  assert.equal(unitStates(s, c)[2].status, 'done');
  assert.equal(frontierUnit(s, c).id, 'u04');
});

test('episode is planned in the turn that presents the last items of a night', async () => {
  const c = await fixtureContent();
  const s = withSeen(c, ['u01', 'u02']);
  for (const id of Object.keys(s.cards)) s.cards[id].due = NOW + 3 * DAY;
  const plan = composeTurn(s, c, NOW, { size: 20 });
  assert.equal(plan.newItems.length, 6);
  assert.equal(plan.episode, 'u03');
  const part = composeTurn(s, c, NOW, { size: 8 });
  assert.equal(part.episode, null);
});

test('placement-seeded cards are due within two weeks', () => {
  const rng = rngFrom('p');
  const k = seedKnown(NOW, rng);
  assert.ok(k.due > NOW && k.due <= NOW + 14 * DAY);
});
