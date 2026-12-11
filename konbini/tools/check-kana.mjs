#!/usr/bin/env node
// Valida data/kana.json (Node 24, sin dependencias).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const file = join(dirname(fileURLToPath(import.meta.url)), '..', 'data', 'kana.json');
const errors = [];
const fail = (m) => errors.push(m);

// Tabla Hepburn independiente (hiragana); el katakana se deriva sumando 0x60 al codepoint.
const HEPBURN = {
  base: {
    あ:'a', い:'i', う:'u', え:'e', お:'o',
    か:'ka', き:'ki', く:'ku', け:'ke', こ:'ko',
    さ:'sa', し:'shi', す:'su', せ:'se', そ:'so',
    た:'ta', ち:'chi', つ:'tsu', て:'te', と:'to',
    な:'na', に:'ni', ぬ:'nu', ね:'ne', の:'no',
    は:'ha', ひ:'hi', ふ:'fu', へ:'he', ほ:'ho',
    ま:'ma', み:'mi', む:'mu', め:'me', も:'mo',
    や:'ya', ゆ:'yu', よ:'yo',
    ら:'ra', り:'ri', る:'ru', れ:'re', ろ:'ro',
    わ:'wa', を:'wo', ん:'n',
  },
  dakuten: {
    が:'ga', ぎ:'gi', ぐ:'gu', げ:'ge', ご:'go',
    ざ:'za', じ:'ji', ず:'zu', ぜ:'ze', ぞ:'zo',
    だ:'da', ぢ:'ji', づ:'zu', で:'de', ど:'do',
    ば:'ba', び:'bi', ぶ:'bu', べ:'be', ぼ:'bo',
  },
  handakuten: { ぱ:'pa', ぴ:'pi', ぷ:'pu', ぺ:'pe', ぽ:'po' },
  yoon: {
    きゃ:'kya', きゅ:'kyu', きょ:'kyo',
    しゃ:'sha', しゅ:'shu', しょ:'sho',
    ちゃ:'cha', ちゅ:'chu', ちょ:'cho',
    にゃ:'nya', にゅ:'nyu', にょ:'nyo',
    ひゃ:'hya', ひゅ:'hyu', ひょ:'hyo',
    みゃ:'mya', みゅ:'myu', みょ:'myo',
    りゃ:'rya', りゅ:'ryu', りょ:'ryo',
    ぎゃ:'gya', ぎゅ:'gyu', ぎょ:'gyo',
    じゃ:'ja', じゅ:'ju', じょ:'jo',
    びゃ:'bya', びゅ:'byu', びょ:'byo',
    ぴゃ:'pya', ぴゅ:'pyu', ぴょ:'pyo',
  },
  special: { っ:'(pausa)' },
};
// Kana chicos como entradas propias y combinaciones katakana de préstamos (tablas independientes, escritura explícita).
const SMALL = {
  ゃ:{ ro:'ya (chica)', script:'h' }, ゅ:{ ro:'yu (chica)', script:'h' }, ょ:{ ro:'yo (chica)', script:'h' },
  ャ:{ ro:'ya (chica)', script:'k' }, ュ:{ ro:'yu (chica)', script:'k' }, ョ:{ ro:'yo (chica)', script:'k' },
  ァ:{ ro:'a (chica)', script:'k' }, ィ:{ ro:'i (chica)', script:'k' }, ゥ:{ ro:'u (chica)', script:'k' },
  ェ:{ ro:'e (chica)', script:'k' }, ォ:{ ro:'o (chica)', script:'k' },
};
const EXT = {
  ファ:'fa', フィ:'fi', フェ:'fe', フォ:'fo', ティ:'ti', ディ:'di',
  ウィ:'wi', ウェ:'we', ウォ:'wo', チェ:'che', シェ:'she', ジェ:'je',
};
const COUNTS = { base: 46, dakuten: 20, handakuten: 5, yoon: 33 };
const toKata = (s) => [...s].map((c) => String.fromCodePoint(c.codePointAt(0) + 0x60)).join('');
const MAX_MN = 110;
const MAX_MN_NEW = 140;

let data;
try {
  data = JSON.parse(readFileSync(file, 'utf8'));
} catch (e) {
  console.error('JSON inválido o ilegible:', e.message);
  process.exit(1);
}
if (!Array.isArray(data)) { console.error('La raíz debe ser un array'); process.exit(1); }

// Tabla esperada: ch -> {ro, kind, script}
const expected = new Map();
for (const [kind, table] of Object.entries(HEPBURN)) {
  for (const [ch, ro] of Object.entries(table)) {
    expected.set(ch, { ro, kind, script: 'h' });
    if (kind === 'special') expected.set(toKata(ch), { ro, kind, script: 'k' });
    else expected.set(toKata(ch), { ro, kind, script: 'k' });
  }
}
expected.set('ー', { ro: '(alarga)', kind: 'special', script: 'k' });
for (const [ch, o] of Object.entries(SMALL)) expected.set(ch, { ro: o.ro, kind: 'small', script: o.script });
for (const [ch, ro] of Object.entries(EXT)) expected.set(ch, { ro, kind: 'ext', script: 'k' });

