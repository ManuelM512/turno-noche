import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { canRead, signProgress } from '../js/core/realworld.js';

const SIGNS = JSON.parse(fs.readFileSync(new URL('../data/real-signs.json', import.meta.url), 'utf8')).signs;
const seen = (...ids) => ({ seen: Object.fromEntries(ids.map((id) => [id, 1])) });

test('realworld: a sign is readable only when every kana and kanji in it has been met', () => {
  assert.equal(canRead({ jp: 'すし' }, seen('k:す')), false);
  assert.equal(canRead({ jp: 'すし' }, seen('k:す', 'k:し')), true);
  assert.equal(canRead({ jp: 'コーヒー' }, seen('k:コ', 'k:ヒ')), false, 'the long-vowel bar is a kana too');
  assert.equal(canRead({ jp: 'コーヒー' }, seen('k:コ', 'k:ヒ', 'k:ー')), true);
  assert.equal(canRead({ jp: '100円' }, seen()), false);
  assert.equal(canRead({ jp: '100円' }, seen('j:円')), true, 'digits always count');
  assert.equal(canRead({ jp: '入口' }, seen('j:入')), false);
  assert.equal(canRead({ jp: '' }, seen()), false);
});

test('realworld: 々 repeats a known kanji; fromNight marks signs learned by exposure', () => {
  assert.equal(canRead({ jp: '少々' }, seen('j:少')), true);
  assert.equal(canRead({ jp: '々' }, seen()), false);
  assert.equal(canRead({ jp: '半額', fromNight: 2 }, seen(), 1), false);
  assert.equal(canRead({ jp: '半額', fromNight: 2 }, seen(), 2), true);
});

test('realworld: progress counts, percentage and signs that are new since last time', () => {
  const st = seen('k:す', 'k:し', 'k:お', 'k:か');
  const p = signProgress([{ jp: 'すし' }, { jp: 'おかし' }, { jp: '水' }], st, { before: ['すし'] });
  assert.equal(p.total, 3);
  assert.equal(p.readable, 2);
  assert.equal(p.pct, 67);
  assert.deepEqual(p.fresh.map((s) => s.jp), ['おかし']);
  assert.deepEqual(signProgress(null, st), { total: 0, readable: 0, pct: 0, list: [], fresh: [] });
});

test('realworld: the real list is well formed and grows through the course', () => {
  assert.ok(SIGNS.length >= 60);
  const jp = new Set();
  for (const s of SIGNS) {
    assert.ok(s.jp && s.kana && s.es && s.where, JSON.stringify(s));
    assert.match(s.kana, /^[\u3041-\u3096\u30fc]+$/, `${s.jp}: reading in hiragana`);
    assert.ok(!jp.has(s.jp), `duplicate ${s.jp}`); jp.add(s.jp);
  }
  // with every kana known and no kanji, a good part is already readable; nothing is readable with nothing
  const kana = JSON.parse(fs.readFileSync(new URL('../data/kana.json', import.meta.url), 'utf8'));
  assert.equal(signProgress(SIGNS, seen()).readable, 0);
  const kanaOnly = signProgress(SIGNS, seen(...kana.map((k) => k.id)));
  assert.ok(kanaOnly.readable >= 20 && kanaOnly.readable < SIGNS.length, String(kanaOnly.readable));
});
