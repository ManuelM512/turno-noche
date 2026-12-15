// Hora pico: question generation (pure, no DOM). Every prompt and every option comes from items
// the player has met (`seen`); distractors never share a gloss with the answer.
import { pickDistractors, itemText } from '../core/content.js';
import { hasKanji, isKanji } from '../core/kana.js';
import { seenVocab, seenOfType, kanaKey } from './common.js';

export const DURATION_MS = 60000;
export const QUEUE_START = 6;
export const ARRIVAL_MS = 3800;

// --------------------------------------------------------------------------- prices
const KD = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
const ONES = ['', 'いち', 'に', 'さん', 'よん', 'ご', 'ろく', 'なな', 'はち', 'きゅう'];
const HUND = ['', 'ひゃく', 'にひゃく', 'さんびゃく', 'よんひゃく', 'ごひゃく', 'ろっぴゃく', 'ななひゃく', 'はっぴゃく', 'きゅうひゃく'];
const THOU = ['', 'せん', 'にせん', 'さんぜん', 'よんせん', 'ごせん', 'ろくせん', 'ななせん', 'はっせん', 'きゅうせん'];

/** Japanese number for 1..9999 -> { kanji, kana } (no counter). 4 in the ones place reads よん. */
export function numberJa(n) {
  if (!Number.isInteger(n) || n < 1 || n > 9999) throw new RangeError('1..9999');
  const th = Math.floor(n / 1000);
  const h = Math.floor((n % 1000) / 100);
  const t = Math.floor((n % 100) / 10);
  const o = n % 10;
  let kanji = '';
  let kana = '';
  if (th) { kanji += (th > 1 ? KD[th] : '') + '千'; kana += THOU[th]; }
  if (h) { kanji += (h > 1 ? KD[h] : '') + '百'; kana += HUND[h]; }
  if (t) { kanji += (t > 1 ? KD[t] : '') + '十'; kana += (t > 1 ? ONES[t] : '') + 'じゅう'; }
  if (o) { kanji += KD[o]; kana += ONES[o]; }
  return { kanji, kana };
}
/** Price with 円: 4円 is よえん, 7円 なな, 9円 きゅう. */
export function priceJa(n) {
  const { kanji, kana } = numberJa(n);
  return { kanji: kanji + '円', kana: n % 10 === 4 ? kana.replace(/よん$/, 'よ') + 'えん' : kana + 'えん' };
}

/** What the player can read: digit words, place words and 円. */
export function priceKit(seen) {
  const has = (w) => !!seen['v:' + w];
  const digits = [];
  for (let d = 1; d <= 9; d++) if (has(KD[d])) digits.push(d);
  return { yen: has('〜円'), digits, ten: has('十'), hundred: has('百'), thousand: has('千') };
}
export function priceCanRun(seen) {
  const k = priceKit(seen);
  return k.yen && k.digits.length >= 3 && (k.ten || k.hundred || k.thousand);
}

function randomPrice(kit, rng) {
  const places = [];
  if (kit.thousand) places.push(1000);
  if (kit.hundred) places.push(100);
  if (kit.ten) places.push(10);
  const digitsFor = (p) => (p === 1 ? kit.digits.filter((d) => d !== 4) : kit.digits);
  const top = rng.pick(places.length > 1 ? places.slice(places.length > 2 ? 1 : 0) : places);
  let value = 0;
  for (const p of places) {
    if (p > top) continue;
    if (p === top) { value += p * rng.pick([1, ...digitsFor(p)]); continue; }
    if (rng.next() < 0.6) value += p * rng.pick(digitsFor(p));
  }
  if (!places.length || (value % 100 === 0 && rng.next() < 0.1) || value === 0) {
    const d = rng.pick(digitsFor(1));
    value += d || 5;
  }
  return Math.max(1, Math.min(9999, value));
}

function priceDistractors(value, rng) {
  const s = String(value).split('');
  const cands = new Set();
  const asNum = (a) => Number(a.join(''));
  for (let i = 0; i < s.length; i++) {
    for (let d = 1; d <= 9; d++) {
      if (String(d) === s[i]) continue;
      const c = s.slice(); c[i] = String(d);
      if (c[0] !== '0') cands.add(asNum(c));
    }
  }
  for (let i = 0; i < s.length - 1; i++) {
    if (s[i] === s[i + 1]) continue;
    const c = s.slice(); [c[i], c[i + 1]] = [c[i + 1], c[i]];
    if (c[0] !== '0') cands.add(asNum(c));
  }
  if (value * 10 <= 9999) cands.add(value * 10);
  if (value % 10 === 0 && value >= 20) cands.add(value / 10);
  cands.delete(value);
  let list = [...cands].filter((v) => v >= 1 && v <= 9999);
  // same shape as the answer: round prices get round distractors
  const round = list.filter((v) => (v % 10 === 0) === (value % 10 === 0));
  if (round.length >= 2) list = round;
  return rng.shuffle(list);
}

// --------------------------------------------------------------------------- questions
export const QTYPES = ['kana', 'meaning', 'price', 'kanjiword'];

export const missedKey = (q) => `${q.type}:${q.itemId}`;

export function recordMissed(missed, q) {
  const key = missedKey(q);
  if (missed.has(key)) return false;
  missed.set(key, { ...q, prompt: { ...q.prompt }, options: q.options.map((opt) => ({ ...opt })), reveal: { ...q.reveal } });
  return true;
}

