// Audio layer: Web Speech (ja-* voices), WebAudio sound effects and the mora-rhythm
// fallback for machines without a Japanese voice. Browser-only APIs are all guarded,
// so importing this module in Node is safe and every function is a no-op there.
import { splitKana, isKana, toHiragana } from './kana.js';

// ------------------------------------------------------------------ environment
const G = globalThis;
const hasWindow = () => typeof window !== 'undefined';
const getSynth = () => (typeof G.speechSynthesis !== 'undefined' && G.speechSynthesis ? G.speechSynthesis : null);
const getAudioCtor = () => (hasWindow() ? (G.AudioContext || G.webkitAudioContext || null) : null);
const getUtteranceCtor = () => (typeof G.SpeechSynthesisUtterance !== 'undefined' ? G.SpeechSynthesisUtterance : null);

// ------------------------------------------------------------------ speech
let voiceCache = [];
let voiceListenerOn = false;
let initPromise = null;
let current = null; // { resolve, timer }

const isJa = (v) => /^ja([-_]|$)/i.test(String(v?.lang ?? ''));
function refreshVoices() {
  const s = getSynth();
  if (!s || typeof s.getVoices !== 'function') return voiceCache;
  try { voiceCache = Array.from(s.getVoices() || []); } catch { /* keep cache */ }
  return voiceCache;
}

/** Load the voice list (Chrome fills it asynchronously). Resolves with all voices, never rejects. */
export function initVoices({ timeoutMs = 1500 } = {}) {
  const s = getSynth();
  if (!s) return Promise.resolve([]);
  if (initPromise) return initPromise;
  initPromise = new Promise((resolve) => {
    const first = refreshVoices();
    if (!voiceListenerOn && typeof s.addEventListener === 'function') {
      voiceListenerOn = true;
      s.addEventListener('voiceschanged', refreshVoices);
    }
    if (first.length > 0) return resolve(first);
    let done = false;
    const finish = () => { if (done) return; done = true; resolve(refreshVoices()); };
    if (typeof s.addEventListener === 'function') s.addEventListener('voiceschanged', finish, { once: true });
    setTimeout(finish, timeoutMs);
  });
  return initPromise;
}

/** Japanese voices known so far (call initVoices() first). */
export function listJapaneseVoices() {
  return refreshVoices().filter(isJa);
}
export function hasJapaneseVoice() {
  return listJapaneseVoices().length > 0;
}

export function stopSpeaking() {
  const s = getSynth();
  const c = current;
  current = null;
  if (c) { clearTimeout(c.timer); c.resolve(false); }
  if (s && typeof s.cancel === 'function') { try { s.cancel(); } catch { /* ignore */ } }
}

/**
 * Speak Japanese text. Cancels any utterance in progress. Resolves true when it finished
 * and false when nothing was spoken (no voice, no API, cancelled, error). Never rejects.
 */
export function speak(text, { rate = 0.9, voiceName } = {}) {
  const s = getSynth();
  const U = getUtteranceCtor();
  const str = String(text ?? '').trim();
  if (!s || !U || !str) return Promise.resolve(false);
  const voices = listJapaneseVoices();
  if (voices.length === 0) return Promise.resolve(false);
  stopSpeaking();
  return new Promise((resolve) => {
    let settled = false;
    const entry = { resolve: null, timer: null };
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      clearTimeout(entry.timer);
      if (current === entry) current = null;
      resolve(ok);
    };
    entry.resolve = finish;
    try {
      const u = new U(str);
      u.lang = 'ja-JP';
      u.rate = rate;
      const v = (voiceName && voices.find((x) => x.name === voiceName)) || voices.find((x) => x.localService) || voices.find((x) => /natural/i.test(x.name)) || voices[0];
      if (v) { u.voice = v; u.lang = v.lang || 'ja-JP'; }
      u.onend = () => finish(true);
      u.onerror = () => finish(false);
      // Chrome sometimes never fires onend: do not hang the UI
      entry.timer = setTimeout(() => finish(false), 3000 + str.length * 600 / Math.max(rate, 0.3));
      current = entry;
      s.speak(u);
    } catch {
      finish(false);
    }
  });
}

// ------------------------------------------------------------------ sound effects (plans are pure)
const T = (f, t, d, o = {}) => ({ kind: 'tone', f, t, d, g: 0.5, wave: 'sine', ...o });
const N = (t, d, o = {}) => ({ kind: 'noise', t, d, g: 0.3, hp: 2500, ...o });

