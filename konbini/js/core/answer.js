// Kind judging of typed answers: exact match via answersMatch, plus detection of the
// "almost right" mistakes a Spanish speaker typically makes. Pure, no DOM.
import { answersMatch, normalizeAnswer, isKana, isHiragana, isKatakana } from './kana.js';

const ROWS = {
  あ: 'あかがさざただなはばぱまやらわゃぁゎ',
  い: 'いきぎしじちぢにひびぴみりぃ',
  う: 'うくぐすずつづぬふぶぷむゆるゅぅゔ',
  え: 'えけげせぜてでねへべぺめれぇ',
  お: 'おこごそぞとどのほぼぽもよろをょぉ',
};
const VOWEL_OF = {};
for (const [v, cs] of Object.entries(ROWS)) for (const c of cs) VOWEL_OF[c] = v;

// small <-> full-size pairs
const SMALL_TO_BIG = { ゃ: 'や', ゅ: 'ゆ', ょ: 'よ', っ: 'つ', ぁ: 'あ', ぃ: 'い', ぅ: 'う', ぇ: 'え', ぉ: 'お', ゎ: 'わ' };
const BIG_TO_SMALL = Object.fromEntries(Object.entries(SMALL_TO_BIG).map(([s, b]) => [b, s]));

const PARTICLE_PAIRS = { は: 'わ', わ: 'は', へ: 'え', え: 'へ', を: 'お', お: 'を' };
const PARTICLE_SOUND = { は: 'wa', へ: 'e', を: 'o' };

const cps = (s) => Array.from(s);

/** Align normalized kana, keeping the original characters for display. */
export function diffKana(given, expected) {
  const side = (text) => {
    const chars = [];
    const units = [];
    for (const ch of String(text ?? '').match(/[^\p{M}ﾞﾟ][\p{M}ﾞﾟ]*|[\s\S]/gu) || []) {
      const key = normalizeAnswer(ch);
      const entry = { ch, ok: true };
      chars.push(entry);
      for (const c of key) units.push({ c, entry });
    }
    return { chars, units };
  };
  const a = side(given);
  const b = side(expected);
  const x = a.units;
  const y = b.units;
  const lcs = Array.from({ length: x.length + 1 }, () => new Uint32Array(y.length + 1));
  for (let i = x.length - 1; i >= 0; i--) {
    for (let j = y.length - 1; j >= 0; j--) {
      lcs[i][j] = x[i].c === y[j].c ? 1 + lcs[i + 1][j + 1] : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }
  let i = 0;
  let j = 0;
  while (i < x.length && j < y.length) {
    if (x[i].c === y[j].c) {
      x[i++].ok = true;
      y[j++].ok = true;
    } else if (lcs[i + 1][j] >= lcs[i][j + 1]) i++;
    else j++;
  }
  for (const unit of [...x, ...y]) if (!unit.ok) unit.entry.ok = false;
  return { given: a.chars, expected: b.chars };
}

/** Levenshtein distance between two answers, per kana character, ignoring script and punctuation. */
export function kanaDistance(a, b) {
  const x = cps(normalizeAnswer(a));
  const y = cps(normalizeAnswer(b));
  return lev(x, y);
}
function lev(x, y) {
  if (!x.length) return y.length;
  if (!y.length) return x.length;
  let prev = Array.from({ length: y.length + 1 }, (_, j) => j);
  for (let i = 1; i <= x.length; i++) {
    const cur = [i];
    for (let j = 1; j <= y.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[y.length];
}

const allKana = (cs) => cs.length > 0 && cs.every((c) => isKana(c));

// ---- long vowels
/** Does `c` extend the vowel of `prev` (あ+あ, い+い, う+う, え+え/い, お+お/う)? */
function extendsVowel(prev, c) {
  const v = VOWEL_OF[prev];
  if (!v) return false;
  if (c === v) return true;
  return (v === 'お' && c === 'う') || (v === 'え' && c === 'い');
}
/** Remove every long-vowel extension (ー or an extending vowel kana). */
function stripLong(cs) {
  const out = [];
  for (let i = 0; i < cs.length; i++) {
    const c = cs[i];
    if (c === 'ー') continue;
    if (i > 0 && extendsVowel(cs[i - 1] === 'ー' ? out[out.length - 1] : cs[i - 1], c) && 'あいうえお'.includes(c)) continue;
    out.push(c);
  }
  return out;
}
/** Replace ー by the vowel of the previous kana (hiragana spelling of a long vowel). */
function expandBar(cs) {
  const out = [];
  for (const c of cs) out.push(c === 'ー' ? (VOWEL_OF[out[out.length - 1]] ?? c) : c);
  return out;
}

// ---- classifiers: (input chars, target chars) -> { near, message } | null
function particle(x, y) {
  if (x.length !== y.length) return null;
  const diffs = [];
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) diffs.push(i);
  if (!diffs.length || !diffs.every((i) => PARTICLE_PAIRS[x[i]] === y[i])) return null;
  const i = diffs[0];
  const want = y[i];
  const message = PARTICLE_SOUND[want]
    ? `Suena '${PARTICLE_SOUND[want]}' pero se escribe ${want}.`
    : `Acá no va la partícula ${x[i]}: se escribe ${want}.`;
  return { near: 'particle-spelling', message };
}

function longVowel(x, y) {
  if (x.includes('ー') && !y.includes('ー')) {
    const e = expandBar(x);
    if (e.join('') === y.join('')) return { near: 'long-vowel', message: 'En hiragana la vocal larga se escribe con otra vocal (あ, い, う…), no con ー.' };
  }
  const sx = stripLong(x).join('');
  const sy = stripLong(y).join('');
  if (sx !== sy || x.join('') === y.join('')) return null;
  const lx = x.length, ly = y.length;
  if (lx === ly) return null; // same length, different vowel: not a pure length issue
  let i = 0;
  while (i < Math.min(lx, ly) && x[i] === y[i]) i++;
  if (lx < ly) {
    const after = i > 0 ? ` después de ${y[i - 1]}` : '';
    return { near: 'long-vowel', message: `Falta una vocal larga${after}: ese sonido dura dos tiempos.` };
  }
  const after = i > 0 ? ` después de ${x[i - 1]}` : '';
  return { near: 'long-vowel', message: `Sobra una vocal larga${after}: ese sonido es corto.` };
}

function smallTsu(x, y) {
  const nx = x.filter((c) => c !== 'っ').join('');
  const ny = y.filter((c) => c !== 'っ').join('');
  if (nx !== ny || x.length === y.length) return null;
  return x.length < y.length
    ? { near: 'small-tsu', message: 'Falta una っ: es la pausa que duplica la consonante.' }
    : { near: 'small-tsu', message: 'Sobra una っ: ahí no hay consonante doble.' };
}

function smallKana(x, y) {
  if (x.length !== y.length) return null;
  const diffs = [];
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) diffs.push(i);
  if (diffs.length !== 1) return null;
  const i = diffs[0];
  if (SMALL_TO_BIG[y[i]] === x[i]) {
    const what = y[i] === 'っ' ? 'La っ va chiquita (っ), no つ' : `El ${x[i]} va en versión pequeña (${y[i]}), pegado al kana anterior`;
    return { near: 'small-kana', message: `${what}.` };
  }
  if (BIG_TO_SMALL[y[i]] === x[i]) {
    return { near: 'small-kana', message: `Ahí no va el kana pequeño ${x[i]}: es ${y[i]} de tamaño normal.` };
  }
  return null;
}

const baseOf = (c) => c.normalize('NFD').replace(/[゙゚]/g, '');
function dakuten(x, y) {
  if (x.length !== y.length) return null;
  const diffs = [];
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) diffs.push(i);
  if (diffs.length !== 1) return null;
  const i = diffs[0];
  if (baseOf(x[i]) !== baseOf(y[i])) return null;
  const marks = y[i].normalize('NFD');
  let message;
  if (marks.includes('゙')) message = `Ahí va el dakuten (゛): se escribe ${y[i]}.`;
  else if (marks.includes('゚')) message = `Ahí va el handakuten (゜): se escribe ${y[i]}.`;
  else message = `Ahí no va dakuten ni handakuten: se escribe ${y[i]}.`;
  return { near: 'dakuten', message };
}

