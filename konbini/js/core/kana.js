// Kana utilities: live romaji IME, script conversion, romanization, answer matching.
// Pure, no DOM.

// ---------------------------------------------------------------- scripts
const cp = (ch) => (ch ? ch.codePointAt(0) : 0);

export function isHiragana(ch) {
  const c = cp(ch);
  return (c >= 0x3041 && c <= 0x3096) || (c >= 0x309d && c <= 0x309f);
}
/** Katakana block incl. the long-vowel mark ー and halfwidth katakana. */
export function isKatakana(ch) {
  const c = cp(ch);
  return (c >= 0x30a1 && c <= 0x30fa) || (c >= 0x30fc && c <= 0x30ff) ||
    (c >= 0x31f0 && c <= 0x31ff) || (c >= 0xff66 && c <= 0xff9f);
}
export function isKana(ch) { return isHiragana(ch) || isKatakana(ch); }
export function isKanji(ch) {
  const c = cp(ch);
  return (c >= 0x4e00 && c <= 0x9fff) || (c >= 0x3400 && c <= 0x4dbf) ||
    (c >= 0xf900 && c <= 0xfaff) || (c >= 0x20000 && c <= 0x2fa1f) || c === 0x3005 || c === 0x3007;
}
export function hasKanji(str) {
  for (const ch of String(str)) if (isKanji(ch)) return true;
  return false;
}
const KATA_LETTER = /[ァ-ヺヽ-ヿㇰ-ㇿｦ-ﾝ]/;
const hasKataLetter = (s) => KATA_LETTER.test(s);

export function toHiragana(str) {
  let out = '';
  for (const ch of String(str)) {
    const c = cp(ch);
    out += ((c >= 0x30a1 && c <= 0x30f6) || c === 0x30fd || c === 0x30fe) ? String.fromCodePoint(c - 0x60) : ch;
  }
  return out;
}
export function toKatakana(str) {
  let out = '';
  for (const ch of String(str)) {
    const c = cp(ch);
    out += ((c >= 0x3041 && c <= 0x3096) || c === 0x309d || c === 0x309e) ? String.fromCodePoint(c + 0x60) : ch;
  }
  return out;
}

