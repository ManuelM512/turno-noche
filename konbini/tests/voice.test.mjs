// The recorded voice: file names (core/voice.js), the lookup in core/audio.js, the engine's
// "is there sound for this" rule, and the pack on disk (data/voice.json + audio/voz).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { voiceKey, voiceId } from '../js/core/voice.js';
import * as audio from '../js/core/audio.js';
import * as E from '../js/core/engine.js';
import { loadContent } from '../js/core/content.js';
import { defaultState } from '../js/core/store.js';
import { fixtureContent } from './helpers/fixture.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

test('voiceKey: what is heard, not how it is written', () => {
  assert.equal(voiceKey('ミルク'), voiceKey('みるく'));
  assert.equal(voiceKey('はい。'), 'はい');
  assert.equal(voiceKey('「これ、ください！」'), 'これください');
  assert.equal(voiceKey('〜さん'), 'さん');
  assert.equal(voiceKey('コーヒー'), 'こーひー'); // the long-vowel bar is spoken
  assert.equal(voiceKey('今日 は'), '今日は');
  assert.equal(voiceKey(''), '');
  assert.equal(voiceKey(null), '');
  assert.notEqual(voiceKey('はし'), voiceKey('はじ'));
});

test('voiceId: a stable file name', () => {
  assert.equal(voiceId(''), '');
  assert.equal(voiceId('。'), '');
  const id = voiceId('いらっしゃいませ');
  assert.match(id, /^[a-z0-9]{11}$/);
  assert.equal(id, voiceId('いらっしゃいませ。'));
  assert.equal(id, voiceId('イラッシャイマセ'));
  assert.equal(id, '0tnitoaozq3'); // must never change: the files on disk carry these names
  const many = new Set(Array.from({ length: 5000 }, (_, i) => voiceId('あ' + i.toString(36))));
  assert.equal(many.size, 5000);
});

test('audio: recordings are looked up by what the text sounds like', async () => {
  assert.equal(audio.hasVoicePack(), false);
  assert.equal(audio.canSpeak(), false);
  assert.equal(audio.recordingUrl('みず'), null);
  assert.deepEqual(audio.recordingUrls(), []);
  const n = audio.setVoicePack({ v: 3, voice: 'cedar', dir: 'audio/voz/', ext: 'mp3', bytes: 1234, ids: [voiceId('みず'), voiceId('ミルク'), '../evil', 7] });
  assert.equal(n, 2);
  assert.deepEqual(audio.voicePackInfo(), { count: 2, voice: 'cedar', v: 3, bytes: 1234 });
  assert.ok(audio.hasRecording('みず。') && audio.hasRecording('みるく') && !audio.hasRecording('おちゃ'));
  assert.equal(audio.recordingUrl('ミルク'), `audio/voz/${voiceId('みるく')}.mp3?v=3`);
  assert.equal(audio.recordingUrls().length, 2);
  assert.ok(audio.canSpeak() && audio.canSay('みず') && !audio.canSay('おちゃ')); // no device voice in Node
  assert.equal(audio.preloadSpeech(['みず']), 0); // nothing to fetch with in Node
  assert.equal(await audio.speak('みず'), false); // no player in Node: a safe no-op
  audio.setVoicePackEnabled(false);
  assert.ok(!audio.hasRecording('みず') && !audio.canSpeak() && audio.hasVoicePack());
  audio.setVoicePackEnabled(true);
  assert.equal(await audio.loadVoicePack(async () => { throw new Error('404'); }), 0);
  assert.equal(audio.hasVoicePack(), false);
  assert.equal(await audio.loadVoicePack(async (p) => { assert.equal(p, 'data/voice.json'); return { ids: ['abc'] }; }, 'x/'), 1);
  assert.equal(audio.recordingUrls()[0], 'x/audio/voz/abc.mp3?v=1');
  audio.setVoicePack(null);
});

test('engine: no listening exercise for a text nothing can say', async () => {
  const c = await fixtureContent();
  const st = defaultState(Date.now());
  for (const u of c.units.slice(0, 4)) for (const id of u.itemIds) st.seen[id] = st.seen[id] || { at: 1, n: u.n };
  const voice = { voice: true, keyboard: true };
  const kinds = (cardId) => E.runnableKinds(st, c, cardId, voice);
  assert.ok(kinds('v:水|r').includes('listen-pick'));
  c.canSay = (text) => text !== 'みず';
  try {
    assert.ok(!kinds('v:水|r').includes('listen-pick'));
    c.canSay = () => true;
    assert.ok(kinds('v:水|r').includes('listen-pick'));
  } finally { delete c.canSay; }
});

test('the pack on disk: every listed recording exists, and nothing else does', async (t) => {
  const file = join(ROOT, 'data', 'voice.json');
  if (!existsSync(file)) return t.skip('no recorded voice in this copy');
  const m = JSON.parse(readFileSync(file, 'utf8'));
  assert.ok(Number.isInteger(m.v) && m.v >= 1);
  assert.equal(m.ext, 'mp3');
  assert.ok(m.voice);
  assert.deepEqual(m.ids, [...new Set(m.ids)].sort(), 'ids sorted, no repeats');
  const dir = join(ROOT, m.dir);
  const files = readdirSync(dir);
  assert.deepEqual(files.slice().sort(), m.ids.map((id) => id + '.mp3'), 'files and manifest match');
  let bytes = 0;
  for (const f of files) { const n = statSync(join(dir, f)).size; assert.ok(n > 600, f + ' is too small to be speech'); bytes += n; }
  assert.equal(m.bytes, bytes);
  // every recording belongs to something the game says today (an edited sentence must not keep its old audio)
  const c = await loadContent(async (p) => JSON.parse(readFileSync(join(ROOT, p), 'utf8')));
  const said = new Set([voiceId('いらっしゃいませ')]);
  for (const s of Object.values(c.sentences)) said.add(voiceId(s.tokens.filter((tk) => !tk.x).map((tk) => tk.r || tk.t).join('')));
  for (const it of Object.values(c.items)) { const sp = E.speakOf(it); if (sp) said.add(voiceId(sp)); }
  for (const s of JSON.parse(readFileSync(join(ROOT, 'data', 'real-signs.json'), 'utf8')).signs || []) said.add(voiceId(s.jp));
  const stale = m.ids.filter((id) => !said.has(id));
  assert.deepEqual(stale, [], 'recordings of texts the game no longer says');
  // and the pack is worth having: most words and sentences are in it
  const have = new Set(m.ids);
  const vocab = Object.values(c.items).filter((it) => it.type === 'vocab');
  const cover = vocab.filter((it) => have.has(voiceId(it.kana || it.jp))).length / vocab.length;
  assert.ok(cover > 0.9, `only ${(cover * 100).toFixed(1)} % of the words are recorded`);
});
