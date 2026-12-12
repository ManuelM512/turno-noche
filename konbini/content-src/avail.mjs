// Usage: node content-src/avail.mjs u23
// Prints everything a unit writer needs: the syllabus entry for the unit, and what has been
// taught in all EARLIER units (the only material sentences may recycle besides the unit's own).
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const load = (f) => { try { return JSON.parse(readFileSync(join(here, f), 'utf8')).units; } catch { return []; } };
const units = [...load('syllabus-kana.json'), ...load('syllabus-n5.json'), ...load('syllabus-n4.json'), ...load('syllabus-n3.json')].sort((a, b) => a.n - b.n);
const id = process.argv[2];
const u = units.find((x) => x.id === id);
if (!u) { console.error('unknown unit ' + id + '. Known: ' + units.map((x) => x.id).join(' ')); process.exit(1); }
const before = units.filter((x) => x.n < u.n);
const out = [];
out.push('===== YOUR UNIT (syllabus entry — ids, words, kanji and grammar here are fixed) =====');
out.push(JSON.stringify(u, null, 1));
out.push('\n===== EPISODES SO FAR FOR ' + u.character + ' (keep the story continuous) =====');
for (const b of before.filter((x) => x.character === u.character)) out.push(`${b.id} "${b.title}": ${b.episode?.beat ?? ''}  → gancho: ${b.episode?.hook ?? ''}`);
const nextSame = units.find((x) => x.n > u.n && x.character === u.character);
if (nextSame) out.push(`(next episode of this character, ${nextSame.id}: ${nextSame.episode?.beat ?? ''})`);
out.push('\n===== CAST AVAILABLE TO YOUR UNIT (only these may speak or be mentioned) =====');
out.push([...new Set(['c:you', 'c:tencho', ...before.map((x) => x.character), u.character])].join(' '));
out.push('\n===== KANA TAUGHT BEFORE THIS UNIT =====');
out.push(before.flatMap((x) => x.kana || []).join(' ') || '(none)');
out.push('\n===== KANJI TAUGHT BEFORE THIS UNIT =====');
out.push(before.flatMap((x) => x.kanji || []).join('') || '(none)');
out.push('\n===== GRAMMAR TAUGHT BEFORE THIS UNIT (id — pattern) =====');
for (const b of before) for (const g of b.grammar || []) out.push(`${b.id}  ${g.id} — ${g.title} — ${g.pattern}`);
out.push('\n===== VOCABULARY TAUGHT BEFORE THIS UNIT (id = "v:" + written form; reading; first meaning; pos) =====');
for (const b of before) out.push(`${b.id}: ` + (b.vocab || []).map((v) => `${v.jp}${v.jp !== v.kana ? '【' + v.kana + '】' : ''}=${v.es[0]}/${v.pos}`).join(' · '));
console.log(out.join('\n'));
