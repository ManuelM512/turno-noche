import test from 'node:test';
import assert from 'node:assert/strict';
import { applyDayStart, applyTurn, defaultMeta } from '../js/core/meta.js';
import { progressQuests } from '../js/core/quests.js';
import { buy } from '../js/core/economy.js';
import { repairStreak, streakView } from '../js/core/progress.js';
import { rngFrom } from '../js/core/rng.js';
import { TICKETS } from '../js/core/tickets.js';
import { at, freshState, makeContent, seeAll, summary, deepFreeze, assertFinite } from './_fixtures.mjs';

const content = makeContent();
const NOW = at(2026, 3, 5, 21);

test('defaultMeta: one franco, zeros, SPEC shape', () => {
  const m = defaultMeta(NOW);
  assert.equal(m.streak.francos, 1);
  assert.equal(m.streak.count, 0);
  assert.equal(m.yen, 0); assert.equal(m.yenTotal, 0);
  for (const k of ['streak', 'days', 'newToday', 'quests', 'tickets', 'affinity', 'shop', 'flags']) assert.ok(k in m, k);
  assert.equal(m.flags.firstRunAt, NOW);
  assert.notEqual(defaultMeta(NOW), defaultMeta(NOW));
});

test('works on a state with an empty or missing meta', () => {
  const r = applyTurn({ v: 1, cards: {}, seen: {}, units: {} }, content, summary(), NOW);
  assert.equal(r.state.meta.streak.count, 1);
  assert.ok(r.state.meta.yen > 0);
});

test('applyTurn: concatenates events from every system', () => {
  const st = seeAll(freshState(), content, 1);
  const r = applyTurn(st, content, summary({ byCharacter: { 'c:tanaka': 25 } }), NOW);
  const types = new Set(r.events.map((e) => e.type));
  for (const t of ['yen', 'streak-kept', 'goal-met', 'affinity-up', 'note', 'ticket']) assert.ok(types.has(t), t);
  assert.equal(r.state.meta.quests.list.length, 3);
  assert.equal(r.state.meta.days['2026-03-05'].turns, 1);
  const yenEvents = r.events.filter((e) => e.type === 'yen').reduce((a, e) => a + e.amount, 0);
  assert.equal(r.state.meta.yen, yenEvents, 'every yen is announced');
});

test('applyTurn: rank-up when a night completes', () => {
  const st = freshState();
  st.units = { u01: { completedAt: 1 } };
  const r = applyTurn(st, content, summary(), NOW);
  assert.ok(r.events.some((e) => e.type === 'rank-up' && e.id === 'repositor'));
  const r2 = applyTurn(r.state, content, summary(), NOW + 3600000);
  assert.ok(!r2.events.some((e) => e.type === 'rank-up'));
});

test('second turn the same day: one streak step, diminishing yen', () => {
  const a = applyTurn(freshState(), content, summary(), NOW);
  const b = applyTurn(a.state, content, summary(), NOW + 1800000);
  assert.equal(b.state.meta.streak.count, 1);
  const y1 = a.events.find((e) => e.type === 'yen' && e.reason === 'turn').amount;
  const y2 = b.events.find((e) => e.type === 'yen' && e.reason === 'turn').amount;
  assert.ok(y2 < y1);
});

test('applyDayStart: franco / break through the entry point, and ensures quests with content', () => {
  const a = applyTurn(freshState(), content, summary(), NOW);
  const d = applyDayStart(a.state, NOW + 2 * 86400000, content);
  assert.equal(d.events[0].type, 'streak-franco');
  assert.equal(d.state.meta.quests.dayKey, '2026-03-07');
  const e = applyDayStart(d.state, NOW + 5 * 86400000);
  assert.equal(e.events[0].type, 'streak-broken');
});

test('purity of the entry points', () => {
  const st = deepFreeze(seeAll(freshState(), content, 1));
  applyTurn(st, deepFreeze(makeContent()), deepFreeze(summary()), NOW);
  applyDayStart(st, NOW + 3 * 86400000, deepFreeze(makeContent()));
});