// ---------------------------------------------------------------- romaji -> kana
const TH = {}; // hiragana table
const add = (keys, kana) => { for (const k of keys.split(' ')) TH[k] = kana; };
const row = (cons, kanas) => {
  const v = ['a', 'i', 'u', 'e', 'o'];
  [...kanas].forEach((k, i) => { TH[cons + v[i]] = k; });
};
add('a', 'あ'); add('i', 'い'); add('u', 'う'); add('e', 'え'); add('o', 'お');
row('k', 'かきくけこ'); row('g', 'がぎぐげご'); row('s', 'さしすせそ'); row('z', 'ざじずぜぞ');
row('t', 'たちつてと'); row('d', 'だぢづでど'); row('n', 'なにぬねの'); row('h', 'はひふへほ');
row('b', 'ばびぶべぼ'); row('p', 'ぱぴぷぺぽ'); row('m', 'まみむめも'); row('r', 'らりるれろ');
add('ya', 'や'); add('yu', 'ゆ'); add('yo', 'よ'); add('wa', 'わ'); add('wo', 'を');
add('si shi', 'し'); add('ti chi', 'ち'); add('tu tsu', 'つ'); add('hu fu', 'ふ'); add('zi ji', 'じ');
add('wi', 'うぃ'); add('we', 'うぇ'); add('wyi', 'ゐ'); add('wye', 'ゑ'); add('ye', 'いぇ');
// yoon
const yoon = (cons, base) => {
  add(`${cons}ya`, base + 'ゃ'); add(`${cons}yu`, base + 'ゅ'); add(`${cons}yo`, base + 'ょ');
  add(`${cons}yi`, base + 'ぃ'); add(`${cons}ye`, base + 'ぇ');
};
yoon('k', 'き'); yoon('g', 'ぎ'); yoon('n', 'に'); yoon('h', 'ひ'); yoon('b', 'び'); yoon('p', 'ぴ');
yoon('m', 'み'); yoon('r', 'り'); yoon('s', 'し'); yoon('z', 'じ'); yoon('j', 'じ');
yoon('t', 'ち'); yoon('c', 'ち'); yoon('d', 'ぢ'); yoon('f', 'ふ'); yoon('v', 'ゔ');
add('sha', 'しゃ'); add('shu', 'しゅ'); add('sho', 'しょ'); add('she', 'しぇ');
add('cha', 'ちゃ'); add('chu', 'ちゅ'); add('cho', 'ちょ'); add('che', 'ちぇ');
add('ja', 'じゃ'); add('ju', 'じゅ'); add('jo', 'じょ'); add('je', 'じぇ');
add('fa', 'ふぁ'); add('fi', 'ふぃ'); add('fe', 'ふぇ'); add('fo', 'ふぉ');
add('va', 'ゔぁ'); add('vi', 'ゔぃ'); add('vu', 'ゔ'); add('ve', 'ゔぇ'); add('vo', 'ゔぉ');
add('tsa', 'つぁ'); add('tsi', 'つぃ'); add('tse', 'つぇ'); add('tso', 'つぉ');
add('thi', 'てぃ'); add('thu', 'てゅ'); add('dhi', 'でぃ'); add('dhu', 'でゅ');
add('twu', 'とぅ'); add('dwu', 'どぅ'); add('kwa', 'くぁ'); add('gwa', 'ぐぁ');
// small kana (x / l prefix)
for (const p of ['x', 'l']) {
  add(`${p}a`, 'ぁ'); add(`${p}i`, 'ぃ'); add(`${p}u`, 'ぅ'); add(`${p}e`, 'ぇ'); add(`${p}o`, 'ぉ');
  add(`${p}ya`, 'ゃ'); add(`${p}yu`, 'ゅ'); add(`${p}yo`, 'ょ'); add(`${p}wa`, 'ゎ');
  add(`${p}tu`, 'っ'); add(`${p}tsu`, 'っ'); add(`${p}ka`, 'ゕ'); add(`${p}ke`, 'ゖ');
}
// katakana-mode overrides (extended loanword combinations)
const KOVER = { ti: 'てぃ', di: 'でぃ', dyu: 'でゅ', wo: 'うぉ' };

function buildTable(over) {
  const t = new Map();
  for (const [k, v] of Object.entries({ ...TH, ...over })) t.set(k, v);
  return t;
}
const TABLE_H = buildTable({});
const TABLE_K = new Map();
for (const [k, v] of buildTable(KOVER)) TABLE_K.set(k, toKatakana(v));

const DOUBLEABLE = new Set('bcdfghjkmpqrstvwyz');
const VOWELS = 'aiueo';

/**
 * Live romaji -> kana conversion. Safe to call on every keystroke: incomplete
 * sequences stay as typed Latin letters ("kan" -> "かn", "kann" -> "かん").
 * - script 'h' hiragana (default) or 'k' katakana (adds fa/fi/ti/di/wi/va/she/je/che/tsa/dyu...).
 * - final: true converts a trailing lone "n" to ん.
 * - ん: "n" before a consonant; "nn" (one consumed before a vowel/y: "konnichi" -> こんにち); "n'".
 * - sokuon: doubled consonant, and "tch". "-" -> ー. x/l prefix gives small kana.
 * - existing kana pass through untouched; case-insensitive.
 */
