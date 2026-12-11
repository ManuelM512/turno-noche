// Sala de descanso: pure logic of the four games (js/descanso/*), on the real course data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { realContent } from './helpers/realdata.mjs';
import { rngFrom } from '../js/core/rng.js';
import { defaultState, migrate } from '../js/core/store.js';
import { ensureDailyQuests } from '../js/core/quests.js';
import { sharesGloss } from '../js/core/content.js';
import { at } from './_fixtures.mjs';
import {
  GAMES, kanjiPool, availability, descansoOf, recordPlay, todayResult, getPuzzle, setPuzzle, dailyRng,
} from '../js/descanso/common.js';
import { markGuess, evaluate, pickWord, mergeKeyStates, kanaChallenge } from '../js/descanso/kanji.js';
import { generateBoard, verifyBoard, tilePool, countPartitions, featuresOf } from '../js/descanso/conexiones.js';
import { CATEGORIES } from '../js/descanso/categories.js';
import { lastKana, firstKana, buildDict, newGame, judgeWord, playWord, tenchoMove, tenchoOpen, chainLength, MAX_PROVISIONAL } from '../js/descanso/shiritori.js';
import { numberJa, priceJa, makeQuestion, availableTypes } from '../js/descanso/pico.js';
import { applyFinish } from '../js/descanso/finish.js';

const content = await realContent();

/** The first `n` vocabulary words of the course (plus the kana and kanji of their nights) as `seen`. */
function seenFirst(n) {
  const seen = {};
  const vocab = content.itemsByType.vocab.slice(0, n);
  for (const v of vocab) seen[v.id] = 1;
  const maxN = vocab.length ? vocab[vocab.length - 1].n : 0;
  for (const it of Object.values(content.items)) if ((it.type === 'kana' || it.type === 'kanji') && it.n != null && it.n <= maxN) seen[it.id] = 1;
  return seen;
}

// ------------------------------------------------------------------------------ data
test('categories: every id exists in the course', () => {
  for (const c of CATEGORIES) {
    const missing = c.ids.filter((id) => !content.items[id]);
    assert.deepEqual(missing, [], `${c.label}: ${missing}`);
    assert.ok(c.ids.length >= 4, `${c.label} has at least 4 words`);
  }
});

// ------------------------------------------------------------------------------ kanji del día
test('markGuess: repeated kana are counted, greens first', () => {
  assert.deepEqual(markGuess('かかな', 'ななか'), ['near', 'miss', 'near']);
  assert.deepEqual(markGuess('いいえ', 'いえい'), ['hit', 'near', 'near']);
  assert.deepEqual(markGuess('いえお', 'いいい'), ['hit', 'miss', 'miss']);
  assert.deepEqual(markGuess('ささみ', 'ささみ'), ['hit', 'hit', 'hit']);
  // two copies guessed, one in the secret: only one is marked
  assert.deepEqual(markGuess('ねこす', 'ここて'), ['miss', 'hit', 'miss']);
  assert.deepEqual(markGuess('ねこす', 'こここ'), ['miss', 'hit', 'miss']);
  assert.deepEqual(markGuess('こねこ', 'ここね'), ['hit', 'near', 'near']);
  assert.deepEqual(markGuess('あいうえ', 'いあいあ'), ['near', 'near', 'miss', 'miss']);
});

test('markGuess: lengths and keyboard memory', () => {
  for (let i = 0; i < 200; i++) {
    const r = rngFrom('mg', i);
    const kana = Array.from('あいうえおかきくけこ');
    const L = 3 + r.int(3);
    const s = Array.from({ length: L }, () => r.pick(kana)).join('');
    const g = Array.from({ length: L }, () => r.pick(kana)).join('');
    const m = markGuess(s, g);
    assert.equal(m.length, L);
    // never more marks than copies of the kana in the secret
    for (const c of new Set(Array.from(g))) {
      const marked = Array.from(g).filter((x, k) => x === c && m[k] !== 'miss').length;
      assert.ok(marked <= Array.from(s).filter((x) => x === c).length);
    }
  }
  const k1 = mergeKeyStates({}, 'ねこ', ['miss', 'near']);
  const k2 = mergeKeyStates(k1, 'こね', ['hit', 'miss']);
  assert.deepEqual(k2, { ね: 'miss', こ: 'hit' });
  const ev = evaluate('ねこ', ['いぬ', 'ねこ']);
  assert.ok(ev.won && ev.over && ev.tries === 2);
  assert.ok(evaluate('ねこ', Array(6).fill('いぬ')).over);
});

