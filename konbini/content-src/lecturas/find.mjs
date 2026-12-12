// Looks up what the course has taught up to a night, for writers of the long readings.
//   node content-src/lecturas/find.mjs uNN 言葉 ことば "palabra"     # words whose jp, kana or Spanish contains any of the terms
//   node content-src/lecturas/find.mjs uNN =ばん                      # a term starting with = must equal the word's jp or kana exactly
//   node content-src/lecturas/find.mjs uNN --kanji 筆者文章           # which of these kanji are taught by that night (no characters: lists them all)
//   node content-src/lecturas/find.mjs uNN --grammar [term]          # grammar points taught by that night (title/pattern contains term)
//   node content-src/lecturas/find.mjs uNN --night                   # this night's own words, kanji and grammar
import { readFileSync } from 'node:fs';
const [unitId, ...args] = process.argv.slice(2);
const N = Number((unitId || '').slice(1));
if (!N) { console.error('usage: node content-src/lecturas/find.mjs uNN term… | --kanji 字… | --grammar [term] | --night'); process.exit(2); }
const units = []; for (let n = 1; n <= N; n++) units.push(JSON.parse(readFileSync(new URL(`../../data/units/u${String(n).padStart(2, '0')}.json`, import.meta.url), 'utf8')));
const fmtV = (v, u) => `${u.id}  ${v.id}  ${v.kana}  [${v.pos}]  ${v.es.join('; ')}${v.note ? '  — ' + v.note : ''}`;
if (args[0] === '--kanji') {
  const at = new Map(); for (const u of units) for (const k of u.kanji || []) if (!at.has(k.ch)) at.set(k.ch, u.id);
  if (!args.slice(1).join('')) console.log([...at.keys()].join(''));
  for (const c of args.slice(1).join('')) if (/\p{Script=Han}/u.test(c)) console.log(`${c}  ${at.get(c) || 'NOT TAUGHT — write the word in kana or use a note token'}`);
} else if (args[0] === '--grammar') {
  const t = (args[1] || '').toLowerCase();
  for (const u of units) for (const g of u.grammar || []) if (!t || `${g.title} ${g.pattern} ${g.id}`.toLowerCase().includes(t)) console.log(`${u.id}  ${g.id}  ${g.title}  |  ${g.pattern}`);
} else if (args[0] === '--night') {
  const u = units[units.length - 1];
  console.log(`${u.id} — ${u.title} — ${u.theme}`);
  console.log('KANJI: ' + (u.kanji || []).map((k) => k.ch).join(' '));
  for (const g of u.grammar || []) console.log(`GRAMMAR: ${g.id}  ${g.title}  |  ${g.pattern}`);
  for (const v of u.vocab || []) console.log(fmtV(v, u));
} else {
  let hits = 0;
  for (const u of units) for (const v of u.vocab || []) {
    const hay = `${v.jp}\n${v.kana}\n${v.es.join('\n')}`.toLowerCase();
    if (args.some((a) => (a.startsWith('=') ? [v.jp, v.kana, v.jp.replace(/^〜/, '')].includes(a.slice(1)) : hay.includes(a.toLowerCase())))) { console.log(fmtV(v, u)); hits++; }
  }
  if (!hits) console.log('no taught word matches — use another word, or a note token if the text really needs it');
}
