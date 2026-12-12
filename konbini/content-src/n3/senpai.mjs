// Usage: node content-src/n3/senpai.mjs   — みおさん addresses the player as せんぱい, never あなた.
// Rewrites あなた → せんぱい in c:mio sentences of the season-3 units (jp, tokens, build chunks/alts).
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const dir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'data', 'units');
for (const f of readdirSync(dir).filter((x) => /^u(6[5-9]|[7-9]\d)\.json$/.test(x)).sort()) {
  const p = join(dir, f);
  const raw = readFileSync(p, 'utf8');
  const u = JSON.parse(raw);
  if (u._stub) continue;
  let n = 0;
  const swap = (s) => String(s).replaceAll('あなた', 'せんぱい');
  for (const s of u.sentences || []) {
    if (s.who !== 'c:mio' || !s.jp.includes('あなた')) continue;
    s.jp = swap(s.jp);
    for (const t of s.tokens) if (t.t.includes('あなた')) { t.t = swap(t.t); if (t.r) t.r = swap(t.r); if (t.v === 'v:あなた') t.v = 'v:せんぱい'; }
    if (s.build) { s.build.chunks = s.build.chunks.map(swap); if (s.build.alts) s.build.alts = s.build.alts.map((a) => (Array.isArray(a) ? a.map(swap) : swap(a))); }
    n++; console.log(s.id, s.jp);
  }
  if (n) { const indent = /^\{\n  "/.test(raw) ? 2 : 1; writeFileSync(p, JSON.stringify(u, null, indent) + '\n'); }
}
