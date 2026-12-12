// Prints a night's long reading as stored in data/units/uNN.json.
//   node content-src/lecturas/dump.mjs uNN            # passage, translation, questions with the key, notes
//   node content-src/lecturas/dump.mjs uNN --blind    # passage and questions only (answer them before looking at the key)
//   node content-src/lecturas/dump.mjs uNN --draft    # the reading in the draft format of build.mjs (to edit and rebuild)
import { readFileSync } from 'node:fs';
const unitId = process.argv[2];
const u = JSON.parse(readFileSync(new URL(`../../data/units/${unitId}.json`, import.meta.url), 'utf8'));
const r = u.reading;
if (!r) { console.log(`${unitId} has no reading yet`); process.exit(0); }
const mark = (tk) => {
  const up = tk.u ? '^' : '';
  if (tk.x || tk.p) return up + tk.t;
  if (tk.n != null) return `${up}{${[tk.t, tk.r, `注:${tk.n}`].filter(Boolean).join('|')}}`;
  const f = [tk.t];
  if (tk.r) f.push(tk.r);
  if (tk.v) f.push(tk.v.slice(2) === tk.t ? '=' : tk.v.slice(2)); else if (tk.r && !tk.g) f.push('');
  if (tk.g) f.push(tk.g);
  return `${up}{${f.join('|')}}`;
};
const line = (l) => `${l.tokens.map(mark).join(' ')} /// ${l.es || ''}`;
if (process.argv.includes('--draft')) {
  console.log(`KIND: ${r.kind}\nTITLE: ${line(r.title)}\nINTRO: ${r.intro}`);
  for (const p of r.paras) { console.log('P'); for (const s of p) { console.log(line(s)); if (s.br) console.log('/'); } }
  for (const q of r.questions) {
    console.log(`Q: ${line(q.q)}`);
    q.options.forEach((o, i) => console.log(`${i === q.answer ? '+' : '-'} ${line(o)}`));
    console.log(`WHY: ${q.why}`);
  }
  process.exit(0);
}
const blind = process.argv.includes('--blind');
const show = (l) => l.tokens.map((t) => (t.u ? `＿${t.t}＿` : t.t)).join('');
const PUNCT = /[、。「」『』？！?!…・（）()〜～―：:；,.　\s]/u;
const chars = r.paras.flat().reduce((a, s) => a + [...s.jp].filter((c) => !PUNCT.test(c)).length, 0);
console.log(`${unitId} — ${u.level} — ${r.kind} — ${chars} characters`);
console.log(`【${show(r.title)}】${blind ? '' : '  ' + r.title.es}`);
console.log(`(${r.intro})\n`);
for (const p of r.paras) {
  console.log('　' + p.map((s) => show(s) + (s.br ? '\n　' : '')).join('').replace(/\n　$/, ''));
  if (!blind) console.log('   ' + p.map((s) => s.es).join(' ') + '\n');
}
const notes = new Map();
for (const l of [r.title, ...r.paras.flat(), ...r.questions.flatMap((q) => [q.q, ...q.options])]) for (const t of l.tokens) if (t.n != null) notes.set(t.t, `${t.r ? t.r + '、' : ''}${t.n}`);
if (notes.size) console.log('（注）' + [...notes].map(([t, n]) => `${t}：${n}`).join('　') + '\n');
r.questions.forEach((q, i) => {
  console.log(`問${i + 1} ${show(q.q)}${blind ? '' : '  — ' + q.q.es}`);
  q.options.forEach((o, j) => console.log(`  ${j + 1}. ${blind ? '' : j === q.answer ? '○ ' : '  '}${show(o)}${blind ? '' : '  — ' + o.es}`));
  if (!blind) console.log(`  WHY: ${q.why}`);
});
