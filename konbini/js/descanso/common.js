// Sala de descanso: shared pure helpers (no DOM). Known vocabulary, daily seeds, the save slot
// `state.meta.descanso` and its immutable updates.
import { toHiragana, hasKanji } from '../core/kana.js';
import { dayKey } from '../core/dates.js';
import { rngFrom } from '../core/rng.js';

export const GAMES = ['kanji', 'pico', 'conexiones', 'shiritori'];
export const GAME_INFO = {
  kanji: { name: 'Kanji del día', icon: '🔠', blurb: 'Una palabra escondida, seis intentos.', kanaName: 'Kana escondido' },
  pico: { name: 'Hora pico', icon: '⏱️', blurb: '60 segundos de fila en la caja.' },
  conexiones: { name: 'Conexiones', icon: '🧩', blurb: 'Agrupá las palabras que van juntas.' },
  shiritori: { name: 'Shiritori', icon: '🔗', blurb: 'Encadená palabras con el 店長.' },
};

/** Kana that exist on the on-screen keyboard (a hidden word may only use these). */
export const KANA_SET = new Set(Array.from(
  'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん'
  + 'がぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽゃゅょっー'));

export const MIN_KANJI_WORDS = 30;
export const MIN_CONEXIONES_FULL = 60;
export const MIN_SHIRITORI_WORDS = 8;
export const MIN_PICO_KANA = 3;

/** Reading as a plain hiragana string, or null when it holds anything the keyboard cannot type. */
export function kanaKey(reading) {
  const s = toHiragana(String(reading ?? ''));
  if (!s) return null;
  for (const c of s) if (!KANA_SET.has(c)) return null;
  return s;
}

/** Vocabulary items the player has met, in course order. `seen` is `state.seen`. */
export function seenVocab(content, seen) {
  const out = [];
  for (const it of content.itemsByType.vocab || []) if (seen && seen[it.id]) out.push(it);
  return out;
}
export function seenOfType(content, seen, type) {
  return (content.itemsByType[type] || []).filter((it) => seen && seen[it.id]);
}

/** Words usable as the hidden word: 3-5 typable kana. -> [{ item, chars:[kana], key }] */
export function kanjiPool(content, seen, minLen = 3, maxLen = 5) {
  const out = [];
  for (const it of seenVocab(content, seen)) {
    const key = kanaKey(it.kana);
    if (!key || key.includes('ー')) continue;
    const chars = Array.from(key);
    if (chars.length < minLen || chars.length > maxLen) continue;
    if (/^[っゃゅょ]/.test(key)) continue;
    out.push({ item: it, chars, key });
  }
  return out;
}

/** Rate of days: the game day key of `now`. */
export const dayOf = (now) => dayKey(now);

/** Seed parts for a daily puzzle: same all day for a given save, different tomorrow. */
export function dailyRng(game, now, state) {
  return rngFrom('descanso', game, dayKey(now), state && state.createdAt ? state.createdAt : 0);
}
export function freeRng(game) {
  return rngFrom('descanso', game, 'practica', Math.random(), Date.now());
}

// --------------------------------------------------------------------------- save slot
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Normalised view (never mutate it). */
export function descansoOf(state) {
  const d = state && state.meta && isObj(state.meta.descanso) ? state.meta.descanso : {};
  return {
    days: isObj(d.days) ? d.days : {},
    best: isObj(d.best) ? d.best : {},
    puzzles: isObj(d.puzzles) ? d.puzzles : {},
  };
}

function withDescanso(state, mutate) {
  const cur = descansoOf(state);
  const next = { days: { ...cur.days }, best: { ...cur.best }, puzzles: { ...cur.puzzles } };
  mutate(next);
  return { ...state, meta: { ...(state.meta || {}), descanso: next } };
}

/** Result already stored for today's record, or null. */
export function todayResult(state, game, now) {
  const day = descansoOf(state).days[dayKey(now)];
  return (day && day[game]) || null;
}
export function playedToday(state, game, now) { return !!todayResult(state, game, now); }

/** Is `a` a better result than `b` for this game? */
export function isBetter(game, a, b) {
  if (!b) return true;
  if (game === 'pico') return (a.score || 0) > (b.score || 0);
  if (game === 'shiritori') return (a.chain || 0) > (b.chain || 0);
  if (game === 'kanji') return !!a.won && (!b.won || a.tries < b.tries);
  if (game === 'conexiones') return !!a.won && (!b.won || a.mistakes < b.mistakes);
  return false;
}

