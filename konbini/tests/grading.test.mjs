import test from 'node:test';
import assert from 'node:assert/strict';
import { gradeOutcome, updateMedian } from '../js/core/grading.js';
import { rngFrom } from '../js/core/rng.js';

const o = (extra) => ({ correct: true, ms: 3000, hintUsed: false, firstTry: true, production: false, ...extra });
const card = (reps) => ({ s: 5, d: 5, last: 0, due: 0, reps, lapses: 0, state: 'review' });

test('wrong or timed-out answers grade 1, whatever else', () => {
  assert.equal(gradeOutcome(o({ correct: false }), card(5), 4000), 1);
  assert.equal(gradeOutcome(o({ correct: false, ms: 1, production: true, firstTry: true }), card(5), 4000), 1);
  assert.equal(gradeOutcome(o({ correct: false, hintUsed: true }), card(0), 0), 1);
});

test('hint or a prior error caps at 2', () => {
  assert.equal(gradeOutcome(o({ hintUsed: true }), card(5), 4000), 2);
  assert.equal(gradeOutcome(o({ firstTry: false }), card(5), 4000), 2);
  assert.equal(gradeOutcome(o({ hintUsed: true, production: true, ms: 10 }), card(5), 4000), 2);
});

test('plain correct = 3', () => {
  assert.equal(gradeOutcome(o(), card(0), 0), 3);
  assert.equal(gradeOutcome(o({ ms: 20000 }), card(5), 4000), 3);
  assert.equal(gradeOutcome(o(), undefined, 4000), 3);
});

test('4 needs written production, fast (< 0.6x median) and >= 2 prior successes', () => {
  const fast = o({ production: true, ms: 2000 });
  assert.equal(gradeOutcome(fast, card(2), 4000), 4);
  assert.equal(gradeOutcome(fast, card(10), 4000), 4);
  assert.equal(gradeOutcome(fast, card(1), 4000), 3, 'not enough reps');
  assert.equal(gradeOutcome(fast, card(0), 4000), 3);
  assert.equal(gradeOutcome(fast, undefined, 4000), 3);
  assert.equal(gradeOutcome(o({ production: true, ms: 2400 }), card(5), 4000), 3, 'exactly 0.6x is not faster');
  assert.equal(gradeOutcome(o({ production: true, ms: 2399 }), card(5), 4000), 4);
  assert.equal(gradeOutcome(o({ production: true, ms: 3000 }), card(5), 4000), 3);
  assert.equal(gradeOutcome(o({ production: false, ms: 200 }), card(9), 4000), 3, 'multiple choice never 4');
  assert.equal(gradeOutcome(fast, card(5), 0), 3, 'no median yet');
  assert.equal(gradeOutcome(fast, card(5), undefined), 3);
});

test('updateMedian: bootstrap, bounded state, ignores junk', () => {
  assert.deepEqual(updateMedian(undefined, 3000), { n: 1, median: 3000 });
  assert.deepEqual(updateMedian({ n: 0, median: 0 }, 2500), { n: 1, median: 2500 });
  const p = { n: 10, median: 3000 };
  assert.deepEqual(updateMedian(p, NaN), p);
  assert.deepEqual(updateMedian(p, -5), p);
  assert.deepEqual(p, { n: 10, median: 3000 }, 'input not mutated');
  assert.deepEqual(Object.keys(updateMedian(p, 3500)).sort(), ['median', 'n']);
  let m;
  for (let i = 0; i < 5000; i++) m = updateMedian(m, 3000 + (i % 7));
  assert.ok(m.n <= 1000, 'n bounded');
});

test('updateMedian converges to the median and shrugs off outliers', () => {
  const rng = rngFrom('median');
  let m;
  const sample = () => {
    const base = 4000 * Math.exp((rng.next() - 0.5) * 0.6); // ~ 3000..5400
    return rng.next() < 0.08 ? 120000 : base; // 8 % huge outliers
  };
  for (let i = 0; i < 300; i++) m = updateMedian(m, sample());
  assert.ok(m.median > 3300 && m.median < 5200, `median ${m.median}`);
  const before = m.median;
  const after = updateMedian(m, 10 ** 7).median;
  assert.ok(after / before < 1.06, 'single outlier moves < 6 %');
  // adapts when the learner gets faster
  for (let i = 0; i < 200; i++) m = updateMedian(m, 1500);
  assert.ok(m.median < 2200, `adapts ${m.median}`);
});