test('kanji del día: the daily word is stable per save and day, varies across days', () => {
  const seen = seenFirst(400);
  const st = defaultState(at(2026, 5, 1));
  const now = at(2026, 5, 2, 12);
  const pool = kanjiPool(content, seen);
  assert.ok(pool.length >= 30, 'a 400-word save opens the full game: ' + pool.length);
  for (const p of pool) assert.ok(p.chars.length >= 3 && p.chars.length <= 5);
  const a = pickWord(content, seen, dailyRng('kanji', now, st));
  const b = pickWord(content, seen, dailyRng('kanji', at(2026, 5, 2, 23), st));
  assert.equal(a.id, b.id, 'same day, same word');
  const words = new Set();
  for (let d = 1; d <= 30; d++) words.add(pickWord(content, seen, dailyRng('kanji', at(2026, 6, d, 12), st)).id);
  assert.ok(words.size >= 20, 'different words on different days: ' + words.size);
  const other = defaultState(at(2026, 5, 9));
  const diff = new Set();
  for (let d = 1; d <= 10; d++) diff.add(pickWord(content, seen, dailyRng('kanji', at(2026, 6, d, 12), other)).id !== pickWord(content, seen, dailyRng('kanji', at(2026, 6, d, 12), st)).id);
  assert.ok(diff.has(true), 'another save gets another word');
  // game day rolls over at 04:00
  assert.equal(pickWord(content, seen, dailyRng('kanji', at(2026, 5, 3, 3), st)).id, a.id, '03:00 still belongs to the previous game day');
});

test('kanji del día: small pools fall back to the kana variant', () => {
  const seen = seenFirst(30);
  assert.ok(kanjiPool(content, seen).length < 30);
  const ch = kanaChallenge(content, seen, rngFrom('kc', 1));
  assert.ok(ch && ch.options.length === 4 && ch.options.includes(ch.target));
  assert.equal(new Set(ch.options.map((k) => k.ro)).size, 4);
  for (const k of ch.options) assert.ok(seen[k.id]);
});

// ------------------------------------------------------------------------------ conexiones
test('conexiones: boards over many seeds have exactly one partition (real data)', () => {
  const report = { boards: 0, fallback: 0, nulls: 0, byType: {} };
  for (const [vocabN, size, seeds] of [[60, 4, 80], [120, 4, 80], [300, 4, 80], [1500, 4, 80], [24, 3, 40], [40, 3, 40], [150, 3, 40]]) {
    const seen = seenFirst(vocabN);
    for (let i = 0; i < seeds; i++) {
      const g = generateBoard(content, seen, rngFrom('cx', vocabN, size, i), { size });
      if (!g) { report.nulls++; report.nullCfg = (report.nullCfg || []).concat(`${vocabN}/${size}/${i}`); continue; }
      report.boards++;
      if (g.fallback) report.fallback++;
      const b = g.board;
      assert.equal(b.size, size);
      assert.equal(b.ids.length, size * size);
      assert.equal(new Set(b.ids).size, b.ids.length, 'distinct tiles');
      assert.equal(new Set(b.ids.map((id) => content.items[id].jp)).size, b.ids.length, 'distinct words');
      for (const id of b.ids) assert.ok(seen[id], 'tile not seen: ' + id);
      const v = verifyBoard(b, content, seen);
      assert.ok(v.ok, `board ${vocabN}/${size}/${i}: partitions=${v.partitions}`);
      assert.equal(v.partitions, 1);
      for (const grp of b.groups) {
        assert.equal(grp.ids.length, size);
        for (const id of grp.ids) {
          // no tile fits a second group of its own board
          const fits = b.groups.filter((h) => featuresOf(content.items[id], content, seen).some((f) => f.key === h.key));
          assert.deepEqual(fits.map((h) => h.key), [grp.key]);
        }
        report.byType[grp.type] = (report.byType[grp.type] || 0) + 1;
      }
    }
  }
  console.log('conexiones', JSON.stringify(report));
  assert.equal(report.nulls, 0, 'every board generates from 24 words (3x3) / 60 words (4x4): ' + JSON.stringify(report.nullCfg));
  assert.ok(report.boards >= 400, 'most boards generate: ' + report.boards);
  assert.ok(report.fallback / report.boards < 0.1, 'fallback is rare');
});