// ---------------------------------------------------------------------------
test('90-day simulation with an irregular play pattern', () => {
  const rng = rngFrom('sim-90');
  const start = at(2026, 3, 1, 12);
  let st = freshState(start);
  let earned = 0, spent = 0, francosUsed = 0, breaks = 0, repairs = 0, purchases = 0, turns = 0, daysPlayed = 0;
  const tickets = [];
  const unlockedAt = {};
  let units = 0;
  const log = (events, day) => {
    for (const e of events) {
      if (e.type === 'yen') earned += e.amount;
      if (e.type === 'streak-franco') francosUsed += e.used;
      if (e.type === 'streak-broken') breaks += 1;
      if (e.type === 'ticket') { tickets.push(e.id); unlockedAt[e.id] = day; }
    }
  };
  let phase = 'regular';
  for (let day = 0; day < 90; day++) {
    // irregular rhythm: regular spells, busy spells, and week-long absences
    if (day === 23 || day === 51) phase = 'away';
    if (day === 31 || day === 59) phase = 'regular';
    if (day === 70) phase = 'busy';
    const p = phase === 'away' ? 0 : phase === 'busy' ? 0.95 : 0.7;
    const hour = 18 + rng.int(6); // 18:00 - 23:xx
    const base = at(2026, 3, 1 + day, hour);
    const dayStart = applyDayStart(st, base, content);
    st = dayStart.state; log(dayStart.events, day);
    // spend sensibly when opening the app
    const view = streakView(st, base);
    if (view.repair.available && st.meta.yen >= view.repair.cost) {
      const r = repairStreak(st, base);
      if (r.ok) { st = r.state; spent += r.cost; repairs++; }
    }
    if (rng.next() >= p) continue;
    daysPlayed++;
    const nTurns = phase === 'busy' ? 2 + rng.int(3) : rng.next() < 0.75 ? 1 : 2 + rng.int(2);
    for (let t = 0; t < nTurns; t++) {
      const now = base + t * 1200000;
      const acc = 0.6 + rng.next() * 0.4;
      const total = 14;
      const correct = Math.round(total * acc);
      const completeUnit = turns % 4 === 3 && units < content.units.length;
      if (completeUnit) {
        units++;
        st = { ...st, units: { ...st.units, [`u${String(units).padStart(2, '0')}`]: { completedAt: now, episodeDone: true } } };
        st = seeAll(st, content, units + 1);
      }
      const sm = summary({
        startedAt: now - 300000, endedAt: now, total, correct, firstTryCorrect: Math.max(0, correct - 2), accuracy: correct / total,
        reviews: Math.min(8, turns), newItems: Array.from({ length: rng.int(5) }, (_, i) => `v:n${turns}-${i}`),
        units: [`u${String(Math.max(1, units)).padStart(2, '0')}`], production: rng.int(6), bestCombo: 3 + rng.int(10),
        byCharacter: { 'c:tanaka': rng.int(7), 'c:yuki': rng.int(5) },
        episode: completeUnit ? { unit: `u${String(units).padStart(2, '0')}`, character: units % 2 ? 'c:tanaka' : 'c:yuki' } : null,
      });
      const r = applyTurn(st, content, sm, now);
      st = r.state; log(r.events, day); turns++;
      if (rng.next() < 0.15) { const q = progressQuests(st, { type: 'descanso', game: 'shiritori' }, now); st = q.state; log(q.events, day); }
      assertFinite(st);
      assert.ok(st.meta.yen >= 0 && st.meta.streak.francos >= 0 && st.meta.streak.francos <= 2);
    }
    // shopping: franco first, then the cheapest cosmetic we do not own
    for (let k = 0; k < 3; k++) {
      const order = ['franco', 'neon-rosa', 'felpudo-sakura', 'gato-suerte', 'guirnalda-sakura'];
      const id = order.find((x) => !st.meta.shop.owned.includes(x) && (x !== 'franco' || st.meta.streak.francos < 2));
      if (!id) break;
      const b = buy(st, id, base);
      if (!b.ok) break;
      spent += b.state.meta.yen === st.meta.yen ? 0 : st.meta.yen - b.state.meta.yen;
      st = b.state; purchases++;
    }
    assertFinite(st);
  }
  const m = st.meta;
  console.log(`\n  [90-day sim] days played ${daysPlayed}/90, turns ${turns}, streak ${m.streak.count} (best ${m.streak.best}), ` +
    `francos used ${francosUsed} (left ${m.streak.francos}), breaks ${breaks}, repairs ${repairs}\n` +
    `  yen earned ${earned}, spent ${spent}, balance ${m.yen}, purchases ${purchases}, yenTotal ${m.yenTotal}\n` +
    `  tickets ${tickets.length}/${TICKETS.length}: ${tickets.join(', ')}\n  owned: ${m.shop.owned.join(', ')}  affinity: ` +
    Object.entries(m.affinity).map(([c, a]) => `${c} lv${a.level} (${a.notes.length} notas, ${a.pending} pend.)`).join('; '));
  assertFinite(st);
  assert.ok(m.yen >= 0);
  assert.equal(m.yen, earned - spent, 'yen ledger balances');
  assert.equal(m.yenTotal, earned);
  assert.equal(new Set(tickets).size, tickets.length, 'each ticket unlocked once');
  assert.ok(tickets.length >= 8);
  assert.ok(m.streak.best >= m.streak.count);
  for (const a of Object.values(m.affinity)) assert.equal(new Set(a.notes).size, a.notes.length);
});