function kanaPool(content, seen) {
  return seenOfType(content, seen, 'kana').filter((k) => !k.concept);
}
function meaningPool(content, seen) {
  return seenVocab(content, seen).filter((v) => v.es && v.es[0] && v.es[0].length <= 34);
}
function kanjiWordPool(content, seen) {
  return seenVocab(content, seen).filter((v) => hasKanji(v.jp) && kanaKey(v.kana)
    && Array.from(v.jp).every((c) => !isKanji(c) || seen['j:' + c]));
}

/** Which question types can run now. -> { kana, meaning, price, kanjiword } (booleans) */
export function availableTypes(content, seen) {
  const kp = kanaPool(content, seen);
  const mp = meaningPool(content, seen);
  const kw = kanjiWordPool(content, seen);
  return { kana: new Set(kp.map((k) => k.ro)).size >= 3, meaning: mp.length >= 4, price: priceCanRun(seen), kanjiword: kw.length >= 6 };
}

const WEIGHT = { kana: 3, meaning: 3, price: 2, kanjiword: 2.2 };

/**
 * One question. recent: ids to avoid repeating. -> { type, itemId, prompt, options:[{text,ja}], answer, reveal } | null
 */
export function makeQuestion(content, seen, rng, { recent = [], type } = {}) {
  const avail = availableTypes(content, seen);
  const types = QTYPES.filter((t) => avail[t]);
  if (!types.length) return null;
  const order = type && avail[type] ? [type] : (() => {
    const out = [];
    let left = types.slice();
    while (left.length) { const t = rng.weighted(left, (x) => WEIGHT[x]); out.push(t); left = left.filter((x) => x !== t); }
    return out;
  })();
  for (const t of order) {
    const q = build(t, content, seen, rng, recent);
    if (q) return q;
  }
  return null;
}

function finish(options, correctText, rng) {
  const shuffled = rng.shuffle(options);
  return { options: shuffled, answer: shuffled.findIndex((o) => o.text === correctText) };
}

function build(t, content, seen, rng, recent) {
  if (t === 'kana') {
    const pool = kanaPool(content, seen);
    const fresh = pool.filter((k) => !recent.includes(k.id));
    const item = rng.pick(fresh.length ? fresh : pool);
    const ds = pickDistractors(content, item, { n: 2, field: 'romaji', seen, rng, pool });
    if (ds.length < 2) return null;
    const correct = item.ro;
    const opts = [{ text: correct }, ...ds.map((d) => ({ text: d.ro }))];
    if (new Set(opts.map((o) => o.text)).size < 3) return null;
    return { type: 'kana', itemId: item.id, prompt: { jp: item.ch, kind: 'kana', ask: '¿Cómo suena?' }, ...finish(opts, correct, rng), reveal: { jp: item.ch, es: item.ro } };
  }
  if (t === 'meaning') {
    const pool = meaningPool(content, seen);
    const fresh = pool.filter((v) => !recent.includes(v.id));
    const item = rng.pick(fresh.length ? fresh : pool);
    const ds = pickDistractors(content, item, { n: 2, field: 'meaning', seen, rng, pool: pool.filter((v) => v.es && v.es[0]) });
    if (ds.length < 2) return null;
    const correct = item.es[0];
    const opts = [{ text: correct }, ...ds.map((d) => ({ text: d.es[0] }))];
    if (new Set(opts.map((o) => o.text)).size < 3) return null;
    return { type: 'meaning', itemId: item.id, prompt: { jp: item.jp, reading: item.kana, kind: 'word', ask: '¿Qué quiere decir?' }, ...finish(opts, correct, rng), reveal: { jp: item.jp, reading: item.kana, es: correct } };
  }
  if (t === 'price') {
    const kit = priceKit(seen);
    const value = randomPrice(kit, rng);
    const ds = priceDistractors(value, rng).slice(0, 2);
    if (ds.length < 2) return null;
    const p = priceJa(value);
    const fmt = (n) => '¥' + n;
    const opts = [{ text: fmt(value) }, ...ds.map((n) => ({ text: fmt(n) }))];
    return { type: 'price', itemId: 'price:' + value, prompt: { jp: p.kanji, reading: p.kana, kind: 'price', ask: '¿Cuánto es?' }, ...finish(opts, fmt(value), rng), reveal: { jp: p.kanji, reading: p.kana, es: fmt(value) } };
  }
  if (t === 'kanjiword') {
    const pool = kanjiWordPool(content, seen);
    const fresh = pool.filter((v) => !recent.includes(v.id));
    const item = rng.pick(fresh.length ? fresh : pool);
    const ds = pickDistractors(content, item, { n: 2, field: 'reading', seen, rng, pool });
    if (ds.length < 2) return null;
    const correct = kanaKey(item.kana);
    const opts = [{ text: correct, ja: true }, ...ds.map((d) => ({ text: kanaKey(d.kana) || d.kana, ja: true }))];
    if (new Set(opts.map((o) => o.text)).size < 3) return null;
    return { type: 'kanjiword', itemId: item.id, prompt: { jp: item.jp, kind: 'kanjiword', ask: '¿Cómo se lee?' }, ...finish(opts, correct, rng), reveal: { jp: item.jp, reading: item.kana, es: item.es[0] } };
  }
  return null;
}

export { itemText };
