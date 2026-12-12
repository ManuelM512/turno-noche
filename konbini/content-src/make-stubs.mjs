// Usage: node content-src/make-stubs.mjs
// Creates data/units/uNN.json skeletons from the syllabus for every unit that does not exist yet
// (or still is a stub), so writers can validate their unit against the ids of all the others.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const load = (f) => { try { return JSON.parse(readFileSync(join(here, f), 'utf8')).units; } catch { return []; } };
const units = [...load('syllabus-kana.json'), ...load('syllabus-n5.json'), ...load('syllabus-n4.json'), ...load('syllabus-n3.json')].sort((a, b) => a.n - b.n);
const dir = join(here, '..', 'data', 'units');
mkdirSync(dir, { recursive: true });
let made = 0, kept = 0;
for (const u of units) {
  const file = join(dir, u.id + '.json');
  if (existsSync(file)) { const cur = JSON.parse(readFileSync(file, 'utf8')); if (!cur._stub) { kept++; continue; } }
  const stub = {
    _stub: true, id: u.id, n: u.n, level: u.level, title: u.title, theme: u.theme, character: u.character, intro: u.intro,
    ...(u.kana && u.kana.length ? { kana: u.kana.map((c) => 'k:' + c) } : {}),
    vocab: (u.vocab || []).map((v) => ({ id: 'v:' + v.jp, jp: v.jp, kana: v.kana, es: v.es, pos: v.pos, ...(v.note ? { note: v.note } : {}) })),
    kanji: (u.kanji || []).map((ch) => ({ id: 'j:' + ch, ch })),
    grammar: (u.grammar || []).map((g) => ({ id: g.id, title: g.title, pattern: g.pattern })),
    sentences: [],
  };
  writeFileSync(file, JSON.stringify(stub, null, 1) + '\n');
  made++;
}
console.log(`stubs written: ${made}, finished units kept: ${kept}, total units: ${units.length}`);
