// Usage: node content-src/n3/merge.mjs [--write]
// Joins content-src/n3/spine.json with content-src/n3/vocab/uNN.json (one array of
// { jp, kana, es, pos, note? } per night, in the order of the spine's "words") and checks the
// result. With --write (and no errors) it writes content-src/syllabus-n3.json.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const load = (f) => JSON.parse(readFileSync(join(here, '..', f), 'utf8')).units;
const prior = [...load('syllabus-kana.json'), ...load('syllabus-n5.json'), ...load('syllabus-n4.json')];
const spineFile = JSON.parse(readFileSync(join(here, 'spine.json'), 'utf8'));
const spine = Array.isArray(spineFile) ? spineFile : spineFile.units;
const POS = new Set(['v1', 'v5', 'vs', 'vk', 'adj-i', 'adj-na', 'n', 'adv', 'prt', 'exp', 'ctr', 'num', 'pn', 'conj', 'int']);
const only = process.argv.slice(2).filter((a) => /^u\d+$/.test(a));
const errors = [];
const warns = [];
const key = (s) => String(s).toLowerCase().normalize('NFC').replace(/\s+/g, ' ').trim();
const firstGloss = new Map(); // gloss -> "uNN word"
const jpAt = new Map();
for (const u of prior) for (const v of u.vocab || []) { jpAt.set(v.jp, u.id); if (!firstGloss.has(key(v.es[0]))) firstGloss.set(key(v.es[0]), `${u.id} ${v.jp}`); }
const taughtKanji = new Set(prior.flatMap((u) => u.kanji || []));
const isKana = (c) => (c >= 'ぁ' && c <= 'ゖ') || (c >= 'ァ' && c <= 'ヺ') || c === 'ー';
const isKanji = (c) => /\p{Script=Han}/u.test(c);
const toHira = (s) => s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
const out = [];
let missing = 0;
for (const u of spine) {
  for (const k of u.kanji || []) taughtKanji.add(k);
  const file = join(here, 'vocab', u.id + '.json');
  if (!existsSync(file)) { missing++; if (!only.length || only.includes(u.id)) warns.push(`${u.id}: vocab file missing`); continue; }
  let vocab;
  try { vocab = JSON.parse(readFileSync(file, 'utf8')); } catch (e) { errors.push(`${u.id}: vocab file is not valid JSON (${e.message})`); continue; }
  const report = !only.length || only.includes(u.id);
  const err = (m) => { if (report) errors.push(`${u.id}: ${m}`); };
  const warn = (m) => { if (report) warns.push(`${u.id}: ${m}`); };
  if (!Array.isArray(vocab)) { err('vocab file must be an array'); continue; }
  if (vocab.length < 30 || vocab.length > 38) warn(`${vocab.length} words (the night should have 30–38)`);
  const planned = new Set(u.words || []);
  const got = new Set(vocab.map((v) => v.jp));
  for (const w of planned) if (!got.has(w)) warn(`planned word ${w} is not in the vocab file (replaced or dropped? say so in your report)`);
  for (const v of vocab) {
    const tag = `word "${v.jp}"`;
    if (!v.jp) { err('entry without jp'); continue; }
    if (jpAt.has(v.jp)) err(`${tag} already exists in ${jpAt.get(v.jp)}`);
    jpAt.set(v.jp, u.id);
    if (!planned.has(v.jp)) warn(`${tag} was not in the plan (a replacement?)`);
    if (!POS.has(v.pos)) err(`${tag}: unknown pos "${v.pos}"`);
    if (!Array.isArray(v.es) || !v.es.length || v.es.length > 3 || v.es.some((s) => !s || !String(s).trim())) err(`${tag}: es must be 1–3 non-empty glosses`);
    else {
      const g = key(v.es[0]);
      if (firstGloss.has(g)) err(`${tag}: first gloss "${v.es[0]}" is identical to the first gloss of ${firstGloss.get(g)} — tell them apart with a short parenthesis`);
      else firstGloss.set(g, `${u.id} ${v.jp}`);
    }
    if (!v.kana || ![...v.kana].every(isKana)) err(`${tag}: reading "${v.kana}" must be kana only`);
    let hasKanji = false;
    for (const c of v.jp) {
      if (c === '〜') continue;
      if (isKanji(c)) { hasKanji = true; if (!taughtKanji.has(c)) err(`${tag}: kanji ${c} is not taught by this night`); }
      else if (!isKana(c)) err(`${tag}: unexpected character "${c}"`);
    }
    if (!hasKanji && v.kana && toHira(v.jp.replace(/^〜/, '')) !== toHira(v.kana)) err(`${tag}: kana-only word but the reading "${v.kana}" differs`);
    if (v.pos === 'vs' && /する$/.test(v.jp)) warn(`${tag}: a する-verb is listed as the noun, without する`);
    if ((v.pos === 'v1' || v.pos === 'v5') && !/[うくぐすつぬぶむる]$/.test(v.jp)) err(`${tag}: pos ${v.pos} but it does not end like a dictionary-form verb`);
    if (v.pos === 'v1' && !/[えけげせぜてでねべめれいきぎしじちぢにびみり]る$/.test(v.kana)) err(`${tag}: pos v1 but the reading does not end in -eru/-iru`);
    if (v.pos === 'adj-i' && !/い$/.test(v.jp)) err(`${tag}: pos adj-i but it does not end in い`);
    for (const k of Object.keys(v)) if (!['jp', 'kana', 'es', 'pos', 'note'].includes(k)) err(`${tag}: unexpected field "${k}"`);
  }
  for (const k of u.kanji || []) if (![...jpAt.keys()].some((w) => w.includes(k))) err(`kanji ${k} has no word using it by this night`);
  const { words, ...rest } = u;
  out.push({ id: rest.id, n: rest.n, level: rest.level, title: rest.title, theme: rest.theme, character: rest.character, intro: rest.intro,
    vocab: vocab.map((v) => ({ jp: v.jp, kana: v.kana, es: v.es, pos: v.pos, ...(v.note ? { note: v.note } : {}) })),
    kanji: rest.kanji, grammar: rest.grammar, episode: rest.episode, author_notes: rest.author_notes });
}
console.log(`nights with vocab: ${out.length}/${spine.length} | words: ${out.reduce((a, u) => a + u.vocab.length, 0)}`);
for (const w of warns) console.log('  ! ' + w);
if (errors.length) { console.error(`\n${errors.length} ERROR(S):`); for (const e of errors) console.error('  ✗ ' + e); process.exit(1); }
if (process.argv.includes('--write')) {
  if (missing) { console.error('not writing: some nights have no vocab file yet'); process.exit(1); }
  writeFileSync(join(here, '..', 'syllabus-n3.json'), JSON.stringify({ units: out }, null, 1) + '\n');
  console.log('written content-src/syllabus-n3.json');
} else console.log('\nOK — no errors' + (missing ? ` (${missing} nights still missing)` : '') + '.');
