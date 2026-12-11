// Conexiones: board generation and verification. Pure, no DOM.
// A board is `size` groups of `size` known words (size 4, or 3 for the small variant). Groups come
// from "predicates" derived from the data: hand-written categories, shared kanji, word class,
// the night a word comes from, the regular of that night, katakana words and the first kana.
// A board is only accepted when exactly ONE partition of its tiles into valid groups exists
// (checked against every predicate, not just the four on the board).
import { CATEGORIES } from './categories.js';
import { seenVocab, kanaKey } from './common.js';
import { hasKanji, isKanji, isKatakana } from '../core/kana.js';

const TYPE_WEIGHT = { sem: 3, kanji: 2.2, pos: 2, unit: 1.2, char: 0.7, kata: 1.1, start: 0.6 };
const MAX_PER_TYPE = 2;
// groups that are about where a word came from (or its first kana) are harder to see: at most two per board
const WEAK = new Set(['unit', 'char', 'start']);

export const shortName = (n) => String(n || '').replace(/（.*?）|\(.*?\)/g, '');

/** Words allowed as tiles: short, no decoration marks. */
export function tilePool(content, seen) {
  return seenVocab(content, seen).filter((v) => {
    const len = Array.from(v.jp).length;
    return len >= 1 && len <= 6 && !/[（(〜～]/.test(v.jp) && v.kana && !/[（(〜～]/.test(v.kana);
  });
}

const POS_CLASS = (w) => {
  if (w.pos === 'v1' || w.pos === 'v5' || w.pos === 'vk' || w.id === 'v:する') return ['verbo', 'Verbos'];
  if (w.pos === 'adj-i') return ['adj-i', 'Adjetivos en い'];
  if (w.pos === 'adj-na') return ['adj-na', 'Adjetivos en な'];
  if (w.pos === 'adv') return ['adv', 'Adverbios'];
  if (w.pos === 'pn') return ['pn', 'Pronombres y demostrativos'];
  return null;
};

const SEM_OF = (() => {
  const m = new Map();
  for (const c of CATEGORIES) for (const id of c.ids) { if (!m.has(id)) m.set(id, []); m.get(id).push(c); }
  return m;
})();

/** Predicate descriptors a word satisfies: [{ key, type, label }]. */
export function featuresOf(w, content, seen) {
  const out = [];
  for (const c of SEM_OF.get(w.id) || []) out.push({ key: c.key, type: 'sem', label: c.label });
  const done = new Set();
  for (const ch of Array.from(w.jp)) {
    if (!isKanji(ch) || done.has(ch)) continue;
    done.add(ch);
    if (content.items['j:' + ch] && seen['j:' + ch]) out.push({ key: 'kanji:' + ch, type: 'kanji', label: `Llevan el kanji ${ch}` });
  }
  const pc = POS_CLASS(w);
  if (pc) out.push({ key: 'pos:' + pc[0], type: 'pos', label: pc[1] });
  const unit = content.unitById[w.unit];
  if (unit) {
    out.push({ key: 'unit:' + unit.id, type: 'unit', label: `Noche ${unit.n}: ${unit.title}` });
    const ch = content.characters && content.characters[unit.character];
    if (ch) out.push({ key: 'char:' + unit.character, type: 'char', label: `Noches de ${shortName(ch.name)}` });
  }
  if (!hasKanji(w.jp) && Array.from(w.jp).every((c) => isKatakana(c))) out.push({ key: 'kata', type: 'kata', label: 'Escritas en katakana' });
  const k = kanaKey(w.kana);
  if (k) {
    const first = Array.from(k)[0];
    if (!/[ゃゅょっー]/.test(first)) out.push({ key: 'start:' + first, type: 'start', label: `Empiezan con ${first}` });
  }
  return out;
}

/** Number of ways to split the tiles into groups of `size`, each group inside one predicate. */
export function countPartitions(tileKeys, size, cap = 3) {
  const n = tileKeys.length;
  const byKey = new Map();
  tileKeys.forEach((ks, i) => ks.forEach((k) => { if (!byKey.has(k)) byKey.set(k, []); byKey.get(k).push(i); }));
  const used = new Array(n).fill(false);
  let count = 0;
  const combos = (arr, k, start = 0, cur = [], out = []) => {
    if (cur.length === k) { out.push(cur.slice()); return out; }
    for (let i = start; i <= arr.length - (k - cur.length); i++) { cur.push(arr[i]); combos(arr, k, i + 1, cur, out); cur.pop(); }
    return out;
  };
  const rec = () => {
    if (count >= cap) return;
    const t = used.indexOf(false);
    if (t < 0) { count++; return; }
    const seenGroups = new Set();
    for (const k of tileKeys[t]) {
      const mem = byKey.get(k).filter((i) => !used[i] && i !== t);
      if (mem.length < size - 1) continue;
      for (const combo of combos(mem, size - 1)) {
        const sig = combo.join(',');
        if (seenGroups.has(sig)) continue;
        seenGroups.add(sig);
        used[t] = true; combo.forEach((i) => { used[i] = true; });
        rec();
        used[t] = false; combo.forEach((i) => { used[i] = false; });
        if (count >= cap) return;
      }
    }
  };
  rec();
  return count;
}

/** Check a stored board against the data: -> { ok, partitions, ownGroups } */
export function verifyBoard(board, content, seen) {
  const words = board.ids.map((id) => content.items[id]);
  if (words.some((w) => !w)) return { ok: false, partitions: 0, reason: 'palabra desconocida' };
  const keysOf = words.map((w) => featuresOf(w, content, seen).map((f) => f.key));
  const partitions = countPartitions(keysOf, board.size, 3);
  // every tile fits exactly one of the board's own groups
  let exclusive = true;
  for (const g of board.groups) {
    for (const id of g.ids) {
      const i = board.ids.indexOf(id);
      const fits = board.groups.filter((h) => keysOf[i].includes(h.key));
      if (fits.length !== 1 || fits[0] !== g) exclusive = false;
    }
  }
  const distinct = new Set(words.map((w) => w.jp)).size === words.length;
  return { ok: partitions === 1 && exclusive && distinct && board.ids.length === board.size * board.size, partitions, exclusive, distinct };
}

function buildIndex(words, content, seen) {
  const preds = new Map(); // key -> { key, type, label, members:[word] }
  const feats = new Map();
  for (const w of words) {
    const fs = featuresOf(w, content, seen);
    feats.set(w.id, fs);
    for (const f of fs) {
      let p = preds.get(f.key);
      if (!p) preds.set(f.key, (p = { key: f.key, type: f.type, label: f.label, members: [] }));
      p.members.push(w);
    }
  }
  return { preds, feats };
}

function toBoard(size, groups, rng) {
  const tiles = rng.shuffle(groups.flatMap((g) => g.words));
  return {
    size,
    ids: tiles.map((w) => w.id),
    groups: groups.map((g) => ({ key: g.pred.key, type: g.pred.type, label: g.pred.label, ids: g.words.map((w) => w.id) })),
  };
}

function attempt(index, size, rng, strictType) {
  const eligible = [...index.preds.values()].filter((p) => p.members.length >= size);
  if (eligible.length < size) return null;
  const chosen = [];
  const typeCount = {};
  let pool = eligible.slice();
  while (chosen.length < size && pool.length) {
    const p = rng.weighted(pool, (x) => (TYPE_WEIGHT[x.type] || 1) * (strictType ? 1 : 1));
    pool = pool.filter((x) => x !== p);
    if ((typeCount[p.type] || 0) >= MAX_PER_TYPE) continue;
    if (WEAK.has(p.type) && chosen.filter((x) => WEAK.has(x.type)).length >= 2) continue;
    chosen.push(p);
    typeCount[p.type] = (typeCount[p.type] || 0) + 1;
  }
  if (chosen.length < size) return null;
  const used = new Set();
  const groups = [];
  // fill the scarcest groups first
  const order = chosen.map((p, i) => ({ p, i, n: p.members.length })).sort((a, b) => a.n - b.n);
  const slots = new Array(size);
  for (const { p, i } of order) {
    const others = chosen.filter((q) => q !== p).map((q) => q.key);
    const cand = p.members.filter((w) => !used.has(w.id)
      && !index.feats.get(w.id).some((f) => others.includes(f.key)));
    const seenJp = new Set([...used].map((id) => index.words.get(id).jp));
    const uniq = cand.filter((w, j) => !seenJp.has(w.jp) && cand.findIndex((x) => x.jp === w.jp) === j);
    if (uniq.length < size) return null;
    const pick = rng.shuffle(uniq).slice(0, size);
    pick.forEach((w) => used.add(w.id));
    slots[i] = { pred: p, words: pick };
  }
  groups.push(...slots);
  return groups;
}

function fallbackAttempt(index, size, rng) {
  const units = [...index.preds.values()].filter((p) => p.type === 'unit' && p.members.length >= size);
  if (units.length < size) return null;
  const chosen = rng.shuffle(units).slice(0, size);
  const used = new Set();
  const slots = [];
  for (const p of chosen) {
    const cand = p.members.filter((w, j) => p.members.findIndex((x) => x.jp === w.jp) === j && ![...used].some((id) => index.words.get(id).jp === w.jp));
    if (cand.length < size) return null;
    const pick = rng.shuffle(cand).slice(0, size);
    pick.forEach((w) => used.add(w.id));
    slots.push({ pred: p, words: pick });
  }
  return slots;
}

/**
 * Generate a board. -> { board, fallback, attempts, partitions } | null
 * `words` = tile pool (tilePool(...)), `seen` = state.seen.
 */
export function generateBoard(content, seen, rng, { size = 4, words, maxAttempts = 80 } = {}) {
  const pool = words || tilePool(content, seen);
  if (pool.length < size * size) return null;
  const index = buildIndex(pool, content, seen);
  index.words = new Map(pool.map((w) => [w.id, w]));
  const check = (groups) => {
    const board = toBoard(size, groups, rng);
    const v = verifyBoard(board, content, seen);
    return v.ok ? { board, partitions: v.partitions } : null;
  };
  for (let a = 1; a <= maxAttempts; a++) {
    const g = attempt(index, size, rng, false);
    if (!g) continue;
    const r = check(g);
    if (r) return { board: r.board, fallback: false, attempts: a, partitions: r.partitions };
  }
  for (let a = 1; a <= 60; a++) {
    const g = fallbackAttempt(index, size, rng);
    if (!g) break;
    const r = check(g);
    if (r) return { board: r.board, fallback: true, attempts: maxAttempts + a, partitions: r.partitions };
  }
  return null;
}

/** Which of the board's groups does this set of tile ids hit? -> { full: group|null, best: n } */
export function judgeSelection(board, ids) {
  let best = 0;
  for (const g of board.groups) {
    const n = ids.filter((id) => g.ids.includes(id)).length;
    if (n === board.size && ids.length === board.size) return { full: g, best: n };
    best = Math.max(best, n);
  }
  return { full: null, best };
}
