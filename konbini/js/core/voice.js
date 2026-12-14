// The recorded voice: which file holds a spoken text. Pure, and shared by the game (core/audio.js)
// and the tool that records the files (tools/build-voice.mjs), so both always agree on the name.
import { toHiragana } from './kana.js';

// Not spoken: spaces, punctuation, brackets, the decorative 〜 of counters and suffixes. ー is spoken (a long vowel).
const SILENT = /[\s　、。，．,.？！?!「」『』（）()［］[\]・…‥〜～~♪]/g;

/** What a text sounds like, as far as file names go: ビ and び are one recording, 「はい。」 and はい too. */
export function voiceKey(text) {
  return toHiragana(String(text ?? '')).replace(SILENT, '');
}

// cyrb53: a 53-bit string hash, plenty for a few thousand names (the build checks for collisions anyway)
function hash53(str) {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507); h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507); h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}

/** File name (without extension) of the recording of a text; '' when there is nothing to say. */
export function voiceId(text) {
  const key = voiceKey(text);
  return key ? hash53(key).toString(36).padStart(11, '0') : '';
}
