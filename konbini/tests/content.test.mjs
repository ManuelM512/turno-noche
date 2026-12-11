import test from 'node:test';
import assert from 'node:assert/strict';
import { fixtureContent, fixtureFetch } from './helpers/fixture.mjs';
import {
  loadContent, buildContent, pickDistractors, usableSentences, sentenceUsable, detectForm, glossKey,
  optionsConflict, particlePool, unitItems,
} from '../js/core/content.js';
import { rngFrom } from '../js/core/rng.js';

const seenOf = (ids) => Object.fromEntries(ids.map((id) => [id, 1]));

test('loadContent: units in order, uniform items, characters', async () => {
  const c = await fixtureContent();
  assert.deepEqual(c.units.map((u) => u.id), ['u01', 'u02', 'u03', 'u04']);
  assert.equal(c.unitById.u03.n, 3);
  for (const it of Object.values(c.items)) {
    assert.ok(['kana', 'vocab', 'kanji', 'grammar'].includes(it.type));
    assert.ok('unit' in it && 'n' in it && typeof it.form === 'string' && typeof it.meaning === 'string');
  }
  const v = c.items['v:食べる'];
  assert.equal(v.type, 'vocab'); assert.equal(v.unit, 'u02'); assert.equal(v.n, 2); assert.equal(v.kana, 'たべる'); assert.equal(v.pos, 'v1');
  assert.equal(c.items['j:休'].type, 'kanji');
  assert.equal(c.items['g:masu'].type, 'grammar');
  assert.equal(c.characters['c:yuki'].name, 'ゆきちゃん');
  assert.deepEqual(c.warnings, []);
});

test('kana take their unit from the unit file, bare characters accepted', async () => {
  const c = await fixtureContent();
  assert.equal(c.items['k:あ'].unit, 'u01');
  assert.equal(c.items['k:お'].unit, 'u01', 'bare "お" in the unit file');
  assert.equal(c.items['k:お'].n, 1);
  assert.equal(c.items['k:ア'].unit, null, 'kana not taught in the course');
  assert.equal(c.items['k:あ'].meaning, 'a');
  assert.deepEqual(c.items['k:あ'].confuse, ['k:お']);
});

test('sentence indexes by grammar and by vocab', async () => {
  const c = await fixtureContent();
  assert.ok(c.sentencesByGrammar['g:wo-objeto'].includes('s:u03-03'));
  assert.ok(c.sentencesByVocab['v:飲む'].includes('s:u03-02'));
  assert.ok(c.sentencesByVocab['v:飲む'].includes('s:u04-05'));
  const s = c.sentences['s:u03-05'];
  assert.deepEqual(s.req.sort(), ['g:masu', 'g:wa-tema', 'g:wo-objeto', 'v:パン', 'v:私', 'v:食べる'].sort());
  assert.equal(s.unit, 'u03');
});

test('presentation order: kana, vocab in file order, kanji after its words, grammar spaced once usable', async () => {
  const c = await fixtureContent();
  assert.deepEqual(unitItems(c, 'u03'), ['v:私', 'g:masu', 'v:パン', 'g:wo-objeto', 'v:ご飯', 'g:wa-tema']);
  const u2 = c.unitById.u02.order;
  assert.ok(u2.indexOf('j:休') > u2.indexOf('v:休む'));
  assert.ok(u2.indexOf('j:水') === u2.indexOf('v:水') + 1);
  const vocabOrder = u2.filter((id) => id.startsWith('v:'));
  assert.deepEqual(vocabOrder, c.unitById.u02.vocab.map((v) => v.id));
  // no two grammar points back to back in u04
  const u4 = c.unitById.u04.order;
  for (let i = 1; i < u4.length; i++) assert.ok(!(u4[i].startsWith('g:') && u4[i - 1].startsWith('g:')));
  // every grammar point has a usable sentence at its position
  const seen = new Set();
  for (const u of c.units) for (const id of u.order) {
    if (id.startsWith('g:')) assert.ok(usableSentences(c, seen, { grammar: id, except: id }).length > 0, id);
    seen.add(id);
  }
});

