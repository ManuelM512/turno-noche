// How many characters of a real sign the player has not met yet (only counts, never which ones).
// Mirrors the rules of realworld.canRead.
const KANJI = /[一-鿿]/;
const KANA = /[ぁ-ゖァ-ヺー]/;

/** -> { kanji, kana } distinct characters still missing. */
export function missingChars(sign, state, night = 0) {
  const seen = (state && state.seen) || {};
  const out = { kanji: 0, kana: 0 };
  if (sign.fromNight && night >= sign.fromNight) return out;
  const kanji = new Set();
  const kana = new Set();
  for (const c of String(sign.jp || '')) {
    if (KANJI.test(c)) { if (!seen['j:' + c]) kanji.add(c); } else if (KANA.test(c)) { if (!seen['k:' + c]) kana.add(c); }
  }
  out.kanji = kanji.size;
  out.kana = kana.size;
  return out;
}

/** 'te faltan 2 kanji' / 'te falta 1 kana' / 'te faltan 2 kanji y 1 kana' (counts only). */
export function missingText(m) {
  const parts = [];
  if (m.kanji) parts.push(`${m.kanji} kanji`);
  if (m.kana) parts.push(`${m.kana} kana`);
  if (!parts.length) return '';
  const total = m.kanji + m.kana;
  return `${total === 1 ? 'te falta' : 'te faltan'} ${parts.join(' y ')}`;
}
