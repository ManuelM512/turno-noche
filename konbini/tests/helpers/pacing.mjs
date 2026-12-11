// Shared setup for the pacing tests (tests/pacing*.test.mjs): the real course, the helper learners
// with the hidden-memory model, the recorded baseline and the per-run statistics.
import test from 'node:test';
import assert from 'node:assert/strict';
import { realContent } from './realdata.mjs';
import { simulate, itemSkill } from './sim.mjs';

export const DAYS = 120;
export const SIZE = 14;
export const LEARNERS = { mixed: (id) => itemSkill(id, 0.7, 0.97), good: (id) => itemSkill(id, 0.85, 0.97) };

// Recall on real reviews (due cards of items first met > 7 days earlier, first attempt of the turn),
// measured with the engine BEFORE "dosificación sin pared" (binary gate "backlog > 2x size =>
// nothing new") on the same seeds and learners over 120 days. Criterion: stay within 3 points.
export const BASELINE_RECALL = { 'good-1': 0.940, 'mixed-1': 0.816, 'good-2': 0.957, 'mixed-2': 0.818 };
// Nights finished (episode read) after 60 days. Old engine on the same runs: 7 / 6 / 12 / 9.
export const NIGHTS_AT_60 = { 'good-1': 8, 'mixed-1': 6, 'good-2': 13, 'mixed-2': 10 };

let content;
export async function course() { return (content ||= await realContent()); }

const cache = new Map();
export async function run(name, tpd, days = DAYS) {
  const key = `${name}-${tpd}-${days}`;
  if (!cache.has(key)) {
    cache.set(key, simulate(await course(), {
      seed: `pace-${name}-${tpd}`, days, skill: LEARNERS[name], turnsPerDay: () => tpd,
      memory: true, check: false, dayEnd: true, snapshots: [60, days],
    }));
  }
  return cache.get(key);
}

export function stats(rep) {
  const after = rep.perTurn.filter((t) => t.day >= 7);
  let gap = 0;
  let longest = 0;
  let longestRelief = 0;
  for (const t of after) {
    gap = t.newItems > 0 ? 0 : gap + 1;
    longest = Math.max(longest, gap);
    if (t.relief) longestRelief = Math.max(longestRelief, gap);
  }
  const scored = rep.perTurn.map((t) => t.scored);
  return {
    longest,
    longestRelief,
    reliefTurns: after.filter((t) => t.relief).length,
    newShare: after.filter((t) => t.newItems > 0).length / after.length,
    maxTasks: Math.max(...scored),
    avgTasks: scored.reduce((a, b) => a + b, 0) / scored.length,
    maxBacklog: Math.max(...rep.dayEnd.map((d) => d.slots)),
    recall: rep.matureReviews.ok / rep.matureReviews.n,
    nights60: rep.snapshots[60].nights,
    items60: rep.snapshots[60].seen,
    items: Object.keys(rep.state.seen).length,
  };
}

/** The acceptance criteria of one learner over DAYS days at `tpd` turns a day. */
export function pacingTest(name, tpd) {
  const key = `${name}-${tpd}`;
  test(`pacing, ${name} learner, ${tpd} turn(s) a day, ${DAYS} days: no wall, short turns, retention kept`, async () => {
    const c = await course();
    const s = stats(await run(name, tpd));
    console.log(`  ${key}: ${s.items60} items / ${s.nights60} nights at day 60, ${s.items} items at day ${DAYS}; ` +
      `new in ${(100 * s.newShare).toFixed(0)} % of turns (longest gap ${s.longest}, ${s.reliefTurns} relief turns); tasks avg ${s.avgTasks.toFixed(1)} max ${s.maxTasks}; ` +
      `backlog max ${s.maxBacklog} slots; recall ${(100 * s.recall).toFixed(1)} % (before ${(100 * BASELINE_RECALL[key]).toFixed(1)} %)`);
    // 1. something new nearly every turn (the course has material left all along); under floor
    // relief (pile > PACING.reliefOn days) one new item every other turn: gap <= 1 there
    assert.ok(s.items < Object.keys(c.items).length);
    assert.ok(s.longest <= 2, `longest run without anything new: ${s.longest}`);
    assert.ok(s.longestRelief <= 1, `longest run without anything new under relief: ${s.longestRelief}`);
    const minShare = name === 'good' || !s.reliefTurns ? 0.8 : 0.6;
    assert.ok(s.newShare >= minShare, `turns with something new: ${(100 * s.newShare).toFixed(0)} %`);
    // 2. a turn stays ~5 minutes
    assert.ok(s.maxTasks <= 26, `max tasks ${s.maxTasks}`);
    assert.ok(s.avgTasks >= 14 && s.avgTasks <= 22, `avg tasks ${s.avgTasks.toFixed(1)}`);
    // 3. the story moves
    assert.ok(s.nights60 >= NIGHTS_AT_60[key], `nights at day 60: ${s.nights60}`);
    // 4. the due pile stays bounded: 3 turns' worth for one turn a day (3 days of play otherwise)
    assert.ok(s.maxBacklog <= 3 * tpd * SIZE, `backlog ${s.maxBacklog} slots`);
    // 5. long-term retention is not traded for speed
    assert.ok(s.recall >= BASELINE_RECALL[key] - 0.03, `recall ${(100 * s.recall).toFixed(1)} %`);
  });
}
