// Validates syllabus-kana.json + syllabus-n5.json (+ syllabus-n4.json and syllabus-n3.json when present, characters.json,
// and the kana ids against ../data/kana.json). Plain Node, no deps.
// Usage: node content-src/check-syllabus.mjs   (exit code 1 on any error)
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const load = f => JSON.parse(readFileSync(join(here, f), 'utf8'));

const errors = [];
const err = (u, msg) => errors.push(`${u ? u.id + ': ' : ''}${msg}`);

const POS = new Set(['v1', 'v5', 'vs', 'vk', 'adj-i', 'adj-na', 'n', 'adv', 'prt', 'exp', 'ctr', 'num', 'pn', 'conj', 'int']);
const isKanji = c => /\p{Script=Han}/u.test(c);
const isHira = c => c >= 'ぁ' && c <= 'ゖ';
const isKata = c => (c >= 'ァ' && c <= 'ヺ') || c === 'ー';
const isKana = c => isHira(c) || isKata(c);
const IGNORE = new Set(['〜']);

const kanaFile = load('syllabus-kana.json');
const n5File = load('syllabus-n5.json');
const n4File = existsSync(join(here, 'syllabus-n4.json')) ? load('syllabus-n4.json') : { units: [] };
const n3File = existsSync(join(here, 'syllabus-n3.json')) ? load('syllabus-n3.json') : { units: [] };
let kanaData = [];
try { kanaData = JSON.parse(readFileSync(join(here, '..', 'data', 'kana.json'), 'utf8')); } catch { err(null, 'data/kana.json missing or invalid'); }
const kanaIds = new Set(kanaData.map(k => k.id));
let chars = [];
try { chars = load('characters.json'); } catch { err(null, 'characters.json missing or invalid'); }
const charIds = new Set(chars.map(c => c.id));
for (const c of chars) {
  for (const k of ['id', 'name', 'kana', 'emoji', 'color', 'bio', 'speech']) if (!c[k]) err(null, `character ${c.id}: missing ${k}`);
  if (c.color && !/^#[0-9a-fA-F]{6}$/.test(c.color)) err(null, `character ${c.id}: bad color ${c.color}`);
  if (c.speech && !['formal', 'casual', 'keigo'].includes(c.speech)) err(null, `character ${c.id}: bad speech ${c.speech}`);
}

for (const u of kanaFile.units) if (u.level !== 'kana') err(u, `in syllabus-kana.json but level=${u.level}`);
for (const u of n5File.units) if (u.level !== 'N5') err(u, `in syllabus-n5.json but level=${u.level}`);
for (const u of n4File.units) if (u.level !== 'N4') err(u, `in syllabus-n4.json but level=${u.level}`);
for (const u of n3File.units) if (u.level !== 'N3') err(u, `in syllabus-n3.json but level=${u.level}`);

const units = [...kanaFile.units, ...n5File.units, ...n4File.units, ...n3File.units].sort((a, b) => a.n - b.n);

// ids and numbering
const seenIds = new Set();
units.forEach((u, i) => {
  if (seenIds.has(u.id)) err(u, 'duplicate unit id');
  seenIds.add(u.id);
  if (u.n !== i + 1) err(u, `non-consecutive numbering: expected n=${i + 1}, got ${u.n}`);
  if (u.id !== 'u' + String(u.n).padStart(2, '0')) err(u, `id does not match n=${u.n}`);
  for (const k of ['title', 'theme', 'character', 'intro', 'author_notes']) if (!u[k] || !String(u[k]).trim()) err(u, `missing ${k}`);
  if (u.character && chars.length && !charIds.has(u.character)) err(u, `unknown character ${u.character}`);
  const ep = u.episode || {};
  for (const k of ['arc', 'beat', 'hook']) if (!ep[k] || !String(ep[k]).trim()) err(u, `episode.${k} missing or empty`);
  if (u.level === 'kana' && !(u.kana && u.kana.length)) err(u, 'kana unit without kana list');
  if (u.level !== 'kana' && u.kana && u.kana.length) err(u, 'non-kana unit teaches kana');
  if (u.level === 'kana' && u.kanji && u.kanji.length) err(u, 'kana unit teaches kanji');
});

const taughtKana = new Set();      // characters
const taughtKanaItems = new Set(); // list items (may be two-character combos)
const taughtKanji = new Set();
const wordAt = new Map();     // jp -> unit id
const kanjiAt = new Map();    // kanji -> unit id
const grammarAt = new Map();  // gid -> unit id
const allWordsSoFar = [];

for (const u of units) {
  for (const k of u.kana || []) {
    // a kana item is one or two kana characters and must exist in data/kana.json as "k:" + item;
    // the taught set is the union of the characters of every item listed so far
    const chs = [...k];
    if (chs.length < 1 || chs.length > 2 || !chs.every(isKana)) err(u, `kana item "${k}" is not one or two kana characters`);
    if (kanaData.length && !kanaIds.has('k:' + k)) err(u, `kana item "${k}" has no entry k:${k} in data/kana.json`);
    if (taughtKanaItems.has(k)) err(u, `kana "${k}" taught twice`);
    taughtKanaItems.add(k);
    for (const c of chs) taughtKana.add(c);
  }
  for (const k of u.kanji || []) {
    if ([...k].length !== 1 || !isKanji(k)) err(u, `kanji item "${k}" is not a single kanji`);
    if (kanjiAt.has(k)) err(u, `kanji ${k} already taught in ${kanjiAt.get(k)}`);
    kanjiAt.set(k, u.id);
    taughtKanji.add(k);
  }
  for (const g of u.grammar || []) {
    if (!/^g:[a-z0-9]+(-[a-z0-9]+)*$/.test(g.id || '')) err(u, `bad grammar id "${g.id}"`);
    if (grammarAt.has(g.id)) err(u, `grammar ${g.id} already in ${grammarAt.get(g.id)}`);
    grammarAt.set(g.id, u.id);
    if (!g.title || !g.pattern) err(u, `grammar ${g.id}: missing title or pattern`);
  }
  for (const v of u.vocab || []) {
    const tag = `word "${v.jp}"`;
    if (!v.jp) { err(u, 'word without jp'); continue; }
    if (wordAt.has(v.jp)) err(u, `${tag} duplicated (already in ${wordAt.get(v.jp)})`);
    wordAt.set(v.jp, u.id);
    if (!Array.isArray(v.es) || !v.es.length || v.es.some(s => !s || !s.trim())) err(u, `${tag}: empty es`);
    if (!POS.has(v.pos)) err(u, `${tag}: unknown pos "${v.pos}"`);
    if (!v.kana) err(u, `${tag}: missing kana`);
    else {
      for (const c of v.kana) {
        if (!isKana(c)) err(u, `${tag}: reading "${v.kana}" contains non-kana "${c}"`);
        else if (!taughtKana.has(c)) err(u, `${tag}: reading uses kana "${c}" not yet taught`);
      }
    }
    let hasKanji = false;
    for (const c of v.jp) {
      if (IGNORE.has(c)) continue;
      if (isKanji(c)) {
        hasKanji = true;
        if (!taughtKanji.has(c)) err(u, `${tag}: kanji ${c} not taught by this unit`);
      } else if (isKana(c)) {
        if (!taughtKana.has(c)) err(u, `${tag}: kana "${c}" not yet taught`);
      } else err(u, `${tag}: unexpected character "${c}"`);
    }
    if (!hasKanji && v.kana && v.jp.replace(/^〜/, '') !== v.kana && v.jp.replace(/^〜/, '').normalize() !== v.kana) {
      // pure-kana word: reading should match (allow katakana-in-jp vs hiragana reading only when mixed)
      const toHira = s => s.replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));
      if (toHira(v.jp.replace(/^〜/, '')) !== toHira(v.kana)) err(u, `${tag}: kana-only word but reading "${v.kana}" differs`);
    }
    allWordsSoFar.push(v.jp);
  }
  // every kanji taught here must appear in some word of this or an earlier unit
  for (const k of u.kanji || []) {
    if (!allWordsSoFar.some(w => w.includes(k))) err(u, `kanji ${k} has no word using it by this unit`);
  }
}