test('conexiones: countPartitions finds a second partition when one exists', () => {
  // 4 tiles, two ways to split into pairs: {0,1}{2,3} via a,b and {0,2}{1,3} via c,d
  const keys = [['a', 'c'], ['a', 'd'], ['b', 'c'], ['b', 'd']];
  assert.equal(countPartitions(keys, 2), 2);
  assert.equal(countPartitions([['a'], ['a'], ['b'], ['b']], 2), 1);
  assert.equal(countPartitions([['a'], ['a'], ['a'], ['b']], 2), 0);
  // the same grouping reachable through two keys is counted once
  assert.equal(countPartitions([['a', 'x'], ['a', 'x'], ['b'], ['b']], 2), 1);
});

test('conexiones: tampering with a board is detected', () => {
  const seen = seenFirst(300);
  const g = generateBoard(content, seen, rngFrom('tamper', 1), { size: 4 });
  assert.ok(verifyBoard(g.board, content, seen).ok);
  const bad = { ...g.board, groups: g.board.groups.map((x) => ({ ...x })) };
  bad.groups[0] = { ...bad.groups[0], key: bad.groups[1].key };
  assert.ok(!verifyBoard(bad, content, seen).ok);
  assert.ok(tilePool(content, seen).length > 100);
});

// ------------------------------------------------------------------------------ shiritori
test('shiritori: the last kana rules', () => {
  assert.equal(lastKana('しゃ'), 'や');
  assert.equal(lastKana('ちきゅう'), 'う');
  assert.equal(lastKana('じゅ'), 'ゆ');
  assert.equal(lastKana('きょ'), 'よ');
  assert.equal(lastKana('ビール'), 'る');
  assert.equal(lastKana('ケーキ'), 'き');
  assert.equal(lastKana('ノー'), 'お');
  assert.equal(lastKana('すーぷー'), 'う');
  assert.equal(lastKana('コーヒー'), 'い');
  assert.equal(lastKana('きゃー'), 'あ');
  assert.equal(lastKana('ラーメン'), 'ん');
  assert.equal(lastKana('にっぽん'), 'ん');
  assert.equal(lastKana('がっこう'), 'う');
  assert.equal(lastKana('いっ'), 'い');
  assert.equal(lastKana('パン'), 'ん');
  assert.equal(lastKana('すし'), 'し');
  assert.equal(lastKana('ちゃ'), 'や');
  assert.equal(lastKana('ふぁ'), 'あ');
  assert.equal(lastKana(''), null);
  assert.equal(firstKana('ねこ'), 'ね');
  assert.equal(firstKana('ネコ'), 'ね');
});