const SFX_PLANS = {
  chime: () => [T(880, 0, 0.22, { wave: 'sine', g: 0.55 }), T(659, 0.2, 0.7, { wave: 'sine', g: 0.6 }), T(1760, 0, 0.1, { g: 0.08 }), T(1318, 0.2, 0.2, { g: 0.08 })],
  correct: () => [T(660, 0, 0.12, { wave: 'triangle' }), T(880, 0.1, 0.25, { wave: 'triangle' })],
  almost: () => [T(523, 0, 0.14, { wave: 'triangle', g: 0.4 }), T(494, 0.14, 0.22, { wave: 'triangle', g: 0.35 })],
  wrong: () => [T(247, 0, 0.35, { wave: 'sine', f2: 196, g: 0.35 })],
  tap: () => [T(1400, 0, 0.04, { wave: 'sine', g: 0.3 })],
  place: () => [T(200, 0, 0.1, { wave: 'sine', f2: 90, g: 0.6 }), N(0, 0.03, { g: 0.12, hp: 1500 })],
  print: () => Array.from({ length: 9 }, (_, i) => N(i * 0.055, 0.035, { g: 0.22, hp: 3000 + (i % 3) * 700 })),
  coin: () => [T(1319, 0, 0.07, { wave: 'square', g: 0.18 }), T(1760, 0.07, 0.35, { wave: 'square', g: 0.18 })],
  stamp: () => [T(150, 0, 0.12, { wave: 'sine', f2: 70, g: 0.7 }), N(0, 0.05, { g: 0.2, hp: 800 })],
  fanfare: () => [T(523, 0, 0.12, { wave: 'triangle' }), T(659, 0.12, 0.12, { wave: 'triangle' }), T(784, 0.24, 0.12, { wave: 'triangle' }), T(1047, 0.36, 0.5, { wave: 'triangle' }), T(784, 0.36, 0.5, { wave: 'sine', g: 0.2 })],
  combo: () => [T(523, 0, 0.08, { wave: 'triangle', g: 0.4 }), T(659, 0.07, 0.08, { wave: 'triangle', g: 0.4 }), T(784, 0.14, 0.2, { wave: 'triangle', g: 0.4 })],
};
export const SFX_NAMES = Object.keys(SFX_PLANS);

/** Pure description of an effect: list of { kind:'tone'|'noise', t, d, g, f?, f2?, wave?, hp? } (seconds). */
export function sfxPlan(name) {
  const p = SFX_PLANS[name];
  return p ? p() : null;
}

let sfxEnabled = true;
let gestured = false;
let ctx = null;
let master = null;
let noiseBuf = null;
let gestureHooked = false;

export function setSfxEnabled(on) { sfxEnabled = !!on; }
export function isSfxEnabled() { return sfxEnabled; }

function onGesture() {
  gestured = true;
  ensureContext();
}
function hookGesture() {
  if (gestureHooked || !hasWindow() || typeof window.addEventListener !== 'function') return;
  gestureHooked = true;
  for (const ev of ['pointerdown', 'keydown', 'touchstart']) {
    try { window.addEventListener(ev, onGesture, { once: false, passive: true, capture: true }); } catch { /* ignore */ }
  }
}

/** Create/resume the AudioContext lazily; only after a user gesture. */
function ensureContext() {
  if (!gestured) return null;
  if (!ctx) {
    const C = getAudioCtor();
    if (!C) return null;
    try {
      ctx = new C();
      master = ctx.createGain();
      master.gain.value = 0.35;
      master.connect(ctx.destination);
    } catch { ctx = null; master = null; return null; }
  }
  if (ctx.state === 'suspended' && typeof ctx.resume === 'function') { try { ctx.resume(); } catch { /* ignore */ } }
  return ctx;
}

/** Call from a click handler to unlock audio explicitly (also happens on the first gesture). */
export function unlockAudio() { gestured = true; return !!ensureContext(); }

function getNoise() {
  if (noiseBuf) return noiseBuf;
  const len = Math.floor(ctx.sampleRate * 0.25);
  noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  return noiseBuf;
}

