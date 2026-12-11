// Kanji del día: pure logic (no DOM). A hidden word of 3-5 kana from the player's vocabulary;
// each guess marks every kana as hit (right place), near (elsewhere) or miss (absent).
import { kanjiPool, kanaKey, seenVocab, seenOfType } from './common.js';

export const MAX_TRIES = 6;
export const KANA_TRIES = 3;

/**
 * Mark a guess against the secret. Repeated kana are counted: a kana is "near" only while the
 * secret still has an unmatched copy of it (greens are matched first).
 * -> array of 'hit' | 'near' | 'miss' (same length as the guess)
 */
export function markGuess(secret, guess) {
  const s = Array.from(secret);
  const g = Array.from(guess);
  const marks = g.map(() => 'miss');
  const left = new Map();
  for (let i = 0; i < s.length; i++) {
    if (g[i] === s[i]) marks[i] = 'hit';
    else left.set(s[i], (left.get(s[i]) || 0) + 1);
  }
  for (let i = 0; i < g.length; i++) {
    if (marks[i] === 'hit') continue;
    const n = left.get(g[i]) || 0;
    if (n > 0) { marks[i] = 'near'; left.set(g[i], n - 1); }
  }
  return marks;
}

const RANK = { miss: 1, near: 2, hit: 3 };
/** Keyboard memory: best mark seen so far per kana. -> new object */
export function mergeKeyStates(states, guess, marks) {
  const out = { ...states };
  Array.from(guess).forEach((c, i) => { if (!out[c] || RANK[marks[i]] > RANK[out[c]]) out[c] = marks[i]; });
  return out;
}

/** Pick today's word. -> item | null */
export function pickWord(content, seen, rng) {
  const pool = kanjiPool(content, seen);
  if (!pool.length) return null;
  return rng.pick(pool).item;
}

/** Readings of every word the player has met (to nudge on guesses that are not words they know). */
export function knownReadings(content, seen) {
  const set = new Set();
  for (const v of seenVocab(content, seen)) { const k = kanaKey(v.kana); if (k) set.add(k); }
  return set;
}

/** Normalise a typed guess for length checks: -> { chars, ok } (ok = only typable kana). */
export function parseGuess(str) {
  const chars = Array.from(String(str || ''));
  return { chars, ok: chars.length > 0 && chars.every((c) => kanaKey(c) === c) };
}

/**
 * Play state after a list of guesses. -> { marks:[[…]], keys, won, over, tries }
 */
export function evaluate(secret, guesses) {
  let keys = {};
  const marks = guesses.map((g) => {
    const m = markGuess(secret, g);
    keys = mergeKeyStates(keys, g, m);
    return m;
  });
  const won = guesses.some((g) => g === secret);
  return { marks, keys, won, over: won || guesses.length >= MAX_TRIES, tries: guesses.length };
}

/** Example sentence from the course for a word, only with material the player has seen. */
export function exampleFor(content, seen, vocabId, usable) {
  const list = usable(content, seen, { vocab: vocabId });
  if (!list.length) return null;
  return list.slice().sort((a, b) => a.jp.length - b.jp.length)[0];
}

/**
 * Simple variant: which kana hides behind this mnemonic? -> { target, options:[kanaItem], mn }
 * Options: the target, its look-alikes the player has met, then other kana of the same script.
 */
export function kanaChallenge(content, seen, rng) {
  const kana = seenOfType(content, seen, 'kana').filter((k) => !k.concept && k.mn);
  if (kana.length < 5) return null;
  const target = rng.pick(kana);
  const opts = [target];
  const add = (k) => { if (k && !opts.includes(k) && k.ro !== target.ro && opts.length < 4) opts.push(k); };
  for (const id of target.confuse || []) add(kana.find((k) => k.id === id));
  for (const k of rng.shuffle(kana.filter((x) => x.script === target.script && x.kind === target.kind))) add(k);
  for (const k of rng.shuffle(kana)) add(k);
  if (opts.length < 4) return null;
  return { target, options: rng.shuffle(opts), mn: target.mn };
}
