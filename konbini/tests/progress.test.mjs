import test from 'node:test';
import assert from 'node:assert/strict';
import { applyDayStart, recordTurn, repairStreak, rankFor, weekStats, streakView, calendar, isMilestone } from '../js/core/progress.js';
import { repairCost } from '../js/core/economy.js';
import { gameDay } from '../js/core/dates.js';
import { at, HOUR, freshState, makeContent, summary, deepFreeze } from './_fixtures.mjs';

const D = (d, h = 12, mi = 0) => at(2026, 3, d, h, mi);
function play(state, now, over) { const r = recordTurn(state, summary(over), now); return r; }

test('first turn starts the streak at 1', () => {
  const r = play(freshState(), D(1));
  assert.equal(r.state.meta.streak.count, 1);
  assert.equal(r.state.meta.streak.best, 1);
  assert.deepEqual(r.events.map((e) => e.type), ['streak-kept', 'goal-met']);
  assert.equal(r.events[0].milestone, false);
});

test('two turns the same day count once', () => {
  let r = play(freshState(), D(1, 20));
  r = play(r.state, D(1, 22));
  assert.equal(r.state.meta.streak.count, 1);
  assert.equal(r.state.meta.days['2026-03-01'].turns, 2);
  assert.equal(r.events.filter((e) => e.type === 'streak-kept').length, 0);
  assert.equal(r.events.filter((e) => e.type === 'goal-met').length, 0, 'goal-met only once');
});

test('goal-met fires when the configured goal is reached (2 turns)', () => {
  const st = freshState(); st.settings.dailyGoal = 2;
  let r = play(st, D(1, 10));
  assert.equal(r.events.some((e) => e.type === 'goal-met'), false);
  r = play(r.state, D(1, 11));
  assert.equal(r.events.filter((e) => e.type === 'goal-met').length, 1);
  r = play(r.state, D(1, 12));
  assert.equal(r.events.some((e) => e.type === 'goal-met'), false);
});

test('next day increments; no events from applyDayStart', () => {
  let r = play(freshState(), D(1));
  const ds = applyDayStart(r.state, D(2));
  assert.deepEqual(ds.events, []);
  r = play(ds.state, D(2));
  assert.equal(r.state.meta.streak.count, 2);
});

test('applyDayStart is idempotent within a game day', () => {
  const s0 = play(freshState(), D(1)).state;
  const a = applyDayStart(s0, D(3, 10)); // missed day 2 -> franco
  assert.equal(a.events.length, 1);
  const b = applyDayStart(a.state, D(3, 18));
  assert.deepEqual(b.events, []);
  assert.deepEqual(b.state.meta, a.state.meta);
});

test('one missed day with a franco: consumed, streak survives', () => {
  const s0 = play(freshState(), D(1)).state;
  const a = applyDayStart(s0, D(3));
  assert.equal(a.events[0].type, 'streak-franco');
  assert.equal(a.events[0].used, 1);
  assert.equal(a.state.meta.streak.francos, 0);
  assert.equal(a.state.meta.streak.count, 1);
  assert.equal(a.state.meta.days['2026-03-02'].franco, true);
  const r = play(a.state, D(3));
  assert.equal(r.state.meta.streak.count, 2);
});

test('one missed day without francos: streak breaks, best kept, text is warm', () => {
  const s = freshState(); s.meta.streak.francos = 0;
  let st = play(s, D(1)).state;
  st = play(st, D(2)).state;
  st = play(st, D(3)).state;
  const a = applyDayStart(st, D(5));
  const ev = a.events[0];
  assert.equal(ev.type, 'streak-broken');
  assert.equal(ev.lost, 3);
  assert.match(ev.text, /Se cortó la racha de 3 noches\. Tu récord queda guardado\./);
  assert.doesNotMatch(ev.text, /perdiste|fallaste/i);
  assert.equal(a.state.meta.streak.count, 0);
  assert.equal(a.state.meta.streak.best, 3);
  assert.equal(a.state.meta.streak.brokenCount, 3);
  assert.equal(a.state.meta.streak.brokenAt, D(5));
  const r = play(a.state, D(5));
  assert.equal(r.state.meta.streak.count, 1);
  assert.equal(r.state.meta.streak.best, 3);
});

test('several missed days: 2 francos cover 2 days, 3 days breaks without spending francos', () => {
  const s = freshState(); s.meta.streak.francos = 2;
  const st = play(s, D(1)).state;
  const two = applyDayStart(st, D(4)); // missed 2 and 3
  assert.equal(two.events[0].used, 2);
  assert.equal(two.state.meta.streak.francos, 0);
  assert.equal(two.state.meta.streak.count, 1);
  const three = applyDayStart(st, D(5)); // missed 2,3,4
  assert.equal(three.events[0].type, 'streak-broken');
  assert.equal(three.state.meta.streak.francos, 2, 'francos not wasted on a lost cause');
});

