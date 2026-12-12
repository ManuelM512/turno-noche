// Builds a night's long reading ("lectura larga") from a plain-text draft and, with --write, stores it
// as the `reading` field of data/units/uNN.json. The draft format saves writing token JSON by hand.
//
//   node content-src/lecturas/build.mjs uNN draft.txt            # parse, check, print the passage
//   node content-src/lecturas/build.mjs uNN draft.txt --write    # …and write it into the unit file
//
// Draft format (UTF-8). Lines starting with # are comments. Japanese lines use the token markup below,
// followed by " /// " and the Spanish translation.
//
//   KIND: carta
//   TITLE: {店|みせ|=} の {お知らせ|おしらせ|=} /// Aviso del local
//   INTRO: Un aviso pegado en la puerta de ヨルマート.
//   P                                         <- starts a paragraph
//   {わたし|=} は {水|みず|=} を {のみます|のむ} 。 /// Yo tomo agua.
//   …one line per sentence…
//   /                                         <- (optional) line break after the previous sentence: notices, lists, letter headings
//   P
//   …
//   Q: {水|みず|=} を {のむ|=} の は {だれ|=} です か 。 /// ¿Quién toma agua?
//   - option /// es            <- four options; the right one starts with + instead of -
//   + option /// es
//   - option /// es
//   - option /// es
//   WHY: Lo dice la primera oración: «わたしは水をのみます».
//
// Token markup — tokens are separated by spaces (the spaces are not part of the Japanese text):
//   {表記|よみ|id}     word with kanji: surface, reading in hiragana, id of the taught word (without "v:")
//   {表記|id}          word in kana: surface, id               {のみます|のむ}
//   "=" as id          the id is the surface itself           {水|みず|=}  {これ|=}
//   {表記|よみ|id|g:x}  a word that is also the grammar point g:x (optional in readings)
//   {表記|g:x}  {表記|よみ|g:x}   a token that is only a grammar pattern (no word id)
//   {表記}  {表記|よみ|}  a plain token: an ending or auxiliary with no entry of its own ({います}, {ました})
//   {表記|よみ|注:nota}  a NOTE token: a word that is not taught, glossed in Spanish like the exam's （注）
//   bare text           a particle (は, を, に, の…) or punctuation (、。「」？！…（）・); one token per chunk
//   ^ before a token    underlines it (the part a question asks about): ^{それ|=}
import { readFileSync, writeFileSync } from 'node:fs';
import { isParticleText, isCopulaText } from '../../tools/particles.mjs';

const [unitId, draftPath] = process.argv.slice(2);
if (!/^u\d\d$/.test(unitId || '') || !draftPath) { console.error('usage: node content-src/lecturas/build.mjs uNN draft.txt [--write]'); process.exit(2); }
const PUNCT = /^[、。「」『』？！?!…・（）()〜～―：:；,.　\s]+$/u;
const hasKanji = (s) => /\p{Script=Han}/u.test(s);
const errors = [];
let where = '';
const err = (m) => errors.push(`${where}: ${m}`);

