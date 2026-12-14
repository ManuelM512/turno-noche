// Turn engine (SPEC §10). Pure: every function takes state and returns a new state plus events.
// The engine decides which exercise kind each slot uses and builds a complete, self-contained
// Task.data; js/ex/ modules only draw it and return an Outcome. Shapes: docs/API.md "Core B".
import { rngFrom } from './rng.js';
import { DAY_MS, gameDay, dayKey, startOfGameDay } from './dates.js';
import { newCard, review, seedKnown, retentionFor, balanceRange } from './srs.js';
import { gradeOutcome, updateMedian } from './grading.js';
import { hasKanji, isKatakana, isKana, toHiragana, kanaToRomaji, splitKana, answersMatch } from './kana.js';
import * as conj from './conjugate.js';
import {
  pickDistractors, usableSentences, sentenceUsable, particlePool, itemText, glossKey, optionsConflict, isConceptKana,
  conjBase, stripDeco, particleConflict, detectForm,
} from './content.js';
import {
  composeTurn, unitStates, frontierUnit, pendingItems, newAllowance, facetOf, itemOfCard, pacing,
} from './scheduler.js';
import * as realMeta from './meta.js';

// ------------------------------------------------------------------ meta (motivation) hook

let META = realMeta;
/** Override the motivation step (tests). Pass null to restore meta.js. */
export function setMeta(impl) { META = impl || realMeta; }
export function getMeta() { return META; }

// ------------------------------------------------------------------ constants
export const LEECH_LAPSES = 5;
export const LEECH_PAUSE_MS = 2 * DAY_MS;
export const FURIGANA_DAYS = 7;
export const ROMAJI_MASTERED_DAYS = 7;
export const STALE_TURN_MS = 12 * 3600000;
export const ACCURACY_FLOOR = 0.7;
export const ACCURACY_WINDOW = 8;
export const MAX_RETRIES_PER_CARD = 3;
export const SEED_SPREAD_DAYS = 60;
export const COUPLE_MIN_DAYS = 1;    // a production success refreshes recognition reviewed >= 1 day ago
export const TURN_TASK_ROOM = 8;     // retries stop growing a turn past size + 8 scored exercises
export const PILOT_TASK_ROOM = 6;    // pilot turns (night 1): size + 6, dialogue included
export const SHIFT_START_MINUTES = 22 * 60; // the night shift opens at 22:00 (STORY-BIBLE)
export const SHIFT_MINUTES = 420; // 22:00 -> 05:00
const NEAR_FIRST_TRY = ['particle-spelling', 'script', 'synonym'];
const TENCHO = 'c:tencho';

const KINDS = ['intro', 'mc-meaning', 'mc-form', 'type-kana', 'listen-pick', 'pairs', 'cloze', 'build',
  'conjugate', 'kanji-parts', 'trucha', 'dialogue', 'translate-pick'];
export { KINDS };

// Exercise mix per item type, facet and maturity: [kind, weight]. Builders return null when a kind
// cannot run (no voice, no keyboard, no usable sentence, no build data, no confusables...).
const MIX = {
  'kana|r': {
    early: [['mc-meaning', 6], ['pairs', 2], ['trucha', 2]],
    mid: [['mc-meaning', 3], ['pairs', 3], ['trucha', 3]],
    mature: [['mc-meaning', 2], ['pairs', 2], ['trucha', 3]],
  },
  'kana|p': {
    early: [['mc-form', 6], ['trucha', 2], ['listen-pick', 2]],
    mid: [['mc-form', 3], ['trucha', 3], ['listen-pick', 4], ['type-kana', 2]],
    mature: [['mc-form', 2], ['trucha', 3], ['listen-pick', 4], ['type-kana', 3]],
  },
  'vocab|r': {
    early: [['mc-meaning', 6], ['listen-pick', 2], ['pairs', 1]],
    mid: [['mc-meaning', 3], ['listen-pick', 3], ['pairs', 2], ['translate-pick', 2]],
    mature: [['mc-meaning', 2], ['listen-pick', 3], ['pairs', 1], ['translate-pick', 3]],
  },
  'vocab|p': {
    early: [['mc-form', 5], ['type-kana', 3], ['trucha', 1]],
    mid: [['type-kana', 5], ['mc-form', 2], ['cloze', 2], ['conjugate', 2]],
    mature: [['type-kana', 4], ['cloze', 4], ['conjugate', 3], ['mc-form', 1]],
  },
  'kanji|r': {
    early: [['mc-meaning', 6], ['pairs', 1], ['trucha', 2]],
    mid: [['mc-meaning', 3], ['pairs', 2], ['trucha', 2]],
    mature: [['mc-meaning', 2], ['pairs', 2], ['trucha', 2]],
  },
  'kanji|p': {
    early: [['kanji-parts', 4], ['mc-form', 4], ['type-kana', 1]],
    mid: [['type-kana', 4], ['kanji-parts', 3], ['mc-form', 1]],
    mature: [['type-kana', 5], ['kanji-parts', 2], ['mc-form', 1]],
  },
  'grammar|r': {
    early: [['cloze', 6], ['translate-pick', 1]],
    mid: [['cloze', 4], ['translate-pick', 2]],
    mature: [['cloze', 3], ['translate-pick', 3]],
  },
  'grammar|p': {
    early: [['build', 4], ['conjugate', 3], ['cloze', 2]],
    mid: [['cloze', 4], ['build', 3], ['conjugate', 4]],
    mature: [['cloze', 4], ['conjugate', 4], ['build', 2]],
  },
};
// Small / special kana (っ ー ゃ…): recognition card only, multiple choice only.
const CONCEPT_MIX = { early: [['mc-meaning', 6], ['trucha', 3]], mid: [['mc-meaning', 4], ['trucha', 4]], mature: [['mc-meaning', 3], ['trucha', 4]] };
const PLAYER = 'c:you';
// Last resort per facet when nothing in the mix can run.
const FALLBACK = { r: ['mc-meaning', 'cloze', 'translate-pick'], p: ['mc-form', 'cloze', 'build', 'mc-meaning'] };
// Immediate recognition right after an intro.
const LEARN_KIND = { kana: 'mc-meaning', vocab: 'mc-meaning', kanji: 'mc-meaning', grammar: 'cloze' };

export function maturity(card) {
  if (!card || card.state !== 'review' || !(card.s >= 4) || card.reps < 1) return 'early';
  return card.s < 21 ? 'mid' : 'mature';
}

// ------------------------------------------------------------------ small utils
const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const arr = (x) => (Array.isArray(x) ? x : []);
const p2 = (n) => String(n).padStart(2, '0');

export function hourOf(minutes) {
  const m = Math.max(0, Math.min(SHIFT_MINUTES, Math.round(minutes / 5) * 5));
  const t = (SHIFT_START_MINUTES + m) % 1440;
  return `${p2(Math.floor(t / 60))}:${p2(t % 60)}`;
}

/** Copy of the parts of state the engine writes (never mutates the input). */
function own(state) {
  const meta = isObj(state.meta) ? state.meta : {};
  return {
    ...state,
    cards: { ...(state.cards || {}) },
    seen: { ...(state.seen || {}) },
    units: { ...(state.units || {}) },
    medians: { ...(state.medians || {}) },
    meta: {
      ...meta,
      newToday: { ...(meta.newToday || { dayKey: null, count: 0 }) },
      flags: { ...(meta.flags || {}), furiganaSeen: arr(meta.flags && meta.flags.furiganaSeen).slice() },
    },
    turn: state.turn ? structuredClone(state.turn) : null,
  };
}

function firstSentence(text) {
  const s = String(text || '').trim();
  const m = s.match(/^.*?[.!?](\s|$)/);
  return (m ? m[0] : s).trim();
}

function explainOf(item) {
  if (!item) return '';
  switch (item.type) {
    case 'kana': return item.mn || `${item.ch} se lee «${item.ro}».`;
    case 'vocab': return item.note || `${item.jp}${item.jp !== item.kana ? `（${item.kana}）` : ''}: ${item.es.join(', ')}.`;
    case 'kanji': return item.mn || `${item.ch}: ${item.es.join(', ')}.`;
    case 'grammar': return firstSentence(item.explain) || item.title || '';
    default: return '';
  }
}

const speechOfSentence = (s) => s.tokens.filter((t) => !t.x).map((t) => t.r || t.t).join('');

export function speakOf(item) {
  if (item.type === 'kana') return item.ch;
  if (item.type === 'vocab') return item.kana || item.jp;
  if (item.type === 'kanji') return item.reading || item.ch;
  return null;
}

// ------------------------------------------------------------------ build context
function makeCtx(s, content, now, rng, events) {
  const t = s.turn;
  return {
    s, content, now, rng, events, t,
    seen: s.seen,
    caps: (t && t.caps) || { voice: false, keyboard: true },
    settings: s.settings || {},
    kanaNight: !!(t && t.kanaNight),
  };
}

const seenHas = (ctx, id) => !!ctx.seen[id];

/** Should this word show furigana? Emits `furigana-off` the first time it is shown without. */
function furiganaFor(ctx, vocabId, { silent = false } = {}) {
  const mode = ctx.settings.furigana || 'auto';
  if (mode === 'siempre') return true;
  if (mode === 'nunca') return false;
  const card = vocabId && ctx.s.cards[vocabId + '|r'];
  const hide = !!(card && card.s > FURIGANA_DAYS && card.state === 'review');
  if (!hide) return true;
  if (!silent) {
    const fs = ctx.s.meta.flags.furiganaSeen;
    if (!fs.includes(vocabId)) {
      fs.push(vocabId);
      const it = ctx.content.items[vocabId];
      ctx.events.push({ type: 'furigana-off', itemId: vocabId, text: `Leíste ${it ? it.jp : vocabId} sin ayuda.` });
      if (ctx.t) ctx.t.stats.furiganaDropped.push(vocabId);
    }
  }
  return false;
}

/**
 * Furigana rule of §7 outside a turn (episode re-reads, long readings): same decision as inside the
 * turn, silent (no `furigana-off` event, nothing written). Pure.
 */
export function furiganaShown(state, vocabId) {
  const s = state || {};
  return furiganaFor({ settings: s.settings || {}, s: { cards: s.cards || {} } }, vocabId, { silent: true });
}

/** Token view for the UI. opts.blank: token index replaced by a gap. */
function sentenceView(ctx, s, opts = {}) {
  const tokens = s.tokens.map((tk, i) => {
    if (i === opts.blank) return { blank: true, t: '＿＿', p: !!tk.p };
    const out = { t: tk.t };
    if (tk.x) { out.x = true; return out; }
    if (tk.p) out.p = true;
    if (tk.g) out.g = tk.g;
    if (tk.v) {
      out.v = tk.v;
      const it = ctx.content.items[tk.v];
      if (it) out.gloss = it.meaning;
    }
    if (tk.r && hasKanji(tk.t)) {
      out.r = tk.r;
      out.furigana = tk.v && ctx.content.items[tk.v] ? furiganaFor(ctx, tk.v, { silent: opts.silent }) : true;
    } else out.furigana = false;
    return out;
  });
  return { id: s.id, jp: s.jp, es: s.es, who: s.who || null, tokens };
}