/**
 * Store a finished game. `record:true` also writes today's result (only if there is none yet);
 * the best is updated by any play. -> { state, isBest, recorded }
 */
export function recordPlay(state, game, result, now, { record }) {
  const key = dayKey(now);
  let isBest = false;
  let recorded = false;
  const out = withDescanso(state, (d) => {
    const day = { ...(d.days[key] || {}) };
    if (record && !day[game]) { day[game] = result; d.days[key] = day; recorded = true; }
    const prev = d.best[game] || null;
    const better = isBetter(game, result, prev) && (game !== 'kanji' || result.won) && (game !== 'conexiones' || result.won)
      && !(game === 'pico' && !(result.score > 0)) && !(game === 'shiritori' && !(result.chain > 0));
    if (better) { d.best[game] = result; isBest = true; }
    // keep the slot small: 90 days of results, 3 days of puzzles
    const keys = Object.keys(d.days).sort();
    for (const k of keys.slice(0, Math.max(0, keys.length - 90))) delete d.days[k];
  });
  return { state: out, isBest, recorded };
}

export function getPuzzle(state, game, now) {
  const p = descansoOf(state).puzzles[dayKey(now)];
  return (p && p[game]) || null;
}
/** Save (or replace) today's puzzle data / progress. */
export function setPuzzle(state, game, now, data) {
  const key = dayKey(now);
  return withDescanso(state, (d) => {
    d.puzzles[key] = { ...(d.puzzles[key] || {}), [game]: data };
    const keys = Object.keys(d.puzzles).sort();
    for (const k of keys.slice(0, Math.max(0, keys.length - 3))) delete d.puzzles[k];
  });
}

// --------------------------------------------------------------------------- availability
/**
 * What each game offers right now. -> { [game]: { mode, have, need, text } }
 * mode: 'full' | 'kana' (kanji only) | 'mini' (conexiones only) | 'open' | 'closed'
 */
export function availability(content, state) {
  const seen = state.seen || {};
  const vocab = seenVocab(content, seen);
  const kanaSeen = seenOfType(content, seen, 'kana').filter((k) => !k.concept);
  const pool = kanjiPool(content, seen);
  const conx = vocab.filter((v) => Array.from(v.jp).length <= 6 && !/[（(〜～]/.test(v.jp)).length;
  const out = {};
  out.kanji = pool.length >= MIN_KANJI_WORDS
    ? { mode: 'full', have: pool.length, need: MIN_KANJI_WORDS }
    : kanaSeen.length >= 5 ? { mode: 'kana', have: pool.length, need: MIN_KANJI_WORDS } : { mode: 'closed', have: pool.length, need: MIN_KANJI_WORDS, needKana: 5 - kanaSeen.length };
  out.pico = kanaSeen.length >= MIN_PICO_KANA || vocab.length >= 4
    ? { mode: 'open', have: kanaSeen.length + vocab.length, need: MIN_PICO_KANA }
    : { mode: 'closed', have: kanaSeen.length, need: MIN_PICO_KANA };
  out.conexiones = conx >= MIN_CONEXIONES_FULL ? { mode: 'full', have: conx, need: MIN_CONEXIONES_FULL }
    : conx >= 24 ? { mode: 'mini', have: conx, need: MIN_CONEXIONES_FULL } : { mode: 'closed', have: conx, need: MIN_CONEXIONES_FULL, needMini: 24 };
  out.shiritori = vocab.length >= MIN_SHIRITORI_WORDS ? { mode: 'open', have: vocab.length, need: MIN_SHIRITORI_WORDS }
    : { mode: 'closed', have: vocab.length, need: MIN_SHIRITORI_WORDS };
  return out;
}

// --------------------------------------------------------------------------- furigana
const FURIGANA_DAYS = 7;
/** Same rule as the turn: visible until the recognition card is stable for more than 7 days. */
export function furiganaFor(state, vocabId) {
  const mode = (state.settings && state.settings.furigana) || 'auto';
  if (mode === 'siempre') return true;
  if (mode === 'nunca') return false;
  const card = vocabId && state.cards && state.cards[vocabId + '|r'];
  return !(card && card.s > FURIGANA_DAYS && card.state === 'review');
}

export { hasKanji };
