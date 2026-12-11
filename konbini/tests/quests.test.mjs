import test from 'node:test';
import assert from 'node:assert/strict';
import { ensureDailyQuests, progressQuests, QUEST_TYPES } from '../js/core/quests.js';
import { QUEST_BONUS } from '../js/core/economy.js';
import { defaultState } from '../js/core/store.js';
import { dayKey } from '../js/core/dates.js';
import { at, freshState, makeContent, seeAll, summary, deepFreeze, assertFinite } from './_fixtures.mjs';

const NOW = at(2026, 3, 5, 21);
const content = makeContent();

function veteran() {
  let st = freshState();
  st = seeAll(st, content, 3);
  st.cards = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`v:x${i}|r`, { state: 'review', s: 5 }]));
  st.units = { u01: { completedAt: 1, episodeDone: true } };
  return st;
}

test('three quests with required fields', () => {
  const st = ensureDailyQuests(veteran(), content, NOW);
  const q = st.meta.quests;
  assert.equal(q.dayKey, '2026-03-05');
  assert.equal(q.list.length, 3);
  assert.equal(new Set(q.list.map((x) => x.type)).size, 3, 'varied types');
  for (const x of q.list) {
    assert.ok(QUEST_TYPES.includes(x.type));
    assert.ok(x.id && x.target >= 1 && x.progress === 0 && x.done === false && x.reward > 0);
    assert.ok(x.from === 'tencho' || content.characters.some((c) => c.id === x.from), x.from);
    assert.ok(typeof x.text === 'string' && x.text.length > 10);
    assert.doesNotMatch(x.text, /perdiste|fallaste|no estudiaste/i);
  }
});

test('stable across reloads for the same date, different across dates', () => {
  const a = ensureDailyQuests(veteran(), content, NOW);
  const b = ensureDailyQuests(veteran(), content, NOW + 3600000);
  assert.deepEqual(a.meta.quests, b.meta.quests);
  assert.equal(ensureDailyQuests(a, content, NOW + 7200000), a, 'unchanged state returned as is');
  const sigs = new Set();
  for (let d = 0; d < 20; d++) {
    const q = ensureDailyQuests(veteran(), content, at(2026, 3, 1 + d)).meta.quests.list;
    sigs.add(q.map((x) => `${x.type}${x.target}${x.from}`).join('|'));
  }
  assert.ok(sigs.size >= 8, `only ${sigs.size} distinct days`);
});

test('a new day replaces yesterday\'s quests', () => {
  const a = ensureDailyQuests(veteran(), content, NOW);
  const b = ensureDailyQuests(a, content, NOW + 86400000);
  assert.notEqual(b.meta.quests.dayKey, a.meta.quests.dayKey);
});

test('never impossible: day-one player gets no reviews, episode, nor break-room quest', () => {
  for (let d = 0; d < 40; d++) {
    const st = ensureDailyQuests(freshState(), content, at(2026, 4, 1 + (d % 28), 12) + Math.floor(d / 28) * 86400000 * 30);
    for (const q of st.meta.quests.list) assert.ok(['turns', 'combo', 'accuracy', 'newItems'].includes(q.type), q.type);
  }
});

test('never impossible: finished course gets no "learn new items"', () => {
  const st = veteran();
  st.units = Object.fromEntries(content.units.map((u) => [u.id, { completedAt: 1, episodeDone: true }]));
  for (let d = 0; d < 40; d++) {
    const s2 = ensureDailyQuests(st, content, at(2026, 5, 1) + d * 86400000);
    for (const q of s2.meta.quests.list) assert.notEqual(q.type, 'newItems');
  }
});

test('episode quest only when an episode is ready, and attributed to its character', () => {
  let seenEp = false;
  const ready = veteran(); // u02 fully seen, episode not done
  ready.units = { u01: { completedAt: 1, episodeDone: true } };
  const none = seeAll(freshState(), content, 1);
  none.units = { u01: { episodeDone: true } };
  none.cards = veteran().cards;
  for (let d = 0; d < 60; d++) {
    const now = at(2026, 6, 1) + d * 86400000;
    for (const q of ensureDailyQuests(ready, content, now).meta.quests.list) if (q.type === 'episode') { seenEp = true; assert.equal(q.from, 'c:yuki'); }
    for (const q of ensureDailyQuests(none, content, now).meta.quests.list) assert.notEqual(q.type, 'episode');
  }
  assert.ok(seenEp, 'episode quest should show up sometimes when ready');
});

test('review target never exceeds the review cards available; scales with activity', () => {
  const st = veteran();
  for (let d = 0; d < 30; d++) {
    for (const q of ensureDailyQuests(st, content, at(2026, 7, 1) + d * 86400000).meta.quests.list) if (q.type === 'reviews') assert.ok(q.target <= 12 && q.target >= 2);
  }
  const busy = veteran();
  for (let i = 1; i <= 6; i++) busy.meta.days[`2026-07-${String(i).padStart(2, '0')}`] = { turns: 3, correct: 40, total: 42, reviews: 30, newItems: 5, yen: 0 };
  busy.cards = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`v:x${i}|r`, { state: 'review', s: 5 }]));
  const targets = new Set();
  for (let d = 0; d < 2; d++) { // inside the 7-day window of the busy week
    const l = ensureDailyQuests(busy, content, at(2026, 7, 7) + d * 86400000).meta.quests.list;
    for (const q of l) if (q.type === 'reviews') targets.add(q.target);
    for (const q of l) if (q.type === 'turns') assert.ok(q.target >= 2, 'busy players get a higher turn target');
  }
  assert.ok([...targets].every((t) => t >= 10), [...targets].join());
});

