// Checks the dictionary entries of the extra N3 words (content-src/lecturas/vocab.json) against the
// whole course and, with --write, appends them to data/units/uNN.json and content-src/syllabus-n3.json.
// vocab.json: [{ unit: "u65", jp, kana, es: [..], pos, note? }], one per word of words.json (same jp as its "spell").
// Usage: node content-src/lecturas/apply.mjs [--write]
import { readFileSync, writeFileSync } from 'node:fs';
const here = (p) => new URL(p, import.meta.url);
const plan = JSON.parse(readFileSync(here('./words.json'), 'utf8'));
const vocab = JSON.parse(readFileSync(here('./vocab.json'), 'utf8'));
const POS = ['v1', 'v5', 'vs', 'vk', 'adj-i', 'adj-na', 'n', 'adv', 'prt', 'exp', 'ctr', 'num', 'pn', 'conj', 'int'];
const unitPath = (id) => here(`../../data/units/${id}.json`);
const units = []; for (let n = 1; n <= 99; n++) units.push(JSON.parse(readFileSync(unitPath(`u${String(n).padStart(2, '0')}`), 'utf8')));
const mine = new Set(vocab.map((v) => `v:${v.jp}`));
const taughtAt = new Map(); const jpAt = new Map(); const gloss = new Map();
const norm = (s) => s.toLowerCase().normalize('NFC').replace(/\s+/g, ' ').trim();
for (const u of units) {
  for (const k of u.kanji || []) if (!taughtAt.has(k.ch)) taughtAt.set(k.ch, u.n);
  for (const v of u.vocab || []) { if (mine.has(v.id)) continue; jpAt.set(v.jp, u.id); gloss.set(norm(v.es[0]), `${v.jp} (${u.id})`); }
}
let errors = 0; const err = (m) => { errors++; console.log('ERROR ' + m); };
const planBy = new Map(plan.map((w) => [w.spell, w]));
const seen = new Set();
for (const v of vocab) {
  const tag = `${v.unit} ${v.jp}`;
  const w = planBy.get(v.jp);
  if (!w) { err(`${tag}: not in words.json (jp must equal the plan's "spell")`); continue; }
  if (`u${w.unit}` !== v.unit) err(`${tag}: the plan puts it in u${w.unit}`);
  if (seen.has(v.jp)) err(`${tag}: entered twice`); seen.add(v.jp);
  if (jpAt.has(v.jp)) err(`${tag}: already taught in ${jpAt.get(v.jp)}`);
  if (typeof v.kana !== 'string' || !/^[ぁ-ゖァ-ヺー〜]+$/.test(v.kana)) err(`${tag}: kana "${v.kana}" must be kana only`);
  else if (v.kana.replace(/^〜/, '') !== w.kana) console.log(`note  ${tag}: reading ${v.kana} differs from the list's ${w.kana}`);
  if (!Array.isArray(v.es) || !v.es.length || v.es.length > 3 || !v.es.every((e) => typeof e === 'string' && e.trim())) err(`${tag}: es must be 1–3 non-empty glosses`);
  else { const g = norm(v.es[0]); if (gloss.has(g)) err(`${tag}: first gloss "${v.es[0]}" is identical to the first gloss of ${gloss.get(g)} — tell them apart with a short parenthesis`); gloss.set(g, `${v.jp} (${v.unit})`); }
  if (!POS.includes(v.pos)) err(`${tag}: pos "${v.pos}" is not one of ${POS.join(' ')}`);
  const n = Number(v.unit.slice(1));
  for (const c of v.jp) if (/\p{Script=Han}/u.test(c) && !(taughtAt.get(c) <= n)) err(`${tag}: kanji ${c} is not taught by ${v.unit}`);
  if (v.note != null && (typeof v.note !== 'string' || !v.note.trim())) err(`${tag}: empty note`);
}
for (const w of plan) if (!seen.has(w.spell)) err(`u${w.unit} ${w.spell}: missing from vocab.json`);
console.log(`${vocab.length} entries, ${errors} error(s)`);
if (errors || !process.argv.includes('--write')) process.exit(errors ? 1 : 0);
const syl = JSON.parse(readFileSync(here('../syllabus-n3.json'), 'utf8'));
let added = 0;
for (const v of vocab) {
  const p = unitPath(v.unit); const raw = readFileSync(p, 'utf8'); const u = JSON.parse(raw);
  const entry = { id: `v:${v.jp}`, jp: v.jp, kana: v.kana, es: v.es, pos: v.pos, ...(v.note ? { note: v.note } : {}) };
  const i = u.vocab.findIndex((x) => x.id === entry.id);
  if (i >= 0) u.vocab[i] = entry; else { u.vocab.push(entry); added++; }
  writeFileSync(p, JSON.stringify(u, null, /^\{\n  "/.test(raw) ? 2 : 1) + '\n');
  const su = syl.units.find((x) => x.id === v.unit);
  const plain = { jp: v.jp, kana: v.kana, es: v.es, pos: v.pos, ...(v.note ? { note: v.note } : {}), lectura: true };
  const j = su.vocab.findIndex((x) => x.jp === v.jp);
  if (j >= 0) su.vocab[j] = plain; else su.vocab.push(plain);
}
writeFileSync(here('../syllabus-n3.json'), JSON.stringify(syl, null, 1) + '\n');
console.log(`written: ${added} new entries in data/units, syllabus-n3.json updated`);