function parseLine(src) {
  const cut = src.indexOf(' /// ');
  const jpSrc = (cut < 0 ? src : src.slice(0, cut)).trim();
  const es = cut < 0 ? '' : src.slice(cut + 5).trim();
  if (cut < 0) err('missing " /// " + Spanish translation');
  const tokens = [];
  const re = /(\^?)\{([^{}]*)\}|(\^?)([^\s{}]+)/gu;
  let m;
  while ((m = re.exec(jpSrc))) {
    const u = (m[1] || m[3]) === '^';
    let tk;
    if (m[2] != null) {
      const f = m[2].split('|').map((x) => x.trim());
      const t = f[0];
      if (!t) { err(`empty token in "${m[0]}"`); continue; }
      tk = { t };
      const rest = f.slice(1);
      const idOf = (x) => (x === '=' ? `v:${t}` : `v:${x}`);
      if (rest.length && /^注[:：]/.test(rest[rest.length - 1])) {
        tk.n = rest.pop().replace(/^注[:：]\s*/, '');
        if (rest.length) tk.r = rest[0];
        if (!tk.n) err(`note token "${t}" has no note`);
        if (hasKanji(t) && !tk.r) err(`note token "${t}" needs a reading`);
      } else {
        if (rest.length && /^g:/.test(rest[rest.length - 1])) tk.g = rest.pop();
        if (hasKanji(t)) {
          if (!rest[0]) err(`"${t}" has kanji and needs a reading: {${t}|よみ|id}`); else tk.r = rest[0];
          if (rest[1]) tk.v = idOf(rest[1]);
          if (rest.length > 2) err(`too many fields in "${m[0]}"`);
        } else {
          if (rest.length > 1) err(`"${t}" has no kanji: write {${t}|id}, without a reading`);
          if (rest[0]) tk.v = idOf(rest[0]);
        }
      }
    } else {
      const t = m[4];
      if (PUNCT.test(t)) tk = { t, x: true };
      else if (isParticleText(t)) tk = { t, p: true };
      else if (isCopulaText(t)) tk = { t };
      else {
        tk = { t };
        if (hasKanji(t)) err(`bare text "${t}" has kanji: every word goes in braces`);
        else err(`bare text "${t}" is not a particle: put it in braces — {${t}|id} if it is a form of a taught word (look it up: find.mjs ${unitId} <word>), {${t}} only if it is an ending or auxiliary with no entry of its own`);
      }
    }
    if (u) tk.u = true;
    tokens.push(tk);
  }
  const jp = tokens.map((t) => t.t).join('');
  if (!jp) err('empty Japanese line');
  return { jp, es, tokens };
}

const lines = readFileSync(draftPath, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/);
const reading = { kind: '', title: null, intro: '', paras: [], questions: [] };
let q = null;
lines.forEach((raw, i) => {
  const line = raw.trim();
  where = `line ${i + 1}`;
  if (!line || line.startsWith('#')) return;
  let m;
  if ((m = /^KIND:\s*(.+)$/.exec(line))) reading.kind = m[1];
  else if ((m = /^TITLE:\s*(.+)$/.exec(line))) reading.title = parseLine(m[1]);
  else if ((m = /^INTRO:\s*(.+)$/.exec(line))) reading.intro = m[1];
  else if (line === 'P') { reading.paras.push([]); q = null; }
  else if (line === '/') { const p = reading.paras[reading.paras.length - 1]; if (!p || !p.length || q) err('"/" (line break) must follow a sentence of the passage'); else p[p.length - 1].br = true; }
  else if ((m = /^Q:\s*(.+)$/.exec(line))) { q = { q: parseLine(m[1]), options: [], answer: -1, why: '' }; reading.questions.push(q); }
  else if ((m = /^([-+])\s+(.+)$/.exec(line)) && q) { if (m[1] === '+') { if (q.answer >= 0) err('two right options (+) in one question'); q.answer = q.options.length; } q.options.push(parseLine(m[2])); }
  else if ((m = /^WHY:\s*(.+)$/.exec(line)) && q) q.why = m[1];
  else if (reading.paras.length && !q) reading.paras[reading.paras.length - 1].push(parseLine(line));
  else err(`cannot place this line: "${line.slice(0, 40)}"`);
});
where = 'draft';
if (!reading.kind) err('KIND missing');
if (!reading.title) err('TITLE missing');
if (!reading.intro) err('INTRO missing');
if (!reading.paras.length || reading.paras.some((p) => !p.length)) err('no paragraphs, or an empty paragraph (P with no sentences)');
reading.questions.forEach((x, i) => {
  if (x.options.length !== 4) err(`question ${i + 1} has ${x.options.length} options (4 needed)`);
  if (x.answer < 0) err(`question ${i + 1} has no right option (+)`);
  if (!x.why) err(`question ${i + 1} has no WHY`);
});

