import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkAnswer, kanaDistance } from '../js/core/answer.js';

const near = (input, target) => checkAnswer(input, target).near;
const T = (kana, jp, alts) => ({ kana, jp: jp ?? kana, alts });

test('kanaDistance', () => {
  assert.equal(kanaDistance('かな', 'かな'), 0);
  assert.equal(kanaDistance('かな', 'がな'), 1);
  assert.equal(kanaDistance('きや', 'きゃ'), 1);
  assert.equal(kanaDistance('おばさん', 'おばあさん'), 1);
  assert.equal(kanaDistance('とうきょう', 'ときょ'), 3 - 1);
  assert.equal(kanaDistance('', 'あい'), 2);
  assert.equal(kanaDistance('カナ', 'かな'), 0);   // script-insensitive
});

// ---- exact matches
test('exact answers are ok with no near miss', () => {
  for (const [i, t] of [['みず', T('みず', '水')], ['水', T('みず', '水')], ['ミズ', T('みず', '水')], [' みず ', T('みず', '水')], ['さん', T('さんにん', '三人', ['さん'])]]) {
    const r = checkAnswer(i, t);
    assert.equal(r.ok, true, i);
    assert.equal(r.near, null);
  }
});

// ---- particles
test('particle spelling', () => {
  const r = checkAnswer('こんにちわ', T('こんにちは'));
  assert.equal(r.ok, false);
  assert.equal(r.near, 'particle-spelling');
  assert.equal(r.message, "Suena 'wa' pero se escribe は.");
  assert.equal(checkAnswer('こんばんわ', T('こんばんは')).near, 'particle-spelling');
  assert.match(checkAnswer('わたしえいく', T('わたしへいく')).message, /'e' pero se escribe へ/);
  assert.match(checkAnswer('みずおのむ', T('みずをのむ')).message, /'o' pero se escribe を/);
  assert.equal(near('わたしはがくせいです', T('わたしわがくせいです')), 'particle-spelling');
});

// ---- long vowels
test('long vowel missing or extra', () => {
  const r = checkAnswer('おばさん', T('おばあさん'));
  assert.equal(r.near, 'long-vowel');
  assert.match(r.message, /Falta una vocal larga después de ば/);
  assert.equal(near('おばあさん', T('おばさん')), 'long-vowel');
  assert.match(checkAnswer('おばあさん', T('おばさん')).message, /Sobra/);
  assert.equal(near('ときょ', T('とうきょう')), 'long-vowel');
  assert.equal(near('おかさん', T('おかあさん')), 'long-vowel');
  assert.equal(near('ありがと', T('ありがとう')), 'long-vowel');
  assert.equal(near('せんせ', T('せんせい')), 'long-vowel');
  assert.equal(near('ゆきい', T('ゆき')), 'long-vowel');
});
test('ー typed for a hiragana word is a long-vowel hint', () => {
  const r = checkAnswer('おかーさん', T('おかあさん'));
  assert.equal(r.near, 'long-vowel');
  assert.match(r.message, /hiragana/);
});

// ---- small tsu
test('small tsu', () => {
  assert.equal(near('きて', T('きって')), 'small-tsu');
  assert.match(checkAnswer('きて', T('きって')).message, /Falta una っ/);
  assert.equal(near('きっと', T('きと')), 'small-tsu');
  assert.match(checkAnswer('きっと', T('きと')).message, /Sobra una っ/);
  assert.equal(near('ざし', T('ざっし')), 'small-tsu');
});

// ---- dakuten
test('dakuten and handakuten', () => {
  assert.equal(near('かぎ', T('かぎ')), null); // exact is ok, near null
  assert.equal(near('こうこう', T('こうごう')), 'dakuten');
  assert.match(checkAnswer('かばん', T('かぱん')).message, /handakuten/);
  assert.equal(near('はな', T('ばな')), 'dakuten');
  assert.equal(near('てんき', T('でんき')), 'dakuten');
  assert.match(checkAnswer('がっこう', T('かっこう')).message, /no va dakuten/);
  assert.equal(near('ぱん', T('ばん')), 'dakuten');
});

