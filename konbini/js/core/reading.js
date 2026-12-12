// Lectura larga (SPEC §11): the long reading at the end of a night, JLPT-style. Pure, no DOM.
// Practice outside the turn: it never touches cards, the turn or the night's progress. The only thing
// it writes is `state.readings[unitId]` and, the first time, a few yen.
import { hasKanji } from './kana.js';
import { dayKey } from './dates.js';
import { prep, addYen, num } from './metabase.js';
import { unitStatus, furiganaShown } from './engine.js';

/** Yen for the first completed reading of a night (same as the quest for reading an episode). */
export const READING_YEN = 25;
/** Exam pace used for the suggested time: about one minute per 100 characters, never under 2. */
export const CHARS_PER_MINUTE = 100;
export const MIN_MINUTES = 2;

const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const arr = (x) => (Array.isArray(x) ? x : []);
const PUNCT_ALL = /[\p{P}\p{S}\s]/gu;

function unitOf(content, unitId) {
  if (!content) return null;
  if (content.unitById && content.unitById[unitId]) return content.unitById[unitId];
  return arr(content.units).find((u) => u && u.id === unitId) || null;
}
const itemOf = (content, id) => {
  const items = content && content.items;
  if (!items || !id) return undefined;
  return items instanceof Map ? items.get(id) : items[id];
};

/** Does this unit carry a usable reading? (paragraphs and questions present) */
export function hasReading(unit) {
  const r = unit && unit.reading;
  return !!(isObj(r) && arr(r.paras).some((p) => arr(p).length) && arr(r.questions).length);
}

/** Japanese characters of the passage (all paragraphs; punctuation and whitespace not counted). */
export function readingChars(reading) {
  let n = 0;
  for (const p of arr(reading && reading.paras)) for (const line of arr(p)) {
    if (isObj(line) && typeof line.jp === 'string') n += Array.from(line.jp.replace(PUNCT_ALL, '')).length;
  }
  return n;
}

/** Suggested exam time in minutes for a passage of `chars` characters. */
export function suggestedMinutes(chars) {
  return Math.max(MIN_MINUTES, Math.round(num(chars) / CHARS_PER_MINUTE));
}

/** Distinct note tokens ({t, r, n}; distinct = same surface `t`) in order of first appearance: title, passage, then questions. */
export function readingNotes(reading) {
  const out = [];
  const seen = new Set();
  const scan = (line) => {
    for (const tk of arr(line && line.tokens)) {
      if (!isObj(tk) || tk.n === undefined) continue;
      const key = tk.t;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ t: tk.t, r: tk.r || null, n: tk.n });
    }
  };
  if (!reading) return out;
  scan(reading.title);
  for (const p of arr(reading.paras)) for (const line of arr(p)) scan(line);
  for (const q of arr(reading.questions)) { if (!isObj(q)) continue; scan(q.q); for (const o of arr(q.options)) scan(o); }
  return out;
}

/** Token view (same shape as the engine's SentenceView tokens) + `n` (note) and `u` (underlined). */
function tokenView(content, state, tk) {
  const out = { t: tk.t };
  if (tk.x) { out.x = true; return out; }
  if (tk.p) out.p = true;
  if (tk.g) out.g = tk.g;
  const note = tk.n !== undefined;
  if (note) { out.n = String(tk.n); out.gloss = out.n; }
  if (tk.v && !note) {
    out.v = tk.v;
    const it = itemOf(content, tk.v);
    if (it) out.gloss = it.meaning;
  }
  if (tk.r && hasKanji(tk.t)) {
    out.r = tk.r;
    out.furigana = note ? true : (tk.v && itemOf(content, tk.v) ? furiganaShown(state, tk.v) : true);
  } else out.furigana = false;
  if (tk.u) out.u = true;
  return out;
}

function lineView(content, state, line) {
  if (!isObj(line)) return { jp: '', es: '', tokens: [] };
  const tokens = arr(line.tokens).filter((tk) => isObj(tk) && typeof tk.t === 'string').map((tk) => tokenView(content, state, tk));
  const out = { jp: typeof line.jp === 'string' ? line.jp : tokens.map((t) => t.t).join(''), es: typeof line.es === 'string' ? line.es : '', tokens };
  if (line.br === true) out.br = true; // a line break after this sentence (notices, lists, letters)
  return out;
}