test('long absence after a break does not re-break or touch brokenAt', () => {
  const s = freshState(); s.meta.streak.francos = 0;
  const st = play(s, D(1)).state;
  const a = applyDayStart(st, D(5));
  const b = applyDayStart(a.state, D(20));
  assert.deepEqual(b.events, []);
  assert.equal(b.state.meta.streak.brokenAt, D(5));
});

test('04:00 boundary: a turn at 03:59 belongs to the previous game day', () => {
  let r = play(freshState(), D(1, 22));
  r = play(r.state, D(2, 3, 59));
  assert.equal(r.state.meta.streak.count, 1, 'still game day Mar 1');
  const next = play(r.state, D(2, 4, 0));
  assert.equal(next.state.meta.streak.count, 2);
  assert.equal(next.state.meta.days['2026-03-02'].turns, 1);
});

test('04:00 boundary: playing at 02:00 and at 05:00 the same calendar day are different game days', () => {
  let r = play(freshState(), D(10, 2, 0)); // game day Mar 9
  r = play(r.state, D(10, 5, 0));
  assert.equal(r.state.meta.streak.count, 2);
  assert.ok(r.state.meta.days['2026-03-09'] && r.state.meta.days['2026-03-10']);
});

test('clock moved backwards: no negative gaps, no breaks, no double count', () => {
  let r = play(freshState(), D(10));
  r = play(r.state, D(11));
  const back = applyDayStart(r.state, D(5));
  assert.deepEqual(back.events, []);
  assert.deepEqual(back.state.meta.streak, r.state.meta.streak);
  const t = play(back.state, D(5));
  assert.equal(t.state.meta.streak.count, 2);
  assert.equal(t.state.meta.streak.lastDay, gameDay(D(11)));
  assert.equal(t.events.some((e) => e.type === 'streak-kept'), false);
  const fwd = play(t.state, D(12));
  assert.equal(fwd.state.meta.streak.count, 3);
});

function brokenState() {
  const s = freshState(); s.meta.streak.francos = 0;
  let st = play(s, D(1)).state;
  for (let d = 2; d <= 5; d++) st = play(st, D(d)).state; // 5 nights
  st = applyDayStart(st, D(8)).state; // broken at D(8)
  return st;
}

test('repair inside the 48h window restores the count; costs yen', () => {
  const st = brokenState();
  assert.equal(st.meta.streak.count, 0);
  const cost = repairCost(5);
  st.meta.yen = cost + 10;
  const r = repairStreak(st, D(8) + 47 * HOUR);
  assert.equal(r.ok, true);
  assert.equal(r.cost, cost);
  assert.equal(r.state.meta.yen, 10);
  assert.equal(r.state.meta.streak.count, 5);
  assert.equal(r.state.meta.streak.brokenCount, 0);
  assert.equal(r.events[0].type, 'streak-repaired');
});

test('repair after playing a turn since the break adds that night', () => {
  let st = brokenState();
  st.meta.yen = 1000;
  st = play(st, D(8, 14)).state;
  const r = repairStreak(st, D(8, 20));
  assert.equal(r.state.meta.streak.count, 6);
  const next = play(r.state, D(9));
  assert.equal(next.state.meta.streak.count, 7);
});

test('repair outside the window, without yen, or with nothing to repair is refused', () => {
  const st = brokenState();
  st.meta.yen = 5000;
  const late = repairStreak(st, D(8) + 49 * HOUR);
  assert.equal(late.ok, false);
  assert.equal(late.reason, 'ventana-vencida');
  assert.equal(late.state, st);
  const poor = repairStreak({ ...st, meta: { ...st.meta, yen: 3 } }, D(8, 13));
  assert.equal(poor.reason, 'faltan-yenes');
  const none = repairStreak(freshState(), D(8));
  assert.equal(none.reason, 'nada-que-reparar');
});

test('repair cost curve is monotone and capped', () => {
  assert.ok(repairCost(1) < repairCost(10));
  assert.equal(repairCost(10000), 800);
  assert.ok(repairCost(0) > 0);
});

test('milestones: 3, 7, 14, 30, 50, 100, then every 50', () => {
  const ms = [];
  for (let n = 1; n <= 260; n++) if (isMilestone(n)) ms.push(n);
  assert.deepEqual(ms, [3, 7, 14, 30, 50, 100, 150, 200, 250]);
  let st = freshState();
  const flags = [];
  for (let d = 0; d < 7; d++) {
    const r = recordTurn(st, summary(), at(2026, 3, 1 + d));
    st = r.state;
    flags.push(r.events.find((e) => e.type === 'streak-kept').milestone);
  }
  assert.deepEqual(flags, [false, false, true, false, false, false, true]);
});

