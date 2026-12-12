// Prints the story of a range of nights as plain text (recap, intro, narration, spoken lines with
// their Spanish, questions, hook) so that continuity can be read in one sitting.
// Usage: node content-src/n3/story-dump.mjs [from=65] [to=99] > story.txt
import { readFileSync, existsSync } from 'node:fs';
const from = Number(process.argv[2] || 65), to = Number(process.argv[3] || 99);
for (let n = from; n <= to; n++) {
  const p = new URL(`../../data/units/u${String(n).padStart(2, '0')}.json`, import.meta.url);
  if (!existsSync(p)) continue;
  const u = JSON.parse(readFileSync(p, 'utf8'));
  if (u._stub) { console.log(`\n===== u${n} (not written yet)`); continue; }
  const byId = new Map(u.sentences.map((s) => [s.id, s]));
  const d = u.dialogue || {};
  console.log(`\n===== u${n} — ${d.title || u.title || ''} — ${u.character || ''}`);
  if (d.recap) console.log(`RECAP: ${d.recap}`);
  if (u.intro) console.log(`INTRO: ${u.intro}`);
  for (const l of d.lines || []) {
    if (l.narr) console.log(`  [${l.narr}]`);
    else { const s = byId.get(l.s); console.log(`  ${l.who.slice(2)} (${l.s.slice(-2)}): ${s ? s.jp : '?'} — ${s ? s.es : '?'}`); }
  }
  for (const q of d.questions || []) console.log(`  Q: ${q.q || q.es || JSON.stringify(q).slice(0, 200)}`);
  if (d.hook) console.log(`HOOK: ${d.hook}`);
}