test('shiritori: judging the player word', () => {
  const seen = seenFirst(120);
  const dict = buildDict(content, seen);
  let g = newGame();
  const a = judgeWord(dict, g, 'すし');
  assert.ok(a.ok && a.kind === 'course');
  g = playWord(g, a, 'you');
  assert.equal(g.needed, 'し');
  assert.equal(judgeWord(dict, g, 'ねこ').reason, 'wrong-start');
  assert.equal(judgeWord(dict, g, 'し').reason, 'short');
  assert.equal(judgeWord(dict, g, 'shi').reason, 'no-kana');
  assert.equal(judgeWord(dict, g, '').reason, 'empty');
  const b = judgeWord(dict, g, 'しお');
  assert.ok(b.ok);
  g = playWord(g, b, 'tencho');
  assert.equal(judgeWord(dict, { ...g, needed: 'す' }, 'すし').reason, 'repeat');
  // provisional words: at most two per game
  let h = { ...newGame(), needed: 'ぬ' };
  const p1 = judgeWord(dict, h, 'ぬぬぬぬ');
  assert.ok(p1.ok && p1.kind === 'provisional' && !p1.endsN);
  h = playWord(h, p1, 'you');
  const p2 = judgeWord(dict, h, 'ぬぬぬ');
  assert.ok(p2.ok && p2.kind === 'provisional' && p2.endsN === false);
  h = playWord({ ...h, needed: 'ぬ' }, p2, 'you');
  assert.equal(h.provisional, MAX_PROVISIONAL);
  assert.equal(judgeWord(dict, { ...h, needed: 'ぬ' }, 'ぬぬぬぬぬ').reason, 'unknown');
  // ending in ん loses
  const n = judgeWord(dict, { ...newGame(), needed: 'ぱ' }, 'ぱん');
  assert.ok(n.ok && n.endsN);
  const lost = playWord({ ...newGame(), needed: 'ぱ' }, n, 'you');
  assert.ok(lost.over && lost.outcome === 'lose');
  assert.equal(chainLength(lost), 0);
  // katakana typed as hiragana is the same word
  assert.ok(buildDict(content, seenFirst(200)).all.has('こーひー'));
});

test('shiritori: 店長 never repeats, never ends in ん, only uses seen words, and can be beaten', () => {
  const seen = seenFirst(250);
  const dict = buildDict(content, seen);
  const seenKeys = new Set(dict.mine.map((c) => c.key));
  let wins = 0;
  let total = 0;
  const lengths = [];
  for (let i = 0; i < 120; i++) {
    const rng = rngFrom('sh', i);
    let g = newGame();
    const open = tenchoOpen(dict, rng);
    g = playWord(g, { key: open.key, kind: 'course', item: open.item, endsN: false }, 'tencho');
    // a greedy, imperfect player: replies with any seen word that fits and does not end in ん
    for (let turn = 0; turn < 80 && !g.over; turn++) {
      const used = new Set(g.words.map((w) => w.key));
      const mine = dict.mine.filter((c) => c.first === g.needed && !used.has(c.key) && c.last !== 'ん');
      if (!mine.length) { g = { ...g, over: true, outcome: 'lose' }; break; }
      const pick = rng.pick(mine);
      g = playWord(g, { key: pick.key, kind: 'course', item: pick.item, endsN: false }, 'you');
      const mv = tenchoMove(dict, g, rng);
      if (mv.giveUp) { g = { ...g, over: true, outcome: 'win' }; break; }
      assert.ok(seenKeys.has(mv.key), 'seen word');
      assert.ok(!used.has(mv.key) && !g.words.some((w) => w.key === mv.key), 'no repeat');
      assert.notEqual(lastKana(mv.key), 'ん');
      assert.equal(firstKana(mv.key), g.needed);
      g = playWord(g, { key: mv.key, kind: 'course', item: mv.item, endsN: false }, 'tencho');
    }
    total++;
    if (g.outcome === 'win') wins++;
    lengths.push(chainLength(g));
  }
  console.log('shiritori', JSON.stringify({ games: total, playerWins: wins, avgChain: lengths.reduce((a, b) => a + b, 0) / lengths.length }));
  assert.ok(wins > total * 0.2, 'he is beatable: ' + wins + '/' + total);
});