test('welcome back: awayDays reported on return', () => {
  let r = play(freshState(), D(1));
  r = play(r.state, D(12));
  assert.equal(r.events.find((e) => e.type === 'streak-kept').awayDays, 10);
  assert.equal(r.state.meta.stats.returnGap, 10);
});

test('rankFor scales with course size', () => {
  const content = makeContent(); // 10 units
  const st = freshState();
  assert.equal(rankFor(st, content).id, 'aprendiz');
  const mk = (n) => ({ ...st, units: Object.fromEntries(Array.from({ length: n }, (_, i) => [`u${i + 1}`, { completedAt: 1 }])) });
  assert.equal(rankFor(mk(1), content).id, 'repositor');
  assert.equal(rankFor(mk(4), content).id, 'cajero');
  assert.equal(rankFor(mk(7), content).id, 'encargado');
  assert.equal(rankFor(mk(10), content).next, null);
  const r = rankFor(mk(2), content);
  assert.ok(r.progress > 0 && r.progress < 1 && r.next.id === 'cajero' && r.next.nightsLeft === 2);
  // 100-unit course: repositor needs 10
  const big = { units: Array.from({ length: 100 }, (_, i) => ({ id: `u${i}` })) };
  const m9 = { ...st, units: Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`u${i}`, { completedAt: 1 }])) };
  assert.equal(rankFor(m9, big).id, 'aprendiz');
  assert.equal(rankFor({ ...st, units: { u0: { testedOut: true } } }, { units: [{ id: 'u0' }] }).id, 'encargado');
});

test('weekStats compares this week with the best week', () => {
  let st = freshState();
  // Week of Mon Mar 2 2026: play Mon-Thu (4 days). Week of Mar 9: play Mon, Tue.
  for (const d of [2, 3, 4, 5]) st = play(st, D(d)).state;
  for (const d of [9, 10]) st = play(st, D(d), { correct: 10 }).state;
  const w = weekStats(st, D(10, 15));
  assert.equal(w.thisWeek.daysPlayed, 2);
  assert.equal(w.bestWeek.daysPlayed, 4);
  assert.equal(w.isBest, false);
  assert.deepEqual(w.days, [1, 1, 0, 0, 0, 0, 0]);
  assert.equal(w.todayIndex, 1);
  const w2 = weekStats(st, D(5, 15));
  assert.equal(w2.isBest, true);
  assert.deepEqual(w2.days, [1, 1, 1, 1, 0, 0, 0]);
  const empty = weekStats(freshState(), D(1));
  assert.equal(empty.thisWeek.daysPlayed, 0);
  assert.equal(empty.days.length, 7);
});

test('streakView: atRisk, hoursLeft, last7, repair info', () => {
  let st = play(freshState(), D(1, 20)).state;
  let v = streakView(st, D(1, 22));
  assert.equal(v.count, 1); assert.equal(v.atRisk, false); assert.equal(v.goal.met, true);
  assert.equal(v.last7.length, 7);
  assert.equal(v.last7[6].played, true);
  v = streakView(st, D(2, 22));
  assert.equal(v.atRisk, true);
  assert.equal(v.hoursLeft, 6, '22:00 -> 04:00');
  assert.equal(v.covered, true);
  assert.equal(v.francos, 1);
  assert.equal(v.repair.available, false);
  const b = brokenState();
  const vb = streakView(b, D(8, 18));
  assert.equal(vb.repair.available, true);
  assert.equal(vb.repair.cost, repairCost(5));
  assert.equal(vb.best, 5);
  assert.equal(streakView(b, D(8) + 60 * HOUR).repair.available, false);
});

test('calendar returns months with levels, franco marks and future flags', () => {
  let st = freshState();
  st = play(st, D(1)).state;
  st = applyDayStart(st, D(3)).state; // franco on Mar 2
  st = play(st, D(3)).state; st = play(st, D(3, 13)).state; st = play(st, D(3, 14)).state;
  const cal = calendar(st, 1, D(10));
  assert.equal(cal.length, 2);
  assert.equal(cal[0].month, '2026-02');
  assert.equal(cal[0].days.length, 28);
  const mar = cal[1];
  assert.equal(mar.days.length, 31);
  assert.equal(mar.offset, 6, 'March 1 2026 is a Sunday');
  assert.equal(mar.days[0].level, 1);
  assert.equal(mar.days[1].franco, true);
  assert.equal(mar.days[2].level, 3);
  assert.equal(mar.days[20].future, true);
  assert.equal(mar.days[9].future, false);
});

test('purity: inputs are never mutated', () => {
  const st = deepFreeze(play(freshState(), D(1)).state);
  const content = deepFreeze(makeContent());
  recordTurn(st, deepFreeze(summary()), D(2));
  applyDayStart(st, D(5));
  repairStreak(st, D(5));
  rankFor(st, content); weekStats(st, D(2)); streakView(st, D(2)); calendar(st, 2, D(2));
});
