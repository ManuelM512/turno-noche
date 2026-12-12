// Usage: node content-src/n3/fix-kata.mjs uNN …   — makes readings keep katakana where the written form has it.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const hira = (s) => s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
for (const id of process.argv.slice(2)) {
  const p = join(here, 'vocab', id + '.json');
  const raw = readFileSync(p, 'utf8');
  const v = JSON.parse(raw);
  let n = 0;
  for (const x of v) {
    let kana = x.kana;
    for (const run of x.jp.match(/[ァ-ヶー]{2,}/g) || []) {
      const h = hira(run);
      if (kana.includes(h) && !kana.includes(run)) kana = kana.replace(h, run);
    }
    if (kana !== x.kana) { console.log(id, x.jp, x.kana, '→', kana); x.kana = kana; n++; }
  }
  if (n) writeFileSync(p, raw.split('\n')[1].trim().startsWith('{"jp"') ? '[\n' + v.map((e) => JSON.stringify(e)).join(',\n') + '\n]\n' : JSON.stringify(v, null, 1) + '\n');
}
