import test from 'node:test';
import assert from 'node:assert/strict';
import { W, DESIRED_RETENTION, newCard, retrievability, intervalDays, review, isDue, seedKnown } from '../js/core/srs.js';
import { DAY_MS } from '../js/core/dates.js';
import { rngFrom } from '../js/core/rng.js';

const NOW = new Date(2026, 5, 10, 12, 0).getTime();
const approx = (a, b, eps = 1e-9, msg) => assert.ok(Math.abs(a - b) < eps, `${msg ?? ''} ${a} vs ${b}`);
const plain = (c) => JSON.parse(JSON.stringify(c));

test('weights and constants match SPEC', () => {
  assert.equal(W.length, 21);
  assert.equal(W[0], 0.212);
  assert.equal(W[20], 0.1542);
  assert.equal(DESIRED_RETENTION, 0.9);
});

test('newCard shape', () => {
  assert.deepEqual(newCard(), { s: 0, d: 0, last: 0, due: 0, reps: 0, lapses: 0, state: 'new' });
  assert.equal(retrievability(newCard(), NOW), 1);
  assert.ok(isDue(newCard(), NOW));
});

test('first review: S0 = W[g-1], D0 formula', () => {
  for (let g = 1; g <= 4; g++) {
    const c = review(newCard(), g, NOW);
    assert.equal(c.s, W[g - 1], `S0 grade ${g}`);
    const d0 = Math.min(10, Math.max(1, W[4] - Math.exp(W[5] * (g - 1)) + 1));
    approx(c.d, d0, 1e-12, `D0 grade ${g}`);
    assert.equal(c.last, NOW);
  }
  approx(review(newCard(), 1, NOW).d, 6.4133, 1e-12); // W4 - e^0 + 1
  assert.equal(review(newCard(), 4, NOW).d, 1); // clamped
  assert.ok(review(newCard(), 2, NOW).d < review(newCard(), 1, NOW).d);
});

test('retrievability is 0.9 at t = S, decreasing and bounded', () => {
  for (const s of [0.5, 1, 2.3, 10, 100, 1000]) {
    const card = { ...newCard(), state: 'review', s, d: 5, last: NOW };
    approx(retrievability(card, NOW + s * DAY_MS), 0.9, 1e-9, `S=${s}`);
    approx(retrievability(card, NOW), 1, 1e-12);
  }
  const card = { ...newCard(), state: 'review', s: 5, d: 5, last: NOW };
  let prev = 1;
  for (let t = 1; t < 400; t += 7) {
    const r = retrievability(card, NOW + t * DAY_MS);
    assert.ok(r < prev && r > 0);
    prev = r;
  }
  assert.equal(retrievability(card, NOW - DAY_MS), 1); // clock going backwards is clamped
});

test('intervalDays: equals S at retention 0.9, inverse of retrievability', () => {
  for (const s of [0.3, 1, 7.5, 60, 900]) {
    approx(intervalDays(s), s, 1e-9);
    approx(intervalDays(s, 0.9), s, 1e-9);
    for (const r of [0.7, 0.8, 0.95]) {
      const t = intervalDays(s, r);
      const card = { ...newCard(), state: 'review', s, d: 5, last: 0 };
      approx(retrievability(card, t * DAY_MS), r, 1e-9, `S=${s} r=${r}`);
    }
  }
  assert.ok(intervalDays(10, 0.8) > intervalDays(10, 0.9));
  assert.ok(intervalDays(10, 0.95) < intervalDays(10, 0.9));
});

test('scheduling after first review', () => {
  const again = review(newCard(), 1, NOW);
  assert.equal(again.due - NOW, 10 * 60 * 1000);
  assert.equal(again.state, 'learning');
  assert.equal(again.reps, 0);
  assert.equal(again.lapses, 0); // first review of a new card is not a lapse
  const good = review(newCard(), 3, NOW);
  assert.ok(good.due - NOW >= DAY_MS);
  approx((good.due - NOW) / DAY_MS, W[2], 1e-9); // 2.3065 days at R=0.9
  assert.equal(good.state, 'review');
  assert.equal(good.reps, 1);
  const hard = review(newCard(), 2, NOW);
  assert.ok(hard.due - NOW >= DAY_MS);
  assert.equal(hard.reps, 1);
});

const mature = () => ({ s: 20, d: 5, last: NOW, due: NOW + 20 * DAY_MS, reps: 5, lapses: 0, state: 'review' });

