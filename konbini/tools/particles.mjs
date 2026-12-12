// Which surfaces may be marked as a particle ("p": true) in a token list.
// A content word left unmarked-as-word but marked as particle escapes every taught-only check and
// cannot be tapped for its gloss, so the validator and the reading builder both refuse it.

const SINGLE = ['は', 'が', 'を', 'に', 'へ', 'で', 'と', 'も', 'の', 'か', 'や', 'ね', 'よ', 'な', 'わ', 'ぞ', 'さ', 'ぜ', 'し', 'ば', 'て'];
const WORDS = [
  'から', 'まで', 'より', 'だけ', 'しか', 'ばかり', 'など', 'くらい', 'ぐらい', 'ほど', 'ずつ', 'こそ', 'さえ', 'でも', 'ても', 'とか', 'って',
  'ので', 'のに', 'けど', 'けれど', 'けれども', 'だけど', 'なら', 'ながら', 'なのに', 'なので', 'かな', 'かも', 'のかな', 'かどうか', 'もん', 'なんて',
  'までに', 'ごろ', 'ごとに', 'のは', 'のが', 'のを', 'のも', 'ように', 'ために', 'おかげで', 'せいで', 'せいか',
  'によって', 'による', 'について', 'についての', 'として', 'において', 'における', 'からには', 'にでも', 'にとって', 'に対して', 'にたいして',
];
// case particle + は／も／の: には, でも, からの, までは…
const HEADS = ['に', 'で', 'と', 'へ', 'から', 'まで', 'より', 'だけ', 'など', 'ばかり', 'くらい', 'ぐらい', 'ほど'];
const TAILS = ['は', 'も', 'の'];

const PARTICLES = new Set([...SINGLE, ...WORDS]);
for (const h of HEADS) for (const t of TAILS) PARTICLES.add(h + t);

/** Copula forms and sentence endings: not particles, not content words either. */
const COPULAS = new Set(['です', 'でした', 'でしょう', 'だ', 'だった', 'だろう', 'じゃ', 'んです', 'んだ', 'のです', 'のだ', 'なのです', 'なのだ', 'なんです', 'なんだ']);

/** A real particle (or a fixed compound particle). */
export function isParticleText(t) { return PARTICLES.has(String(t)); }
/** A copula form or sentence ending that carries no word id. */
export function isCopulaText(t) { return COPULAS.has(String(t)); }
/** What a token marked "p" may be: a particle or, leniently, a copula form. */
export function mayBeMarkedParticle(t) { return isParticleText(t) || isCopulaText(t); }
