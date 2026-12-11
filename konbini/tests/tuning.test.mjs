// Tuning pass: data conventions (〜, vs nouns, split tokens), particle exclusions, same-night
// grammar, placement spread, shared review boards and synonym safety (fixture + real data).
import test from 'node:test';
import assert from 'node:assert/strict';
import { fixtureContent } from './helpers/fixture.mjs';
import { realContent } from './helpers/realdata.mjs';
import { defaultState } from '../js/core/store.js';
import * as E from '../js/core/engine.js';
import {
  buildContent, stripDeco, conjBase, particleConflict, sentenceUsable, glossesOverlap, sharesGloss,
  pickDistractors,
} from '../js/core/content.js';
import { review, newCard } from '../js/core/srs.js';
import { dueCards } from '../js/core/scheduler.js';

const DAY = 86400000;
const NOW = new Date(2026, 5, 10, 21, 0).getTime();
const tok = (t, r, extra = {}) => ({ t, r, ...extra });

function course() {
  return buildContent({
    kana: [], characters: [],
    units: [
      {
        id: 'u01', n: 1, title: 'Primera',
        vocab: [
          { id: 'v:べんきょう', jp: 'べんきょう', kana: 'べんきょう', es: ['estudio', 'estudiar'], pos: 'vs' },
          { id: 'v:いく', jp: '行く', kana: 'いく', es: ['ir'], pos: 'v5' },
          { id: 'v:たべる', jp: '食べる', kana: 'たべる', es: ['comer'], pos: 'v1' },
          { id: 'v:じん', jp: '〜人', kana: 'じん', es: ['persona de (nacionalidad)'], pos: 'n' },
          { id: 'v:にほん', jp: '日本', kana: 'にほん', es: ['Japón'], pos: 'n' },
          { id: 'v:わたし', jp: '私', kana: 'わたし', es: ['yo'], pos: 'pn' },
          { id: 'v:がっこう', jp: '学校', kana: 'がっこう', es: ['escuela'], pos: 'n' },
        ],
        grammar: [
          { id: 'g:masu', title: 'ます', pattern: '[verbo]ます', explain: 'Cortés.' },
          { id: 'g:ni-dest', title: 'に destino', pattern: '[lugar]に', explain: 'Destino.' },
          { id: 'g:he-dest', title: 'へ destino', pattern: '[lugar]へ', explain: 'Dirección.' },
          { id: 'g:wa-tema', title: 'は tema', pattern: '[x]は', explain: 'Tema.' },
        ],
        sentences: [
          // split writing: stem token (v) + ending token (g)
          { id: 's:1', jp: '学校に行きます。', es: 'Voy a la escuela.',
            tokens: [tok('学校', 'がっこう', { v: 'v:がっこう' }), tok('に', 'に', { g: 'g:ni-dest' }), tok('行き', 'いき', { v: 'v:いく' }), tok('ます', 'ます', { g: 'g:masu' }), { t: '。', x: true }],
            g: ['g:ni-dest', 'g:masu'] },
          // single-token writing of the same pattern
          { id: 's:2', jp: '食べます。', es: 'Como.', tokens: [tok('食べます', 'たべます', { v: 'v:たべる', g: 'g:masu' }), { t: '。', x: true }], g: ['g:masu'] },
          { id: 's:3', jp: '私は日本人です。', es: 'Soy japonés.',
            tokens: [tok('私', 'わたし', { v: 'v:わたし' }), tok('は', 'は', { g: 'g:wa-tema' }), tok('日本', 'にほん', { v: 'v:にほん' }), tok('人', 'じん', { v: 'v:じん' }), tok('です', 'です'), { t: '。', x: true }],
            g: ['g:wa-tema'] },
        ],
      },
      { id: 'u02', n: 2, title: 'Segunda', vocab: [{ id: 'v:みず', jp: '水', kana: 'みず', es: ['agua'], pos: 'n' }], grammar: [{ id: 'g:later', title: 'después', pattern: 'x', explain: 'x' }] },
    ],
  });
}

function seenAll(c, extra = {}) {
  const st = defaultState(NOW);
  for (const id of c.unitById.u01.order) { st.seen[id] = NOW; st.cards[id + '|r'] = { ...review(newCard(), 3, NOW - DAY), s: 30, due: NOW + 9 * DAY }; }
  Object.assign(st.seen, extra);
  return st;
}

test('(a) a leading 〜 is never typed: the target and its alternates compare without it', () => {
  assert.equal(stripDeco('〜人'), '人');
  assert.equal(stripDeco('～さん'), 'さん');
  assert.equal(stripDeco('人'), '人');
  const c = course();
  const t = E.buildExerciseTask(seenAll(c), c, 'v:じん|p', 'type-kana', { caps: { keyboard: true } });
  assert.ok(t, 'type-kana runs for a 〜 word');
  assert.equal(t.data.target.jp, '人');
  assert.ok(t.data.target.alts.every((a) => !/^[〜～]/.test(a)));
});