function wordView(ctx, item, { silent = false } = {}) {
  const out = { text: item.jp, reading: item.kana, lang: 'ja' };
  out.furigana = hasKanji(item.jp) ? furiganaFor(ctx, item.id, { silent }) : false;
  return out;
}

/** Romaji hints for kana not yet mastered, only during kana nights (SPEC §7). */
function romajiHints(ctx, texts) {
  if (!ctx.settings.romajiHelp || !ctx.kanaNight) return null;
  const out = {};
  for (const text of texts) {
    const chs = Array.from(String(text || ''));
    for (let i = 0; i < chs.length; i++) {
      let id = null;
      let key = chs[i];
      if (i + 1 < chs.length && ctx.content.items['k:' + chs[i] + chs[i + 1]]) { key = chs[i] + chs[i + 1]; id = 'k:' + key; i++; }
      else if (ctx.content.items['k:' + chs[i]]) id = 'k:' + chs[i];
      if (!id || out[key]) continue;
      const card = ctx.s.cards[id + '|r'];
      if (card && card.s >= ROMAJI_MASTERED_DAYS) continue;
      out[key] = ctx.content.items[id].ro;
    }
  }
  return Object.keys(out).length ? out : null;
}

function mcFrom(ctx, entries) {
  // entries[0] is the correct one; each { text, ...extra }
  const order = ctx.rng.shuffle(entries.map((e, i) => i));
  return { options: order.map((i) => entries[i]), answer: order.indexOf(0) };
}

function seenSetFor(ctx) { return ctx.seen; }

/** Pick a sentence for an item: usable, not the last one used for this card, not used this turn. */
function pickSentence(ctx, card, cardId, cands) {
  if (!cands.length) return null;
  const used = (ctx.t && ctx.t.usedSentences[cardId]) || [];
  let pool = cands.filter((s) => s.id !== (card && card.ls) && !used.includes(s.id));
  if (!pool.length) pool = cands.filter((s) => !used.includes(s.id));
  if (!pool.length) pool = cands.filter((s) => s.id !== (card && card.ls));
  if (!pool.length) pool = cands;
  return ctx.rng.pick(pool);
}

function whoFor(ctx, item, sentence) {
  if (sentence && sentence.who && sentence.who !== PLAYER && ctx.content.characters[sentence.who]) return sentence.who;
  const u = item && item.unit ? ctx.content.unitById[item.unit] : null;
  const started = (ctx.t && ctx.t.cast) || [];
  if (started.length && ctx.rng.next() < 0.35) return ctx.rng.pick(started);
  if (u && u.character) return u.character;
  return started[0] || null;
}

// ------------------------------------------------------------------ builders
// Each returns { data, sentenceId?, production?, who? } or null when the kind cannot run.

function bMcMeaning(ctx, item) {
  const field = item.type === 'kana' ? 'romaji' : 'meaning';
  const prefer = item.type === 'kana' ? item.confuse.filter((c) => seenHas(ctx, c))
    : item.type === 'kanji' ? arr(item.lookalikes).filter((g) => g.id && seenHas(ctx, g.id)).map((g) => g.id) : [];
  let ds = [];
  if (prefer.length) {
    const c = ctx.content.items[ctx.rng.pick(prefer)];
    if (c && !optionsConflict(ctx.content, item, c, field)) ds.push(c);
  }
  ds = ds.concat(pickDistractors(ctx.content, item, { n: 3 - ds.length, field, seen: seenSetFor(ctx), rng: ctx.rng, exclude: ds.map((d) => d.id) }));
  ds = ds.filter((d, i) => !ds.slice(0, i).some((e) => optionsConflict(ctx.content, d, e, field)));
  if (ds.length < 2) return null;
  let prompt;
  if (item.type === 'vocab') prompt = { ...wordView(ctx, item), kind: 'word' };
  else if (item.type === 'grammar') prompt = { text: item.pattern || item.title, lang: 'ja', kind: 'pattern' };
  else prompt = { text: item.form, lang: 'ja', kind: item.type };
  const mc = mcFrom(ctx, [item, ...ds].map((x) => ({ text: itemText(x, field), itemId: x.id })));
  return {
    data: {
      prompt, ...mc, answerText: itemText(item, field),
      reveal: item.type === 'vocab' ? `${item.jp}（${item.kana}）= ${item.es.join(', ')}` : `${item.form} = ${itemText(item, field)}`,
      explain: explainOf(item), speak: speakOf(item),
      romaji: item.type === 'vocab' ? romajiHints(ctx, [item.jp]) : null,
    },
  };
}

function bMcForm(ctx, item) {
  if (item.type === 'grammar') return null;
  // kanji: look-alike glyphs first (course kanji or not), then ordinary distractors
  const glyphs = item.type === 'kanji' ? kanjiLookalikes(ctx, item).slice(0, 2) : [];
  const ds = pickDistractors(ctx.content, item, { n: 3 - glyphs.length, field: 'form', seen: seenSetFor(ctx), rng: ctx.rng, exclude: glyphs.map((g) => g.id).filter(Boolean) })
    .filter((d) => !glyphs.some((g) => g.ch === d.form));
  if (ds.length + glyphs.length < 2) return null;
  let prompt;
  if (item.type === 'kana') prompt = { text: item.ro, kind: 'romaji', script: item.script, lang: 'es' };
  else prompt = meaningPrompt(ctx, item);
  const opt = (x) => (x.type === 'vocab'
    ? { text: x.jp, reading: x.kana, furigana: hasKanji(x.jp) ? furiganaFor(ctx, x.id, { silent: true }) : false, itemId: x.id }
    : { text: x.form, itemId: x.id });
  const mc = mcFrom(ctx, [...[item].map(opt), ...glyphs.map((g) => ({ text: g.ch, itemId: g.id })), ...ds.map(opt)]);
  return {
    data: {
      prompt, ...mc, answerText: item.form,
      reveal: item.type === 'vocab' ? `${item.jp}（${item.kana}）` : item.form,
      explain: explainOf(item), speak: speakOf(item),
      romaji: item.type === 'vocab' ? romajiHints(ctx, [item.jp, ...ds.map((d) => d.jp)]) : null,
    },
  };
}

/**
 * Spanish prompt for a word/kanji. `cue` is the ready-to-show text: all glosses, plus note / part of
 * speech / night title when another course item shares a gloss (`disambiguated: true`).
 */
function meaningPrompt(ctx, item) {
  const cue = (ctx.content.cues && ctx.content.cues[item.id]) || { text: item.es.join(', '), needed: false };
  return { text: item.es.join(', '), kind: 'meaning', lang: 'es', cue: cue.text, disambiguated: !!cue.needed };
}

/** Course words that share a gloss with the target: typing one of them is not an error (retry). */
function synonymData(ctx, item) {
  const ids = (ctx.content.synonyms && ctx.content.synonyms[item.id]) || [];
  const syn = ids.map((id) => ctx.content.items[id]).filter((o) => o && o.type === 'vocab' && !answersMatch(o.kana, { kana: item.kana, jp: stripDeco(item.jp), alts: [] }));
  if (!syn.length) return { synonyms: [], synonymHint: null };
  const first = splitKana(toHiragana(item.kana))[0] || '';
  const cue = ctx.content.cues[item.id];
  const extra = cue && cue.needed && cue.text !== item.es.join(', ') ? `${cue.text}; ` : '';
  return {
    synonyms: syn.map((o) => ({ id: o.id, kana: o.kana, jp: stripDeco(o.jp), alts: arr(o.alts).map(stripDeco) })),
    synonymHint: `También significa eso; acá busco otra palabra: ${extra}empieza con «${first}».`,
  };
}

function scriptOf(text) {
  const chs = Array.from(String(text)).filter((c) => isKana(c) && c !== 'ー');
  return chs.length && chs.every((c) => isKatakana(c)) ? 'k' : 'h';
}

// Listening needs sound for that very text: with recordings only (no Japanese voice on the device), not everything has one.
const sayable = (ctx, text) => typeof ctx.content.canSay !== 'function' || !!ctx.content.canSay(text);

function bTypeKana(ctx, item, facet) {
  if (ctx.caps.keyboard === false) return null;
  if (item.type === 'kana') {
    if (!ctx.caps.voice || !sayable(ctx, item.ch)) return null; // typing the kana for a romaji prompt would be trivial
    return {
      production: true,
      data: {
        mode: 'audio', prompt: { kind: 'audio', text: null }, speak: item.ch, script: item.script,
        target: { kana: item.ch, jp: item.ch, alts: [] }, reveal: `${item.ch} (${item.ro})`, explain: explainOf(item),
      },
    };
  }
  if (item.type === 'vocab') {
    return {
      production: true,
      data: {
        mode: 'word', prompt: { ...meaningPrompt(ctx, item), pos: item.pos }, ...synonymData(ctx, item),
        script: scriptOf(item.kana), target: { kana: item.kana, jp: stripDeco(item.jp), alts: arr(item.alts).map(stripDeco) },
        reveal: item.jp !== item.kana ? `${item.jp}（${item.kana}）` : item.jp, explain: explainOf(item), speak: speakOf(item),
      },
    };
  }
  if (item.type === 'kanji' && facet === 'p') {
    const words = item.words.map((w) => ctx.content.items[w]).filter((w) => w && w.type === 'vocab' && seenHas(ctx, w.id) && w.jp.includes(item.ch));
    const w = ctx.rng.pick(words);
    if (!w) return null;
    return {
      production: true,
      data: {
        mode: 'reading', prompt: { kind: 'reading', text: w.jp, highlight: item.ch, es: w.meaning, lang: 'ja' },
        script: 'h', target: { kana: w.kana, jp: w.kana, alts: [] }, word: w.id,
        reveal: `${w.jp}（${w.kana}）`, explain: explainOf(item), speak: w.kana,
      },
    };
  }
  return null;
}

