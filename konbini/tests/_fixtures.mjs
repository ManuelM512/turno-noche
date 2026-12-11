// Shared fixtures for the Core B tests (not a test file itself).
import { defaultMeta } from '../js/core/metabase.js';

export const at = (y, mo, d, h = 12, mi = 0) => new Date(y, mo - 1, d, h, mi).getTime();
export const HOUR = 3600000;
export const DAY = 86400000;

export function freshState(now = at(2026, 3, 1, 12), over = {}) {
  return { v: 1, createdAt: now, settings: { dailyGoal: 1, newPerDay: 10, turnSize: 14 }, cards: {}, seen: {}, units: {}, medians: {}, turn: null, meta: defaultMeta(now), ...over };
}

export function makeContent() {
  const units = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => ({
    id: `u${String(n).padStart(2, '0')}`, n, character: n % 2 ? 'c:tanaka' : 'c:yuki',
    vocab: [{ id: `v:w${n}a` }, { id: `v:w${n}b` }], kana: [], kanji: [], grammar: [],
  }));
  const characters = [{ id: 'c:tanaka', name: '田中さん' }, { id: 'c:yuki', name: 'ゆき' }];
  const sentences = new Map();
  const add = (id, who, vs) => sentences.set(id, { id, jp: `文${id}`, es: `frase ${id}`, who, tokens: [...vs.map((v) => ({ t: v, v })), { t: '。', x: true }] });
  add('s:01', 'c:tanaka', ['v:w1a']);
  add('s:02', 'c:tanaka', ['v:w1a', 'v:w1b']);
  add('s:03', 'c:tanaka', ['v:w3a']);
  add('s:04', 'c:yuki', ['v:w2a']);
  add('s:05', 'c:yuki', ['v:w9a']);
  return { units, characters, sentences, items: new Map() };
}

export function seeAll(state, content, upTo = 99) {
  const seen = { ...state.seen };
  for (const u of content.units) if (u.n <= upTo) for (const v of u.vocab) seen[v.id] = 1;
  return { ...state, seen };
}

export function summary(over = {}) {
  return {
    day: 0, dayKey: 'x', startedAt: 0, endedAt: 0, mode: 'normal', total: 14, correct: 13, firstTryCorrect: 11, accuracy: 13 / 14,
    reviews: 6, newItems: ['v:a', 'v:b', 'v:c'], units: ['u01'], production: 3, bestCombo: 7, byCharacter: { 'c:tanaka': 8, 'c:yuki': 5 },
    leeches: [], furiganaDropped: [], episode: null, ...over,
  };
}

/** Throws if any number in the structure is NaN/Infinity; returns the count of numbers seen. */
export function assertFinite(v, path = 'state') {
  if (typeof v === 'number') { if (!Number.isFinite(v)) throw new Error(`non-finite number at ${path}`); return; }
  if (v && typeof v === 'object' && !(v instanceof Map)) for (const [k, x] of Object.entries(v)) assertFinite(x, `${path}.${k}`);
}

/** Deep-freezes so any mutation throws in strict mode (ES modules are strict). */
export function deepFreeze(o) {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    if (o instanceof Map) for (const v of o.values()) deepFreeze(v);
    else for (const v of Object.values(o)) deepFreeze(v);
  }
  return o;
}