test('(b) vs nouns conjugate with する appended and show 「…（する）」', () => {
  const c = course();
  const b = conjBase(c.items['v:べんきょう']);
  assert.deepEqual([b.jp, b.kana, b.suru, b.label], ['べんきょうする', 'べんきょうする', true, 'べんきょう（する）']);
  assert.equal(conjBase(c.items['v:にほん']), null, 'plain nouns do not conjugate');
  const t = E.buildExerciseTask(seenAll(c), c, 'v:べんきょう|p', 'conjugate', { caps: { keyboard: true } });
  assert.ok(t);
  assert.equal(t.data.word.jp, 'べんきょう（する）');
  assert.deepEqual(t.data.word.base, { jp: 'べんきょうする', kana: 'べんきょうする' });
  assert.ok(t.data.target.jp.startsWith('べんきょう') && t.data.target.jp !== 'べんきょうする');
});

test('(c) split stem + ending tokens: the ending token is blanked; both writings cloze', () => {
  const c = course();
  const hits = c.conjForms['g:masu'];
  assert.ok(hits.some((h) => h.sid === 's:1' && h.stem === 2 && h.form), 'split writing detected');
  assert.ok(hits.some((h) => h.sid === 's:2' && h.stem === undefined), 'single-token writing detected');
  const st = seenAll(c);
  const blanks = new Set();
  for (let i = 0; i < 30; i++) {
    const t = E.buildExerciseTask(st, c, 'g:masu|r', 'cloze', { seed: 'c' + i });
    assert.ok(t, 'cloze runs');
    const toks = t.data.sentence.tokens;
    assert.ok(toks[t.data.blank].blank);
    blanks.add(t.sentenceId);
    if (t.sentenceId === 's:1') {
      assert.equal(t.data.blank, 3, 'the ます token, not the stem');
      assert.equal(toks[2].t, '行き', 'the stem stays on screen');
      assert.equal(t.data.options[t.data.answer].text, 'ます');
      for (const o of t.data.options) assert.ok(!o.text.startsWith('行'), `distractors are endings too: ${o.text}`);
    } else assert.equal(t.data.blank, 0);
  }
  assert.deepEqual([...blanks].sort(), ['s:1', 's:2']);
});

test('particle cloze never offers a particle that would also be right; falls back otherwise', () => {
  assert.ok(particleConflict('に', 'へ') && particleConflict('は', 'が') && particleConflict('は', 'も'));
  assert.ok(particleConflict('から', 'ので') && particleConflict('ね', 'よ') && particleConflict('と', 'や'));
  assert.ok(!particleConflict('に', 'を') && !particleConflict('は', 'を'));
  const c = course();
  const st = seenAll(c);
  for (let i = 0; i < 20; i++) {
    const t = E.buildExerciseTask(st, c, 'g:ni-dest|r', 'cloze', { seed: 'p' + i });
    if (!t) continue;
    assert.ok(!t.data.options.includes('へ'), t.data.options.join(' '));
  }
});

test('grammar sentences: other grammar of the same night is enough, a later night is not', () => {
  const c = course();
  const seen = { 'v:がっこう': 1, 'v:いく': 1, 'g:ni-dest': 1 };
  const s1 = c.sentences['s:1'];
  assert.ok(!sentenceUsable(s1, seen, 'g:ni-dest'), 'strict: masu not introduced');
  assert.ok(sentenceUsable(s1, seen, 'g:ni-dest', 'u01'), 'lenient: masu is grammar of the same night');
  assert.ok(!sentenceUsable({ ...s1, gramUnits: { ...s1.gramUnits, 'g:masu': 'u02' } }, seen, 'g:ni-dest', 'u01'));
});

test('placement spreads seeded cards over ~60 days; dueCount reports them apart', async () => {
  const c = await fixtureContent();
  const st = E.applyPlacement(defaultState(NOW), c, 'u03', NOW).state;
  const seeded = Object.values(st.cards).filter((x) => x.seeded);
  assert.ok(seeded.length > 10);
  const days = seeded.map((x) => (x.due - NOW) / DAY);
  assert.ok(Math.min(...days) >= 1 && Math.max(...days) <= 60);
  assert.ok(Math.max(...days) - Math.min(...days) > 20, 'spread, not a wall');
  const later = NOW + 61 * DAY;
  const dc = E.dueCount(st, later);
  assert.equal(dc.count, 0);
  assert.ok(dc.seeded > 10);
  // at most 4 seeded per turn, and the first review clears the flag
  const r = E.startTurn(st, c, later, { seed: 's', mode: 'review' });
  const seededSlots = r.state.turn.queue.filter((x) => x.cardId && st.cards[x.cardId] && st.cards[x.cardId].seeded);
  assert.ok(seededSlots.length <= 4);
});