function bListenPick(ctx, item, facet) {
  if (!ctx.caps.voice || !sayable(ctx, item.type === 'kana' ? item.ch : item.kana)) return null;
  if (item.type === 'kana' && facet === 'p') {
    const ds = pickDistractors(ctx.content, item, { n: 3, field: 'form', seen: seenSetFor(ctx), rng: ctx.rng });
    if (ds.length < 2) return null;
    const mc = mcFrom(ctx, [item, ...ds].map((x) => ({ text: x.ch, itemId: x.id })));
    return { data: { prompt: { kind: 'audio' }, speak: item.ch, show: 'kana', ...mc, answerText: item.ch, reveal: `${item.ch} (${item.ro})`, explain: explainOf(item) } };
  }
  if (item.type === 'vocab' && facet === 'r') {
    const ds = pickDistractors(ctx.content, item, { n: 3, field: 'meaning', seen: seenSetFor(ctx), rng: ctx.rng });
    if (ds.length < 2) return null;
    const mc = mcFrom(ctx, [item, ...ds].map((x) => ({ text: x.meaning, itemId: x.id })));
    return { data: { prompt: { kind: 'audio' }, speak: item.kana, show: 'meaning', ...mc, answerText: item.meaning, reveal: `${item.jp}（${item.kana}）= ${item.es.join(', ')}`, explain: explainOf(item) } };
  }
  return null;
}

function bPairs(ctx, item) {
  if (item.type === 'grammar') return null;
  const right = item.type === 'kana' ? 'romaji' : 'meaning';
  const ds = pickDistractors(ctx.content, item, { n: 4, field: right, seen: seenSetFor(ctx), rng: ctx.rng })
    .filter((d) => seenHas(ctx, d.id));
  // left texts must be unique too
  const all = [item, ...ds].filter((x, i, a) => a.findIndex((y) => y.form === x.form) === i);
  if (all.length < 5) return null;
  const five = all.slice(0, 5);
  const left = ctx.rng.shuffle(five.map((x) => (x.type === 'vocab'
    ? { key: x.id, text: x.jp, reading: x.kana, furigana: hasKanji(x.jp) ? furiganaFor(ctx, x.id, { silent: true }) : false }
    : { key: x.id, text: x.form })));
  const rightCol = ctx.rng.shuffle(five.map((x) => ({ key: x.id, text: itemText(x, right) })));
  return {
    data: {
      left, right: rightCol, target: item.id, rightKind: right,
      reveal: five.map((x) => `${x.form} = ${itemText(x, right)}`).join(' · '), explain: explainOf(item),
    },
  };
}

/** Kanji look-alike glyphs usable as wrong options: outside glyphs always, course kanji unless synonyms. */
function kanjiLookalikes(ctx, item) {
  return arr(item.lookalikes).filter((x) => !x.id || !optionsConflict(ctx.content, item, ctx.content.items[x.id], 'form'));
}

function bTrucha(ctx, item, facet) {
  if (item.type === 'kanji') {
    // the kanji among its look-alikes (glyphs need not be course items): Spanish prompt, glyph options
    const glyphs = kanjiLookalikes(ctx, item).slice(0, 3);
    if (!glyphs.length) return null;
    let opts = glyphs.map((g) => ({ text: g.ch, itemId: g.id }));
    if (opts.length < 2) {
      const more = pickDistractors(ctx.content, item, { n: 2 - opts.length, field: 'form', seen: seenSetFor(ctx), rng: ctx.rng, exclude: glyphs.map((g) => g.id).filter(Boolean) })
        .filter((d) => !opts.some((o) => o.text === d.ch));
      opts = opts.concat(more.map((d) => ({ text: d.ch, itemId: d.id })));
    }
    if (opts.length < 2) return null;
    const mc = mcFrom(ctx, [{ text: item.ch, itemId: item.id }, ...opts]);
    const contrast = glyphs.map((g) => (g.id ? `${g.ch} = ${ctx.content.items[g.id].meaning}` : g.ch)).join(' · ');
    return {
      data: {
        prompt: meaningPrompt(ctx, item), ...mc, answerText: item.ch, lookalikes: glyphs.map((g) => g.id || g.ch),
        reveal: `${item.ch} = ${item.meaning}`, explain: explainOf(item), contrast: `Ojo con: ${contrast}`, speak: speakOf(item),
      },
    };
  }
  const conf = arr(item.confuse).map((id) => ctx.content.items[id]).filter((c) => c && c.id !== item.id && seenHas(ctx, c.id));
  let mates;
  let field;
  let prompt;
  if (item.type === 'kana') {
    if (facet === 'r') {
      field = 'romaji';
      mates = conf.filter((c) => c.ro !== item.ro);
      prompt = { text: item.ch, kind: 'kana', lang: 'ja' };
    } else {
      field = 'form';
      mates = conf.filter((c) => c.ch !== item.ch && !(c.ro === item.ro && c.script === item.script));
      prompt = { text: item.ro, kind: 'romaji', script: item.script, lang: 'es' };
    }
  } else if (item.type === 'vocab') {
    field = facet === 'r' ? 'meaning' : 'form';
    mates = conf.filter((c) => !optionsConflict(ctx.content, item, c, field));
    prompt = facet === 'r' ? { text: item.form, kind: item.type, lang: 'ja' } : meaningPrompt(ctx, item);
  } else return null;
  // option texts must be distinct
  mates = mates.filter((m, i) => itemText(m, field) !== itemText(item, field) && mates.findIndex((x) => itemText(x, field) === itemText(m, field)) === i);
  if (!mates.length) return null;
  mates = mates.slice(0, 3);
  if (mates.length < 2) {
    const more = pickDistractors(ctx.content, item, { n: 2 - mates.length, field, seen: seenSetFor(ctx), rng: ctx.rng, exclude: mates.map((m) => m.id) })
      .filter((d) => !mates.some((m) => itemText(m, field) === itemText(d, field)));
    mates = mates.concat(more);
  }
  const mc = mcFrom(ctx, [item, ...mates].map((x) => ({ text: itemText(x, field), itemId: x.id })));
  const contrast = mates.filter((m) => conf.includes(m)).map((m) => `${m.form} = ${itemText(m, item.type === 'kana' ? 'romaji' : 'meaning')}`).join(' · ');
  return {
    data: {
      prompt, ...mc, answerText: itemText(item, field), lookalikes: mates.filter((m) => conf.includes(m)).map((m) => m.id),
      reveal: `${item.form} = ${itemText(item, item.type === 'kana' ? 'romaji' : 'meaning')}`,
      explain: explainOf(item), contrast: contrast ? `Ojo con: ${contrast}` : null, speak: speakOf(item),
    },
  };
}

function particleOptions(ctx, answer, maxN) {
  // never a particle that could also be defensible in the slot (は/が/も, に/へ, と/や...)
  const pool = particlePool(ctx.content, maxN).filter((p) => !particleConflict(answer, p) && toHiragana(p) !== toHiragana(answer));
  return ctx.rng.shuffle(pool.slice(0, 8)).slice(0, 3);
}

/** Other forms of the same word (cloze/conjugate choice distractors). `base` = conjBase(word). */
function formDistractors(ctx, base, answer, n = 3) {
  const outs = [];
  for (const f of ctx.rng.shuffle(conj.FORMS.map((x) => x.id))) {
    const w = conj.conjugateWritten(base.jp, base.kana, base.pos, f);
    if (!w || w === answer || outs.includes(w)) continue;
    const alts = typeof conj.conjugateWrittenAlts === 'function' ? conj.conjugateWrittenAlts(base.jp, base.kana, base.pos, f) : [];
    if (alts.includes(answer)) continue;
    outs.push(w);
    if (outs.length >= n) break;
  }
  return outs;
}

function formAlts(base, form) {
  return [...new Set([
    ...(typeof conj.conjugateWrittenAlts === 'function' ? conj.conjugateWrittenAlts(base.jp, base.kana, base.pos, form) : []),
    ...(typeof conj.conjugateAlts === 'function' ? conj.conjugateAlts(base.kana, base.pos, form) : []),
  ])];
}

function maxSeenN(ctx) {
  let m = 0;
  for (const id of Object.keys(ctx.seen)) { const it = ctx.content.items[id]; if (it && it.n > m) m = it.n; }
  return m;
}

// Kana nights: a sentence is an exercise only when the learner can actually read it. At most a
// third of its kana may still be unknown (those get romaji), and the word being practised must
// appear in letters already met (so よかった never tests いい on the first night).
const KANA_NIGHT_UNREAD_MAX = 0.34;
function kanaReadable(ctx, s, itemId) {
  if (!ctx.kanaNight) return true;
  const isNew = (ch) => !!ctx.content.items['k:' + ch] && !seenHas(ctx, 'k:' + ch);
  const kana = Array.from(s.jp).filter((ch) => ctx.content.items['k:' + ch]);
  if (kana.length && kana.filter(isNew).length / kana.length > KANA_NIGHT_UNREAD_MAX) return false;
  if (itemId) {
    const tk = s.tokens.find((t) => t.v === itemId);
    if (tk && Array.from(tk.t).some(isNew)) return false;
  }
  return true;
}
function usable(ctx, opts, itemId) {
  return usableSentences(ctx.content, ctx.seen, opts).filter((s) => kanaReadable(ctx, s, itemId));
}

/**
 * Sentences to test grammar point `item`: prefer ones whose other grammar is all introduced; fall
 * back to ones whose missing grammar belongs to the same night (shown in passing, not tested).
 */
function grammarSentences(ctx, item, opts = {}, keep = () => true) {
  const strict = usable(ctx, { grammar: item.id, ...opts }).filter(keep);
  if (strict.length) return strict;
  return usable(ctx, { grammar: item.id, sameNight: item.unit, ...opts }).filter(keep);
}

/** Blank candidates for a grammar point in a sentence. -> [{ bi, word?, form?, stem? }] */
function clozeTargets(ctx, s, item) {
  const out = [];
  s.tokens.forEach((tk, i) => {
    if (tk.g !== item.id) return;
    const hit = (ctx.content.conjForms[item.id] || []).find((c) => c.sid === s.id && c.ti === i);
    if (hit) out.push({ bi: i, word: ctx.content.items[hit.vid], form: hit.form, stem: hit.stem ?? null });
    else out.push({ bi: i });
  });
  if (out.length) return out;
  // one-token writing without a `g` on the token: blank a conjugated word showing this point's form
  const forms = formsOfGrammar(ctx.content, item);
  if (!forms.length) return out;
  s.tokens.forEach((tk, i) => {
    const w = tk.v && ctx.content.items[tk.v];
    if (!w || !conjBase(w)) return;
    const f = detectForm(w, tk.t);
    if (f && forms.includes(f)) out.push({ bi: i, word: w, form: f, stem: null });
  });
  return out;
}

