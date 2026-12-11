// Pilot night, readable words first on kana nights, and floor relief (docs/API.md "Dosificación
// sin pared"): all on the real course.
import test from 'node:test';
import assert from 'node:assert/strict';
import { simulate } from './helpers/sim.mjs';
import { course, LEARNERS } from './helpers/pacing.mjs';
import { migrate, defaultState } from '../js/core/store.js';
import { readingKana, kanaGroups } from '../js/core/content.js';
import { composeTurn, pacing, PACING } from '../js/core/scheduler.js';
import { review, newCard } from '../js/core/srs.js';
import { dayKey } from '../js/core/dates.js';
import * as E from '../js/core/engine.js';

const DAY = 86400000;
const NOW = new Date(2026, 5, 10, 21, 0).getTime();

/** Play every task of one turn correctly; -> { state, tasks }. */
function playTurn(st, c, now) {
  const r = E.startTurn(st, c, now, { seed: 'p' + now });
  st = r.state;
  const tasks = [];
  let t;
  while ((t = E.currentTask(st))) {
    tasks.push(t);
    st = E.submit(st, c, { correct: true, ms: 3000, n: t.n }, (now += 5000)).state;
  }
  return { state: E.finishTurn(st, c, now).state, tasks };
}

test('pilot night: night 1 in two turns (about 8 items, then the rest and the episode)', async () => {
  const c = await course();
  assert.equal(c.units[0].order.length, 15);
  let clean = 0;
  for (const name of ['good', 'mixed']) {
    for (const tpd of [1, 2]) {
      for (const seed of ['a', 'b', 'c']) {
        const rep = simulate(c, { seed: `pilot-${seed}-${name}-${tpd}`, days: 3, skill: LEARNERS[name], turnsPerDay: () => tpd, memory: true });
        const [t1, t2, t3] = rep.perTurn;
        const msg = `${name} ${tpd}/day ${seed}: ${rep.perTurn.slice(0, 3).map((t) => `${t.newItems}/${t.scored}${t.episode ? '*' : ''}`).join(' ')}`;
        // both turns within the pilot limits (the dialogue counts as one task)
        assert.ok(t1.scored <= 18, msg);
        assert.ok(t2.scored <= 20 + 1, msg);
        assert.ok(!t1.episode, msg);
        if (t1.paused || t2.paused) {
          // the accuracy pause ("Bajemos el ritmo") still protects a learner who misses a lot:
          // the dropped items and the episode come one turn later
          assert.ok(t2.episode || t3.episode, msg);
          continue;
        }
        clean++;
        assert.ok(t1.scored >= 14, msg);
        assert.ok(t1.newItems >= 7 && t1.newItems <= 9, msg);
        assert.equal(t1.newItems + t2.newItems, 15, msg);
        assert.ok(t2.episode, msg);
        // after the pilot: normal dosing, no review spike
        assert.ok(t3.newItems >= 1 && t3.scored <= 22, msg);
        // at two turns a day the episode is read on day one, past the daily cap of 12
        if (tpd === 2) assert.equal(t2.day, 0, msg);
      }
    }
  }
  assert.ok(clean >= 9, `${clean} of 12 runs without an accuracy pause`);
});

test('pilot night: outside the daily cap, never on later nights', async () => {
  const c = await course();
  let st = defaultState(NOW);
  st.settings.newPerDay = 6;
  const p1 = composeTurn(st, c, NOW);
  assert.equal(p1.pilot, true);
  assert.equal(p1.newItems.length, 8);
  const a = playTurn(st, c, NOW);
  assert.equal(a.state.meta.newToday.count, 0, 'pilot intros do not use up the day');
  const p2 = composeTurn(a.state, c, NOW + 3600000);
  assert.equal(p2.pilot, true);
  assert.equal(p2.newItems.length, 7);
  assert.equal(p2.episode, c.units[0].id);
  const b = playTurn(a.state, c, NOW + 3600000);
  assert.ok(b.state.units[c.units[0].id].episodeDone);
  const p3 = composeTurn(b.state, c, NOW + 7200000);
  assert.equal(p3.pilot, false);
  assert.ok(p3.newItems.length >= 1 && p3.newItems.length <= 6, `${p3.newItems.length} new`);
});