test('stability grows after Good and shrinks after Again (and ordering Easy > Good > Hard)', () => {
  for (const [s, d, days] of [[5, 5, 5], [20, 5, 25], [20, 8, 20], [100, 3, 150], [2, 7, 2], [1, 5, 1.5]]) {
    const c = { s, d, last: NOW, due: NOW + days * DAY_MS, reps: 4, lapses: 0, state: 'review' };
    const at = NOW + days * DAY_MS;
    const [a, h, g, e] = [1, 2, 3, 4].map((x) => review(c, x, at));
    assert.ok(g.s > s, `Good grows (S=${s} D=${d})`);
    assert.ok(a.s < s, `Again shrinks (S=${s} D=${d})`);
    assert.ok(e.s > g.s && g.s > h.s && h.s > a.s, `ordering S=${s} D=${d}: ${[a.s, h.s, g.s, e.s]}`);
    assert.ok(h.s >= s * 0.999, 'Hard does not shrink'); // hard penalty only damps growth
  }
});

test('lapses and reps counting, states', () => {
  let c = review(newCard(), 3, NOW);
  assert.deepEqual([c.reps, c.lapses, c.state], [1, 0, 'review']);
  c = review(c, 1, c.due);
  assert.deepEqual([c.reps, c.lapses, c.state], [1, 1, 'learning']);
  assert.equal(c.due - c.last, 10 * 60 * 1000);
  c = review(c, 3, c.due); // 10 minutes later: same-day path
  assert.deepEqual([c.reps, c.lapses, c.state], [2, 1, 'review']);
  assert.ok(c.due - c.last >= DAY_MS);
  c = review(c, 2, c.due);
  assert.equal(c.reps, 3);
  assert.equal(c.lapses, 1);
});

test('same-day review (< 1 day since last) uses the same-day formula', () => {
  const c = { s: 4, d: 5, last: NOW, due: NOW + 4 * DAY_MS, reps: 2, lapses: 0, state: 'review' };
  const t = NOW + 3 * 3600 * 1000;
  for (const g of [1, 2, 3, 4]) {
    let exp = 4 * Math.exp(W[17] * (g - 3 + W[18])) * Math.pow(4, -W[19]);
    if (g >= 3) exp = Math.max(exp, 4);
    approx(review(c, g, t).s, exp, 1e-12, `grade ${g}`);
  }
  assert.ok(review(c, 3, t).s >= 4);
  assert.ok(review(c, 4, t).s >= review(c, 3, t).s);
  // due: next game day or interval, whichever is later
  const g3 = review(c, 3, t);
  assert.ok(g3.due - t >= 0.5 * DAY_MS);
  assert.ok(g3.due >= t + intervalDays(g3.s) * DAY_MS - 1e-6);
  assert.equal(review(c, 1, t).due - t, 10 * 60 * 1000);
  // a success at 03:00 game-clock... due at least the next 04:00
  const late = new Date(2026, 5, 10, 23, 50).getTime();
  const c2 = { ...c, last: late - 60000 };
  const r2 = review(c2, 3, late);
  assert.ok(r2.due >= new Date(2026, 5, 11, 4, 0).getTime());
});

test('long-interval review matches the SPEC success formula', () => {
  const c = { s: 10, d: 6, last: NOW, due: NOW + 10 * DAY_MS, reps: 3, lapses: 0, state: 'review' };
  const t = NOW + 15 * DAY_MS;
  const r = retrievability(c, t);
  for (const g of [2, 3, 4]) {
    const h = g === 2 ? W[15] : 1, e = g === 4 ? W[16] : 1;
    const exp = 10 * (1 + Math.exp(W[8]) * (11 - 6) * Math.pow(10, -W[9]) * (Math.exp(W[10] * (1 - r)) - 1) * h * e);
    approx(review(c, g, t).s, exp, 1e-9, `grade ${g}`);
  }
  const sf = Math.min(10 / Math.exp(W[17] * W[18]), W[11] * Math.pow(6, -W[12]) * (Math.pow(11, W[13]) - 1) * Math.exp(W[14] * (1 - r)));
  approx(review(c, 1, t).s, sf, 1e-9);
  // difficulty: delta, damping, mean reversion toward D0(4)=1
  const dPrime = 6 + (-W[6] * (3 - 3) * (10 - 6)) / 9;
  approx(review(c, 3, t).d, W[7] * 1 + (1 - W[7]) * dPrime, 1e-12);
  const dAgain = 6 + (-W[6] * (1 - 3) * (10 - 6)) / 9;
  approx(review(c, 1, t).d, W[7] * 1 + (1 - W[7]) * dAgain, 1e-12);
  assert.ok(review(c, 1, t).d > 6 && review(c, 4, t).d < 6);
});