function bCloze(ctx, item, facet, card, cardId) {
  const typed = facet === 'p' && ctx.caps.keyboard !== false;
  let cands = [];
  if (item.type === 'grammar') {
    cands = grammarSentences(ctx, item, {}, (s) => clozeTargets(ctx, s, item).length > 0);
  } else if (item.type === 'vocab' && facet === 'p') {
    const forms = [stripDeco(item.jp), item.jp, item.kana];
    cands = usable(ctx, { vocab: item.id }, item.id).filter((s) => s.tokens.some((t) => t.v === item.id && forms.includes(t.t)));
  } else return null;
  const s = pickSentence(ctx, card, cardId, cands);
  if (!s) return null;
  let target;
  if (item.type === 'grammar') target = ctx.rng.pick(clozeTargets(ctx, s, item));
  else {
    const forms = [stripDeco(item.jp), item.jp, item.kana];
    target = { bi: ctx.rng.pick(s.tokens.map((t, i) => i).filter((i) => s.tokens[i].v === item.id && forms.includes(s.tokens[i].t))) };
  }
  const bi = target.bi;
  const tk = s.tokens[bi];
  const answer = tk.t;
  const reading = toHiragana(tk.r || tk.t);
  const base = target.word ? conjBase(target.word) : null;
  const stemText = target.stem != null ? s.tokens[target.stem].t : '';
  const stemKana = target.stem != null ? toHiragana(s.tokens[target.stem].r || s.tokens[target.stem].t) : '';
  // conjugated forms, cut down to the ending when the stem is a separate token
  const cut = (w) => (stemText ? (w.startsWith(stemText) ? w.slice(stemText.length) : (w.startsWith(stemKana) ? w.slice(stemKana.length) : null)) : w);
  const data = {
    sentence: sentenceView(ctx, s, { blank: bi }), blank: bi, es: s.es,
    input: typed ? 'type' : 'choice',
    hint: item.type === 'grammar' ? item.title : ((ctx.content.cues && ctx.content.cues[item.id] && ctx.content.cues[item.id].text) || item.meaning),
    answerText: answer,
    reveal: s.jp, explain: explainOf(item), contrast: item.contrast || null, speak: speechOfSentence(s),
    romaji: romajiHints(ctx, [s.jp]),
  };
  if (typed) {
    const alts = base && target.form ? formAlts(base, target.form).map(cut).filter((a) => a && a !== answer && a !== reading) : [];
    data.target = { kana: reading, jp: stripDeco(answer), alts: [...new Set(alts)] };
    data.script = scriptOf(reading);
    if (item.type === 'vocab') Object.assign(data, synonymData(ctx, item));
  } else {
    let ds;
    if (tk.p) ds = particleOptions(ctx, answer, Math.max(item.n || 1, maxSeenN(ctx)));
    else if (base && target.form) {
      const full = stemText + answer;
      // ask for every form: only those sharing the on-screen stem survive the cut
      ds = formDistractors(ctx, base, full, stemText ? 40 : 6).map(cut).filter((d) => d && d !== answer);
      const alts = formAlts(base, target.form).map(cut);
      ds = ds.filter((d) => !alts.includes(d)).slice(0, 3);
    } else if (item.type === 'vocab') ds = pickDistractors(ctx.content, item, { n: 3, field: 'form', seen: ctx.seen, rng: ctx.rng }).map((d) => d.jp);
    else {
      // surfaces of other grammar points' tokens (no particles, no conflicts)
      const others = [];
      for (const g of ctx.content.itemsByType.grammar) {
        if (g.id === item.id) continue;
        for (const sid of ctx.content.sentencesByGrammar[g.id] || []) {
          const t2 = ctx.content.sentences[sid].tokens.find((x) => x.g === g.id);
          if (t2 && !t2.p && t2.t !== answer && !others.includes(t2.t)) others.push(t2.t);
        }
      }
      ds = ctx.rng.shuffle(others).slice(0, 3);
    }
    ds = [...new Set(ds)].filter((d) => d !== answer);
    if (ds.length < 2) return null; // not enough defensible distractors: another kind is chosen
    Object.assign(data, mcFrom(ctx, [answer, ...ds.slice(0, 3)].map((t) => ({ text: t }))));
  }
  return { data, sentenceId: s.id, production: typed, who: s.who };
}

function bTranslatePick(ctx, item, facet, card, cardId) {
  let cands = [];
  if (item.type === 'grammar') cands = grammarSentences(ctx, item);
  else if (item.type === 'vocab') cands = usable(ctx, { vocab: item.id }, item.id);
  else return null;
  const s = pickSentence(ctx, card, cardId, cands);
  if (!s) return null;
  // two translations "differ only by synonyms" when their word sets are the same once normalised
  const bag = (t) => glossKey(t).split(' ').filter(Boolean).sort().join(' ');
  const key = bag(s.es);
  const sv = new Set(s.tokens.filter((t) => t.v).map((t) => t.v));
  const shortVocab = sv.size <= 2 ? sv : null;
  const pool = [];
  const consider = (list) => {
    for (const o of list) {
      if (o.id === s.id || pool.some((p) => bag(p.es) === bag(o.es)) || bag(o.es) === key) continue;
      if (o.jp === s.jp) continue;
      // a one- or two-word sentence against another sentence with the same word is a coin toss
      // (いい。 «Bien.» vs よかったですね «¡Qué bueno!»): keep those apart
      if (shortVocab && o.tokens.some((t) => t.v && shortVocab.has(t.v))) continue;
      pool.push(o);
    }
  };
  consider(ctx.rng.shuffle(usableSentences(ctx.content, ctx.seen, {})).slice(0, 12));
  if (pool.length < 3) consider(ctx.rng.shuffle(Object.values(ctx.content.sentences)).slice(0, 20));
  const ds = pool.slice(0, 3);
  if (ds.length < 2) return null;
  const mc = mcFrom(ctx, [s, ...ds].map((x) => ({ text: x.es })));
  return {
    sentenceId: s.id, who: s.who,
    data: {
      sentence: sentenceView(ctx, s), ...mc, answerText: s.es, reveal: `${s.jp} = ${s.es}`,
      explain: explainOf(item), speak: speechOfSentence(s), romaji: romajiHints(ctx, [s.jp]),
    },
  };
}

function bBuild(ctx, item, facet, card, cardId) {
  if (item.type !== 'grammar') return null;
  const cands = grammarSentences(ctx, item, { build: true });
  const s = pickSentence(ctx, card, cardId, cands);
  if (!s) return null;
  const chunks = s.build.chunks;
  const accepted = [chunks.slice()];
  for (const a of arr(s.build.alts)) {
    if (Array.isArray(a) && a.length === chunks.length) accepted.push(a.slice());
  }
  const acceptedText = [...new Set(accepted.map((a) => a.join('')))];
  let order = ctx.rng.shuffle(chunks.map((c, i) => i));
  for (let k = 0; k < 6 && acceptedText.includes(order.map((i) => chunks[i]).join('')); k++) order = ctx.rng.shuffle(order);
  return {
    sentenceId: s.id, production: false, who: s.who,
    data: {
      es: s.es, chunks: order.map((i) => ({ key: i, text: chunks[i] })), answer: chunks.map((c, i) => i),
      accepted, acceptedText, sentence: sentenceView(ctx, s, { silent: true }),
      reveal: s.jp, explain: explainOf(item), contrast: item.contrast || null, speak: speechOfSentence(s),
    },
  };
}

/** Conjugation forms taught by a grammar item (detected from its sentences or `conj`). */
function formsOfGrammar(content, g) {
  const out = new Set();
  for (const c of content.conjForms[g.id] || []) out.add(c.form);
  if (typeof g.conj === 'string') out.add(g.conj);
  for (const f of arr(g.conj)) out.add(f);
  return [...out];
}

function bConjugate(ctx, item, facet, card) {
  let form = null;
  let word = null;
  let example = null;
  if (item.type === 'grammar') {
    const forms = formsOfGrammar(ctx.content, item);
    if (!forms.length) return null;
    form = ctx.rng.pick(forms);
    const spec = conj.FORMS.find((f) => f.id === form);
    if (!spec) return null;
    const words = ctx.content.itemsByType.vocab.filter((v) => {
      if (!seenHas(ctx, v.id)) return false;
      const b = conjBase(v);
      return b && spec.appliesTo.includes(b.pos) && conj.conjugate(b.kana, b.pos, form) !== null;
    });
    const notLast = words.filter((w) => w.id !== (card && card.lw));
    word = ctx.rng.pick(notLast.length ? notLast : words);
    const src = (ctx.content.conjForms[item.id] || []).find((c) => c.form === form && sentenceUsable(ctx.content.sentences[c.sid], ctx.seen, null, item.unit));
    if (src) example = ctx.content.sentences[src.sid];
  } else if (item.type === 'vocab' && conjBase(item)) {
    const b = conjBase(item);
    const taught = new Set();
    for (const g of ctx.content.itemsByType.grammar) if (seenHas(ctx, g.id)) for (const f of formsOfGrammar(ctx.content, g)) taught.add(f);
    const ok = [...taught].filter((f) => conj.conjugate(b.kana, b.pos, f) !== null);
    if (!ok.length) return null;
    form = ctx.rng.pick(ok);
    word = item;
  } else return null;
  if (!word || !form) return null;
  const base = conjBase(word);
  const kana = conj.conjugate(base.kana, base.pos, form);
  const written = conj.conjugateWritten(base.jp, base.kana, base.pos, form);
  if (kana === null || written === null) return null;
  const spec = conj.FORMS.find((f) => f.id === form);
  const alts = formAlts(base, form).filter((a) => a !== kana && a !== written);
  const typed = ctx.caps.keyboard !== false;
  const data = {
    word: {
      id: word.id, jp: base.label, kana: base.labelKana, pos: word.pos, es: word.meaning,
      furigana: hasKanji(word.jp) ? furiganaFor(ctx, word.id, { silent: true }) : false,
      base: { jp: base.jp, kana: base.kana },
    },
    form: { id: form, es: spec.es, note: spec.note || null },
    input: typed ? 'type' : 'choice',
    answerText: written,
    reveal: written !== kana ? `${written}（${kana}）` : written,
    explain: item.type === 'grammar' ? explainOf(item) : (spec.note || spec.es),
    example: example ? sentenceView(ctx, example, { silent: true }) : null,
    speak: kana,
  };
  if (typed) {
    data.target = { kana, jp: written, alts };
    data.script = 'h';
  } else {
    const ds = formDistractors(ctx, base, written).filter((d) => !alts.includes(d));
    if (ds.length < 2) return null;
    Object.assign(data, mcFrom(ctx, [written, ...ds].map((t) => ({ text: t }))));
  }
  return { data, production: typed, word: word.id };
}

const SLOTS = {
  lr: { 2: ['left', 'right'], 3: ['left', 'middle', 'right'] },
  tb: { 2: ['top', 'bottom'], 3: ['top', 'middle', 'bottom'] },
  enc: { 2: ['outer', 'inner'] },
};