test('review-pairs: one board grades each card from outcome.missed; misses come back as retries', async () => {
  const c = await fixtureContent();
  const st = defaultState(NOW - 10 * DAY);
  for (const uid of ['u01', 'u02']) for (const id of c.unitById[uid].order) {
    st.seen[id] = NOW - 10 * DAY;
    st.cards[id + '|r'] = { ...review(newCard(), 3, NOW - 10 * DAY), due: NOW - DAY };
  }
  for (const uid of ['u01', 'u02']) st.units[uid] = { episodeDone: true, testedOut: false, completedAt: NOW };
  let s = E.startTurn(st, c, NOW, { seed: 'rp', mode: 'review', size: 6 }).state;
  let t = E.currentTask(s);
  while (t && t.phase !== 'review-pairs') { s = E.submit(s, c, { correct: true, n: t.n }, NOW).state; t = E.currentTask(s); }
  assert.ok(t, 'a shared board was scheduled');
  assert.equal(t.kind, 'pairs');
  assert.equal(t.cardId, null);
  assert.equal(t.cards.length, t.items.length);
  assert.ok(t.items.length >= 3 && t.items.length <= 5);
  assert.equal(t.data.left.length, t.data.right.length);
  const miss = t.items[0];
  const r = E.submit(s, c, { correct: false, missed: [miss], n: t.n }, NOW + 1000);
  const log = r.state.turn.log.at(-1);
  assert.equal(log.grades[t.cards[0]], 1);
  for (const cid of t.cards.slice(1)) assert.equal(log.grades[cid], 3);
  assert.ok(r.state.turn.queue.some((x) => x.phase === 'retry' && x.itemId === miss));
  for (const cid of t.cards) assert.equal(r.state.cards[cid].lk, 'pairs');
});

test('synonyms: glosses overlap equal or as whole words, never as substrings', () => {
  assert.ok(glossesOverlap('mucho', 'mucho muchos'));
  assert.ok(glossesOverlap('agua', 'agua fria'));
  assert.ok(!glossesOverlap('frio', 'agua fria'));
  assert.ok(!glossesOverlap('sol', 'soltero'));
});

test('real data: distractors, boards and prompts are synonym-safe', async () => {
  const c = await realContent();
  const items = [...c.itemsByType.vocab, ...c.itemsByType.kanji].filter((it) => it.unit);
  let few = 0;
  for (const it of items) {
    for (const field of ['meaning', 'form']) {
      const d = pickDistractors(c, it, { field, n: 3 });
      for (const x of d) assert.ok(!sharesGloss(c, it, x), `${it.id} vs ${x.id}`);
      if (d.length < 2) few++;
    }
  }
  assert.equal(few, 0, 'every target has at least two legal distractors');
  for (const [a, b] of [['v:あさ', 'v:あした'], ['v:さむい', 'v:つめたい'], ['v:だれ', 'v:どなた'], ['v:ある', 'v:いる'], ['v:あげる', 'v:くれる']]) {
    assert.ok(c.synonyms[a].includes(b), `${a} ~ ${b}`);
    assert.ok(c.cues[a].needed && c.cues[b].needed);
    assert.notEqual(c.cues[a].text, c.cues[b].text, `${a} and ${b} prompts tell them apart`);
  }
  // no two items that share a gloss end up with the same prompt
  for (const [id, syn] of Object.entries(c.synonyms)) for (const o of syn) assert.notEqual(c.cues[id].text, c.cues[o].text, `${id} / ${o}`);
  // a meaning prompt for a shared gloss carries the disambiguation
  const st = defaultState(NOW);
  for (const it of items) st.seen[it.id] = NOW;
  const t = E.buildExerciseTask(st, c, 'v:あさ|p', 'mc-form', { seed: 'x' });
  assert.equal(t.data.prompt.cue, c.cues['v:あさ'].text);
  assert.equal(t.data.prompt.disambiguated, true);
  for (const o of t.data.options) assert.notEqual(o, 'あした');
  // pairs boards: no two pairs share a gloss
  const words = c.itemsByType.vocab.filter((x) => x.unit);
  for (let i = 0; i < 40; i++) {
    const pick = words.filter((_, j) => (j * 7 + i) % 41 === 0).slice(0, 5);
    if (pick.length < 3) continue;
    const s2 = defaultState(NOW);
    for (const it of items) s2.seen[it.id] = NOW - DAY;
    for (const it of pick) s2.cards[it.id + '|r'] = { ...review(newCard(), 3, NOW - 5 * DAY), due: NOW - DAY };
    const tb = E.buildExerciseTask(s2, c, pick[0].id + '|r', 'pairs', { seed: 'b' + i });
    if (!tb) continue;
    const ids = tb.data.left.map((l) => l.id).filter(Boolean);
    for (let a = 0; a < ids.length; a++) for (let b = a + 1; b < ids.length; b++) {
      assert.ok(!sharesGloss(c, c.items[ids[a]], c.items[ids[b]]), `${ids[a]} / ${ids[b]}`);
    }
  }
});