// ---- small kana
test('small kana', () => {
  const r = checkAnswer('きや', T('きゃ'));
  assert.equal(r.near, 'small-kana');
  assert.match(r.message, /ゃ/);
  assert.equal(near('びよういん', T('びょういん')), 'small-kana');
  assert.equal(near('しゆう', T('しゅう')), 'small-kana');
  assert.equal(near('きつと', T('きっと')), 'small-kana');
  assert.equal(near('きゃく', T('きやく')), 'small-kana');
});

// ---- script
test('hiragana for a katakana word is accepted with a note', () => {
  const r = checkAnswer('こーひー', T('コーヒー', 'コーヒー'));
  assert.equal(r.ok, true);
  assert.equal(r.note, 'Se escribe en katakana: コーヒー');
  const r2 = checkAnswer('コーヒー', T('コーヒー', 'コーヒー'));
  assert.equal(r2.ok, true);
  assert.equal(r2.note, undefined);
  assert.equal(checkAnswer('こおひい', T('コーヒー', 'コーヒー')).note, 'Se escribe en katakana: コーヒー');
  assert.equal(checkAnswer('みず', T('みず', '水')).note, undefined);
});

// ---- typos
test('typo: exactly one kana off', () => {
  assert.equal(near('さくら', T('さくら')), null);
  assert.equal(near('さくな', T('さくら')), 'typo');
  assert.equal(near('さくらん', T('さくら')), 'typo');
  assert.equal(near('くら', T('さくら')), 'typo');
  assert.match(checkAnswer('さくな', T('さくら')).message, /Casi/);
});

// ---- must NOT be flagged
test('different words are not near misses', () => {
  for (const [i, t] of [
    ['ねこ', T('いぬ')],
    ['みず', T('おちゃ')],
    ['たべる', T('のむ')],
    ['がっこう', T('だいがく')],
    ['てんき', T('いしゃ')],
    ['はな', T('みせ')],
    ['おばさん', T('おじいさん')],
  ]) {
    const r = checkAnswer(i, t);
    assert.equal(r.ok, false, i);
    assert.equal(r.near, null, `${i} vs ${t.kana}`);
    assert.equal(r.message, '');
  }
});
test('two or more mistakes is not a near miss', () => {
  assert.equal(near('こんにちわわ', T('こんにちは')), null);
  assert.equal(near('おばさ', T('おばあさん')), null);           // 2 edits that are not a long vowel pattern
  assert.equal(near('さくな', T('さんら')), null);                // two substitutions
  assert.equal(near('かぎば', T('がぎぱ')), null);                // two dakuten errors, kept strict
});
test('non-kana or empty input is wrong but not near', () => {
  assert.deepEqual(checkAnswer('mizu', T('みず', '水')), { ok: false, near: null, message: '' });
  assert.equal(near('', T('みず')), null);
  assert.equal(near('   ', T('みず')), null);
  assert.equal(near('火', T('みず', '水')), null);
  assert.equal(near('みず1', T('みず')), null);
});
test('a near miss is checked against alts and kana-only jp too', () => {
  assert.equal(near('こんにちわ', { kana: 'こんにちは', jp: 'こんにちは', alts: [] }), 'particle-spelling');
  assert.equal(near('おばさん', { kana: 'おばあさん', jp: '叔母さん', alts: ['おばあさん'] }), 'long-vowel');
  assert.equal(near('さくな', { kana: 'さくら', jp: '桜', alts: [] }), 'typo');   // kanji jp is skipped
  assert.equal(near('しんぶん', { kana: 'しんぶ', alts: ['しんぶん'] }), null);  // exact via alt
});
test('missing target fields do not throw', () => {
  assert.doesNotThrow(() => checkAnswer('あ', {}));
  assert.doesNotThrow(() => checkAnswer(undefined, { kana: 'あ' }));
  assert.equal(checkAnswer('あ', {}).ok, false);
});
