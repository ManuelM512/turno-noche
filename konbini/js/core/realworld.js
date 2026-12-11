// "Carteles reales": how much of the real signage of a konbini and its street the player can
// already read. Pure functions. A sign is readable when every character in it is a kana the
// player has met or a kanji the player has met (digits and Latin letters always count).
// `fromNight` marks signs the shop itself teaches by exposure (半額 is on the shelf from day one).

const KANJI = /[\u4e00-\u9fff]/;
const KANA = /[\u3041-\u3096\u30a1-\u30fa\u30fc]/;

/** Can this sign be read with what `state.seen` holds? `night` = number of the furthest unit started. */
export function canRead(sign, state, night = 0) {
  const seen = (state && state.seen) || {};
  if (sign.fromNight && night >= sign.fromNight) return true;
  const chars = [...String(sign.jp || '')];
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i];
    if (c === '々') { if (i === 0 || !KANJI.test(chars[i - 1])) return false; continue; } // repeats the kanji before it
    if (KANJI.test(c)) { if (!seen['j:' + c]) return false; continue; }
    if (KANA.test(c)) { if (!seen['k:' + c]) return false; continue; }
  }
  return chars.length > 0;
}

/**
 * Summary for the UI: { total, readable, pct, list:[{...sign, readable}], fresh:[signs readable
 * now that were not in `before`] }. `before` is the array of jp strings already celebrated
 * (state.meta.flags.signsRead), so each sign is announced once.
 */
export function signProgress(signs, state, { night = 0, before = [] } = {}) {
  const list = (Array.isArray(signs) ? signs : []).map((s) => ({ ...s, readable: canRead(s, state, night) }));
  const readable = list.filter((s) => s.readable).length;
  const known = new Set(before);
  const fresh = list.filter((s) => s.readable && !known.has(s.jp));
  return { total: list.length, readable, pct: list.length ? Math.round((readable / list.length) * 100) : 0, list, fresh };
}
