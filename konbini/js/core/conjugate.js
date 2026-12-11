// Conjugation engine on kana readings. Pure, no DOM.
// pos: v1 (ichidan), v5 (godan), vs (suru / Xsuru), vk (kuru), adj-i, adj-na.

const U_ROWS = {
  う: 'わいうえお', く: 'かきくけこ', ぐ: 'がぎぐげご', す: 'さしすせそ', つ: 'たちつてと',
  ぬ: 'なにぬねの', ぶ: 'ばびぶべぼ', む: 'まみむめも', る: 'らりるれろ',
};
const HONORIFIC = ['くださる', 'いらっしゃる', 'なさる', 'おっしゃる', 'ござる'];
const VERBS = ['v1', 'v5', 'vs', 'vk'];

export const FORMS = [
  { id: 'masu', es: 'forma ます (cortés)', level: 'N5', appliesTo: VERBS, note: 'forma educada del presente: 〜ます' },
  { id: 'masen', es: 'negativo cortés (ません)', level: 'N5', appliesTo: VERBS, note: 'negar con cortesía: 〜ません' },
  { id: 'mashita', es: 'pasado cortés (ました)', level: 'N5', appliesTo: VERBS, note: 'pasado educado: 〜ました' },
  { id: 'masendeshita', es: 'pasado negativo cortés (ませんでした)', level: 'N5', appliesTo: VERBS, note: 'negar en pasado con cortesía: 〜ませんでした' },
  { id: 'te', es: 'forma て', level: 'N5', appliesTo: [...VERBS, 'adj-i', 'adj-na'], note: 'une acciones y arma pedidos: 〜てください' },
  { id: 'ta', es: 'pasado informal (た)', level: 'N5', appliesTo: VERBS, note: 'pasado en habla informal: 〜た' },
  { id: 'nai', es: 'negativo informal', level: 'N5', appliesTo: VERBS, note: 'negar en habla informal: 〜ない' },
  { id: 'nakatta', es: 'pasado negativo informal', level: 'N5', appliesTo: VERBS, note: 'negar en pasado, informal: 〜なかった' },
  { id: 'tai', es: 'querer (たい)', level: 'N5', appliesTo: VERBS, note: 'decir lo que uno quiere hacer: 〜たい' },
  { id: 'mashou', es: 'invitación (ましょう)', level: 'N5', appliesTo: VERBS, note: 'proponer hacer algo juntos: 〜ましょう' },
  { id: 'potential', es: 'potencial', level: 'N4', appliesTo: VERBS, note: 'poder hacer algo' },
  { id: 'volitional', es: 'volitivo (よう)', level: 'N4', appliesTo: VERBS, note: 'proponer o decidir hacer algo (informal): 〜よう' },
  { id: 'ba', es: 'condicional ば', level: 'N4', appliesTo: [...VERBS, 'adj-i', 'adj-na'], note: 'condición con «si»: 〜ば / 〜なら' },
  { id: 'tara', es: 'condicional たら', level: 'N4', appliesTo: VERBS, note: '«si» o «cuando» ya ocurrido: 〜たら' },
  { id: 'passive', es: 'pasiva', level: 'N4', appliesTo: VERBS, note: 'la acción recae sobre uno' },
  { id: 'causative', es: 'causativa', level: 'N4', appliesTo: VERBS, note: 'hacer o dejar que otro haga algo' },
  { id: 'imperative', es: 'imperativo', level: 'N4', appliesTo: VERBS, note: 'orden directa (brusca)' },
  { id: 'neg', es: 'negativo', level: 'N5', appliesTo: ['adj-i', 'adj-na'], note: 'negar la cualidad: «no es…»' },
  { id: 'past', es: 'pasado', level: 'N5', appliesTo: ['adj-i', 'adj-na'], note: 'cualidad en pasado: «era…»' },
  { id: 'pastneg', es: 'pasado negativo', level: 'N5', appliesTo: ['adj-i', 'adj-na'], note: 'negar la cualidad en pasado: «no era…»' },
  { id: 'adv', es: 'adverbio (く / に)', level: 'N5', appliesTo: ['adj-i', 'adj-na'], note: 'convierte el adjetivo en adverbio: «de modo…»' },
];

