// Usage: node tools/check-spelling.mjs [uNN …]   (default: every finished unit from u65 on; with arguments, any unit)
// Checks the unit's sentences and its long reading; --reading checks only the reading.
// Lists tokens whose kanji differ from the kanji of the vocabulary entry they point to
// (a word must be written as its entry spells it), and unmarked tokens that contain kanji.
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dir = join(root, 'data', 'units');
const units = readdirSync(dir).filter((f) => /^u\d+\.json$/.test(f)).sort().map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')));
const entry = new Map();
for (const u of units) for (const v of u.vocab || []) entry.set(v.id, v);
const kan = (s) => [...String(s)].filter((c) => /\p{Script=Han}/u.test(c)).join('');
const onlyReading = process.argv.includes('--reading'); // check only the long reading's lines
const args = process.argv.slice(2).filter((a) => a !== '--reading');
const pick = args.length ? units.filter((u) => args.includes(u.id)) : units.filter((u) => u.n >= 65 && !u._stub);
let n = 0;
for (const u of pick) {
  // the long reading's lines are checked like sentences (ids: r:uNN-title, r:uNN-p1-2, r:uNN-q1, r:uNN-q1-o2)
  const rd = u.reading;
  const lines = !rd ? [] : [
    { id: `r:${u.id}-title`, ...rd.title },
    ...(rd.paras || []).flatMap((p, pi) => p.map((l, li) => ({ id: `r:${u.id}-p${pi + 1}-${li + 1}`, ...l }))),
    ...(rd.questions || []).flatMap((q, qi) => [{ id: `r:${u.id}-q${qi + 1}`, ...q.q }, ...q.options.map((o, oi) => ({ id: `r:${u.id}-q${qi + 1}-o${oi + 1}`, ...o }))]),
  ];
  for (const s of [...(onlyReading ? [] : u.sentences || []), ...lines]) {
    for (const t of s.tokens || []) {
      if (t.x || t.p || t.g || t.n != null) continue; // punctuation, particles, tokens of a grammar pattern, note tokens
      if (t.v) {
        const e = entry.get(t.v);
        if (!e || /^[〜～]/.test(e.jp) || e.pos === 'ctr' || e.pos === 'num') continue; // counters and numbers take a numeral
        if (/^[\p{Script=Han}〇]+$/u.test(t.t) && /^[一二三四五六七八九十百千万〇]/.test(t.t)) continue;
        if (kan(t.t) !== kan(e.jp)) { n++; console.log(`${s.id}  「${t.t}」 → ${t.v} (entry spelled ${e.jp})`); }
      } else if (kan(t.t) && !['日', '気', '度'].includes(t.t)) { n++; console.log(`${s.id}  unmarked token with kanji 「${t.t}」`); } // 日(ひ), 気 and 度 inside taught patterns have no entry of their own
    }
  }
}
console.log(`${pick.length} unit(s), ${n} finding(s)`);