function bKanjiParts(ctx, item, facet) {
  if (item.type !== 'kanji' || facet !== 'p') return null;
  if (item.parts.length < 2) return null; // 'single' kanji do not decompose: another kind is chosen
  const slots = SLOTS[item.layout] && SLOTS[item.layout][item.parts.length];
  if (!slots || item.parts.some((p) => !p || !p.p)) return null;
  const own = new Set(item.parts.map((p) => p.p));
  const extra = [];
  for (const k of ctx.rng.shuffle(ctx.content.itemsByType.kanji)) {
    if (k.id === item.id || !seenHas(ctx, k.id)) continue;
    for (const p of k.parts) if (p && p.p && !own.has(p.p) && !extra.some((e) => e.p === p.p)) extra.push(p);
    if (extra.length >= 2) break;
  }
  const parts = [...item.parts.map((p, i) => ({ key: 'p' + i, p: p.p, es: p.es || '' })),
    ...extra.slice(0, 2).map((p, i) => ({ key: 'x' + i, p: p.p, es: p.es || '' }))];
  return {
    data: {
      kanji: item.ch, es: item.meaning, layout: item.layout, slots,
      parts: ctx.rng.shuffle(parts), answer: item.parts.map((p, i) => 'p' + i),
      reveal: `${item.ch} = ${item.parts.map((p) => p.p).join(' + ')}`, explain: explainOf(item),
    },
  };
}

/**
 * Shared first check of a mini-batch of new items: one `pairs` board with the batch items (same
 * answer column: kana->romaji or word/kanji->meaning) topped up with seen items. 3-5 pairs.
 */
function bBatchPairs(ctx, items) {
  const kanaSide = items.filter((it) => it.type === 'kana');
  const meanSide = items.filter((it) => it.type === 'vocab' || it.type === 'kanji');
  const group0 = kanaSide.length >= meanSide.length ? kanaSide : meanSide;
  const field = group0 === kanaSide ? 'romaji' : 'meaning';
  const conflicts = (a, list) => list.some((b) => optionsConflict(ctx.content, a, b, field) || a.form === b.form);
  const group = [];
  for (const it of group0) if (!conflicts(it, group)) group.push(it);
  if (group.length < 2) return null;
  const all = group.slice(0, 5);
  if (all.length < 5) {
    const fill = pickDistractors(ctx.content, all[0], { n: 12, field, seen: ctx.seen, rng: ctx.rng, exclude: all.map((x) => x.id) })
      .filter((d) => seenHas(ctx, d.id));
    for (const d of fill) { if (all.length >= 5) break; if (!conflicts(d, all)) all.push(d); }
  }
  if (all.length < 3) return null;
  const left = ctx.rng.shuffle(all.map((x) => (x.type === 'vocab'
    ? { key: x.id, text: x.jp, reading: x.kana, furigana: hasKanji(x.jp) ? furiganaFor(ctx, x.id, { silent: true }) : false }
    : { key: x.id, text: x.form })));
  const right = ctx.rng.shuffle(all.map((x) => ({ key: x.id, text: itemText(x, field) })));
  return {
    items: group.map((x) => x.id),
    data: {
      left, right, target: group[0].id, targets: group.map((x) => x.id), rightKind: field,
      reveal: all.map((x) => `${x.form} = ${itemText(x, field)}`).join(' · '), explain: explainOf(group[0]),
    },
  };
}

const BUILDERS = {
  'mc-meaning': bMcMeaning, 'mc-form': bMcForm, 'type-kana': bTypeKana, 'listen-pick': bListenPick,
  pairs: bPairs, trucha: bTrucha, cloze: bCloze, 'translate-pick': bTranslatePick, build: bBuild,
  conjugate: bConjugate, 'kanji-parts': bKanjiParts,
};

function bIntro(ctx, item) {
  const d = {
    type: item.type, id: item.id, form: item.form, reading: item.reading || null, es: item.es,
    explain: explainOf(item), speak: speakOf(item), example: null, guess: null, morae: null,
  };
  if (item.type === 'kana') {
    Object.assign(d, {
      ch: item.ch, romaji: item.ro, script: item.script, kind: item.kind, mn: item.mn || null,
      confuse: item.confuse.map((c) => ctx.content.items[c]).filter((c) => c && seenHas(ctx, c.id)).map((c) => ({ ch: c.ch, ro: c.ro })),
      morae: [item.ch],
    });
  } else if (item.type === 'vocab') {
    const ex = pickSentence(ctx, null, item.id, usable(ctx, { vocab: item.id, except: item.id }, item.id));
    Object.assign(d, {
      jp: item.jp, kana: item.kana, romaji: kanaToRomaji(item.kana), pos: item.pos, note: item.note || null,
      morae: splitKana(item.kana), example: ex ? sentenceView(ctx, ex, { silent: true }) : null,
      romajiHints: romajiHints(ctx, [item.jp]),
    });
    // kana nights: a brand-new reader's card shows nothing it cannot read yet. A note or an example
    // written with kana not met so far waits (both are always in the Libreta).
    if (ctx.kanaNight) {
      const unread = (text) => Array.from(String(text || '')).some((ch) => ctx.content.items['k:' + ch] && !seenHas(ctx, 'k:' + ch));
      if (d.note && unread(d.note)) d.note = null;
      if (ex && unread(ex.jp)) d.example = null;
    }
    // loanwords in katakana can be guessed from the sound
    if (Array.from(item.kana).every((c) => isKatakana(c) || !isKana(c))) {
      const ds = pickDistractors(ctx.content, item, { n: 2, field: 'meaning', seen: ctx.seen, rng: ctx.rng });
      if (ds.length === 2) d.guess = { prompt: item.jp, ...mcFrom(ctx, [item, ...ds].map((x) => ({ text: x.meaning }))) };
    }
  } else if (item.type === 'kanji') {
    const words = item.words.map((w) => ctx.content.items[w]).filter(Boolean).map((w) => ({ id: w.id, jp: w.jp, kana: w.kana, es: w.meaning }));
    Object.assign(d, {
      ch: item.ch, on: arr(item.on), kun: arr(item.kun), layout: item.layout || 'single', parts: item.parts, mn: item.mn || null, words,
    });
    if (item.parts.length >= 2 && item.parts.every((p) => p.es)) {
      const ds = pickDistractors(ctx.content, item, { n: 2, field: 'meaning', seen: ctx.seen, rng: ctx.rng });
      if (ds.length === 2) d.guess = { prompt: item.parts.map((p) => `${p.p} (${p.es})`).join(' + '), ...mcFrom(ctx, [item, ...ds].map((x) => ({ text: x.meaning }))) };
    }
  } else if (item.type === 'grammar') {
    const ex = pickSentence(ctx, null, item.id, grammarSentences(ctx, item, { except: item.id }));
    Object.assign(d, {
      title: item.title, pattern: item.pattern || null, explainFull: item.explain || '', contrast: item.contrast || null,
      example: ex ? sentenceView(ctx, ex, { silent: true }) : null,
    });
    if (ex) d.speak = speechOfSentence(ex);
  }
  return { data: d };
}

function bDialogue(ctx, unit) {
  const dlg = unit.dialogue;
  const lines = [];
  for (const ln of arr(dlg.lines)) {
    if (ln && typeof ln.narr === 'string') { lines.push({ narr: ln.narr }); continue; }
    const s = ln && ctx.content.sentences[ln.s];
    if (!s) continue;
    const who = ln.who || s.who || unit.character;
    const ch = ctx.content.characters[who];
    lines.push({ who, name: ch ? ch.name : null, sentence: sentenceView(ctx, s), speak: speechOfSentence(s) });
  }
  if (!lines.some((l) => l.sentence)) return null;
  const questions = arr(dlg.questions).filter((q) => q && Array.isArray(q.options) && q.answer >= 0 && q.answer < q.options.length)
    .map((q) => ({ q: q.q, options: q.options.slice(), answer: q.answer }));
  const ch = ctx.content.characters[unit.character];
  return {
    data: {
      unit: unit.id, n: unit.n, title: dlg.title || unit.title, character: unit.character, name: ch ? ch.name : null,
      recap: dlg.recap || null, hook: dlg.hook || null, lines, questions,
      romaji: romajiHints(ctx, lines.filter((l) => l.sentence).map((l) => l.sentence.jp)),
    },
  };
}

// ------------------------------------------------------------------ kind selection
function candidateKinds(item, facet, card) {
  if (isConceptKana(item)) return facet === 'r' ? CONCEPT_MIX[maturity(card)].slice() : [];
  const mix = MIX[`${item.type}|${facet}`];
  if (!mix) return [];
  return mix[maturity(card)].slice();
}

/** Choose and build an exercise for a scored slot. -> built | null */
function buildExercise(ctx, slot, item, facet, card) {
  const t = ctx.t;
  const usedForCard = (t.kindsByCard[slot.cardId] || []);
  const last2 = t.lastKinds.slice(-2);
  const tripleKind = last2.length === 2 && last2[0] === last2[1] ? last2[0] : null;
  let cands;
  if (slot.phase === 'learn') cands = [[LEARN_KIND[item.type], 1]];
  else cands = candidateKinds(item, facet, card);
  const tried = new Set();
  const attempt = (kind) => {
    if (tried.has(kind)) return null;
    tried.add(kind);
    const fn = BUILDERS[kind];
    if (!fn) return null;
    // a builder that gives up must not leave furigana-off side effects behind
    const nEv = ctx.events.length;
    const nFs = ctx.s.meta.flags.furiganaSeen.length;
    const nFd = t.stats.furiganaDropped.length;
    const b = fn(ctx, item, facet, card, slot.cardId);
    if (b) return { ...b, kind };
    ctx.events.length = nEv;
    ctx.s.meta.flags.furiganaSeen.length = nFs;
    t.stats.furiganaDropped.length = nFd;
    return null;
  };
  // pass 1: avoid the card's previous kind (across turns and within this turn) and a 3rd repeat
  const avoid = new Set([card && card.lk, ...usedForCard, tripleKind].filter(Boolean));
  const ordered = [];
  let pool = cands.filter(([k]) => !avoid.has(k));
  while (pool.length) {
    const pick = ctx.rng.weighted(pool, (x) => x[1]);
    ordered.push(pick[0]);
    pool = pool.filter((x) => x !== pick);
  }
  for (const k of ordered) { const b = attempt(k); if (b) return b; }
  // pass 2: anything in the mix except a 3rd repeat, then fallbacks
  const rest = cands.map(([k]) => k).filter((k) => k !== tripleKind);
  for (const k of rest) { const b = attempt(k); if (b) return b; }
  const fallback = isConceptKana(item) ? ['mc-meaning'] : FALLBACK[facet];
  for (const k of fallback) if (k !== tripleKind) { const b = attempt(k); if (b) return b; }
  for (const k of [...cands.map(([k]) => k), ...fallback]) { tried.delete(k); const b = attempt(k); if (b) return b; }
  return null;
}

// ------------------------------------------------------------------ task assembly
function leechNote(item, card) {
  if (!card || !card.leech || !(card.last <= (card.leechAt || 0))) return null;
  return { mn: item.mn || item.note || null, explain: explainOf(item), contrast: item.contrast || null };
}