// ---- totals ----
const byLevel = {};
for (const u of units) byLevel[u.level] = (byLevel[u.level] || 0) + 1;
const wc = units.map(u => (u.vocab || []).length);
const stats = arr => arr.length ? { min: Math.min(...arr), avg: +(arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(1), max: Math.max(...arr) } : {};
const n5u = units.filter(u => u.level === 'N5');
const n4u = units.filter(u => u.level === 'N4');
const sum = arr => arr.reduce((a, b) => a + b, 0);
console.log('Units per level:', byLevel, 'total', units.length);
console.log('Words:', wc.reduce((a, b) => a + b, 0), '| kanji:', kanjiAt.size, '| grammar points:', grammarAt.size, '| kana items:', taughtKanaItems.size, '| kana characters:', taughtKana.size);
for (const lv of ['kana', 'N5', 'N4', 'N3']) {
  const us = units.filter(u => u.level === lv);
  if (us.length) console.log(`Totals ${lv.padEnd(4)}: units ${us.length} | words ${sum(us.map(u => (u.vocab || []).length))} | kanji ${sum(us.map(u => (u.kanji || []).length))} | grammar ${sum(us.map(u => (u.grammar || []).length))}`);
}
console.log('Words per unit (all):', stats(wc));
console.log('Words per unit (kana):', stats(units.filter(u => u.level === 'kana').map(u => u.vocab.length)));
console.log('Words per unit (N5):  ', stats(n5u.map(u => u.vocab.length)));
console.log('Kanji per N5 unit:     ', stats(n5u.map(u => u.kanji.length)));
console.log('Grammar per N5 unit:   ', stats(n5u.map(u => u.grammar.length)));
if (n4u.length) {
  console.log('Words per unit (N4):  ', stats(n4u.map(u => u.vocab.length)));
  console.log('Kanji per N4 unit:     ', stats(n4u.map(u => u.kanji.length)));
  console.log('Grammar per N4 unit:   ', stats(n4u.map(u => u.grammar.length)));
}
const n3u = units.filter(u => u.level === 'N3');
if (n3u.length) {
  console.log('Words per unit (N3):  ', stats(n3u.map(u => u.vocab.length)));
  console.log('Kanji per N3 unit:     ', stats(n3u.map(u => u.kanji.length)));
  console.log('Grammar per N3 unit:   ', stats(n3u.map(u => u.grammar.length)));
}
const perChar = {};
for (const u of units) perChar[u.character] = (perChar[u.character] || []).concat(u.n);
console.log('Units per character:', Object.fromEntries(Object.entries(perChar).map(([k, v]) => [k, v.join(',')])));

if (errors.length) {
  console.error(`\n${errors.length} ERROR(S):`);
  for (const e of errors) console.error('  ✗ ' + e);
  process.exit(1);
}
console.log('\nOK — syllabus valid.');
