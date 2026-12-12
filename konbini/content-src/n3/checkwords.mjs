// Checks the working word lists: writability, duplicates, collisions with readings already taught.
import { taughtKanji, priorJp, priorKana, isKanji } from './lib.mjs';
import { NIGHTS } from './draft.mjs';
import { WORDS } from './words.mjs';
const known = new Set(taughtKanji);
const seen = new Map(); const seenKana = new Map();
for (const n of NIGHTS) {
  for (const k of n.kanji) known.add(k);
  const list = WORDS[n.id].trim().split(/\s+/).map((s) => s.split('|'));
  const probs = [];
  for (const [jp, kana] of list) {
    if (!kana) probs.push(`no reading ${jp}`);
    for (const c of jp) if (isKanji(c) && !known.has(c)) probs.push(`${jp}: ${c} not taught`);
    if (priorJp.has(jp)) probs.push(`${jp} exists ${priorJp.get(jp).unit}`);
    if (seen.has(jp)) probs.push(`${jp} dup ${seen.get(jp)}`);
    seen.set(jp, n.id);
    if (priorKana.has(kana)) { const p = priorKana.get(kana); probs.push(`~ ${jp}【${kana}】 reads like ${p.jp} (${p.unit} ${p.es[0]})`); }
    if (seenKana.has(kana)) probs.push(`~ ${jp}【${kana}】 reads like ${seenKana.get(kana)}`);
    seenKana.set(kana, `${jp} ${n.id}`);
  }
  const noWord = n.kanji.filter((k) => !list.some(([jp]) => jp.includes(k)));
  const one = n.kanji.filter((k) => list.filter(([jp]) => jp.includes(k)).length === 1);
  console.log(`${n.id} words ${list.length}${noWord.length ? ' NOWORD ' + noWord.join('') : ''}${one.length ? ' | only1: ' + one.join('') : ''}`);
  for (const p of probs) console.log('   ' + p);
}