function buildTaskFor(ctx, slot) {
  const { content, t } = ctx;
  if (slot.phase === 'dialogue') {
    const u = content.unitById[slot.unit];
    if (!u) return null;
    const b = bDialogue(ctx, u);
    if (!b) return null;
    return { kind: 'dialogue', cardId: null, itemId: null, isNew: false, isRetry: false, who: u.character, data: b.data, production: false, unit: u.id };
  }
  if (slot.phase === 'review-pairs') {
    const pairs = arr(slot.cards).map((cid, i) => ({ cid, it: content.items[slot.items[i]] }))
      .filter((x) => x.it && ctx.s.seen[x.it.id] && !(x.cid in t.scored));
    const b = bBatchPairs(ctx, pairs.map((x) => x.it));
    if (!b) return null;
    const cards = b.items.map((id) => pairs.find((x) => x.it.id === id).cid);
    const first = content.items[b.items[0]];
    if (first.unit && content.unitById[first.unit] && content.unitById[first.unit].level === 'kana') ctx.kanaNight = true;
    return {
      kind: 'pairs', cardId: null, itemId: null, items: b.items, cards, facet: 'r', isNew: false, isRetry: false,
      who: whoFor(ctx, first, null), data: b.data, production: false, sentenceId: null, word: null, leech: null, unit: first.unit,
      leftOut: pairs.filter((x) => !b.items.includes(x.it.id)).map((x) => ({ cardId: x.cid, itemId: x.it.id })),
    };
  }
  if (slot.phase === 'batch') {
    const items = arr(slot.items).map((id) => content.items[id]).filter((it) => it && ctx.s.seen[it.id]);
    const b = bBatchPairs(ctx, items);
    if (!b) return null;
    const u = content.unitById[items[0].unit];
    if (u && u.level === 'kana') ctx.kanaNight = true;
    return {
      kind: 'pairs', cardId: null, itemId: null, items: b.items, facet: 'r', isNew: true, isRetry: false,
      who: content.characters[TENCHO] ? TENCHO : whoFor(ctx, items[0], null), data: b.data, production: false,
      sentenceId: null, word: null, leech: null, unit: items[0].unit,
    };
  }
  const item = content.items[slot.itemId];
  if (!item) return null;
  if (item.unit && content.unitById[item.unit] && content.unitById[item.unit].level === 'kana') ctx.kanaNight = true;
  const facet = facetOf(slot.cardId);
  const card = ctx.s.cards[slot.cardId] || null;
  if (slot.phase === 'intro') {
    const b = bIntro(ctx, item);
    const who = content.characters[TENCHO] ? TENCHO : whoFor(ctx, item, null);
    return { kind: 'intro', cardId: slot.cardId, itemId: item.id, isNew: true, isRetry: false, who, data: b.data, production: false, unit: item.unit };
  }
  const b = buildExercise(ctx, slot, item, facet, card);
  if (!b) return null;
  const who = b.who && b.who !== PLAYER && content.characters[b.who] ? b.who : whoFor(ctx, item, null);
  const data = { ...b.data };
  const ln = leechNote(item, card);
  return {
    kind: b.kind, cardId: slot.cardId, itemId: item.id, facet,
    isNew: slot.phase === 'learn' || slot.phase === 'recheck', isRetry: slot.phase === 'retry',
    who, data, production: !!b.production,
    sentenceId: b.sentenceId || null, word: b.word || null, leech: ln, unit: item.unit,
  };
}

function isEpisodeReady(s, content, unitId) {
  const st = unitStates(s, content).find((x) => x.unit === unitId);
  return !!(st && st.episodeReady);
}

function rollingAccuracy(t) {
  const r = t.recent.slice(-ACCURACY_WINDOW);
  if (r.length < 4) return 1;
  return r.filter(Boolean).length / r.length;
}

/** Pop slots until one builds; set turn.current. Mutates the owned state `s`. */
function advance(s, content, now, events) {
  const t = s.turn;
  t.current = null;
  t.slot = null;
  let guard = 2000;
  while (t.queue.length && guard-- > 0) {
    const slot = t.queue.shift();
    if (slot.phase === 'dialogue') {
      if (!isEpisodeReady(s, content, slot.unit)) continue;
    } else if (slot.phase === 'intro') {
      if (s.seen[slot.itemId]) continue;
      if (!t.newStopped && rollingAccuracy(t) < ACCURACY_FLOOR) {
        t.newStopped = true;
        events.push({ type: 'new-paused', text: 'Bajemos el ritmo: seguimos con lo que ya viste.' });
      }
      if (t.newStopped) {
        // drop this new item (its learn/recheck go too) and slot in up to two reviews instead
        t.queue = t.queue.filter((x) => x.itemId !== slot.itemId);
        const repl = t.reserve.splice(0, 1);
        t.queue.unshift(...repl);
        continue;
      }
    } else if (slot.phase === 'learn' || slot.phase === 'recheck') {
      if (!s.seen[slot.itemId]) continue;
    } else if (slot.phase === 'review') {
      if (t.scored[slot.cardId]) continue;
      if (!s.seen[slot.itemId]) continue;
    } else if (slot.phase === 'retry') {
      if (!s.seen[slot.itemId]) continue;
    }
    const rng = rngFrom(t.seed, 'task', t.n + 1, slot.cardId || slot.unit, t.queue.length);
    const ctx = makeCtx(s, content, now, rng, events);
    const task = buildTaskFor(ctx, slot);
    if (!task) {
      // a shared board that cannot be built: review its cards one by one instead
      if (slot.phase === 'review-pairs') t.queue.unshift(...arr(slot.cards).map((cid, i) => ({ cardId: cid, itemId: slot.items[i], phase: 'review' })));
      continue;
    }
    if (task.leftOut && task.leftOut.length) {
      t.queue.splice(Math.min(1, t.queue.length), 0, ...task.leftOut.map((x) => ({ cardId: x.cardId, itemId: x.itemId, phase: 'review' })));
    }
    delete task.leftOut;
    t.n += 1;
    const of = t.n + t.queue.length;
    const target = of > 1 ? ((t.n - 1) / (of - 1)) * SHIFT_MINUTES : 0;
    t.clock = Math.max(t.clock || 0, Math.min(SHIFT_MINUTES, target));
    if (t.queue.length === 0) t.clock = SHIFT_MINUTES;
    task.n = t.n;
    task.of = Math.max(of, t.n);
    task.hour = hourOf(t.clock);
    task.phase = slot.phase;
    t.current = task;
    t.slot = slot;
    if (task.kind !== 'intro') t.lastKinds = [...t.lastKinds, task.kind].slice(-2); // intros of a batch come together by design
    if (task.cardId) t.kindsByCard[task.cardId] = [...(t.kindsByCard[task.cardId] || []), task.kind];
    if (task.sentenceId && task.cardId) t.usedSentences[task.cardId] = [...(t.usedSentences[task.cardId] || []), task.sentenceId];
    if (task.unit && !t.stats.units.includes(task.unit)) t.stats.units.push(task.unit);
    if (task.leech) events.push({ type: 'leech-note', itemId: task.itemId, cardId: task.cardId });
    return task;
  }
  events.push({ type: 'turn-complete' });
  return null;
}

// ------------------------------------------------------------------ public API

/** Units with their status (SPEC §10). */
export function unitStatus(state, content) {
  return unitStates(state, content);
}

function newStats() {
  return {
    total: 0, correct: 0, firstTryCorrect: 0, reviews: 0, production: 0, combo: 0, bestCombo: 0,
    byCharacter: {}, leeches: [], furiganaDropped: [], newItems: [], units: [], kinds: {}, episode: null,
  };
}

function castOf(s, content) {
  const ids = [];
  for (const st of unitStates(s, content)) {
    if (st.status === 'locked') break;
    const u = content.unitById[st.unit];
    if (u.character && content.characters[u.character] && !ids.includes(u.character)) ids.push(u.character);
  }
  return ids;
}

/** Call when the app opens (also called by startTurn). Delegates to meta.applyDayStart. */
export function dayStart(state, now, content) {
  return META.applyDayStart(state, now, content);
}

/**
 * Start (or resume) a turn. opts: { size, mode: 'normal'|'review'|'unit:<id>', caps: { voice, keyboard }, seed }.
 * An unfinished turn younger than 12 h is resumed (event 'turn-resumed'); an older one is dropped
 * (its scored answers are already in the cards).
 */
export function startTurn(state, content, now, opts = {}) {
  const events = [];
  const ds = META.applyDayStart(state, now, content);
  let base = ds.state;
  events.push(...(ds.events || []));
  if (base.turn && !base.turn.current && !(base.turn.queue && base.turn.queue.length)) {
    // finished but never closed (e.g. reload on the ticket screen): close it now
    const f = finishTurn(base, content, now);
    base = f.state;
    events.push({ type: 'turn-finished', summary: f.summary }, ...f.events);
  }
  if (base.turn) {
    const age = now - (base.turn.startedAt || 0);
    if (Math.abs(age) <= STALE_TURN_MS && (base.turn.current || base.turn.queue.length)) {
      events.push({ type: 'turn-resumed' });
      return { state: base, events };
    }
    base = { ...base, turn: null };
    events.push({ type: 'turn-abandoned' });
  }
  const s = own(base);
  const caps = { voice: !!(opts.caps && opts.caps.voice), keyboard: !(opts.caps && opts.caps.keyboard === false) };
  const seed = String(opts.seed ?? `${now}`);
  const plan = composeTurn(s, content, now, { size: opts.size, mode: opts.mode, seed });
  const queue = plan.slots.slice();
  if (plan.episode) queue.push({ phase: 'dialogue', unit: plan.episode, cardId: null, itemId: null });
  s.meta.paceRelief = !!(plan.pace && plan.pace.relief); // hysteresis of the floor relief
  // graceful overflow: stable cards that did not fit wait a few days (recall stays >= 0.8)
  for (const p of plan.postpone || []) if (s.cards[p.cardId]) s.cards[p.cardId] = { ...s.cards[p.cardId], due: p.due };
  if (!queue.length) {
    events.push({ type: 'turn-empty', text: 'No hay nada pendiente por ahora. Volvé más tarde o pasá por la sala de descanso.' });
    return { state: base, events };
  }
  const frontier = frontierUnit(s, content);
  s.turn = {
    id: seed, seed, startedAt: now, day: gameDay(now), dayKey: dayKey(now), mode: plan.mode, size: plan.size, caps,
    queue, reserve: plan.reserve, current: null, slot: null, n: 0, clock: 0,
    planned: { newItems: plan.newItems, due: plan.slots.filter((x) => x.phase === 'review').length, episode: plan.episode },
    kanaNight: !!(frontier && frontier.level === 'kana'),
    cast: castOf(s, content),
    scored: {}, retries: {}, recent: [], lastKinds: [], kindsByCard: {}, usedSentences: {},
    newStopped: false, stats: newStats(), log: [], pilot: !!plan.pilot,
    pace: plan.pace ? { perTurn: plan.pace.perTurn, relief: plan.pace.relief, flex: plan.pace.flex } : null,
  };
  advance(s, content, now, events);
  events.unshift({ type: 'turn-start', planned: s.turn.planned });
  return { state: s, events };
}

