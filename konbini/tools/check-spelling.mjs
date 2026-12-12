// Usage: node tools/check-spelling.mjs [uNN …]   (default: every finished unit from u65 on)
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
const args = process.argv.slice(2);
const pick = args.length ? units.filter((u) => args.includes(u.id)) : units.filter((u) => u.n >= 65 && !u._stub);
let n = 0;
for (const u of pick) {
  for (const s of u.sentences || []) {
    for (const t of s.tokens || []) {
      if (t.x || t.p) continue;
      if (t.v) {
        const e = entry.get(t.v);
        if (!e) continue;
        if (kan(t.t) !== kan(e.jp)) { n++; console.log(`${s.id}  「${t.t}」 → ${t.v} (entry spelled ${e.jp})`); }
      } else if (kan(t.t)) { n++; console.log(`${s.id}  unmarked token with kanji 「${t.t}」`); }
    }
  }
}
console.log(`${pick.length} unit(s), ${n} finding(s)`);