test('usableSentences / sentenceUsable respect seen items and build data', async () => {
  const c = await fixtureContent();
  const seen = seenOf(['v:水', 'v:飲む', 'g:masu']);
  assert.ok(!sentenceUsable(c.sentences['s:u03-03'], seen), 'を not seen yet');
  assert.ok(sentenceUsable(c.sentences['s:u03-03'], seen, 'g:wo-objeto'));
  assert.deepEqual(usableSentences(c, seen, { grammar: 'g:masu' }).map((s) => s.id), ['s:u03-02']);
  const all = seenOf(Object.keys(c.items));
  const builds = usableSentences(c, all, { grammar: 'g:wo-objeto', build: true }).map((s) => s.id);
  assert.ok(builds.includes('s:u03-05') && !builds.includes('s:u03-03'));
  assert.equal(usableSentences(c, new Set(Object.keys(c.items))).length, Object.keys(c.sentences).length, 'Set works too');
});

test('distractors: same type, never a synonym, homophone or same romaji', async () => {
  const c = await fixtureContent();
  const all = seenOf(Object.keys(c.items));
  for (let i = 0; i < 40; i++) {
    const rng = rngFrom('d', i);
    const ds = pickDistractors(c, c.items['v:水'], { n: 4, field: 'meaning', seen: all, rng });
    assert.ok(!ds.some((d) => d.id === 'v:お冷'), 'お冷 shares the gloss "agua"');
    assert.ok(ds.every((d) => d.type === 'vocab'));
    const ds2 = pickDistractors(c, c.items['v:お冷'], { n: 4, field: 'form', seen: all, rng });
    assert.ok(!ds2.some((d) => d.id === 'v:水'));
    const k = pickDistractors(c, c.items['k:あ'], { n: 3, field: 'romaji', seen: all, rng });
    assert.ok(!k.some((d) => d.ro === 'a'), 'ア would be a second correct romaji');
  }
  assert.ok(optionsConflict(c, c.items['k:あ'], c.items['k:ア'], 'romaji'));
  assert.equal(glossKey('Agua (fría)'), 'agua');
});

test('distractors prefer seen items and similar part of speech', async () => {
  const c = await fixtureContent();
  const seen = seenOf(['v:食べる', 'v:飲む', 'v:見る', 'v:休む', 'v:水', 'v:火']);
  const ds = pickDistractors(c, c.items['v:食べる'], { n: 3, field: 'meaning', seen, rng: rngFrom('x') });
  assert.deepEqual(ds.map((d) => d.id).sort(), ['v:休む', 'v:見る', 'v:飲む'].sort());
  const ds2 = pickDistractors(c, c.items['v:水'], { n: 3, field: 'meaning', seen: seenOf(['v:水', 'v:火', 'v:木']), rng: rngFrom('y') });
  assert.ok(ds2.slice(0, 2).every((d) => ['v:火', 'v:木'].includes(d.id)), 'seen first');
});

test('detectForm finds the conjugation of a grammar token', async () => {
  const c = await fixtureContent();
  assert.equal(detectForm(c.items['v:食べる'], '食べます'), 'masu');
  assert.equal(detectForm(c.items['v:待つ'], '待って'), 'te');
  assert.equal(detectForm(c.items['v:食べる'], '食べる'), null);
  assert.ok(c.conjForms['g:te-kudasai'].some((x) => x.vid === 'v:飲む' && x.form === 'te'));
});

test('particle pool grows with the units and has fallbacks', async () => {
  const c = await fixtureContent();
  const p3 = particlePool(c, 3);
  assert.ok(p3.includes('を') && p3.includes('は'));
  assert.ok(p3.length >= 4);
});

test('broken references are reported and such sentences never become usable', () => {
  const c = buildContent({
    kana: [], characters: [],
    units: [{ id: 'u01', n: 1, vocab: [{ id: 'v:a', jp: 'あ', kana: 'あ', es: ['a'], pos: 'n' }],
      sentences: [{ id: 's:1', jp: 'あい', es: 'x', tokens: [{ t: 'あ', v: 'v:a' }, { t: 'い', v: 'v:missing' }] }] }],
  });
  assert.ok(c.warnings.some((w) => w.includes('v:missing')));
  assert.ok(!sentenceUsable(c.sentences['s:1'], seenOf(['v:a', 'v:missing'])));
});

test('loadContent uses unit file paths from the index', async () => {
  const asked = [];
  const c = await loadContent(async (p) => { asked.push(p); return fixtureFetch(p); });
  assert.ok(asked.includes('data/units/u02.json'));
  assert.equal(c.units.length, 4);
});