function typo(x, y) {
  return lev(x, y) === 1
    ? { near: 'typo', message: 'Casi: hay un kana mal o de más. Mirá de nuevo cada sílaba.' }
    : null;
}

const CLASSIFIERS = [particle, longVowel, smallTsu, smallKana, dakuten, typo];

function candidates(target) {
  const out = [];
  for (const c of [target?.kana, target?.jp, ...(target?.alts ?? [])]) {
    if (typeof c !== 'string') continue;
    const n = cps(normalizeAnswer(c));
    if (allKana(n)) out.push(n);
  }
  return out;
}

/**
 * Judge a typed answer.
 * @param {string} input
 * @param {{kana?:string, jp?:string, alts?:string[]}} target
 * @returns {{ ok:boolean, near:string|null, message:string, note?:string }}
 *   ok: exact match (any script). When not ok, `near` is one of particle-spelling | long-vowel |
 *   small-tsu | small-kana | dakuten | typo (or null) and `message` is a one-line Spanish hint
 *   ('' when near is null). When ok, `note` is set if a katakana word was typed in hiragana.
 */
export function checkAnswer(input, target) {
  if (answersMatch(input, target)) {
    const res = { ok: true, near: null, message: '' };
    const raw = cps(String(input ?? '').normalize('NFKC'));
    const typedHira = raw.some((c) => isHiragana(c)) && !raw.some((c) => isKatakana(c) && c !== 'ー');
    if (typedHira) {
      const kata = [target?.jp, target?.kana, ...(target?.alts ?? [])].find((t) => typeof t === 'string' && cps(t).some((c) => isKatakana(c) && c !== 'ー') && !cps(t).some((c) => !isKana(c)));
      if (kata) res.note = `Se escribe en katakana: ${kata}`;
    }
    return res;
  }
  const x = cps(normalizeAnswer(input));
  if (!allKana(x)) return { ok: false, near: null, message: '' };
  const cands = candidates(target);
  for (const f of CLASSIFIERS) {
    for (const y of cands) {
      const r = f(x, y);
      if (r) return { ok: false, near: r.near, message: r.message };
    }
  }
  return { ok: false, near: null, message: '' };
}
