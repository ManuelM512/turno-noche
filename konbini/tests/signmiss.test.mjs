import test from 'node:test';
import assert from 'node:assert/strict';
import { missingChars, missingText } from '../js/core/signmiss.js';

const st = (...ids) => ({ seen: Object.fromEntries(ids.map((i) => [i, 1])) });

test('signmiss: counts distinct unmet kanji and kana, ignores digits and the repeat mark', () => {
  assert.deepEqual(missingChars({ jp: '入口' }, st('j:入')), { kanji: 1, kana: 0 });
  assert.deepEqual(missingChars({ jp: 'すし' }, st()), { kanji: 0, kana: 2 });
  assert.deepEqual(missingChars({ jp: 'ココ' }, st()), { kanji: 0, kana: 1 });
  assert.deepEqual(missingChars({ jp: '100円々' }, st()), { kanji: 1, kana: 0 });
  assert.deepEqual(missingChars({ jp: '半額', fromNight: 2 }, st(), 2), { kanji: 0, kana: 0 });
});

test('signmiss: wording is a count, never a lesson', () => {
  assert.equal(missingText({ kanji: 2, kana: 0 }), 'te faltan 2 kanji');
  assert.equal(missingText({ kanji: 0, kana: 1 }), 'te falta 1 kana');
  assert.equal(missingText({ kanji: 1, kana: 2 }), 'te faltan 1 kanji y 2 kana');
  assert.equal(missingText({ kanji: 0, kana: 0 }), '');
});
