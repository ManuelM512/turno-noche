// Allocates the words of an external N3 word list that the course does not teach yet to the N3
// nights (u65–u99), so each night's long reading can introduce 3–4 of them.
// Input: a JSON array [{jp, kana, type}] (word, reading, part of speech as the list gives it).
// A word goes to the earliest night by which all its kanji have been taught, then nights are
// balanced; a word whose kanji are never taught is written in kana and can go anywhere.
// Usage: node content-src/lecturas/alloc.mjs <list.json> [--write]
import { readFileSync, writeFileSync } from 'node:fs';
const list = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const U = (n) => JSON.parse(readFileSync(new URL(`../../data/units/u${String(n).padStart(2, '0')}.json`, import.meta.url), 'utf8'));
const taughtAt = new Map(); const byJp = new Map(); const byKana = new Map();
for (let n = 1; n <= 99; n++) {
  const u = U(n);
  for (const k of u.kanji || []) if (!taughtAt.has(k.ch)) taughtAt.set(k.ch, n);
  for (const v of u.vocab || []) { byJp.set(v.jp, n); if (!byKana.has(v.kana)) byKana.set(v.kana, []); byKana.get(v.kana).push(v.jp); }
}
const isKanji = (c) => /\p{Script=Han}/u.test(c);
// Same reading as a taught word but a different word: still to be added.
// Usually written in kana even though the kanji are taught.
const KANA = new Set(['有らゆる', '上手い', '今に', '今にも', '大した', '少しも']);
// Entered as suffixes so their ids do not collide with other words.
const SUFFIX = new Map([['学', '〜学'], ['品|ひん', '〜品']]);
const DIFFERENT = new Set(['意外', '急速', '分', '会', '明ける']);
// 週刊 (しゅうかん) is left out: 刊 is not taught, and in kana it would collide with しゅうかん (習慣, u47).
const out = [];
for (const w of list) {
  const jp = w.jp.replace(/[〜～]/g, '');
  if (byJp.has(jp)) continue;
  if (byKana.has(w.kana) && !DIFFERENT.has(jp)) continue;
  const ks = [...jp].filter(isKanji);
  const never = ks.filter((c) => !taughtAt.has(c));
  const earliest = never.length ? 65 : Math.max(65, ...ks.map((c) => taughtAt.get(c)));
  const spell = SUFFIX.get(jp) || SUFFIX.get(`${jp}|${w.kana}`) || (never.length || KANA.has(jp) ? w.kana : jp);
  out.push({ jp, kana: w.kana, type: w.type, spell, untaught: never.join(''), earliest });
}
// Balance: most constrained words first; each goes to the least loaded night it can go to.
const load = new Map();
out.sort((a, b) => b.earliest - a.earliest || a.kana.localeCompare(b.kana, 'ja'));
for (const w of out) {
  let best = w.earliest;
  for (let m = w.earliest; m <= 99; m++) if ((load.get(m) || 0) < (load.get(best) || 0)) best = m;
  w.unit = best; load.set(best, (load.get(best) || 0) + 1);
}
const per = Math.max(...load.values());
out.sort((a, b) => a.unit - b.unit || a.kana.localeCompare(b.kana, 'ja'));
console.log(`words to add: ${out.length}; per night up to ${per}`);
for (let n = 65; n <= 99; n++) console.log(`u${n}: ` + out.filter((w) => w.unit === n).map((w) => w.spell + (w.spell !== w.jp ? `[${w.jp}]` : '')).join('、'));
if (process.argv.includes('--write')) writeFileSync(new URL('./words.json', import.meta.url), JSON.stringify(out, null, 1) + '\n');