test('real data: typing another course word with the same meaning is a free retry', async () => {
  const c = await realContent();
  const st = defaultState(NOW);
  for (const it of Object.values(c.items)) st.seen[it.id] = NOW;
  const t = E.buildExerciseTask(st, c, 'v:あさ|p', 'type-kana', { caps: { keyboard: true } });
  assert.ok(t);
  assert.ok(t.data.synonyms.some((x) => x.id === 'v:あした'));
  const hit = E.checkSynonym(t, 'あした');
  assert.equal(hit.near, 'synonym');
  assert.equal(hit.itemId, 'v:あした');
  assert.match(hit.message, /También significa eso; acá busco otra palabra/);
  assert.equal(E.checkSynonym(t, 'あさ'), null, 'the right answer is not a synonym hit');
  assert.equal(E.checkSynonym(t, 'ねこ'), null, 'a plain mistake is not a synonym hit');
});

test('real data: translate-pick options never differ only by wording', async () => {
  const c = await realContent();
  const st = defaultState(NOW);
  for (const it of Object.values(c.items)) st.seen[it.id] = NOW;
  const bag = (x) => x.toLowerCase().replace(/[^a-záéíóúñü0-9 ]/g, ' ').split(/\s+/).filter(Boolean).sort().join(' ');
  let built = 0;
  for (const g of c.itemsByType.grammar.slice(0, 60)) {
    const t = E.buildExerciseTask(st, c, g.id + '|r', 'translate-pick', { seed: g.id });
    if (!t) continue;
    built++;
    const keys = t.data.options.map((o) => bag(typeof o === 'string' ? o : o.text || o.es || ''));
    assert.equal(new Set(keys).size, keys.length, keys.join(' | '));
  }
  assert.ok(built > 20);
});

test('real data: due cards on a 30-day run are never unknown items', async () => {
  const c = await realContent();
  const st = defaultState(NOW);
  st.cards['v:nope|r'] = { ...newCard(), state: 'review', s: 1, due: 0, last: 1 };
  assert.equal(dueCards(st, c, NOW).length, 0);
});

test('kanji: look-alike glyphs outside the course serve as wrong options; single kanji skip kanji-parts', () => {
  const c = buildContent({
    kana: [], characters: [],
    units: [
      { id: 'u01', n: 1, vocab: [{ id: 'v:大きい', jp: '大きい', kana: 'おおきい', es: ['grande'], pos: 'adj-i' }, { id: 'v:木', jp: '木', kana: 'き', es: ['árbol'], pos: 'n' }],
        kanji: [
          { id: 'j:大', ch: '大', es: ['grande'], layout: 'single', parts: [{ p: '大', es: 'grande' }], words: ['v:大きい'], confuse: ['犬', 'j:太', '大'] },
          { id: 'j:木', ch: '木', es: ['árbol'], layout: 'single', parts: [{ p: '木', es: 'árbol' }], words: ['v:木'], confuse: [] },
        ] },
      { id: 'u02', n: 2, vocab: [{ id: 'v:大学', jp: '大学', kana: 'だいがく', es: ['universidad'], pos: 'n' }] },
    ],
  });
  assert.deepEqual(c.items['j:大'].lookalikes, [{ ch: '犬', id: null }, { ch: '太', id: null }]);
  const st = defaultState(NOW);
  for (const id of ['v:大きい', 'v:木', 'j:大', 'j:木']) st.seen[id] = NOW;
  for (const kind of ['trucha', 'mc-form']) {
    const t = E.buildExerciseTask(st, c, 'j:大|p', kind, { seed: kind });
    assert.ok(t, kind);
    const texts = t.data.options.map((o) => o.text);
    assert.ok(texts.includes('大') && texts.includes('犬'), `${kind}: ${texts}`);
    assert.equal(new Set(texts).size, texts.length);
    assert.equal(texts[t.data.answer], '大');
  }
  assert.equal(E.buildExerciseTask(st, c, 'j:大|p', 'kanji-parts', {}), null, 'one part: no kanji-parts');
  assert.ok(!E.runnableKinds(st, c, 'j:大|p', { keyboard: true }).includes('kanji-parts'));
  // every course word that writes the kanji, any unit, in course order
  assert.deepEqual(c.kanjiWords['j:大'].map((w) => [w.id, w.unit]), [['v:大きい', 'u01'], ['v:大学', 'u02']]);
});