function render(events, offset = 0.01) {
  const t0 = ctx.currentTime + offset;
  for (const e of events) {
    const start = t0 + e.t;
    const end = start + e.d;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, start);
    g.gain.linearRampToValueAtTime(e.g, start + Math.min(0.01, e.d / 3));
    g.gain.exponentialRampToValueAtTime(0.0001, end);
    g.connect(master);
    if (e.kind === 'tone') {
      const o = ctx.createOscillator();
      o.type = e.wave;
      o.frequency.setValueAtTime(e.f, start);
      if (e.f2) o.frequency.exponentialRampToValueAtTime(e.f2, end);
      o.connect(g);
      o.start(start);
      o.stop(end + 0.02);
    } else {
      const src = ctx.createBufferSource();
      src.buffer = getNoise();
      const f = ctx.createBiquadFilter();
      f.type = 'highpass';
      f.frequency.value = e.hp;
      src.connect(f); f.connect(g);
      src.start(start, 0, e.d);
    }
  }
}

/** Play a named effect. Returns true if it was scheduled. Silent no-op without WebAudio/gesture/enabled. */
export function sfx(name) {
  hookGesture();
  if (!sfxEnabled) return false;
  const plan = sfxPlan(name);
  if (!plan) return false;
  const c = ensureContext();
  if (!c) return false;
  try { render(plan); return true; } catch { return false; }
}

// ------------------------------------------------------------------ mora rhythm
const ROWS = { あ: 'あかがさざただなはばぱまやらわゃぁゎ', い: 'いきぎしじちぢにひびぴみりぃ', う: 'うくぐすずつづぬふぶぷむゆるゅぅゔ', え: 'えけげせぜてでねへべぺめれぇ', お: 'おこごそぞとどのほぼぽもよろをょぉ' };
const VOWEL_OF = {};
for (const [v, cs] of Object.entries(ROWS)) for (const c of cs) VOWEL_OF[c] = v;
const isSokuon = (c) => c === 'っ' || c === 'ッ';
const extendsVowel = (prevChar, c) => {
  const v = VOWEL_OF[prevChar];
  return !!v && (c === v || (v === 'お' && c === 'う') || (v === 'え' && c === 'い'));
};

/**
 * Pure: one entry per rhythmic unit. A long vowel (ー or a doubled vowel: おう, ええ, おお,
 * ああ…) lengthens the previous pulse (beats 2, mora "ばあ"); っ is a silent beat; ん its own beat.
 * @returns {{mora:string, beats:number, silent:boolean}[]}
 */
export function moraPattern(kana) {
  const out = [];
  const lastKana = []; // last kana char of each entry, hiragana, to test vowel extension
  const pushMora = (m) => {
    const prev = out[out.length - 1];
    const h = toHiragana(m);
    const isVowelOnly = [...h].length === 1 && 'あいうえお'.includes(h);
    if (prev && !prev.silent && prev.mora !== 'ん' && (m === 'ー' || (isVowelOnly && extendsVowel(lastKana[lastKana.length - 1], h)))) {
      prev.mora += m;
      prev.beats += 1;
      return;
    }
    out.push({ mora: m, beats: 1, silent: false });
    lastKana.push([...h].at(-1));
  };
  const pushSilent = (c) => { out.push({ mora: c, beats: 1, silent: true }); lastKana.push(c); };

  for (const tile of splitKana(String(kana ?? ''))) {
    const cs = [...tile].filter((c) => isKana(c));
    if (!cs.length) continue;
    if (isSokuon(cs[0])) { pushSilent(cs[0]); cs.shift(); }
    let trailing = null;
    if (cs.length && isSokuon(cs[cs.length - 1])) trailing = cs.pop();
    if (cs.length) pushMora(cs.join(''));
    if (trailing) pushSilent(trailing);
  }
  return out;
}

/**
 * Tap the rhythm of a word: one soft pulse per mora, longer for long vowels, a rest for っ.
 * Resolves when finished (immediately when audio is unavailable). tempo = beats per minute.
 */
export function playMoraRhythm(kana, { tempo = 160 } = {}) {
  hookGesture();
  const pattern = moraPattern(kana);
  if (!sfxEnabled || pattern.length === 0) return Promise.resolve(false);
  const c = ensureContext();
  if (!c) return Promise.resolve(false);
  const beat = 60 / Math.max(40, Math.min(400, tempo));
  const events = [];
  let t = 0;
  for (const m of pattern) {
    if (!m.silent) {
      const d = Math.max(0.08, m.beats * beat * 0.85);
      events.push({ kind: 'tone', f: m.mora === 'ん' ? 262 : 330, t, d, g: 0.45, wave: 'sine' });
    }
    t += m.beats * beat;
  }
  try { render(events, 0.03); } catch { return Promise.resolve(false); }
  return new Promise((resolve) => setTimeout(() => resolve(true), Math.ceil((t + 0.1) * 1000)));
}

// Start listening for the first user gesture as soon as the module loads in a browser.
hookGesture();