/** The task on screen, or null when the turn is over (or there is none). */
export function currentTask(state) {
  return (state && state.turn && state.turn.current) || null;
}

/** Latency medians per exercise kind; typed and choice variants of one kind are kept apart. */
export const medianKey = (task) => (task.production && task.kind !== 'type-kana' ? `${task.kind}:type` : task.kind);

function normalizeOutcome(outcome, task) {
  const o = { correct: !!(outcome && outcome.correct), ms: Number(outcome && outcome.ms) || 0, hintUsed: !!(outcome && outcome.hintUsed), firstTry: !(outcome && outcome.firstTry === false), production: !!task.production };
  const nm = outcome && outcome.nearMiss;
  const nmKind = typeof nm === 'string' ? nm : nm && (nm.kind || nm.near);
  if (nmKind && o.correct) {
    if (NEAR_FIRST_TRY.includes(nmKind)) o.firstTry = true; // spelling slip of the particle or script: no penalty
    else o.hintUsed = true; // any other near miss fixed on retry: grade 2
  }
  return o;
}

function scheduleRetries(t, slot, rng) {
  const cardId = slot.cardId;
  const count = t.retries[cardId] || 0;
  if (count >= MAX_RETRIES_PER_CARD) return;
  // a turn stays ~5 minutes: past size + TURN_TASK_ROOM scored exercises, no more retries
  const room = (t.size || 14) + (t.pilot ? PILOT_TASK_ROOM : TURN_TASK_ROOM) - (t.stats.total + t.queue.filter((x) => x.phase !== 'intro').length);
  if (room <= 0) return;
  const isDialogue = (x) => x.phase === 'dialogue';
  const tailStart = t.queue.findIndex(isDialogue);
  const end = tailStart === -1 ? t.queue.length : tailStart;
  const mk = () => ({ cardId, itemId: slot.itemId, phase: 'retry' });
  const pending = t.queue.map((x, i) => (x.cardId === cardId && (x.phase === 'retry' || x.phase === 'recheck') ? i : -1)).filter((i) => i >= 0);
  let added = 0;
  // inserted before the current slot is popped: index 3..5 now => 3..5 exercises later
  const early = 3 + rng.int(3);
  if (!pending.some((i) => i <= 6)) {
    t.queue.splice(Math.min(early, end), 0, mk());
    added++;
  }
  if (slot.phase !== 'retry' && count + added < MAX_RETRIES_PER_CARD && room - added > 0) {
    const tail = t.queue.findIndex(isDialogue);
    const e2 = tail === -1 ? t.queue.length : tail;
    const lastPending = Math.max(-1, ...t.queue.map((x, i) => (x.cardId === cardId ? i : -1)));
    if (e2 - lastPending > 3) { t.queue.splice(e2, 0, mk()); added++; }
  }
  t.retries[cardId] = count + added;
}

function maybeCompleteUnit(s, content, unitId, now, events) {
  const u = content.unitById[unitId];
  if (!u) return;
  if (!u.order.every((id) => s.seen[id])) return;
  const rec = s.units[unitId] || {};
  const hasEpisode = u.dialogue && arr(u.dialogue.lines).length;
  if (hasEpisode) {
    if (!rec.episodeDone) events.push({ type: 'episode-ready', unit: unitId, character: u.character });
  } else if (!rec.completedAt) {
    s.units[unitId] = { episodeDone: false, testedOut: false, ...rec, completedAt: now };
    events.push({ type: 'unit-done', unit: unitId });
  }
}

/**
 * Coupled facets: producing a word (|p) from its meaning is also evidence that it is recognised, so
 * a production success counts as a successful (grade 3) review of the item's |r card, unless that
 * card was already reviewed in the last COUPLE_MIN_DAYS or is a paused leech. FSRS never moves a
 * success earlier: the recognition card only gets later and stronger. Mutates owned `s`.
 */
function creditRecognition(s, itemId, now) {
  const rid = itemId + '|r';
  const rc = s.cards[rid];
  if (!rc || rc.state === 'new' || rc.seeded || rc.leech || (rc.pausedUntil && rc.pausedUntil > now)) return;
  if (!(now - rc.last >= COUPLE_MIN_DAYS * DAY_MS)) return;
  if (s.turn && s.turn.scored && rid in s.turn.scored) return;
  const next = balanceDue(s, rid, { ...rc, ...review(rc, 3, now, { retention: retentionFor(rc) }) }, now);
  next.due = Math.max(next.due, rc.due);
  s.cards[rid] = next;
}

/**
 * Load balancing: a success with an interval of 3+ days lands on the least busy game day of its
 * fuzz range (balanceRange), from that day's start, so cohorts learned together do not come back
 * as one wave. Deterministic (ties: closest to the FSRS interval, then earlier).
 */
function balanceDue(s, cardId, card, now) {
  if (card.state !== 'review') return card;
  const days = (card.due - now) / DAY_MS;
  const range = balanceRange(days);
  if (!range) return card;
  // whole game days after today's 04:00 (an hour off around DST only nudges the count)
  const base = startOfGameDay(now);
  const lo = base + range[0] * DAY_MS;
  const hi = base + (range[1] + 1) * DAY_MS;
  const load = new Map();
  for (const id in s.cards) {
    const c = s.cards[id];
    if (!(c.due >= lo && c.due < hi) || id === cardId || c.state === 'new') continue;
    const k = Math.floor((c.due - base) / DAY_MS);
    load.set(k, (load.get(k) || 0) + 1);
  }
  let best = null;
  for (let d = range[0]; d <= range[1]; d++) {
    const n = load.get(d) || 0;
    const dist = Math.abs(d - days);
    if (!best || n < best.n || (n === best.n && dist < best.dist)) best = { d, n, dist };
  }
  return { ...card, due: startOfGameDay(now + best.d * DAY_MS) };
}

/** First attempt of a card this turn -> FSRS, leech rule, production unlock. Mutates owned `s`. */
function scoreCard(s, content, cardId, itemId, grade, task, now, events, { review: isReview = true } = {}) {
  const t = s.turn;
  const st = t.stats;
  const before = s.cards[cardId] || newCard();
  const next = balanceDue(s, cardId, { ...before, ...review(before, grade, now, { retention: retentionFor(before) }), lk: task.kind }, now);
  if (task.sentenceId) next.ls = task.sentenceId;
  if (task.word) next.lw = task.word;
  delete next.seeded; // a placement-seeded card counts as verified once reviewed
  if (grade === 1 && next.lapses >= LEECH_LAPSES && !before.leech) {
    next.leech = true;
    next.leechAt = now;
    next.pausedUntil = now + LEECH_PAUSE_MS;
    st.leeches.push(itemId);
    events.push({ type: 'leech', itemId, cardId });
  }
  if (next.pausedUntil && next.pausedUntil <= now) delete next.pausedUntil;
  s.cards[cardId] = next;
  t.scored[cardId] = grade;
  if (isReview && before.state !== 'new') st.reviews += 1;
  if (facetOf(cardId) === 'p' && grade >= 2) creditRecognition(s, itemId, now);
  if (facetOf(cardId) === 'r' && next.reps >= 2 && next.s >= 3 && !isConceptKana(content.items[itemId])) {
    const pid = itemId + '|p';
    // first production review from the next game day on (never in the same turn)
    if (!s.cards[pid]) { s.cards[pid] = { ...newCard(), due: startOfGameDay(startOfGameDay(now) + 1.5 * DAY_MS) }; events.push({ type: 'production-unlocked', itemId }); }
  }
  return grade;
}

/**
 * Score the current task and move on. `outcome` = { correct, ms, hintUsed, firstTry, nearMiss?, n? }.
 * Pass `n: task.n` to make double submits harmless (a mismatching n is ignored).
 */
export function submit(state, content, outcome, now) {
  const cur = state && state.turn && state.turn.current;
  if (!cur) return { state, events: [{ type: 'no-task' }] };
  if (outcome && outcome.n != null && outcome.n !== cur.n) return { state, events: [{ type: 'stale-submit', n: outcome.n }] };
  const s = own(state);
  const t = s.turn;
  const task = t.current;
  const slot = t.slot;
  const events = [];
  const rng = rngFrom(t.seed, 'submit', task.n);
  const logEntry = { n: task.n, kind: task.kind, cardId: task.cardId, phase: slot.phase };

  if (slot.phase === 'intro') {
    if (!s.seen[slot.itemId]) {
      s.seen[slot.itemId] = now;
      const key = dayKey(now);
      const nt = s.meta.newToday;
      if (nt.dayKey !== key) { nt.dayKey = key; nt.count = 0; }
      if (!t.pilot) nt.count += 1; // the pilot night is outside the daily cap
      t.stats.newItems.push(slot.itemId);
      const it = content.items[slot.itemId];
      if (it && it.unit) maybeCompleteUnit(s, content, it.unit, now, events);
    }
  } else if (slot.phase === 'dialogue') {
    const u = content.unitById[slot.unit];
    const rec = s.units[slot.unit] || {};
    s.units[slot.unit] = { testedOut: false, ...rec, episodeDone: true, completedAt: rec.completedAt || now };
    t.stats.episode = { unit: slot.unit, character: u ? u.character : null };
    events.push({ type: 'unit-done', unit: slot.unit, character: u ? u.character : null, episode: true });
    logEntry.correct = !!(outcome && outcome.correct);
  } else if (slot.phase === 'review-pairs') {
    // several due recognition cards on one board: each card graded from outcome.missed
    const o = normalizeOutcome(outcome, task);
    const missed = Array.isArray(outcome && outcome.missed) ? outcome.missed : null;
    const st = t.stats;
    const allRight = missed ? missed.length === 0 : o.correct;
    st.total += 1;
    st.kinds[task.kind] = (st.kinds[task.kind] || 0) + 1;
    if (allRight) {
      st.correct += 1; st.combo += 1; st.bestCombo = Math.max(st.bestCombo, st.combo);
      if (task.who) st.byCharacter[task.who] = (st.byCharacter[task.who] || 0) + 1;
    } else st.combo = 0;
    t.recent.push(allRight);
    logEntry.correct = allRight;
    logEntry.grades = {};
    task.cards.forEach((cardId, i) => {
      const itemId = task.items[i];
      if (cardId in t.scored) return;
      // matching never earns 4; without a `missed` list a failed board counts as "with help" (2)
      const grade = missed ? (missed.includes(itemId) ? 1 : 3) : (o.correct ? 3 : 2);
      scoreCard(s, content, cardId, itemId, grade, task, now, events);
      logEntry.grades[cardId] = grade;
      if (grade >= 3) st.firstTryCorrect += 1;
      if (grade === 1) scheduleRetries(t, { cardId, itemId, phase: 'review' }, rngFrom(t.seed, 'submit', task.n, cardId));
    });
  } else if (slot.phase === 'batch') {
    // shared consolidation of a mini-batch: counts in the turn, never in FSRS, no retries
    const o = normalizeOutcome(outcome, task);
    const st = t.stats;
    st.total += 1;
    st.kinds[task.kind] = (st.kinds[task.kind] || 0) + 1;
    if (o.correct) {
      st.correct += 1; st.combo += 1; st.bestCombo = Math.max(st.bestCombo, st.combo);
      if (task.who) st.byCharacter[task.who] = (st.byCharacter[task.who] || 0) + 1;
    } else st.combo = 0;
    t.recent.push(o.correct);
    logEntry.correct = o.correct;
  } else {
    const o = normalizeOutcome(outcome, task);
    const st = t.stats;
    st.total += 1;
    st.kinds[task.kind] = (st.kinds[task.kind] || 0) + 1;
    if (task.production) st.production += 1;
    if (o.correct) {
      st.correct += 1;
      st.combo += 1;
      st.bestCombo = Math.max(st.bestCombo, st.combo);
      if (task.who) st.byCharacter[task.who] = (st.byCharacter[task.who] || 0) + 1;
    } else st.combo = 0;
    t.recent.push(o.correct);
    logEntry.correct = o.correct;
    const first = (slot.phase === 'learn' || slot.phase === 'review') && !(slot.cardId in t.scored);
    if (first) {
      const mk = medianKey(task);
      const before = s.cards[slot.cardId] || newCard();
      const grade = gradeOutcome(o, before, s.medians[mk] && s.medians[mk].median);
      scoreCard(s, content, slot.cardId, slot.itemId, grade, task, now, events, { review: slot.phase === 'review' });
      logEntry.grade = grade;
      if (o.correct && o.firstTry && !o.hintUsed) st.firstTryCorrect += 1;
      if (o.correct && o.ms > 0) s.medians[mk] = updateMedian(s.medians[mk], o.ms);
    }
    if (!o.correct) scheduleRetries(t, slot, rng);
  }
  t.log.push(logEntry);
  advance(s, content, now, events);
  return { state: s, events };
}