/**
 * Everything the `reading` exercise draws, or null when the unit has no reading.
 * -> { unit, n, level, kind, title: Line, intro, paras: [[Line]], questions: [{ q: Line, options: [Line], answer, why }],
 *      notes: [{ t, r, n }], chars, minutes }   Line = { jp, es, tokens: [Token] }
 */
export function readingData(content, unit, state) {
  const u = typeof unit === 'string' ? unitOf(content, unit) : unit;
  if (!hasReading(u)) return null;
  const r = u.reading;
  const st = state || {};
  const chars = readingChars(r);
  return {
    unit: u.id, n: u.n, level: u.level || null,
    kind: typeof r.kind === 'string' ? r.kind : '',
    title: lineView(content, st, r.title),
    intro: typeof r.intro === 'string' ? r.intro : '',
    paras: arr(r.paras).map((p) => arr(p).map((line) => lineView(content, st, line))).filter((p) => p.length),
    questions: arr(r.questions).filter(isObj).map((q) => ({
      q: lineView(content, st, q.q),
      options: arr(q.options).map((o) => lineView(content, st, o)),
      answer: Number.isInteger(q.answer) ? q.answer : 0,
      why: typeof q.why === 'string' ? q.why : '',
    })),
    notes: readingNotes(r),
    chars,
    minutes: suggestedMinutes(chars),
  };
}

/**
 * -> { has, open, done, right, of, best, tries, ms, at }. `open` = the night is done (unitStatus);
 * `done` = the reading was completed at least once.
 */
export function readingStatus(state, content, unitId) {
  const u = unitOf(content, unitId);
  const has = hasReading(u);
  const st = has ? unitStatus(state || {}, content).find((x) => x.unit === unitId) : null;
  const rec = state && isObj(state.readings) && isObj(state.readings[unitId]) ? state.readings[unitId] : null;
  return {
    has,
    open: !!(st && st.status === 'done'),
    done: !!rec,
    right: rec ? num(rec.right) : 0,
    of: rec ? num(rec.of) : has ? arr(u.reading.questions).length : 0,
    best: rec ? num(rec.best) : 0,
    tries: rec ? num(rec.tries) : 0,
    ms: rec ? num(rec.ms) : 0,
    at: rec ? num(rec.at, null) : null,
  };
}

/** The most recent (highest) done night whose reading was never completed -> { unit, n, title, kind } | null. */
export function pendingReading(state, content) {
  const done = new Set(unitStatus(state || {}, content).filter((x) => x.status === 'done').map((x) => x.unit));
  const readings = (state && isObj(state.readings)) ? state.readings : {};
  const units = arr(content && content.units).slice().sort((a, b) => (b.n || 0) - (a.n || 0));
  for (const u of units) {
    if (!done.has(u.id) || !hasReading(u) || isObj(readings[u.id])) continue;
    const t = isObj(u.reading.title) ? u.reading.title : {};
    return { unit: u.id, n: u.n, title: { jp: t.jp || '', es: t.es || '' }, kind: u.reading.kind || '' };
  }
  return null;
}

/**
 * Store one completed reading. -> { state, firstTime, reward }. Never mutates the input.
 * state.readings[unitId] = { right, of, best, tries, ms, at }; the first completion pays READING_YEN.
 */
export function recordReading(state, unitId, result, now) {
  const res = result || {};
  const of = Math.max(0, Math.floor(num(res.of)));
  const right = Math.max(0, Math.min(of, Math.floor(num(res.right))));
  const prev = state && isObj(state.readings) && isObj(state.readings[unitId]) ? state.readings[unitId] : null;
  const s = prep(state || {}, now);
  const rec = {
    right, of,
    best: Math.max(right, prev ? num(prev.best) : 0),
    tries: (prev ? Math.max(0, Math.floor(num(prev.tries))) : 0) + 1,
    ms: Math.max(0, Math.round(num(res.ms))),
    at: num(now, 0),
  };
  s.readings = { ...((state && isObj(state.readings)) ? state.readings : {}), [unitId]: rec };
  const firstTime = !prev;
  const reward = firstTime ? addYen(s, READING_YEN, dayKey(now)) : 0;
  return { state: s, firstTime, reward };
}
