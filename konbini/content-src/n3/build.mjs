// Builds content-src/n3/spine.json from draft.mjs (kanji), words.mjs, grammar.mjs, nights-a/b.mjs.
import { writeFileSync } from 'node:fs';
import { NIGHTS } from './draft.mjs';
import { WORDS } from './words.mjs';
import { GRAMMAR } from './grammar.mjs';
import { NIGHTS_A } from './nights-a.mjs';
import { NIGHTS_B } from './nights-b.mjs';
const text = new Map([...NIGHTS_A, ...NIGHTS_B].map((n) => [n.id, n]));
const usedG = new Set();
const units = NIGHTS.map((k) => {
  const t = text.get(k.id);
  if (!t) throw new Error('no text for ' + k.id);
  const grammar = t.grammar.map((id) => {
    if (!GRAMMAR[id]) throw new Error('no grammar ' + id);
    if (usedG.has(id)) throw new Error('grammar twice ' + id);
    usedG.add(id);
    return { id, title: GRAMMAR[id][0], pattern: GRAMMAR[id][1] };
  });
  const words = WORDS[k.id].trim().split(/\s+/).map((s) => s.split('|')[0]);
  const n = Number(k.id.slice(1));
  return { id: k.id, n, level: 'N3', title: t.title, theme: t.theme, character: t.character, intro: t.intro, kanji: k.kanji, grammar, words, episode: t.episode, author_notes: t.author_notes };
});
const unused = Object.keys(GRAMMAR).filter((g) => !usedG.has(g));
if (unused.length) console.log('unused grammar:', unused.join(' '));
writeFileSync(new URL('./spine.json', import.meta.url), JSON.stringify({ units }, null, 1) + '\n');
console.log('wrote', units.length, 'units');