// ------------------------------------------------------------------------------ hora pico
test('hora pico: number readings', () => {
  assert.deepEqual(numberJa(350), { kanji: '三百五十', kana: 'さんびゃくごじゅう' });
  assert.equal(numberJa(600).kana, 'ろっぴゃく');
  assert.equal(numberJa(800).kana, 'はっぴゃく');
  assert.equal(numberJa(3000).kana, 'さんぜん');
  assert.equal(numberJa(8000).kana, 'はっせん');
  assert.equal(numberJa(1000).kanji, '千');
  assert.equal(numberJa(110).kanji, '百十');
  assert.equal(priceJa(100).kana, 'ひゃくえん');
  assert.equal(priceJa(4).kana, 'よえん');
  assert.equal(priceJa(1480).kanji, '千四百八十円');
  assert.equal(priceJa(1480).kana, 'せんよんひゃくはちじゅうえん');
});

test('hora pico: questions use only seen items, one correct option, no shared glosses', () => {
  const kinds = new Set();
  for (const n of [6, 40, 130, 300, 600]) {
    const seen = seenFirst(n);
    const rng = rngFrom('pq', n);
    assert.ok(Object.values(availableTypes(content, seen)).some(Boolean));
    for (let i = 0; i < 150; i++) {
      const q = makeQuestion(content, seen, rng, {});
      assert.ok(q, 'a question exists');
      kinds.add(q.type);
      assert.equal(q.options.length, 3);
      assert.equal(new Set(q.options.map((o) => o.text)).size, 3, 'options distinct: ' + JSON.stringify(q));
      assert.ok(q.options[q.answer]);
      if (q.type !== 'price') assert.ok(seen[q.itemId], 'seen item ' + q.itemId);
      if (q.type === 'meaning') {
        const item = content.items[q.itemId];
        for (const [j, o] of q.options.entries()) {
          if (j === q.answer) continue;
          const other = content.itemsByType.vocab.find((v) => seen[v.id] && v.es[0] === o.text);
          assert.ok(other, 'distractor is a seen word');
          assert.ok(!sharesGloss(content, item, other), `${item.id} vs ${other.id}`);
        }
      }
      if (q.type === 'price') {
        const value = Number(q.options[q.answer].text.slice(1));
        assert.equal(priceJa(value).kana, q.prompt.reading);
      }
    }
  }
  assert.ok(kinds.has('kana') && kinds.has('meaning') && kinds.has('price') && kinds.has('kanjiword'), [...kinds].join());
});

test('hora pico: playable from the very first kana', () => {
  const seen = {};
  for (const k of content.itemsByType.kana.slice(0, 3)) seen[k.id] = 1;
  assert.equal(makeQuestion(content, seen, rngFrom('first', 1)).type, 'kana');
  assert.equal(availability(content, { seen, settings: {}, cards: {}, meta: {} }).pico.mode, 'open');
  const none = availability(content, { seen: {}, settings: {}, cards: {}, meta: {} });
  assert.equal(none.pico.mode, 'closed');
  assert.equal(none.kanji.mode, 'closed');
  assert.equal(none.conexiones.mode, 'closed');
  assert.equal(none.shiritori.mode, 'closed');
});