const taOf = (te) => te.slice(0, -1) + (te.endsWith('で') ? 'だ' : 'た');
const nakattaOf = (nai) => nai.slice(0, -1) + 'かった';

// Builds every form of a verb as an object, or null if the kana does not fit the pos.
function verbForms(kana, pos) {
  const f = {};
  const regular = (masuStem, naiStem, teForm, extra) => {
    f.masu = masuStem + 'ます'; f.masen = masuStem + 'ません'; f.mashita = masuStem + 'ました';
    f.masendeshita = masuStem + 'ませんでした'; f.mashou = masuStem + 'ましょう'; f.tai = masuStem + 'たい';
    f.te = teForm; f.ta = taOf(teForm); f.tara = f.ta + 'ら';
    f.nai = naiStem + 'ない'; f.nakatta = nakattaOf(f.nai);
    Object.assign(f, extra);
  };
  if (pos === 'v1') {
    if (kana.length < 2 || !kana.endsWith('る')) return null;
    const s = kana.slice(0, -1);
    regular(s, s, s + 'て', {
      potential: s + 'られる', volitional: s + 'よう', ba: s + 'れば', passive: s + 'られる',
      causative: s + 'させる', imperative: s + 'ろ',
    });
    return f;
  }
  if (pos === 'v5') {
    const last = kana.slice(-1);
    const r = U_ROWS[last];
    if (!r || kana.length < 2) return null;
    const b = kana.slice(0, -1);
    const honor = HONORIFIC.some((h) => kana.endsWith(h));
    let te;
    if (kana.endsWith('いく')) te = b + 'って';
    else if ('うつる'.includes(last)) te = b + 'って';
    else if ('むぶぬ'.includes(last)) te = b + 'んで';
    else if (last === 'く') te = b + 'いて';
    else if (last === 'ぐ') te = b + 'いで';
    else te = b + 'して'; // す
    regular(honor ? b + 'い' : b + r[1], b + r[0], te, {
      potential: b + r[3] + 'る', volitional: b + r[4] + 'う', ba: b + r[3] + 'ば',
      passive: b + r[0] + 'れる', causative: b + r[0] + 'せる',
      imperative: honor ? (kana.endsWith('ござる') ? undefined : b + 'い') : b + r[3],
    });
    if (honor) {
      // Honorific godan: potential/passive/causative/volitional are not used in modern standard
      // Japanese (くだされる, くださろう...), so they are null. Imperative (ください, なさい) is kept;
      // ござる only keeps the ます family (ございます...).
      for (const k of ['potential', 'passive', 'causative', 'volitional']) delete f[k];
      if (kana.endsWith('ござる')) {
        for (const k of ['te', 'ta', 'tara', 'nai', 'nakatta', 'tai', 'ba', 'imperative']) delete f[k];
      }
    }
    if (kana.endsWith('ある')) { f.nai = kana.slice(0, -2) + 'ない'; f.nakatta = nakattaOf(f.nai); }
    return f;
  }
  if (pos === 'vs') {
    if (!kana.endsWith('する')) return null;
    const p = kana.slice(0, -2);
    regular(p + 'し', p + 'し', p + 'して', {
      potential: p + 'できる', volitional: p + 'しよう', ba: p + 'すれば', passive: p + 'される',
      causative: p + 'させる', imperative: p + 'しろ',
    });
    return f;
  }
  if (pos === 'vk') {
    if (!kana.endsWith('くる')) return null;
    const p = kana.slice(0, -2);
    regular(p + 'き', p + 'こ', p + 'きて', {
      potential: p + 'こられる', volitional: p + 'こよう', ba: p + 'くれば', passive: p + 'こられる',
      causative: p + 'こさせる', imperative: p + 'こい',
    });
    return f;
  }
  return null;
}

function adjForms(kana, pos) {
  const f = {};
  if (pos === 'adj-i') {
    if (kana.length < 2 || !kana.endsWith('い')) return null;
    let stem = kana.slice(0, -1);
    if (kana === 'いい' || kana.endsWith('かっこいい')) stem = kana.slice(0, -2) + 'よ';
    Object.assign(f, {
      neg: stem + 'くない', past: stem + 'かった', pastneg: stem + 'くなかった',
      te: stem + 'くて', adv: stem + 'く', ba: stem + 'ければ',
    });
    return f;
  }
  if (pos === 'adj-na') {
    Object.assign(f, {
      neg: kana + 'じゃない', past: kana + 'だった', pastneg: kana + 'じゃなかった',
      te: kana + 'で', adv: kana + 'に', ba: kana + 'なら',
    });
    return f;
  }
  return null;
}