test('kana nights: each kana group is followed by the words it makes readable', async () => {
  const c = await course();
  const label = (id) => (c.items[id].type === 'kana' ? c.items[id].ch : c.items[id].kana);
  assert.deepEqual(kanaGroups(7), [3, 2, 2]);
  assert.deepEqual(kanaGroups(8), [3, 3, 2]);
  assert.deepEqual(c.units[0].order.map(label),
    ['あ', 'い', 'う', 'いい', 'え', 'お', 'あおい', 'いいえ', 'か', 'こ', 'かお', 'あかい', 'ここ', 'いか', 'こえ']);
  // ー, small kana, っ and dakuten are kana items of their own
  assert.deepEqual(readingKana(c.items, 'ぎゅうにゅう'), ['k:ぎゅ', 'k:ぎ', 'k:ゅ', 'k:う', 'k:に', 'k:ゅ', 'k:う']);
  assert.ok(readingKana(c.items, 'ケーキ').includes('k:ー'));
  const seen = new Set();
  let kanaNights = 0;
  for (const u of c.units) {
    if (u.order.some((id) => c.items[id].type === 'kana')) kanaNights++;
    for (const id of u.order) {
      const it = c.items[id];
      if (it.type === 'vocab') for (const k of readingKana(c.items, it.kana)) assert.ok(seen.has(k), `${u.id}: ${it.kana} before ${k}`);
      seen.add(id);
    }
  }
  assert.ok(kanaNights >= 10);
  // nights without kana keep the vocab in file order
  const plain = c.units.find((u) => !u.order.some((id) => c.items[id].type === 'kana'));
  const vocab = plain.vocab.map((v) => v.id);
  assert.deepEqual(plain.order.filter((id) => c.items[id].type === 'vocab'), vocab.filter((id) => c.items[id].unit === plain.id));
});

test('a save made with the old order (kana first, then words) continues without repeats or gaps', async () => {
  const c = await course();
  const u1 = c.units[0];
  const oldOrder = [...u1.kana, ...u1.vocab.map((v) => v.id)];
  assert.notDeepEqual(oldOrder, u1.order);
  // mid-night save: all kana and the first two words were presented under the old order
  const s0 = defaultState(NOW - DAY);
  for (const id of oldOrder.slice(0, 9)) {
    s0.seen[id] = NOW - DAY;
    s0.cards[id + '|r'] = review(newCard(), 3, NOW - DAY);
  }
  s0.meta.days = { [dayKey(NOW - DAY)]: { turns: 1 } };
  let st = migrate(JSON.parse(JSON.stringify(s0)), NOW);
  const introduced = [];
  for (let d = 0; d < 4 && !(st.units[u1.id] && st.units[u1.id].episodeDone); d++) {
    const r = playTurn(st, c, NOW + d * DAY);
    introduced.push(...r.tasks.filter((t) => t.kind === 'intro').map((t) => t.itemId));
    st = r.state;
  }
  const u1Intros = introduced.filter((id) => c.items[id].unit === u1.id);
  assert.deepEqual(u1Intros, u1.order.filter((id) => !oldOrder.slice(0, 9).includes(id)), 'the rest, once each, in the new order');
  assert.ok(u1.order.every((id) => st.seen[id]), 'nothing skipped');
  assert.ok(st.units[u1.id].episodeDone);
});

/** A state well into the course whose due pile is `pile` slots (single mature cards). */
function pileState(c, pile, turns) {
  const s = defaultState(NOW - 60 * DAY);
  const ids = c.units.slice(0, 6).flatMap((u) => u.order);
  ids.forEach((id, i) => {
    s.seen[id] = NOW - 60 * DAY;
    const card = { ...review(newCard(), 3, NOW - 60 * DAY), state: 'review', s: 40, last: NOW - 50 * DAY };
    s.cards[id + '|r'] = { ...card, due: i < pile ? NOW - DAY : NOW + 30 * DAY };
    s.cards[id + '|p'] = { ...card, due: NOW + 30 * DAY };
  });
  for (const u of c.units.slice(0, 6)) s.units[u.id] = { episodeDone: true, testedOut: false, completedAt: NOW - 50 * DAY };
  s.meta.days = {};
  for (let d = 1; d <= turns; d++) s.meta.days[dayKey(NOW - d * DAY)] = { turns: 1 };
  return s;
}

test('floor relief: a pile over 2 days of play -> one new item every other turn, with hysteresis', async () => {
  const c = await course();
  const perDay = 14;
  // under 2 days: the normal floor
  let s = pileState(c, 2 * perDay - 4, 10);
  let p = pacing(s, c, NOW, 14);
  assert.equal(p.relief, false);
  assert.ok(p.perTurn >= PACING.minNew);
  // over 2 days: relief; the floor alternates with the turns played (10 -> new, 11 -> none)
  s = pileState(c, 2 * perDay + 6, 10);
  p = pacing(s, c, NOW, 14);
  assert.equal(p.relief, true);
  assert.equal(p.perTurn, 1);
  assert.equal(composeTurn(s, c, NOW).newItems.length, 1);
  s = pileState(c, 2 * perDay + 6, 11);
  p = pacing(s, c, NOW, 14);
  assert.equal(p.perTurn, 0);
  const plan = composeTurn(s, c, NOW);
  assert.equal(plan.newItems.length, 0);
  assert.ok(plan.slots.length > 0, 'a review turn, not an empty one');
  // hysteresis: once in relief it stays until the pile is under 1.5 days
  s = pileState(c, Math.round(1.75 * perDay), 11);
  assert.equal(pacing(s, c, NOW, 14).relief, false);
  s.meta.paceRelief = true;
  assert.equal(pacing(s, c, NOW, 14).relief, true);
  s = pileState(c, Math.round(1.2 * perDay), 11);
  s.meta.paceRelief = true;
  assert.equal(pacing(s, c, NOW, 14).relief, false);
  // the engine keeps the flag in the save
  const st = E.startTurn(pileState(c, 2 * perDay + 6, 11), c, NOW, { seed: 'r' }).state;
  assert.equal(st.meta.paceRelief, true);
  assert.equal(migrate(JSON.parse(JSON.stringify(st)), NOW).meta.paceRelief, true);
});

