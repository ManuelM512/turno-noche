// Usage: node content-src/n3/check-spine.mjs
// Checks content-src/n3/spine.json (the plan of the N3 season, nights u65–u99) against what the
// course already teaches. Exit code 1 on any error. Prints totals.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const load = (f) => JSON.parse(readFileSync(join(here, '..', f), 'utf8')).units;
const prior = [...load('syllabus-kana.json'), ...load('syllabus-n5.json'), ...load('syllabus-n4.json')].sort((a, b) => a.n - b.n);
const chars = new Set(JSON.parse(readFileSync(join(here, '..', 'characters.json'), 'utf8')).map((c) => c.id));
const spine = JSON.parse(readFileSync(join(here, 'spine.json'), 'utf8'));
const units = Array.isArray(spine) ? spine : spine.units;
const errors = [];
const warns = [];
const err = (u, m) => errors.push(`${u ? u.id + ': ' : ''}${m}`);
const warn = (u, m) => warns.push(`${u ? u.id + ': ' : ''}${m}`);
const isKanji = (c) => /\p{Script=Han}/u.test(c);
const isKana = (c) => (c >= 'ぁ' && c <= 'ゖ') || (c >= 'ァ' && c <= 'ヺ') || c === 'ー';

const kanjiAt = new Map();
const wordAt = new Map();
const gramAt = new Map();
for (const u of prior) {
  for (const k of u.kanji || []) kanjiAt.set(k, u.id);
  for (const v of u.vocab || []) wordAt.set(v.jp, u.id);
  for (const g of u.grammar || []) gramAt.set(g.id, u.id);
}
const allWords = prior.flatMap((u) => (u.vocab || []).map((v) => v.jp));
const first = prior.length + 1;
units.forEach((u, i) => {
  const n = first + i;
  if (u.n !== n) err(u, `n should be ${n}`);
  if (u.id !== 'u' + String(n).padStart(2, '0')) err(u, `id should be u${String(n).padStart(2, '0')}`);
  if (u.level !== 'N3') err(u, 'level must be N3');
  for (const k of ['title', 'theme', 'character', 'intro', 'author_notes']) if (!u[k] || !String(u[k]).trim()) err(u, `missing ${k}`);
  if (u.character && !chars.has(u.character)) err(u, `unknown character ${u.character} (add it to content-src/characters.json)`);
  const ep = u.episode || {};
  for (const k of ['arc', 'beat', 'hook']) if (!ep[k] || !String(ep[k]).trim()) err(u, `episode.${k} missing`);
  const kanji = u.kanji || [];
  if (kanji.length < 8 || kanji.length > 11) warn(u, `${kanji.length} kanji (aim for 9–10)`);
  for (const k of kanji) {
    if ([...k].length !== 1 || !isKanji(k)) err(u, `"${k}" is not a single kanji`);
    else if (kanjiAt.has(k)) err(u, `kanji ${k} already taught in ${kanjiAt.get(k)}`);
    else kanjiAt.set(k, u.id);
  }
  const grammar = u.grammar || [];
  if (grammar.length < 3 || grammar.length > 4) warn(u, `${grammar.length} grammar points (aim for 3–4)`);
  for (const g of grammar) {
    if (!/^g:[a-z0-9]+(-[a-z0-9]+)*$/.test(g.id || '')) err(u, `bad grammar id "${g.id}"`);
    else if (gramAt.has(g.id)) err(u, `grammar ${g.id} already in ${gramAt.get(g.id)}`);
    else gramAt.set(g.id, u.id);
    if (!g.title || !g.pattern) err(u, `grammar ${g.id}: missing title or pattern`);
  }
  const words = u.words || [];
  if (words.length < 30 || words.length > 38) warn(u, `${words.length} words (aim for 32–36)`);
  for (const w of words) {
    if (typeof w !== 'string' || !w) { err(u, 'word entry must be a non-empty string (the written form)'); continue; }
    if (wordAt.has(w)) { err(u, `word ${w} already taught in ${wordAt.get(w)}`); continue; }
    wordAt.set(w, u.id);
    allWords.push(w);
    for (const c of w) {
      if (c === '〜') continue;
      if (isKanji(c)) { if (!kanjiAt.has(c)) err(u, `word ${w}: kanji ${c} is not taught by this night (write the word in kana or move it)`); }
      else if (!isKana(c)) err(u, `word ${w}: unexpected character "${c}"`);
    }
  }
  for (const k of kanji) {
    const uses = words.filter((w) => w.includes(k)).length;
    if (!allWords.some((w) => w.includes(k))) err(u, `kanji ${k} has no word using it by this night`);
    else if (!uses) warn(u, `kanji ${k} appears in no word of its own night (only in earlier words)`);
  }
});
const sum = (f) => units.reduce((a, u) => a + f(u), 0);
console.log(`nights ${units.length} | kanji ${sum((u) => (u.kanji || []).length)} | grammar ${sum((u) => (u.grammar || []).length)} | words ${sum((u) => (u.words || []).length)}`);
const per = {};
for (const u of units) per[u.character] = (per[u.character] || 0) + 1;
console.log('nights per character:', per);
for (const w of warns) console.log('  ! ' + w);
if (errors.length) { console.error(`\n${errors.length} ERROR(S):`); for (const e of errors) console.error('  ✗ ' + e); process.exit(1); }
console.log('\nOK — spine valid.');