/** Conjugate a kana reading; null if the pos/form/kana combination is unsupported. */
export function conjugate(kana, pos, form) {
  if (typeof kana !== 'string' || !kana) return null;
  const spec = FORMS.find((x) => x.id === form);
  if (!spec || !spec.appliesTo.includes(pos)) return null;
  const f = pos === 'adj-i' || pos === 'adj-na' ? adjForms(kana, pos) : verbForms(kana, pos);
  return f && f[form] ? f[form] : null;
}

// Alternates a learner may type instead of the main answer (never the main answer itself).
function altsFor(kana, pos, form) {
  const out = [];
  if (pos === 'v1' && form === 'potential') out.push(kana.slice(0, -1) + 'れる'); // ら抜き
  else if (pos === 'vk' && form === 'potential') out.push(kana.slice(0, -2) + 'これる');
  else if (pos === 'adj-na') {
    if (form === 'neg') out.push(kana + 'ではない');
    else if (form === 'pastneg') out.push(kana + 'ではなかった');
    else if (form === 'ba') out.push(kana + 'ならば');
  } else if (pos === 'v5') {
    const last = kana.slice(-1);
    const honor = HONORIFIC.some((h) => kana.endsWith(h));
    if (kana.endsWith('いらっしゃる') && (form === 'te' || form === 'ta')) {
      out.push(kana.slice(0, -4) + (form === 'te' ? 'して' : 'した'));
    } else if (form === 'causative' && !honor && last !== 'す' && U_ROWS[last]) {
      out.push(kana.slice(0, -1) + U_ROWS[last][0] + 'す'); // short causative: かわす
    }
  }
  return out;
}

/**
 * Other answers to ACCEPT for this form besides conjugate()'s result (never including it):
 * ら抜き potential, na-adj ではない/ではなかった/ならば, いらっしゃる いらして/いらした,
 * short godan causative (〜かす/〜がす...). The literary imperative in よ is deliberately excluded.
 */
export function conjugateAlts(kana, pos, form) {
  const main = conjugate(kana, pos, form);
  if (main === null) return [];
  return [...new Set(altsFor(kana, pos, form))].filter((a) => a !== main);
}

// Maps a kana result onto the written form by swapping the okurigana tail shared with the reading.
function writtenFrom(jp, kana, pos, k) {
  if (!jp || jp === kana) return k;
  let n = 0; // longest common suffix of jp and kana = okurigana
  while (n < jp.length && n < kana.length && jp[jp.length - 1 - n] === kana[kana.length - 1 - n]) n++;
  const reading = kana.slice(0, kana.length - n); // kana covered by the kanji part
  const kanjiPart = jp.slice(0, jp.length - n);
  if (!kanjiPart) return k;
  if (k.startsWith(reading)) return kanjiPart + k.slice(reading.length);
  // 来る: the kanji stays while its reading (く/き/こ) changes inside the conjugated form
  if (pos === 'vk' && kana.endsWith('くる') && jp.endsWith('来る')) {
    const pre = kana.slice(0, -2);
    if (k.startsWith(pre)) return jp.slice(0, -2) + '来' + k.slice(pre.length + 1);
  }
  return k;
}

/**
 * Conjugate the written form (with kanji) by replacing the okurigana tail shared with the
 * reading: 食べる/たべる -> 食べて, 来る/くる -> 来て, 勉強する -> 勉強して.
 * Falls back to the kana result when the tail cannot be aligned.
 */
export function conjugateWritten(jp, kana, pos, form) {
  const k = conjugate(kana, pos, form);
  return k === null ? null : writtenFrom(jp, kana, pos, k);
}

/** conjugateAlts in the written form, built the same way as conjugateWritten. */
export function conjugateWrittenAlts(jp, kana, pos, form) {
  const main = conjugateWritten(jp, kana, pos, form);
  if (main === null) return [];
  return [...new Set(conjugateAlts(kana, pos, form).map((a) => writtenFrom(jp, kana, pos, a)))].filter((a) => a !== main);
}
