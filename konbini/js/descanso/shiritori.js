// Shiritori: pure rules (no DOM). Each word starts with the last kana of the previous one; a
// word ending in ん loses; no repeats. 店長 answers with words the player has met.
import { toHiragana } from '../core/kana.js';
import { KANA_SET, kanaKey, seenVocab } from './common.js';

export const MAX_PROVISIONAL = 2;
export const MAX_ENTRY_KANA = 8;
const SMALL = { ゃ: 'や', ゅ: 'ゆ', ょ: 'よ', ぁ: 'あ', ぃ: 'い', ぅ: 'う', ぇ: 'え', ぉ: 'お', ゎ: 'わ' };
const ROWS = {
  あ: 'あかさたなはまやらわがざだばぱ', い: 'いきしちにひみりぎじぢびぴ', う: 'うくすつぬふむゆるぐずづぶぷ',
  え: 'えけせてねへめれげぜでべぺ', お: 'おこそとのほもよろをごぞどぼぽ',
};
const VOWEL = {};
for (const [v, chars] of Object.entries(ROWS)) for (const c of chars) VOWEL[c] = v;

/** Vowel kana of a kana (small kana first become their full-size twin); null for ん, っ, ー. */
export function vowelOf(ch) {
  const c = SMALL[ch] || ch;
  return VOWEL[c] || null;
}

/**
 * The kana the next word must start with.
 * しゃ -> や (small ゃゅょ become や ゆ よ), ー takes the vowel of the kana before it
 * (ビール -> う), a final っ is ignored. ん stays ん (the word loses).
 */
export function lastKana(reading) {
  const chars = Array.from(toHiragana(String(reading || '')));
  let i = chars.length - 1;
  while (i >= 0 && chars[i] === 'っ') i--;
  if (i < 0) return null;
  let c = chars[i];
  if (c === 'ー') {
    let j = i - 1;
    while (j >= 0 && (chars[j] === 'ー' || chars[j] === 'っ')) j--;
    return j >= 0 ? vowelOf(chars[j]) : null;
  }
  return SMALL[c] || c;
}
export function firstKana(reading) {
  const chars = Array.from(toHiragana(String(reading || '')));
  return chars.length ? chars[0] : null;
}

/** Words of the course keyed by reading; `seen` = items the player has met. */
export function buildDict(content, seen) {
  const all = new Map();
  for (const it of content.itemsByType.vocab || []) {
    const k = kanaKey(it.kana);
    if (!k || Array.from(k).length < 2) continue;
    if (!all.has(k)) all.set(k, it);
  }
  const mine = [];
  for (const it of seenVocab(content, seen)) {
    const k = kanaKey(it.kana);
    if (!k || Array.from(k).length < 2) continue;
    if (/^[っゃゅょー]/.test(k)) continue;
    mine.push({ item: it, key: k, first: firstKana(k), last: lastKana(k) });
  }
  const startCount = new Map();
  for (const k of all.keys()) { const f = firstKana(k); startCount.set(f, (startCount.get(f) || 0) + 1); }
  return { all, mine, startCount, seen };
}

export function newGame() { return { words: [], needed: null, provisional: 0, over: false, outcome: null }; }

/**
 * Judge the player's word. -> { ok, reason?, key, kind?, item?, endsN }
 * reasons: empty, no-kana, short, wrong-start, repeat, unknown
 */
export function judgeWord(dict, game, raw) {
  const key = toHiragana(String(raw || '').trim());
  if (!key) return { ok: false, reason: 'empty', key };
  const chars = Array.from(key);
  if (!chars.every((c) => KANA_SET.has(c))) return { ok: false, reason: 'no-kana', key };
  if (chars.length < 2) return { ok: false, reason: 'short', key };
  if (game.needed && chars[0] !== game.needed) return { ok: false, reason: 'wrong-start', key };
  if (game.words.some((w) => w.key === key)) return { ok: false, reason: 'repeat', key };
  const item = dict.all.get(key) || null;
  const endsN = lastKana(key) === 'ん';
  if (item) return { ok: true, key, kind: 'course', item, endsN };
  if (game.provisional >= MAX_PROVISIONAL) return { ok: false, reason: 'unknown', key };
  return { ok: true, key, kind: 'provisional', item: null, endsN };
}

/** Add an accepted word. Returns a new game. */
export function playWord(game, verdict, who) {
  const w = { key: verdict.key, who, itemId: verdict.item ? verdict.item.id : null, provisional: verdict.kind === 'provisional' };
  const g = { ...game, words: [...game.words, w], needed: lastKana(verdict.key), provisional: game.provisional + (w.provisional ? 1 : 0) };
  if (verdict.endsN) { g.over = true; g.outcome = who === 'you' ? 'lose' : 'win'; g.needed = 'ん'; }
  return g;
}

/** 店長's chance of drawing a blank, growing with the chain. */
export function giveUpChance(chain) { return chain >= 9 ? Math.min(0.6, 0.07 * (chain - 8)) : 0; }

/** Words 店長 may play now. */
export function candidates(dict, game) {
  const used = new Set(game.words.map((w) => w.key));
  return dict.mine.filter((c) => (!game.needed || c.first === game.needed) && !used.has(c.key) && c.last && c.last !== 'ん');
}

/** 店長's move: { giveUp:true } or { key, item }. */
export function tenchoMove(dict, game, rng) {
  const cands = candidates(dict, game);
  if (!cands.length) return { giveUp: true, why: 'nada' };
  if (rng.next() < giveUpChance(game.words.length)) return { giveUp: true, why: 'duda' };
  const hardBoost = Math.min(3, game.words.length / 4);
  const pick = rng.weighted(cands, (c) => 1 + hardBoost / (1 + (dict.startCount.get(c.last) || 0) / 3));
  return { key: pick.key, item: pick.item };
}

/** Opening word for 店長. */
export function tenchoOpen(dict, rng) {
  const base = dict.mine.filter((c) => c.last && c.last !== 'ん');
  const starts = new Map();
  for (const word of base) {
    if (Array.from(word.key).length > MAX_ENTRY_KANA) continue;
    if (!starts.has(word.first)) starts.set(word.first, new Set());
    starts.get(word.first).add(word.key);
  }
  const tiers = [[], [], []];
  for (const word of base) {
    const next = starts.get(word.last);
    const legal = next ? next.size - Number(next.has(word.key)) : 0;
    if (legal >= 2) tiers[Array.from(word.key).length >= 3 ? 0 : 1].push(word);
    else if (legal === 1) tiers[2].push(word);
  }
  const pick = rng.pick(tiers.find((tier) => tier.length) || base);
  return pick ? { key: pick.key, item: pick.item } : null;
}

/** A hint for the player: a word they have met that fits. -> { key, item, first } | null */
export function hintFor(dict, game, rng) {
  const c = candidates(dict, game);
  const pick = rng.pick(c);
  return pick ? { key: pick.key, item: pick.item, first: pick.first } : null;
}

/** Score: words in the chain (the losing word ending in ん does not count). */
export const chainLength = (game) => game.words.filter((w) => lastKana(w.key) !== 'ん').length;