const ids = new Set();
const mnSeen = new Map();
const counts = { h: { base: 0, dakuten: 0, handakuten: 0, yoon: 0, special: 0, small: 0, ext: 0 }, k: { base: 0, dakuten: 0, handakuten: 0, yoon: 0, special: 0, small: 0, ext: 0 } };
const KINDS = ['base', 'dakuten', 'handakuten', 'yoon', 'special', 'small', 'ext'];

for (const [i, e] of data.entries()) {
  const tag = `#${i} ${e?.id}`;
  if (typeof e !== 'object' || e === null) { fail(`${tag}: no es objeto`); continue; }
  if (ids.has(e.id)) fail(`${tag}: id duplicado`);
  ids.add(e.id);
  if (e.id !== 'k:' + e.ch) fail(`${tag}: id debe ser "k:"+ch (ch=${e.ch})`);
  if (!['h', 'k'].includes(e.script)) fail(`${tag}: script inválido ${e.script}`);
  if (!KINDS.includes(e.kind)) fail(`${tag}: kind inválido ${e.kind}`);
  if (typeof e.row !== 'string' || !e.row) fail(`${tag}: row vacío`);
  if (typeof e.mn !== 'string' || !e.mn.trim()) fail(`${tag}: mn vacío`);
  if (!Array.isArray(e.confuse)) fail(`${tag}: confuse debe ser array`);
  const exp = expected.get(e.ch);
  if (!exp) fail(`${tag}: kana inesperado`);
  else {
    if (e.ro !== exp.ro) fail(`${tag}: ro "${e.ro}" != esperado "${exp.ro}"`);
    if (e.kind !== exp.kind) fail(`${tag}: kind "${e.kind}" != esperado "${exp.kind}"`);
    if (e.script !== exp.script) fail(`${tag}: script "${e.script}" != esperado "${exp.script}"`);
  }
  if (counts[e.script]?.[e.kind] !== undefined) counts[e.script][e.kind]++;
  if (e.kind === 'small' || e.kind === 'ext') {
    if (typeof e.mn === 'string' && e.mn.length > MAX_MN_NEW) fail(`${tag}: mn de ${e.mn.length} caracteres (máx ${MAX_MN_NEW})`);
  }
  if (e.kind === 'base') {
    if (e.mn.length > MAX_MN) fail(`${tag}: mn de ${e.mn.length} caracteres (máx ${MAX_MN})`);
    if (mnSeen.has(e.mn)) fail(`${tag}: mn repetido con ${mnSeen.get(e.mn)}`);
    mnSeen.set(e.mn, e.id);
  }
}
for (const e of data) {
  for (const c of e.confuse ?? []) {
    if (!ids.has(c)) fail(`${e.id}: confuse apunta a id inexistente ${c}`);
    if (c === e.id) fail(`${e.id}: confuse se incluye a sí mismo`);
    const other = data.find((x) => x.id === c);
    if (other && !other.confuse.includes(e.id)) fail(`${e.id}: confuse no es simétrico con ${c}`);
  }
}
for (const s of ['h', 'k']) {
  for (const [k, n] of Object.entries(COUNTS)) {
    if (counts[s][k] !== n) fail(`script ${s}: ${k} = ${counts[s][k]}, esperado ${n}`);
  }
}
if (counts.h.special !== 1) fail(`script h: special = ${counts.h.special}, esperado 1 (っ)`);
if (counts.k.special !== 2) fail(`script k: special = ${counts.k.special}, esperado 2 (ッ, ー)`);
if (counts.h.small !== 3) fail(`script h: small = ${counts.h.small}, esperado 3`);
if (counts.k.small !== 8) fail(`script k: small = ${counts.k.small}, esperado 8`);
if (counts.h.ext !== 0) fail(`script h: ext = ${counts.h.ext}, esperado 0`);
if (counts.k.ext !== 12) fail(`script k: ext = ${counts.k.ext}, esperado 12`);
for (const ch of expected.keys()) if (!ids.has('k:' + ch)) fail(`falta el kana ${ch}`);

console.log('Entradas:', data.length);
console.log('hiragana:', JSON.stringify(counts.h));
console.log('katakana:', JSON.stringify(counts.k));
console.log('mn base: máx', Math.max(...[...mnSeen.keys()].map((m) => m.length)), 'caracteres; únicos', mnSeen.size);
if (errors.length) {
  console.error(`\n${errors.length} error(es):`);
  for (const m of errors) console.error(' - ' + m);
  process.exit(1);
}
console.log('OK: kana.json válido');
