import test from 'node:test';
import assert from 'node:assert/strict';
import { applyAffinity, levelFor, affinityProgress, LEVEL_AT, EPISODE_POINTS } from '../js/core/affinity.js';
import { at, freshState, makeContent, seeAll, summary, deepFreeze } from './_fixtures.mjs';

const NOW = at(2026, 3, 5, 21);
const content = makeContent();
const sm = (n, ch = 'c:tanaka', extra = {}) => summary({ byCharacter: { [ch]: n }, ...extra });

test('levels grow at increasing thresholds', () => {
  assert.equal(levelFor(0), 1);
  assert.equal(levelFor(19), 1);
  assert.equal(levelFor(20), 2);
  assert.equal(levelFor(100000), LEVEL_AT.length);
  const gaps = LEVEL_AT.slice(1).map((v, i) => v - LEVEL_AT[i]);
  for (let i = 1; i < gaps.length; i++) assert.ok(gaps[i] > gaps[i - 1]);
  const p = affinityProgress({ points: 30 });
  assert.equal(p.level, 2); assert.equal(p.needed, 30); assert.ok(p.progress > 0 && p.progress < 1);
});

test('points from correct answers and from reading episodes', () => {
  let r = applyAffinity(freshState(), content, sm(8), NOW);
  assert.equal(r.state.meta.affinity['c:tanaka'].points, 8);
  r = applyAffinity(r.state, content, summary({ byCharacter: {}, episode: { unit: 'u01', character: 'c:tanaka' } }), NOW);
  assert.equal(r.state.meta.affinity['c:tanaka'].points, 8 + EPISODE_POINTS);
  assert.equal(r.state.meta.affinity['c:tanaka'].level, 2);
  assert.ok(r.events.some((e) => e.type === 'affinity-up' && e.level === 2));
});

test('level-up leaves a note: sentence by that character, all words seen', () => {
  const st = seeAll(freshState(), content, 1); // knows w1a, w1b
  const r = applyAffinity(st, content, sm(25), NOW);
  const note = r.events.find((e) => e.type === 'note');
  assert.ok(note);
  assert.equal(note.char, 'c:tanaka');
  assert.ok(['s:01', 's:02'].includes(note.sentence), note.sentence); // s:03 needs w3a
  assert.deepEqual(r.state.meta.affinity['c:tanaka'].notes, [note.sentence]);
  assert.equal(r.state.meta.affinity['c:tanaka'].pending, 0);
});

test('notes never repeat; exhausted pool defers the note (pending), delivered once words are seen', () => {
  let st = seeAll(freshState(), content, 1); // eligible: s:01, s:02
  let r = applyAffinity(st, content, sm(25), NOW); // level 2 -> note 1
  r = applyAffinity(r.state, content, sm(40), NOW); // level 3 -> note 2
  r = applyAffinity(r.state, content, sm(70), NOW); // level 4 -> no eligible left
  const e = r.state.meta.affinity['c:tanaka'];
  assert.equal(e.level, 4);
  assert.equal(e.notes.length, 2);
  assert.equal(new Set(e.notes).size, 2);
  assert.equal(e.pending, 1, 'deferred, not failed');
  assert.ok(!r.events.some((x) => x.type === 'note'));
  // nothing changes while still nothing eligible
  const same = applyAffinity(r.state, content, summary({ byCharacter: {} }), NOW);
  assert.equal(same.state.meta.affinity['c:tanaka'].pending, 1);
  // learn unit 3 -> the owed note arrives on the next call, even with no new points
  const learned = seeAll(same.state, content, 3);
  const later = applyAffinity(learned, content, summary({ byCharacter: {} }), NOW);
  const n = later.events.find((x) => x.type === 'note');
  assert.equal(n.sentence, 's:03');
  assert.equal(later.state.meta.affinity['c:tanaka'].pending, 0);
  assert.equal(new Set(later.state.meta.affinity['c:tanaka'].notes).size, 3);
});

test('multi-level jump in one turn owes several notes', () => {
  const st = seeAll(freshState(), content, 1);
  const r = applyAffinity(st, content, sm(130), NOW); // level 4: 3 level-ups, 2 sentences eligible
  const e = r.state.meta.affinity['c:tanaka'];
  assert.equal(e.level, 4);
  assert.equal(e.notes.length, 2);
  assert.equal(e.pending, 1);
});

test('notes only come from the right speaker and need seen words', () => {
  const st = seeAll(freshState(), content, 2); // yuki: s:04 (w2a) eligible, s:05 (w9a) not
  const r = applyAffinity(st, content, sm(25, 'c:yuki'), NOW);
  assert.equal(r.events.find((e) => e.type === 'note').sentence, 's:04');
  const none = applyAffinity(freshState(), content, sm(25, 'c:yuki'), NOW);
  assert.equal(none.state.meta.affinity['c:yuki'].pending, 1);
  assert.equal(none.events.some((e) => e.type === 'note'), false);
});

test('works with content as plain object and with missing content', () => {
  const plain = { ...content, sentences: Object.fromEntries(content.sentences) };
  const st = seeAll(freshState(), content, 1);
  assert.ok(applyAffinity(st, plain, sm(25), NOW).events.some((e) => e.type === 'note'));
  const r = applyAffinity(st, undefined, sm(25), NOW);
  assert.equal(r.state.meta.affinity['c:tanaka'].pending, 1);
});

test('deterministic and pure', () => {
  const st = seeAll(freshState(), content, 1);
  const a = applyAffinity(st, content, sm(25), NOW);
  const b = applyAffinity(st, content, sm(25), NOW);
  assert.deepEqual(a, b);
  applyAffinity(deepFreeze(st), deepFreeze(makeContent()), deepFreeze(sm(25)), NOW);
});
