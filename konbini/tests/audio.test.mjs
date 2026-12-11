import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as audio from '../js/core/audio.js';

const { moraPattern } = audio;
const flat = (k) => moraPattern(k).map((m) => `${m.mora}${m.silent ? '·' : ''}:${m.beats}`).join(' ');
const total = (k) => moraPattern(k).reduce((a, m) => a + m.beats, 0);

test('importing in Node does not throw and exposes the API', () => {
  for (const n of ['initVoices', 'hasJapaneseVoice', 'listJapaneseVoices', 'speak', 'stopSpeaking', 'sfx', 'setSfxEnabled', 'playMoraRhythm', 'moraPattern']) {
    assert.equal(typeof audio[n], 'function', n);
  }
});

test('every function is a safe no-op in Node', async () => {
  assert.deepEqual(await audio.initVoices(), []);
  assert.equal(audio.hasJapaneseVoice(), false);
  assert.deepEqual(audio.listJapaneseVoices(), []);
  assert.equal(await audio.speak('こんにちは'), false);
  assert.equal(await audio.speak('こんにちは', { rate: 1, voiceName: 'x' }), false);
  assert.doesNotThrow(() => audio.stopSpeaking());
  assert.doesNotThrow(() => audio.setSfxEnabled(true));
  for (const n of audio.SFX_NAMES) assert.equal(audio.sfx(n), false);
  assert.equal(audio.sfx('no-existe'), false);
  assert.equal(await audio.playMoraRhythm('おばあさん'), false);
  assert.equal(await audio.playMoraRhythm('おばあさん', { tempo: 100 }), false);
  assert.equal(audio.unlockAudio(), false);
  audio.setSfxEnabled(false);
  assert.equal(audio.sfx('chime'), false);
  audio.setSfxEnabled(true);
});

test('all required effects exist and have sane plans', () => {
  for (const n of ['chime', 'correct', 'almost', 'wrong', 'tap', 'place', 'print', 'coin', 'stamp', 'fanfare', 'combo']) {
    const plan = audio.sfxPlan(n);
    assert.ok(Array.isArray(plan) && plan.length > 0, n);
    for (const e of plan) {
      assert.ok(e.t >= 0 && e.d > 0 && e.d <= 1, `${n} timing`);
      assert.ok(e.g > 0 && e.g <= 0.8, `${n} gain stays modest`);
      if (e.kind === 'tone') assert.ok(e.f >= 80 && e.f <= 4000, `${n} freq`);
    }
    assert.ok(Math.max(...plan.map((e) => e.t + e.d)) <= 1.2, `${n} is short`);
  }
  assert.equal(audio.sfxPlan('nope'), null);
  // pin-pon: two distinct notes, the second starts after the first
  const tones = audio.sfxPlan('chime').filter((e) => e.g >= 0.5);
  assert.equal(tones.length, 2);
  assert.ok(tones[1].t > tones[0].t && tones[1].f !== tones[0].f);
});

test('mora pattern: plain words', () => {
  assert.equal(flat('おばさん'), 'お:1 ば:1 さ:1 ん:1');
  assert.equal(flat('ん'), 'ん:1');
  assert.equal(flat('きゃく'), 'きゃ:1 く:1');
  assert.deepEqual(moraPattern(''), []);
  assert.deepEqual(moraPattern(undefined), []);
});

test('mora pattern: long vowels are one longer pulse', () => {
  assert.equal(flat('おばあさん'), 'お:1 ばあ:2 さ:1 ん:1');
  assert.equal(total('おばあさん'), total('おばさん') + 1);
  assert.equal(flat('とうきょう'), 'とう:2 きょう:2');
  assert.equal(flat('おおきい'), 'おお:2 きい:2');
  assert.equal(flat('ええ'), 'ええ:2');
  assert.equal(flat('せんせい'), 'せ:1 ん:1 せい:2');
  assert.equal(flat('コーヒー'), 'コー:2 ヒー:2');
  assert.equal(flat('ラーメン'), 'ラー:2 メ:1 ン:1');
});

test('mora pattern: vowel pairs that are NOT long stay separate', () => {
  assert.equal(flat('いう'), 'い:1 う:1');
  assert.equal(flat('かお'), 'か:1 お:1');
  assert.equal(flat('あい'), 'あ:1 い:1');
  assert.equal(flat('おい'), 'お:1 い:1');
});

test('mora pattern: small tsu is a silent beat', () => {
  assert.equal(flat('きって'), 'き:1 っ·:1 て:1');
  assert.equal(flat('がっこう'), 'が:1 っ·:1 こう:2');
  assert.equal(flat('あっ'), 'あ:1 っ·:1');
  assert.equal(flat('ざっし'), 'ざ:1 っ·:1 し:1');
  assert.equal(flat('ヤッタ'), 'ヤ:1 ッ·:1 タ:1');
  const sil = moraPattern('きって').filter((m) => m.silent);
  assert.equal(sil.length, 1);
});

test('mora pattern: ignores non-kana and entries have the documented shape', () => {
  assert.equal(flat('お ば、さん。'), 'お:1 ば:1 さ:1 ん:1');
  for (const m of moraPattern('とうきょうのきって')) {
    assert.deepEqual(Object.keys(m).sort(), ['beats', 'mora', 'silent']);
    assert.ok(Number.isInteger(m.beats) && m.beats >= 1);
  }
});