test('difficulty stays in [1,10] and S in bounds under 200 random reviews', () => {
  for (const seed of ['a', 'b', 'c', 'd']) {
    const rng = rngFrom('srs-random', seed);
    let c = newCard();
    let now = NOW;
    for (let i = 0; i < 200; i++) {
      const g = 1 + rng.int(4);
      const gap = rng.pick([0.01, 0.2, 1, 3, 10, 40, 400]) * DAY_MS;
      now += gap;
      c = review(c, g, now);
      assert.ok(c.d >= 1 && c.d <= 10, `d=${c.d}`);
      assert.ok(c.s >= 0.001 && c.s <= 36500, `s=${c.s}`);
      assert.ok(Number.isFinite(c.due) && c.due > now);
    }
  }
  // extreme: always Again, always Easy
  let c = newCard(), now = NOW;
  for (let i = 0; i < 200; i++) { now += DAY_MS; c = review(c, 1, now); assert.ok(c.d >= 1 && c.d <= 10); assert.ok(c.s >= 0.001); }
  c = newCard();
  for (let i = 0; i < 60; i++) { now = c.due || now; c = review(c, 4, now); assert.ok(c.s <= 36500); }
  assert.equal(c.s, 36500);
});

test('determinism and purity', () => {
  const c = Object.freeze({ s: 12, d: 4.5, last: NOW, due: NOW + 12 * DAY_MS, reps: 3, lapses: 1, state: 'review' });
  const before = plain(c);
  const t = NOW + 13 * DAY_MS;
  const a = review(c, 3, t), b = review(c, 3, t);
  assert.deepEqual(a, b);
  assert.deepEqual(plain(c), before);
  assert.notEqual(a, c);
  const n = Object.freeze(newCard());
  review(n, 2, NOW);
  assert.deepEqual(plain(n), newCard());
  const rng = rngFrom('seed');
  assert.deepEqual(seedKnown(NOW, rngFrom('seed')), seedKnown(NOW, rngFrom('seed')));
  void rng;
});

test('retention parameter changes the interval', () => {
  const lo = review(newCard(), 3, NOW, { retention: 0.8 });
  const hi = review(newCard(), 3, NOW, { retention: 0.95 });
  assert.ok(lo.due > hi.due);
  approx((hi.due - NOW) / DAY_MS, Math.max(1, intervalDays(W[2], 0.95)), 1e-9);
});

test('seedKnown: S ~10, D 5, review, due spread over 1-14 days', () => {
  const rng = rngFrom('seed-known');
  const dues = [];
  for (let i = 0; i < 400; i++) {
    const c = seedKnown(NOW, rng);
    assert.equal(c.s, 10);
    assert.equal(c.d, 5);
    assert.equal(c.state, 'review');
    assert.equal(c.lapses, 0);
    const days = (c.due - NOW) / DAY_MS;
    assert.ok(days >= 1 && days <= 14, `days=${days}`);
    assert.ok(!isDue(c, NOW));
    assert.ok(isDue(c, NOW + 14 * DAY_MS));
    dues.push(days);
  }
  const mean = dues.reduce((a, b) => a + b) / dues.length;
  assert.ok(Math.abs(mean - 7.5) < 0.8, `mean ${mean}`);
  assert.ok(Math.min(...dues) < 2.5 && Math.max(...dues) > 12.5);
  // it is reviewable like any card
  const c = seedKnown(NOW, rng);
  const r = review(c, 3, c.due);
  assert.ok(r.s > 10);
});

test('simulated learner answering Good at every due date: monotonic growth, >100 days within 12 reviews', () => {
  // Printed sequence of scheduled intervals in days (checked by running this test):
  //   2.3 11.9 49.6 173.6 525.5 1411.6 3430.7 7663.3 15934.4 31159.6 36500 36500
  // (a perfect-recall learner crosses 100 days at review 4)
  let c = newCard();
  let now = NOW;
  const seq = [];
  for (let i = 0; i < 12; i++) {
    c = review(c, 3, now);
    seq.push((c.due - now) / DAY_MS);
    now = c.due;
  }
  console.log('Good-every-time intervals (days):', seq.map((x) => x.toFixed(1)).join(' '));
  for (let i = 1; i < seq.length; i++) assert.ok(seq[i] >= seq[i - 1], `interval ${i} not monotonic: ${seq}`);
  assert.ok(seq.slice(0, 5).every((x, i, a) => i === 0 || x > a[i - 1]), 'strictly growing before the cap');
  assert.ok(seq.some((x) => x > 100), 'passes 100 days');
  assert.ok(seq.findIndex((x) => x > 100) < 12);
  assert.ok(seq[0] >= 1);
  assert.ok(c.reps === 12 && c.lapses === 0);
});