export function romajiToKana(str, { script = 'h', final = false } = {}) {
  const s = String(str);
  const lo = s.toLowerCase();
  const kata = script === 'k';
  const table = kata ? TABLE_K : TABLE_H;
  const sok = kata ? 'ッ' : 'っ';
  const nn = kata ? 'ン' : 'ん';
  let out = '';
  let i = 0;
  while (i < s.length) {
    const c = lo[i];
    if (c === '-') { out += 'ー'; i++; continue; }
    if (!(c >= 'a' && c <= 'z')) { out += s[i]; i++; continue; }
    const nx = lo[i + 1];
    if (c === nx && DOUBLEABLE.has(c)) { out += sok; i++; continue; }
    if (c === 't' && lo.startsWith('ch', i + 1)) { out += sok; i++; continue; }
    let matched = false;
    for (let len = Math.min(4, lo.length - i); len >= 1; len--) {
      const v = table.get(lo.substr(i, len));
      if (v !== undefined) { out += v; i += len; matched = true; break; }
    }
    if (matched) continue;
    if (c === 'n') {
      if (nx === undefined) { out += final ? nn : s[i]; i++; continue; }
      if (nx === 'n') {
        const n2 = lo[i + 2];
        if (n2 !== undefined && (VOWELS.includes(n2) || n2 === 'y')) { out += nn; i += 1; }
        else { out += nn; i += 2; }
        continue;
      }
      if (nx === "'" || nx === '’') { out += nn; i += 2; continue; }
      if (nx === 'y' && i + 2 >= lo.length && !final) { out += s[i]; i++; continue; }
      out += nn; i++; continue;
    }
    out += s[i]; i++;
  }
  return out;
}

// ---------------------------------------------------------------- kana -> romaji
const BASE_RO = {};
{
  const t = ('あ a い i う u え e お o か ka き ki く ku け ke こ ko が ga ぎ gi ぐ gu げ ge ご go ' +
    'さ sa し shi す su せ se そ so ざ za じ ji ず zu ぜ ze ぞ zo た ta ち chi つ tsu て te と to ' +
    'だ da ぢ ji づ zu で de ど do な na に ni ぬ nu ね ne の no は ha ひ hi ふ fu へ he ほ ho ' +
    'ば ba び bi ぶ bu べ be ぼ bo ぱ pa ぴ pi ぷ pu ぺ pe ぽ po ま ma み mi む mu め me も mo ' +
    'や ya ゆ yu よ yo ら ra り ri る ru れ re ろ ro わ wa ゐ i ゑ e を o ん n ゔ vu ゕ ka ゖ ke').split(' ');
  for (let i = 0; i < t.length; i += 2) BASE_RO[t[i]] = t[i + 1];
}
const SMALL_Y = { 'ゃ': 'a', 'ゅ': 'u', 'ょ': 'o' };
const SMALL_V = { 'ぁ': 'a', 'ぃ': 'i', 'ぅ': 'u', 'ぇ': 'e', 'ぉ': 'o', 'ゎ': 'a' };
const SMALL_ALL = new Set([...Object.keys(SMALL_Y), ...Object.keys(SMALL_V), 'ャ', 'ュ', 'ョ', 'ァ', 'ィ', 'ゥ', 'ェ', 'ォ', 'ヮ']);

/** Tokenise into moras: base+small stay together; っ, ん and ー are their own token. */
function moras(str) {
  const out = [];
  for (const ch of Array.from(str)) {
    const last = out[out.length - 1];
    if (SMALL_ALL.has(ch) && last && isKana(last[0]) && !'っッんンー'.includes(last[0]) && last.length === 1) {
      out[out.length - 1] = last + ch;
    } else out.push(ch);
  }
  return out;
}

function moraRomaji(tok) {
  if (tok.length === 1) return BASE_RO[tok] ?? tok;
  const base = BASE_RO[tok[0]];
  if (base === undefined) return tok;
  const small = tok.slice(1);
  if (small.length !== 1) return base + small;
  const stem = base === 'i' || base === 'u' || base === 'e' || base === 'o' || base === 'a'
    ? '' : base.slice(0, -1);
  if (small in SMALL_Y) {
    if (tok[0] === 'う') return 'w' + SMALL_Y[small];
    if (/(sh|ch|j)$/.test(stem)) return stem + SMALL_Y[small];
    return stem + 'y' + SMALL_Y[small];
  }
  if (small in SMALL_V) {
    if (tok[0] === 'う') return 'w' + SMALL_V[small];
    if (tok[0] === 'ゔ') return 'v' + SMALL_V[small];
    return stem + SMALL_V[small];
  }
  return base + small;
}