// ---- what the course has taught up to this night (ids, kanji), so mistakes show before validate.mjs
const N = Number(unitId.slice(1));
const vocabIds = new Set(), grammarIds = new Set(), kanjiOk = new Set();
for (let n = 1; n <= N; n++) {
  const u = JSON.parse(readFileSync(new URL(`../../data/units/u${String(n).padStart(2, '0')}.json`, import.meta.url), 'utf8'));
  for (const v of u.vocab || []) vocabIds.add(v.id);
  for (const g of u.grammar || []) grammarIds.add(g.id);
  for (const k of u.kanji || []) kanjiOk.add(k.ch);
}
const allLines = [['title', reading.title], ...reading.paras.flatMap((p, pi) => p.map((s, si) => [`paragraph ${pi + 1}, sentence ${si + 1}`, s])),
  ...reading.questions.flatMap((x, qi) => [[`question ${qi + 1}`, x.q], ...x.options.map((o, oi) => [`question ${qi + 1}, option ${oi + 1}`, o])])];
for (const [w, l] of allLines) {
  if (!l) continue;
  where = w;
  for (const t of l.tokens) {
    if (t.n != null) continue;
    if (t.v && !vocabIds.has(t.v)) err(`「${t.t}」 → ${t.v} is not a word taught by ${unitId} (look it up: node content-src/lecturas/find.mjs ${unitId} <word>)`);
    if (t.g && !grammarIds.has(t.g)) err(`「${t.t}」 → ${t.g} is not a grammar point taught by ${unitId}`);
    for (const c of t.t) if (hasKanji(c) && !kanjiOk.has(c)) err(`「${t.t}」 uses the kanji ${c}, not taught by ${unitId}: use the word's kana entry, another word, or a note token`);
  }
}
where = 'draft';

const count = (s) => [...s].filter((c) => !PUNCT.test(c)).length;
const chars = reading.paras.flat().reduce((a, s) => a + count(s.jp), 0);
console.log(`【${reading.title ? reading.title.jp : ''}】 (${reading.kind})`);
for (const p of reading.paras) console.log('　' + p.map((s) => s.jp + (s.br ? '\n　' : '')).join('').replace(/\n　$/, ''));
reading.questions.forEach((x, i) => { console.log(`問${i + 1} ${x.q.jp}`); x.options.forEach((o, j) => console.log(`  ${j === x.answer ? '○' : '・'} ${o.jp}`)); });
const notes = new Map();
for (const l of [reading.title, ...reading.paras.flat(), ...reading.questions.flatMap((x) => [x.q, ...x.options])]) for (const t of (l && l.tokens) || []) if (t.n) notes.set(t.t, t.n);
if (notes.size) console.log('（注）' + [...notes].map(([t, n]) => `${t}：${n}`).join('　'));
let target = '';
try {
  const plan = JSON.parse(readFileSync(new URL('./plan.json', import.meta.url), 'utf8')).find((e) => e.unit === unitId);
  if (plan && plan.length) {
    const lo = Math.round(plan.length * 0.85), hi = Math.round(plan.length * 1.15);
    target = ` (plan: ${plan.length}; aim for ${lo}–${hi})${chars < lo ? ' — TOO SHORT' : chars > hi ? ' — TOO LONG' : ''}`;
    if (plan.questions && plan.questions.length !== reading.questions.length) target += `; the plan asks for ${plan.questions.length} questions`;
  }
} catch { /* no plan: nothing to compare with */ }
console.log(`\n${chars} characters${target} , ${reading.paras.length} paragraph(s), ${reading.paras.flat().length} sentence(s), ${reading.questions.length} question(s), ${notes.size} note(s); right answers at ${reading.questions.map((x) => x.answer + 1).join(', ')}`);
if (errors.length) { console.log(`\n${errors.length} error(s):`); errors.forEach((e) => console.log('  ' + e)); process.exit(1); }
if (process.argv.includes('--write')) {
  const p = new URL(`../../data/units/${unitId}.json`, import.meta.url);
  const raw = readFileSync(p, 'utf8');
  const u = JSON.parse(raw);
  delete u.reading;
  u.reading = reading;
  writeFileSync(p, JSON.stringify(u, null, /^\{\n  "/.test(raw) ? 2 : 1) + '\n');
  console.log(`written to data/units/${unitId}.json — now run: node tools/validate.mjs ${unitId}`);
} else console.log('draft parses; add --write to store it in the unit file');
