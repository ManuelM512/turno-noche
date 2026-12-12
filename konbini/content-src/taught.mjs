// Usage: node content-src/taught.mjs [--words] [--from uNN]
// Prints what the whole syllabus teaches so far: kanji, grammar (id — title — pattern) and,
// with --words, every word (written form, reading, first meaning, pos) per unit.
// For syllabus designers: a new night may only build on this.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const load = (f) => { try { return JSON.parse(readFileSync(join(here, f), 'utf8')).units; } catch { return []; } };
const units = [...load('syllabus-kana.json'), ...load('syllabus-n5.json'), ...load('syllabus-n4.json'), ...load('syllabus-n3.json')].sort((a, b) => a.n - b.n);
const args = process.argv.slice(2);
const from = args.includes('--from') ? Number(String(args[args.indexOf('--from') + 1]).replace(/\D/g, '')) : 1;
const out = [];
out.push(`UNITS: ${units.length} (${units[0].id}–${units[units.length - 1].id})`);
out.push('\n===== KANJI TAUGHT (' + units.flatMap((u) => u.kanji || []).length + ') =====');
out.push(units.flatMap((u) => u.kanji || []).join(''));
out.push('\n===== GRAMMAR TAUGHT (' + units.flatMap((u) => u.grammar || []).length + ') =====');
for (const u of units) for (const g of u.grammar || []) out.push(`${u.id}  ${g.id} — ${g.title} — ${g.pattern}`);
out.push('\n===== NIGHTS (id level character "title" — arc) =====');
for (const u of units.filter((x) => x.n >= Math.max(from, 40))) out.push(`${u.id} ${u.level} ${u.character} "${u.title}" — ${u.episode?.arc ?? ''}`);
if (args.includes('--words')) {
  out.push('\n===== VOCABULARY (' + units.flatMap((u) => u.vocab || []).length + ' words) =====');
  for (const u of units.filter((x) => x.n >= from)) out.push(`${u.id}: ` + (u.vocab || []).map((v) => `${v.jp}${v.jp !== v.kana ? '【' + v.kana + '】' : ''}=${v.es[0]}/${v.pos}`).join(' · '));
}
console.log(out.join('\n'));