/**
 * Kana -> Hepburn (Wapuro-flavoured, ASCII only).
 * Choices: は/を romanised by spelling (ha, o), ん always "n" but "n'" before a vowel or y
 * (kon'ya), ん before b/m/p stays "n" (shinbun), っ doubles the next consonant ("tch" before ch:
 * matcha), a final っ becomes "'", ー repeats the previous vowel (コーヒー -> koohii, no macrons),
 * おう stays "ou". Non-kana characters pass through.
 */
export function kanaToRomaji(str) {
  const toks = moras(toHiragana(str));
  const ro = toks.map((t) => (t === 'っ' || t === 'ー' || t === 'ん' ? null : moraRomaji(t)));
  let out = '';
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (t === 'っ') {
      const nx = ro[i + 1];
      if (!nx || !/^[bcdfghjkmpqrstvwyz]/.test(nx)) out += "'";
      else out += nx.startsWith('ch') ? 't' : nx[0];
    } else if (t === 'ー') {
      const m = out.match(/[aiueo]$/);
      out += m ? m[0] : '-';
    } else if (t === 'ん') {
      const nx = ro[i + 1];
      out += nx && /^[aiueoy]/.test(nx) ? "n'" : 'n';
    } else out += ro[i];
  }
  return out;
}

/**
 * Split into mora-sized tiles: きゃ stays together, ー is its own tile, and a っ is
 * glued to the FOLLOWING tile (きって -> き, って) or to the previous one when last.
 */
export function splitKana(str) {
  const toks = moras(String(str));
  const out = [];
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if ((t === 'っ' || t === 'ッ') && i + 1 < toks.length && toks[i + 1] !== 'ー' && toks[i + 1] !== 'ん' && toks[i + 1] !== 'ン') {
      out.push(t + toks[i + 1]); i++;
    } else if ((t === 'っ' || t === 'ッ') && out.length && i === toks.length - 1) {
      out[out.length - 1] += t;
    } else out.push(t);
  }
  return out;
}

// ---------------------------------------------------------------- answers
const VOWEL_ROWS = {
  あ: 'あかがさざただなはばぱまやらわゃぁゎ',
  い: 'いきぎしじちぢにひびぴみりぃ',
  う: 'うくぐすずつづぬふぶぷむゆるゅぅゔ',
  え: 'えけげせぜてでねへべぺめれぇ',
  お: 'おこごそぞとどのほぼぽもよろをょぉ',
};
const VOWEL_OF = {};
for (const [v, chars] of Object.entries(VOWEL_ROWS)) for (const c of chars) VOWEL_OF[c] = v;

/** Replace ー by the vowel kana of the preceding kana (hiragana input). */
function expandLong(h) {
  let out = '';
  for (const ch of h) {
    if (ch === 'ー') {
      const v = VOWEL_OF[out[out.length - 1]];
      out += v ?? ch;
    } else out += ch;
  }
  return out;
}

/** Trim, NFKC, lowercase, drop whitespace + Japanese/Latin punctuation, katakana -> hiragana. */
export function normalizeAnswer(str) {
  let s = String(str ?? '').normalize('NFKC').toLowerCase();
  s = s.replace(/[\s\p{Z}\p{P}\p{S}　-〃・～]/gu, (m) => (m === 'ー' ? m : ''));
  return toHiragana(s);
}

/**
 * True if the normalized input equals the reading, the written form, or any alt.
 * ー equals the doubled vowel only when the target contains katakana
 * (コーヒー == コオヒイ). おう/おお and は/わ are never merged.
 */
export function answersMatch(input, { kana, jp, alts = [] } = {}) {
  const n = normalizeAnswer(input);
  if (!n) return false;
  const nl = expandLong(n);
  for (const c of [kana, jp, ...alts]) {
    if (!c) continue;
    const t = normalizeAnswer(c);
    if (!t) continue;
    if (t === n) return true;
    if (hasKataLetter(String(c).normalize('NFKC')) && expandLong(t) === nl) return true;
  }
  return false;
}