/**
 * Typed answer that is another course word with the same meaning? Call it when checkAnswer() says
 * the input is wrong. -> null | { near: 'synonym', itemId, message }. Then let the learner retry and
 * submit with `nearMiss: 'synonym'` (no penalty, like a particle-spelling slip).
 */
export function checkSynonym(task, input) {
  const d = task && task.data;
  if (!d || !Array.isArray(d.synonyms) || !d.synonyms.length) return null;
  if (d.target && answersMatch(input, d.target)) return null;
  const hit = d.synonyms.find((x) => answersMatch(input, x));
  return hit ? { near: 'synonym', itemId: hit.id, message: d.synonymHint } : null;
}

/** Build the TurnSummary (SPEC §10) for the active turn. */
export function turnSummary(state, now) {
  const t = state.turn;
  if (!t) return null;
  const st = t.stats;
  return {
    day: t.day, dayKey: t.dayKey, startedAt: t.startedAt, endedAt: now, mode: t.mode,
    total: st.total, correct: st.correct, firstTryCorrect: st.firstTryCorrect,
    accuracy: st.total ? st.correct / st.total : 0,
    reviews: st.reviews, newItems: st.newItems.slice(), units: st.units.slice(), production: st.production,
    bestCombo: st.bestCombo, byCharacter: { ...st.byCharacter }, leeches: st.leeches.slice(),
    furiganaDropped: st.furiganaDropped.slice(), episode: st.episode, kinds: { ...st.kinds },
    complete: !t.current && !t.queue.length,
  };
}

/** Close the turn: summary + motivation systems (meta.applyTurn). Safe to call early. */
export function finishTurn(state, content, now) {
  if (!state || !state.turn) return { state, summary: null, events: [] };
  const summary = turnSummary(state, now);
  const cleared = { ...state, turn: null };
  const played = summary.total > 0 || summary.newItems.length > 0 || summary.episode;
  if (!played) return { state: cleared, summary, events: [] };
  const r = META.applyTurn(cleared, content, summary, now);
  return { state: r.state, summary, events: r.events || [] };
}

// ------------------------------------------------------------------ home-screen helpers

/** Due reviews for display: { count, shown (capped), more }. Never a scary number. */
export function dueCount(state, now, cap = 12) {
  let count = 0;
  let seeded = 0;
  for (const c of Object.values((state && state.cards) || {})) {
    if (c.state !== 'new' && c.due <= now && !(c.pausedUntil > now)) { if (c.seeded) seeded++; else count++; }
  }
  return { count, shown: Math.min(count, cap), more: count > cap, seeded };
}

/** The episode coming up: { unit, n, title, character, name, emoji, recap, hook, ready, left } or null. */
export function nextEpisode(state, content) {
  const statuses = unitStates(state, content);
  const st = statuses.find((x) => x.status !== 'done' && x.status !== 'locked' && content.unitById[x.unit].dialogue);
  if (!st) return null;
  const u = content.unitById[st.unit];
  const ch = content.characters[u.character] || null;
  // pending hook: the last read episode of the same regular, else the last one read at all
  let hook = null;
  let hookAny = null;
  for (const v of content.units) {
    if (v.n >= u.n) break;
    const rec = state.units && state.units[v.id];
    if (rec && rec.episodeDone && v.dialogue && v.dialogue.hook) {
      hookAny = v.dialogue.hook;
      if (v.character === u.character) hook = v.dialogue.hook;
    }
  }
  return {
    unit: u.id, n: u.n, title: (u.dialogue && u.dialogue.title) || u.title, character: u.character,
    name: ch ? ch.name : null, emoji: ch ? ch.emoji || null : null,
    recap: (u.dialogue && u.dialogue.recap) || null, hook: hook || hookAny, ready: st.episodeReady,
    left: st.total - st.introduced,
  };
}

/**
 * What tomorrow looks like: { due, shown, more, newItems, newPerTurn, episode }. `newItems` is the
 * most the daily cap allows; `newPerTurn` what one turn will bring at the current pace (>= 1 while
 * the night has items left).
 */
export function previewTomorrow(state, content, now) {
  const end = startOfGameDay(startOfGameDay(now) + 1.5 * DAY_MS) + DAY_MS;
  let due = 0;
  for (const [id, c] of Object.entries(state.cards || {})) {
    if (!content.items[itemOfCard(id)]) continue;
    if (c.state !== 'new' && c.due < end) due++;
  }
  const f = frontierUnit(state, content);
  const left = f ? pendingItems(state, content, f.id).length : 0;
  const cap = Math.max(0, (state.settings && state.settings.newPerDay) ?? 12);
  const newPerTurn = left && cap ? Math.min(cap, left, pacing(state, content, end - DAY_MS).perTurn) : 0;
  return { due, shown: Math.min(due, 12), more: due > 12, newItems: Math.min(cap, left), newPerTurn, episode: nextEpisode(state, content) };
}

function seedUnit(s, content, u, now, rng) {
  for (const id of u.order) {
    if (!s.seen[id]) s.seen[id] = now;
    const cid = id + '|r';
    // "assumed known": verified a few per turn, due spread over ~60 days, never blocks new items
    if (!s.cards[cid]) s.cards[cid] = { ...seedKnown(now, rng), due: now + (1 + rng.next() * (SEED_SPREAD_DAYS - 1)) * DAY_MS, seeded: true };
  }
  s.units[u.id] = { episodeDone: false, completedAt: null, ...(s.units[u.id] || {}), testedOut: true };
}

/** Mark one unlocked, unfinished unit as tested out and seed its items as "assumed known". */
export function testOutUnit(state, content, unitId, now, rng = rngFrom('testout', unitId, now)) {
  const st = unitStates(state, content).find((x) => x.unit === unitId);
  if (!st || st.status === 'locked' || st.status === 'done') return { state, events: [] };
  const s = own(state);
  seedUnit(s, content, content.unitById[unitId], now, rng);
  return { state: s, events: [{ type: 'unit-done', unit: unitId, testedOut: true }] };
}

/** Placement: every unit with n < unitNumber is skipped and its items seeded with seedKnown. */
export function applyPlacement(state, content, unitNumber, now, rng = rngFrom('placement', unitNumber, now)) {
  const s = own(state);
  const events = [];
  for (const u of content.units) {
    if (u.n >= unitNumber) break;
    const rec = s.units[u.id];
    if (rec && (rec.completedAt || rec.testedOut)) continue;
    seedUnit(s, content, u, now, rng);
    events.push({ type: 'unit-done', unit: u.id, testedOut: true });
  }
  s.meta.flags.placed = true;
  return { state: s, events };
}

function probeState(state, caps) {
  const s = own(state);
  const base = { caps, stats: newStats(), usedSentences: {}, kindsByCard: {}, lastKinds: [], cast: [], kanaNight: false };
  s.turn = s.turn ? { ...s.turn, ...base, stats: s.turn.stats || base.stats } : base;
  s.turn.caps = caps;
  return s;
}

/**
 * Build one specific exercise kind for a card, outside any turn (tests, debug gallery).
 * opts: { caps, seed, now }. -> Task-like { kind, cardId, itemId, data, production, sentenceId } | null.
 */
export function buildExerciseTask(state, content, cardId, kind, opts = {}) {
  const caps = { voice: false, keyboard: true, ...(opts.caps || {}) };
  const s = probeState(state, caps);
  const item = content.items[itemOfCard(cardId)];
  const fn = BUILDERS[kind];
  if (!item || !fn) return null;
  const ctx = makeCtx(s, content, opts.now || 0, rngFrom(opts.seed || 'probe', kind, cardId), []);
  const u = item.unit && content.unitById[item.unit];
  ctx.kanaNight = !!opts.kanaNight || !!(u && u.level === 'kana');
  const b = fn(ctx, item, facetOf(cardId), s.cards[cardId] || null, cardId);
  return b ? { kind, cardId, itemId: item.id, facet: facetOf(cardId), data: b.data, production: !!b.production, sentenceId: b.sentenceId || null } : null;
}

/** Exercise kinds that could run for a card right now (tests / debugging). */
export function runnableKinds(state, content, cardId, caps = { voice: false, keyboard: true }, seed = 'probe') {
  return Object.keys(BUILDERS).filter((k) => buildExerciseTask(state, content, cardId, k, { caps, seed }));
}

export { newAllowance };