test('progressQuests advances by type, emits quest-done once, pays rewards', () => {
  let st = ensureDailyQuests(veteran(), content, NOW);
  st = { ...st, meta: { ...st.meta, quests: { ...st.meta.quests, list: [
    { id: 'q:a', type: 'turns', target: 1, progress: 0, done: false, reward: 12, from: 'tencho', text: 't' },
    { id: 'q:b', type: 'reviews', target: 8, progress: 0, done: false, reward: 20, from: 'c:tanaka', text: 't' },
    { id: 'q:c', type: 'combo', target: 9, progress: 0, done: false, reward: 20, from: 'c:yuki', text: 't' },
  ] } } };
  let r = progressQuests(st, summary({ reviews: 5, bestCombo: 6 }), NOW);
  assert.deepEqual(r.events.filter((e) => e.type === 'quest-done').map((e) => e.id), ['q:a']);
  assert.equal(r.state.meta.yen, 12);
  const list = r.state.meta.quests.list;
  assert.equal(list[1].progress, 5); assert.equal(list[2].progress, 6);
  r = progressQuests(r.state, summary({ reviews: 5, bestCombo: 10 }), NOW + 1000);
  const done = r.events.filter((e) => e.type === 'quest-done').map((e) => e.id);
  assert.deepEqual(done, ['q:b', 'q:c'], 'q:a not re-announced');
  assert.ok(r.events.some((e) => e.type === 'quests-all-done'));
  assert.equal(r.state.meta.yen, 12 + 20 + 20 + QUEST_BONUS);
  assert.equal(r.state.meta.yenTotal, r.state.meta.yen);
  const again = progressQuests(r.state, summary(), NOW + 2000);
  assert.deepEqual(again.events, [], 'bonus paid once');
});

test('accuracy, new items, episode and break-room quests', () => {
  let st = ensureDailyQuests(veteran(), content, NOW);
  const mk = (type, target) => ({ id: `q:${type}`, type, target, progress: 0, done: false, reward: 10, from: 'tencho', text: 't' });
  st = { ...st, meta: { ...st.meta, quests: { ...st.meta.quests, list: [mk('accuracy', 90), mk('newItems', 5), mk('episode', 1)] } } };
  let r = progressQuests(st, summary({ total: 5, correct: 5, accuracy: 1, newItems: ['a', 'b'] }), NOW);
  assert.equal(r.state.meta.quests.list[0].done, false, 'tiny turns do not count for accuracy');
  r = progressQuests(r.state, summary({ total: 14, correct: 13, accuracy: 13 / 14, newItems: ['a', 'b', 'c'], episode: { unit: 'u02', character: 'c:yuki' } }), NOW);
  assert.deepEqual(r.state.meta.quests.list.map((q) => q.done), [true, true, true]);
  let st2 = ensureDailyQuests(veteran(), content, NOW);
  st2 = { ...st2, meta: { ...st2.meta, quests: { ...st2.meta.quests, list: [mk('descanso', 1), mk('turns', 3), mk('combo', 5)] } } };
  const r2 = progressQuests(st2, { type: 'descanso', game: 'shiritori' }, NOW);
  assert.deepEqual(r2.state.meta.quests.list.map((q) => q.progress), [1, 0, 0]);
  assert.equal(r2.events[0].type, 'quest-done');
});

test('progressQuests ignores quests of another day', () => {
  const st = ensureDailyQuests(veteran(), content, NOW);
  const r = progressQuests(st, summary(), NOW + 86400000);
  assert.deepEqual(r.events, []);
  assert.deepEqual(r.state.meta.quests, st.meta.quests);
});

test('purity', () => {
  const st = deepFreeze(veteran());
  const c = deepFreeze(makeContent());
  const out = ensureDailyQuests(st, c, NOW);
  progressQuests(deepFreeze(out), deepFreeze(summary()), NOW);
  assertFinite(out);
});

test('quests: a break-room event leaves the progress of the other errands untouched', () => {
  const now = new Date(2026, 5, 3, 22, 0).getTime();
  let s = defaultState(now);
  s.meta.quests = { dayKey: dayKey(now), bonusPaid: false, list: [
    { id: 'q:a', type: 'reviews', target: 10, progress: 4, done: false, reward: 20, from: 'tencho', text: 'a' },
    { id: 'q:b', type: 'descanso', target: 1, progress: 0, done: false, reward: 20, from: 'tencho', text: 'b' },
  ] };
  const r = progressQuests(s, { type: 'descanso', game: 'pico' }, now);
  const [a, b] = r.state.meta.quests.list;
  assert.equal(a.progress, 4);
  assert.equal(b.done, true);
});