test('floor relief never holds back the episode of a night whose items are all presented', async () => {
  const c = await course();
  const s = pileState(c, 40, 11);
  const u7 = c.units[6];
  for (const id of u7.order) { s.seen[id] = NOW - 2 * DAY; s.cards[id + '|r'] = review(newCard(), 3, NOW - 2 * DAY); }
  const plan = composeTurn(s, c, NOW);
  assert.equal(plan.pace.relief, true);
  assert.equal(plan.pace.perTurn, 0);
  assert.equal(plan.episode, u7.id);
});

test('kana nights: a new word card never shows a note or an example with kana not met yet', async () => {
  const c = await course();
  let st = migrate(defaultState(NOW));
  let now = NOW;
  let cards = 0;
  for (let turn = 0; turn < 6; turn++) {
    const r = playTurn(st, c, now);
    for (const t of r.tasks) {
      if (t.kind !== 'intro' || t.data.type !== 'vocab') continue;
      cards++;
      const seenBefore = new Set(r.tasks.slice(0, r.tasks.indexOf(t)).filter((x) => x.kind === 'intro').map((x) => x.itemId));
      const known = (ch) => !c.items['k:' + ch] || !!st.seen['k:' + ch] || seenBefore.has('k:' + ch);
      const ex = t.data.example;
      for (const text of [t.data.note, ex && (ex.jp || (ex.tokens || []).map((k) => k.t).join(''))]) {
        if (text) assert.ok(Array.from(text).every(known), `${t.itemId}: "${text}" has kana not met yet`);
      }
    }
    st = r.state;
    now += DAY;
  }
  assert.ok(cards >= 10, `only ${cards} word cards checked`);
});

test('kana nights: sentence exercises are readable (at most a third of their kana still unknown)', async () => {
  const c = await course();
  let st = migrate(defaultState(NOW));
  let now = NOW;
  const perNight = {};
  let checked = 0;
  for (let turn = 0; turn < 40; turn++) {
    const r = playTurn(st, c, now);
    r.tasks.forEach((t, i) => {
      if (t.kind === 'intro' || t.kind === 'dialogue' || !t.sentenceId) return;
      const unit = c.items[t.itemId] && c.items[t.itemId].unit;
      if (!unit || !c.unitById[unit].kana.length) return;
      const met = new Set(r.tasks.slice(0, i).filter((x) => x.kind === 'intro').map((x) => x.itemId));
      const isNew = (ch) => !!c.items['k:' + ch] && !st.seen['k:' + ch] && !met.has('k:' + ch);
      const jp = c.sentences[t.sentenceId].jp;
      const kana = Array.from(jp).filter((ch) => c.items['k:' + ch]);
      const frac = kana.filter(isNew).length / Math.max(1, kana.length);
      assert.ok(frac <= 0.34 + 1e-9, `turn ${turn + 1} ${t.kind} ${t.itemId}: "${jp}" has ${Math.round(frac * 100)} % unknown kana`);
      perNight[unit] = (perNight[unit] || 0) + 1;
      checked++;
    });
    st = r.state;
    now += DAY;
  }
  // the filter must not starve the kana nights of sentences altogether
  assert.ok(checked >= 8, `only ${checked} sentence exercises in 40 turns: ${JSON.stringify(perNight)}`);
});

test('translate-pick: a very short sentence never competes with another sentence of the same word', async () => {
  const c = await course();
  let st = migrate(defaultState(NOW));
  let now = NOW;
  let seen = 0;
  for (let turn = 0; turn < 30; turn++) {
    const r = playTurn(st, c, now);
    for (const t of r.tasks) {
      if (t.kind !== 'translate-pick') continue;
      const s = c.sentences[t.sentenceId];
      const sv = new Set(s.tokens.filter((k) => k.v).map((k) => k.v));
      if (sv.size > 2) continue;
      seen++;
      const others = Object.values(c.sentences).filter((o) => o.id !== s.id && o.tokens.some((k) => k.v && sv.has(k.v))).map((o) => o.es);
      const shown = (t.data.options || t.data.choices || []).map((o) => (typeof o === 'string' ? o : o.text));
      assert.ok(shown.length >= 3, `${s.id}: options not found on the task`);
      for (const es of others) if (es !== s.es) assert.ok(!shown.includes(es), `${s.jp}: option "${es}" uses the same word`);
    }
    st = r.state;
    now += DAY;
  }
  assert.ok(seen >= 3, `only ${seen} short translate-pick tasks`);
});