// ------------------------------------------------------------------------------ the save slot
test('save: descanso slot is backward compatible and survives migrate', () => {
  const now = at(2026, 5, 2, 12);
  const old = defaultState(at(2026, 5, 1));
  assert.equal(old.meta.descanso, undefined);
  assert.deepEqual(descansoOf(old), { days: {}, best: {}, puzzles: {} });
  assert.equal(todayResult(old, 'pico', now), null);
  const r = recordPlay(old, 'pico', { score: 12, bestCombo: 5 }, now, { record: true });
  assert.ok(r.recorded && r.isBest);
  assert.equal(old.meta.descanso, undefined, 'input untouched');
  assert.equal(todayResult(r.state, 'pico', now).score, 12);
  // a second record play the same day does not overwrite the record, but a practice can set the best
  const r2 = recordPlay(r.state, 'pico', { score: 20, bestCombo: 9 }, now, { record: true });
  assert.ok(!r2.recorded);
  assert.equal(todayResult(r2.state, 'pico', now).score, 12);
  assert.equal(descansoOf(r2.state).best.pico.score, 20);
  const r3 = recordPlay(r2.state, 'pico', { score: 4 }, now, { record: false });
  assert.ok(!r3.isBest && !r3.recorded);
  // tomorrow the record is free again
  assert.equal(todayResult(r3.state, 'pico', at(2026, 5, 3, 12)), null);
  // lost games never become the best
  const lost = recordPlay(old, 'kanji', { won: false, tries: 6 }, now, { record: true });
  assert.ok(!lost.isBest);
  assert.ok(lost.recorded);
  // puzzles are stored per day and trimmed
  let s = old;
  for (let d = 1; d <= 6; d++) s = setPuzzle(s, 'kanji', at(2026, 5, d, 12), { variant: 'word', id: 'v:x' + d, guesses: [] });
  assert.equal(Object.keys(descansoOf(s).puzzles).length, 3);
  assert.equal(getPuzzle(s, 'kanji', at(2026, 5, 6, 12)).id, 'v:x6');
  // survives the store's migration (JSON round trip)
  const back = migrate(JSON.parse(JSON.stringify(r.state)));
  assert.equal(todayResult(back, 'pico', now).score, 12);
  // and a save without the slot migrates fine
  assert.doesNotThrow(() => migrate(JSON.parse(JSON.stringify(old))));
});

test('save: results keep one entry per game per day; days are pruned', () => {
  let s = defaultState(at(2026, 1, 1));
  for (let d = 0; d < 120; d++) s = recordPlay(s, 'shiritori', { chain: d, outcome: 'win' }, at(2026, 1, 1, 12) + d * 86400000, { record: true }).state;
  assert.ok(Object.keys(descansoOf(s).days).length <= 90);
  assert.equal(descansoOf(s).best.shiritori.chain, 119);
});

test('finish: the record game advances the descanso encargo and keeps the other progress', () => {
  const now = at(2026, 5, 2, 12);
  let st = defaultState(at(2026, 5, 1));
  st = { ...st, seen: seenFirst(100) };
  st = ensureDailyQuests(st, content, now);
  // force a known quest list: turns (1/2), descanso, reviews (3/6)
  const list = [
    { id: 'q:a', type: 'turns', target: 2, progress: 1, done: false, reward: 20, from: 'tencho', text: 't' },
    { id: 'q:b', type: 'descanso', target: 1, progress: 0, done: false, reward: 15, from: 'tencho', text: 'd' },
    { id: 'q:c', type: 'reviews', target: 6, progress: 3, done: false, reward: 20, from: 'tencho', text: 'r' },
  ];
  st = { ...st, meta: { ...st.meta, quests: { ...st.meta.quests, list } } };
  const yen0 = st.meta.yen;
  const r = applyFinish(st, 'pico', { score: 9 }, true, now);
  assert.ok(r.recorded);
  const q = r.state.meta.quests.list;
  assert.equal(q[1].done, true);
  assert.equal(q[0].progress, 1, 'turns progress kept');
  assert.equal(q[2].progress, 3, 'reviews progress kept');
  assert.equal(r.state.meta.yen, yen0 + 15, 'only the encargo pays');
  assert.ok(r.events.some((e) => e.type === 'quest-done'));
  // a practice game pays nothing and touches no encargo
  const p = applyFinish(st, 'pico', { score: 30 }, false, now);
  assert.equal(p.state.meta.yen, yen0);
  assert.deepEqual(p.state.meta.quests.list.map((x) => x.progress), [1, 0, 3]);
  // the second record game of the same game and day is not recorded again
  const again = applyFinish(r.state, 'pico', { score: 99 }, true, now);
  assert.ok(!again.recorded);
  assert.equal(again.state.meta.yen, r.state.meta.yen);
  assert.deepEqual(GAMES, ['kanji', 'pico', 'conexiones', 'shiritori']);
});
