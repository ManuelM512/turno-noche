import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateCourse, buildIndex, formatIssue } from '../tools/validate.mjs';
import { isKana } from '../js/core/kana.js';

const clone = (x) => JSON.parse(JSON.stringify(x));
const KANA = ['あ', 'い', 'う', 'え', 'お', 'ん', 'っ', 'ー', 'が', 'きゃ', 'き', 'ア', 'コ', 'ヒ', 'ー'].filter((c, i, a) => a.indexOf(c) === i)
  .map((ch) => ({ id: `k:${ch}`, ch, ro: '?', script: 'h', kind: 'base', mn: 'x' }));
const CHARS = [{ id: 'c:yuki', name: 'ゆき' }, { id: 'c:tanaka', name: '田中' }];

const tok = (t, extra = {}) => ({ t, ...extra });
function sentence(unit, n, extra = {}) {
  const id = `s:${unit}-${String(n).padStart(2, '0')}`;
  return {
    id, jp: '水をください。', es: 'Agua, por favor.', who: 'c:tanaka',
    tokens: [tok('水', { r: 'みず', v: 'v:水' }), tok('を', { p: true, g: 'g:wo-objeto' }), tok('ください', { v: 'v:ください' }), tok('。', { x: true })],
    g: ['g:wo-objeto'],
    build: { chunks: ['水', 'を', 'ください'], alts: [['を', '水', 'ください']] },
    ...extra,
  };
}
function dialogue(unit, first = true) {
  return {
    title: 'Noche', lines: [1, 2, 3, 4].map((n) => ({ who: 'c:tanaka', s: `s:${unit}-0${n}` })),
    questions: [{ q: '¿Qué pidió?', options: ['agua', 'té'], answer: 0 }, { q: '¿Quién?', options: ['a', 'b'], answer: 1 }],
    ...(first ? {} : { recap: 'Ayer vino.' }), hook: 'Mañana vuelve.',
  };
}

// Rule kana-untaught applies to every unit, so a clean fixture must teach what it uses.
// teach(c) makes the first unit list every kana used by any vocab/sentence text (adding a
// kana.json entry when the fixture table lacks one). It only ADDS: existing lists are untouched.
function teach(c) {
  const used = new Set();
  const scan = (t) => { if (typeof t === 'string') for (const ch of t) if (isKana(ch)) used.add(ch); };
  for (const u of c.units) {
    for (const v of u.vocab || []) { scan(v.jp); scan(v.kana); }
    for (const x of u.sentences || []) scan(x.jp);
  }
  const taught = new Set(c.units.flatMap((u) => u.kana || []));
  for (const ch of used) {
    if (!c.kana.some((k) => k.ch === ch)) c.kana.push({ id: `k:${ch}`, ch, ro: '?', script: 'h', kind: 'base', mn: 'x' });
    if (!taught.has(`k:${ch}`)) c.units[0].kana.push(`k:${ch}`);
  }
  return c;
}
// raw(mutate): run the mutation WITHOUT re-teaching afterwards (for kana-untaught tests)
const raw = (fn) => Object.assign(fn, { raw: true });

function course() {
  const u1 = {
    id: 'u01', n: 1, level: 'kana', title: 'Vocales', theme: 'vocales', character: 'c:yuki', intro: 'Entra el primero.',
    kana: ['k:あ', 'k:い', 'k:う'],
    vocab: [{ id: 'v:あい', jp: 'あい', kana: 'あい', es: ['amor'], pos: 'n' }, { id: 'v:いう', jp: 'いう', kana: 'いう', es: ['decir'], pos: 'v5' }],
    kanji: [], grammar: [],
    sentences: [1, 2, 3].map((n) => ({
      id: `s:u01-0${n}`, jp: 'あい。', es: 'Amor.', tokens: [tok('あい', { v: 'v:あい' }), tok('。', { x: true })],
    })),
    dialogue: { ...dialogue('u01'), lines: [1, 2, 3, 4].map((n) => ({ who: 'c:yuki', s: `s:u01-0${Math.min(n, 3)}` })) },
  };
  u1.sentences.push({ id: 's:u01-04', jp: 'いう。', es: 'Decir.', tokens: [tok('いう', { v: 'v:いう' }), tok('。', { x: true })] });
  const u2 = {
    id: 'u02', n: 2, level: 'N5', title: 'Agua', theme: 'bebidas', character: 'c:tanaka', intro: 'Piden agua.',
    kana: [],
    vocab: [
      { id: 'v:水', jp: '水', kana: 'みず', es: ['agua'], pos: 'n' },
      { id: 'v:ください', jp: 'ください', kana: 'ください', es: ['por favor (dame)'], pos: 'exp' },
    ],
    kanji: [{ id: 'j:水', ch: '水', es: ['agua'], on: ['スイ'], kun: ['みず'], layout: 'single', parts: [{ p: '水', es: 'agua' }], mn: 'Un río.', words: ['v:水'] }],
    grammar: [{ id: 'g:wo-objeto', title: 'を', pattern: '[cosa] を [verbo]', explain: 'Marca el objeto.' }],
    sentences: [1, 2, 3, 4, 5, 6, 7, 8].map((n) => sentence('u02', n)),
    dialogue: dialogue('u02', false),
  };
  return teach({ units: [u1, u2], kana: clone(KANA), characters: CHARS });
}
function run(mutate, opts) {
  const c = clone(course());
  mutate(c);
  if (!mutate.raw) teach(c);
  return validateCourse(c, opts);
}
function has(list, rule, text) {
  return list.some((i) => i.rule === rule && (!text || formatIssue(i).includes(text)));
}
function expectError(mutate, rule, text) {
  const { errors } = run(mutate);
  assert.ok(has(errors, rule, text), `expected error [${rule}] containing ${JSON.stringify(text)}; got:\n${errors.map(formatIssue).join('\n')}`);
}
function expectWarning(mutate, rule, text) {
  const { errors, warnings } = run(mutate);
  assert.equal(errors.length, 0, errors.map(formatIssue).join('\n'));
  assert.ok(has(warnings, rule, text), `expected warning [${rule}] containing ${JSON.stringify(text)}; got:\n${warnings.map(formatIssue).join('\n')}`);
}
const U = (c, i = 1) => c.units[i];

test('a clean course has zero errors and zero warnings', () => {
  const { errors, warnings, stats } = validateCourse(course());
  assert.deepEqual(errors.map(formatIssue), []);
  assert.deepEqual(warnings.map(formatIssue), []);
  assert.equal(stats.units, 2);
  assert.equal(stats.levels.N5.sentences, 8);
  assert.equal(stats.levels.kana.kana, 9);   // あ い う く だ さ を み ず
});

test('issues carry file, id, rule and a readable line', () => {
  const { errors } = run((c) => { U(c).vocab[0].pos = 'noun'; });
  const e = errors.find((i) => i.rule === 'vocab-pos');
  assert.equal(e.file, 'u02.json');
  assert.equal(e.id, 'v:水');
  assert.match(formatIssue(e), /u02\.json\s+v:水\s+\[vocab-pos\].*expected one of/);
});

// ---- unit header
test('unit id/n/file/numbering', () => {
  expectError((c) => { U(c).n = 5; }, 'unit-n', 'implies 2');
  expectError((c) => { U(c).n = 5; }, 'unit-sequence', 'consecutively');
  expectError((c) => { U(c).level = 'N2'; }, 'unit-level', 'kana|N5|N4|N3');
  expectError((c) => { U(c).id = 'unit2'; }, 'unit-id', 'u + two digits');
  expectError((c) => { U(c).__file = 'u09.json'; }, 'unit-file', 'expected u02.json');
  expectError((c) => { c.units.pop(); c.units[0].n = 2; }, 'unit-sequence');
});
test('character must exist', () => {
  expectError((c) => { U(c).character = 'c:nadie'; }, 'unit-character', 'characters.json');
});
test('kana ids must exist in kana.json', () => {
  expectError((c) => { c.units[0].kana.push('k:ぬ'); }, 'kana-id', 'k:ぬ');
});
test('unknown fields warn (typos)', () => {
  expectWarning((c) => { U(c).sentances = []; }, 'unknown-field', 'sentances');
});

// ---- uniqueness
test('duplicate ids across the course', () => {
  expectError((c) => { c.units[0].vocab[0] = { id: 'v:水', jp: '水', kana: 'あい', es: ['x'], pos: 'n' }; }, 'dup-vocab', 'already defined in u01.json');
  expectError((c) => { c.units[0].vocab.push({ ...U(c).vocab[1] }); c.units[0].kanji = []; }, 'dup-vocab');
  expectError((c) => { c.units[0].kana.push('k:あ'); }, 'dup-kana');
  expectError((c) => { U(c).grammar.push({ ...U(c).grammar[0] }); }, 'dup-grammar');
  expectError((c) => { U(c).sentences[1].id = 's:u02-01'; }, 'dup-sentence');
  expectError((c) => { U(c).kanji.push({ ...U(c).kanji[0] }); }, 'dup-kanji');
});

// ---- vocab
test('vocab id and kana rules', () => {
  expectError((c) => { U(c).vocab[0].id = 'v:みず'; }, 'vocab-id', 'v:水');
  expectError((c) => { U(c).vocab[0].kana = 'mizu'; }, 'vocab-kana', 'only kana');
  expectError((c) => { delete U(c).vocab[0].kana; }, 'vocab-kana', 'contains kanji');
  expectError((c) => { U(c).vocab[0].kana = '水'; }, 'vocab-kana', 'only kana');
});
test('vocab es rules', () => {
  expectError((c) => { U(c).vocab[0].es = []; }, 'vocab-es', 'non-empty array');
  expectError((c) => { U(c).vocab[0].es = ['']; }, 'vocab-es', 'non-empty string');
  expectError((c) => { U(c).vocab[0].es = ['agua ']; }, 'vocab-es', 'leading/trailing');
  expectError((c) => { U(c).vocab[0].es = 'agua'; }, 'vocab-es');
});


test('vocab pos and ending rules', () => {
  expectError((c) => { U(c).vocab[0].pos = 'noun'; }, 'vocab-pos', 'expected one of');
  const add = (jp, kana, pos) => (c) => { U(c).vocab.push({ id: `v:${jp}`, jp, kana, es: ['cosa ' + jp], pos }); };
  expectError(add('たべ', 'たべ', 'v5'), 'vocab-verb-ending', 'う-row');
  expectError(add('かう', 'かう', 'v1'), 'vocab-verb-ending', 'ichidan');
  expectError(add('ある', 'ある', 'v1'), 'vocab-verb-ending', 'い/え-row');
  // a する-noun may be tagged vs without ending in する (the game appends する to conjugate it)
  assert.ok(!has(run(add('べんきょう', 'べんきょう', 'vs')).errors, 'vocab-verb-ending'));
  expectError(add('くる', 'くろ', 'vk'), 'vocab-verb-ending');
  expectError(add('あつう', 'あつう', 'adj-i'), 'vocab-adj-ending', 'い');
  for (const [jp, pos] of [['たべる', 'v1'], ['かう', 'v5'], ['のむ', 'v5'], ['べんきょうする', 'vs'], ['くる', 'vk'], ['あつい', 'adj-i'], ['ある', 'v5']]) {
    const { errors } = run(add(jp, jp, pos));
    assert.ok(!errors.some((e) => /ending/.test(e.rule)), `${jp} (${pos}) should be accepted`);
  }
});

test('duplicate Spanish gloss within a unit is a warning', () => {
  expectWarning((c) => { U(c).vocab.push({ id: 'v:みず', jp: 'みず', kana: 'みず', es: ['Agua'], pos: 'n' }); U(c).sentences[0].tokens.push(); }, 'dup-gloss', 'v:水');
});

// ---- kanji
test('kanji used before being taught', () => {
  expectError((c) => { U(c).vocab.push({ id: 'v:火', jp: '火', kana: 'ひ', es: ['fuego'], pos: 'n' }); }, 'kanji-untaught', '火');
  expectError((c) => { c.units[0].sentences[0].jp = '水。'; c.units[0].sentences[0].tokens = [tok('水', { r: 'みず' }), tok('。', { x: true })]; }, 'kanji-untaught', '水');
  // teaching it earlier fixes it
  const { errors } = run((c) => { const k = U(c).kanji.pop(); c.units[0].kanji.push(k); U(c).vocab.length; });
  assert.ok(!errors.some((e) => e.rule === 'kanji-untaught'));
});
test('kanji entry rules', () => {
  const k = (c) => U(c).kanji[0];
  expectError((c) => { k(c).id = 'j:火'; }, 'kanji-id', 'j:水');
  expectError((c) => { k(c).ch = '水水'; }, 'kanji-ch', 'one character');
  expectError((c) => { k(c).words = []; }, 'kanji-words', 'at least one');
  expectError((c) => { k(c).words = ['v:ない']; }, 'kanji-words', 'does not exist');
  expectError((c) => { k(c).words = ['v:ください']; }, 'kanji-words', 'does not contain the kanji 水');
  expectError((c) => { k(c).layout = 'diag'; }, 'kanji-layout', 'lr|tb|enc|single');
  expectError((c) => { k(c).parts = []; }, 'kanji-parts', 'non-empty');
  expectError((c) => { k(c).parts = [{ p: 'a', es: 'b' }, { p: 'c', es: 'd' }]; }, 'kanji-parts', 'exactly 1 part');
  expectError((c) => { k(c).parts = [{ p: 'a' }]; }, 'kanji-parts', '{p, es}');
  expectError((c) => { k(c).mn = ' '; }, 'kanji-mn');
  expectError((c) => { c.units[0].kanji.push(k(c)); c.units[0].kanji[0].words = ['v:水']; U(c).kanji = []; }, 'kanji-words', 'taught later');
});

// ---- grammar
test('grammar id slug', () => {
  expectError((c) => { U(c).grammar[0].id = 'g:を'; }, 'grammar-id', 'ASCII');
  expectError((c) => { U(c).grammar[0].explain = ''; }, 'grammar-field', 'explain');
});

// ---- sentences
test('sentence id, text and translation', () => {
  expectError((c) => { U(c).sentences[0].id = 's:u01-09'; }, 'sentence-id', 'match its unit');
  expectError((c) => { U(c).sentences[0].id = 's:u02-1'; }, 'sentence-id');
  expectError((c) => { U(c).sentences[0].es = ''; }, 'sentence-es');
  expectError((c) => { U(c).sentences[0].who = 'c:nadie'; }, 'sentence-who', 'c:nadie');
});
test('tokens concatenate to jp', () => {
  expectError((c) => { U(c).sentences[0].jp = '水をください'; }, 'tokens-concat', '水をください。');
  expectError((c) => { U(c).sentences[0].tokens = []; }, 'tokens', 'non-empty');
});
test('token vocab and i+1 rule', () => {
  expectError((c) => { U(c).sentences[0].tokens[0].v = 'v:ない'; }, 'token-vocab', 'not a vocab id');
  expectError((c) => {
    const s = c.units[0].sentences[0];
    s.jp = 'ください。'; s.tokens = [tok('ください', { v: 'v:ください' }), tok('。', { x: true })];
  }, 'token-vocab', 'i+1');
});
test('grammar references and i+1', () => {
  expectError((c) => { U(c).sentences[0].g = ['g:nada']; }, 'grammar-ref', 'g:nada');
  expectError((c) => { c.units[0].sentences[0].g = ['g:wo-objeto']; }, 'grammar-ref', 'taught later');
  expectWarning((c) => { U(c).sentences[0].g = []; }, 'token-g-not-in-sentence', 'g:wo-objeto');
});
test('token readings and marks', () => {
  expectError((c) => { delete U(c).sentences[0].tokens[0].r; }, 'token-reading', 'required');
  expectError((c) => { U(c).sentences[0].tokens[0].r = 'ミズ'; }, 'token-reading', 'pure hiragana');
  expectError((c) => { U(c).sentences[0].tokens[1].v = 'v:水'; }, 'token-marks', 'v and p');
  expectError((c) => { delete U(c).sentences[0].tokens[3].x; }, 'token-marks', 'must be marked');
  expectError((c) => { U(c).sentences[0].tokens[2].x = true; delete U(c).sentences[0].tokens[2].v; }, 'token-marks', 'contains letters');
});
test('build chunks', () => {
  expectError((c) => { U(c).sentences[0].build.chunks = ['水をください']; }, 'build', '3 to 7');
  expectError((c) => { U(c).sentences[0].build.chunks = ['水', 'を', 'くだ']; }, 'build', 'concatenate');
  expectError((c) => { U(c).sentences[0].build.chunks = ['水', 'を', 'く', 'だ', 'さ', 'い', 'x', 'y'].slice(0, 6).concat(['']); }, 'build');
  expectError((c) => { U(c).sentences[0].build.alts = [['水', 'を']]; }, 'build', 'permutation');
  expectError((c) => { U(c).sentences[0].build.alts = [['水', 'を', 'ください', 'ください']]; }, 'build', 'permutation');
  const { errors } = run((c) => { U(c).sentences[0].build.alts = []; });
  assert.equal(errors.length, 0);
});

// ---- kana rule: applies to EVERY unit (katakana is taught interleaved with early N5)
const addVocab = (c, i, jp, extra = {}) => c.units[i].vocab.push({ id: `v:${jp}`, jp, kana: jp, es: ['cosa ' + jp], pos: 'n', ...extra });
const kanaEntry = (ch, script = 'k') => ({ id: `k:${ch}`, ch, ro: '?', script, kind: 'base', mn: 'x' });
const untaught = (errors) => errors.filter((e) => e.rule === 'kana-untaught');

test('kana-level units only use kana already taught', () => {
  expectError(raw((c) => { c.units[0].vocab.push({ id: 'v:え', jp: 'え', kana: 'え', es: ['dibujo'], pos: 'n' }); }), 'kana-untaught', 'え');
  expectError(raw((c) => { c.units[0].sentences[0].jp = 'あが。'; c.units[0].sentences[0].tokens = [tok('あが'), tok('。', { x: true })]; }), 'kana-untaught', 'が');
  expectError(raw((c) => { c.units[0].vocab[0].jp = 'あきゃ'; c.units[0].vocab[0].kana = 'あきゃ'; c.units[0].vocab[0].id = 'v:あきゃ'; c.units[0].kana.push('k:き'); }), 'kana-untaught', 'ゃ');
  expectError(raw((c) => { c.units[0].vocab[0].jp = 'あっ'; c.units[0].vocab[0].kana = 'あっ'; c.units[0].vocab[0].id = 'v:あっ'; }), 'kana-untaught', 'っ');
  expectError(raw((c) => { c.units[0].vocab[0].jp = 'あー'; c.units[0].vocab[0].kana = 'あー'; c.units[0].vocab[0].id = 'v:あー'; }), 'kana-untaught', 'ー');
  // taught once listed, even if listed in the same unit
  const { errors } = run(raw((c) => {
    c.units[0].kana.push('k:っ', 'k:ー');
    const v = c.units[0].vocab[0]; v.jp = v.kana = 'あっー'; v.id = 'v:あっー';
    c.units[0].sentences[0].tokens[0].v = 'v:あっー';
  }));
  assert.ok(untaught(errors).length === 0, errors.map(formatIssue).join('\n'));
});

test('N5 units are checked too: an untaught katakana char is an error', () => {
  expectError(raw((c) => addVocab(c, 1, 'コーヒー')), 'kana-untaught', 'コ');
  const { errors } = run(raw((c) => addVocab(c, 1, 'コーヒー')));
  const msg = untaught(errors).map((e) => e.message).join('\n');
  assert.ok(msg.includes('ヒ') && msg.includes('ー'), msg);
  // a sentence in an N5 unit is checked as well
  expectError(raw((c) => { U(c).sentences[0].jp = 'ア。'; U(c).sentences[0].tokens = [tok('ア'), tok('。', { x: true })]; delete U(c).sentences[0].build; }), 'kana-untaught', 'ア');
});

test('N5 katakana passes once the same or an earlier unit lists it', () => {
  const ids = ['k:コ', 'k:ヒ', 'k:ー'];
  for (const where of [0, 1]) {
    const { errors } = run(raw((c) => { addVocab(c, 1, 'コーヒー'); c.units[where].kana.push(...ids); }));
    assert.equal(untaught(errors).length, 0, `listed in unit ${where + 1}: ` + errors.map(formatIssue).join('\n'));
  }
  // but NOT when only a later unit teaches it
  const later = run(raw((c) => {
    addVocab(c, 0, 'コーヒー'); c.units[0].vocab.at(-1).pos = 'n';
    c.units[1].kana.push(...ids);
  }));
  assert.ok(has(later.errors, 'kana-untaught', 'コ'));
});

test('ー, っ/ッ, dakuten and small kana count as taught only when an entry containing them is listed', () => {
  const only = (jp, listed) => run(raw((c) => {
    for (const ch of listed) if (!c.kana.some((k) => k.ch === ch)) c.kana.push(kanaEntry(ch));
    addVocab(c, 1, jp); c.units[0].kana.push(...listed.map((x) => `k:${x}`));
  }));
  // long-vowel mark: あ is taught, ー is not
  assert.ok(has(only('あー', []).errors, 'kana-untaught', 'ー'));
  assert.equal(untaught(only('あー', ['ー']).errors).length, 0);
  // small tsu, hiragana and katakana are separate characters
  assert.ok(has(only('あっ', []).errors, 'kana-untaught', 'っ'));
  assert.equal(untaught(only('あっ', ['っ']).errors).length, 0);
  assert.ok(has(only('アッ', ['ア']).errors, 'kana-untaught', 'ッ'));
  assert.equal(untaught(only('アッ', ['ア', 'ッ']).errors).length, 0);
  // dakuten: the base か/あ being taught does not teach が
  assert.ok(has(only('あが', []).errors, 'kana-untaught', 'が'));
  assert.equal(untaught(only('あが', ['が']).errors).length, 0);
  // the error names the untaught characters and the unit
  const e = untaught(only('あが', []).errors)[0];
  assert.ok(e.message.includes('が') && e.message.includes('u02'), e.message);
});

test('listing a two-character entry teaches both of its characters', () => {
  const only = (jp, listed) => run(raw((c) => {
    for (const ch of listed) if (!c.kana.some((k) => k.ch === ch)) c.kana.push(kanaEntry(ch));
    addVocab(c, 1, jp); c.units[0].kana.push(...listed.map((x) => `k:${x}`));
  }));
  // k:きゃ teaches き and ゃ: both き and ゃ are fine on their own afterwards, and しゃ needs し and ゃ
  assert.equal(untaught(only('きゃ', ['きゃ']).errors).length, 0);
  assert.equal(untaught(only('き', ['きゃ']).errors).length, 0);
  assert.equal(untaught(only('しゃ', ['きゃ', 'し']).errors).length, 0);
  // しゃ with only き-entry: し is missing, ゃ is not
  const m = untaught(only('しゃ', ['きゃ']).errors).map((x) => x.message).join('\n');
  assert.ok(m.includes('し') && !m.includes('ゃ'), m);
  // き alone does not teach ゃ
  assert.ok(has(only('きゃ', ['き']).errors, 'kana-untaught', 'ゃ'));
});

test('loanword combinations need each character, not a dedicated entry', () => {
  const setup = (jp, listed) => run(raw((c) => {
    for (const ch of listed) if (!c.kana.some((k) => k.ch === ch)) c.kana.push(kanaEntry(ch));
    addVocab(c, 1, jp);
    c.units[0].kana.push(...listed.map((x) => `k:${x}`));
  }));
  const all = ['パ', 'ー', 'テ', 'ィ', 'フ', 'ァ', 'イ', 'ル', 'ウ'];
  for (const w of ['パーティー', 'ファイル', 'ウィ']) {
    const { errors } = setup(w, all);
    assert.equal(untaught(errors).length, 0, `${w}: ` + errors.map(formatIssue).join('\n'));
  }
  assert.ok(has(setup('パーティー', ['パ', 'ー', 'テ']).errors, 'kana-untaught', 'ィ'));
  assert.ok(has(setup('パーティー', ['パ', 'テ', 'ィ']).errors, 'kana-untaught', 'ー'));
  // a ext entry (ティ) teaches both テ and ィ
  assert.equal(untaught(setup('パーティー', ['パ', 'ー', 'ティ']).errors).length, 0);
  // full-size イ does not teach the small ィ
  assert.ok(has(setup('ティ', ['テ', 'イ']).errors, 'kana-untaught', 'ィ'));
});

// ---- sentence checks
test('spaces in a sentence are an error', () => {
  const setJp = (jp) => (c) => { U(c).sentences[0].jp = jp; U(c).sentences[0].tokens = [tok(jp)]; delete U(c).sentences[0].build; };
  expectError(setJp('水を ください。'), 'sentence-space', 'spaces');
  expectError(setJp('水を\u3000ください。'), 'sentence-space');
  const { errors } = run(setJp('水をください。'));
  assert.ok(!errors.some((e) => e.rule === 'sentence-space'));
});

test('a sentence with more than two sentence-final marks warns', () => {
  const setJp = (jp) => (c) => { U(c).sentences[0].jp = jp; U(c).sentences[0].tokens = [tok(jp)]; delete U(c).sentences[0].build; };
  const run2 = (jp) => run(setJp(jp)).warnings.filter((w) => w.rule === 'sentence-long');
  assert.equal(run2('水をください。').length, 0);
  assert.equal(run2('水をください。水！').length, 0);
  assert.equal(run2('水。水！水？').length, 1);
  assert.match(formatIssue(run2('水。水！水？')[0]), /3 sentence-final marks/);
});

// ---- warnings
test('coverage warnings', () => {
  expectWarning((c) => { U(c).vocab.push({ id: 'v:ない', jp: 'ない', kana: 'ない', es: ['no hay'], pos: 'adj-i' }); }, 'vocab-coverage', 'v:ない');
  expectWarning((c) => { U(c).sentences.length = 7; c.units[1].dialogue.lines.length = 4; }, 'unit-sentences', '7 sentence');
  expectWarning((c) => { U(c).sentences.forEach((s, i) => { if (i > 1) { s.g = []; s.tokens[1].g = undefined; delete s.tokens[1].g; } }); }, 'grammar-coverage', 'only 2');
  expectWarning((c) => { c.units[0].sentences.length = 2; c.units[0].dialogue.lines.length = 2; }, 'unit-sentences', 'kana unit');
});
test('dialogue warnings', () => {
  expectWarning((c) => { delete U(c).dialogue; }, 'dialogue-missing');
  expectWarning((c) => { U(c).dialogue.lines.length = 3; }, 'dialogue-short', '3 line');
  expectWarning((c) => { U(c).dialogue.questions.length = 1; }, 'dialogue-questions', '1 question');
  expectWarning((c) => { U(c).dialogue.lines[0].s = 's:u02-77'; }, 'dialogue-sentence', 's:u02-77');
  expectWarning((c) => { U(c).dialogue.questions[0].answer = 5; }, 'dialogue-answer', '0..1');
  expectWarning((c) => { U(c).dialogue.hook = ''; }, 'dialogue-hook');
  expectWarning((c) => { delete U(c).dialogue.recap; U(c).character = 'c:yuki'; }, 'dialogue-recap', 'c:yuki');
  // a character's first episode may omit the recap
  const { warnings } = run((c) => { delete U(c).dialogue.recap; });
  assert.ok(!warnings.some((w) => w.rule === 'dialogue-recap'));
});

test('narration lines in dialogue', () => {
  const narr = (c, line) => { U(c).dialogue.lines[0] = line; };
  // valid: no error, no warning
  const ok = run((c) => narr(c, { narr: 'Afuera llueve y el local está vacío.' }));
  assert.deepEqual(ok.errors.map(formatIssue), []);
  assert.deepEqual(ok.warnings.map(formatIssue), []);
  expectError((c) => narr(c, { narr: 'Hola', who: 'c:tanaka' }), 'dialogue-lines', 'narration line');
  expectError((c) => narr(c, { narr: 'Hola', s: 's:u02-01' }), 'dialogue-lines', 'narration line');
  expectError((c) => narr(c, { narr: '' }), 'dialogue-lines', 'non-empty');
  expectError((c) => narr(c, { narr: '   ' }), 'dialogue-lines', 'non-empty');
  // a spoken line is still validated
  expectError((c) => narr(c, { who: 'c:nadie', s: 's:u02-01' }), 'dialogue-who', 'c:nadie');
});
test('dialogue with fewer than 2 spoken lines warns', () => {
  expectWarning((c) => { U(c).dialogue.lines = [1, 2, 3, 4].map((n) => ({ narr: `Escena ${n}.` })); }, 'dialogue-short', '0 spoken');
  expectWarning((c) => { U(c).dialogue.lines = [{ narr: 'a' }, { narr: 'b' }, { narr: 'c' }, { who: 'c:tanaka', s: 's:u02-01' }]; }, 'dialogue-short', '1 spoken');
  const { warnings } = run((c) => { U(c).dialogue.lines = [{ narr: 'a' }, { narr: 'b' }, { who: 'c:tanaka', s: 's:u02-01' }, { who: 'c:tanaka', s: 's:u02-02' }]; });
  assert.ok(!warnings.some((w) => /spoken/.test(w.message)));
});

test('warnings never fail the run; errors are separate', () => {
  const r = run((c) => { delete U(c).dialogue; });
  assert.equal(r.errors.length, 0);
  assert.equal(r.stats.warnings, r.warnings.length);
  assert.equal(r.stats.errors, 0);
});

test('only: limits reporting to the chosen units but keeps earlier context', () => {
  const c = clone(course());
  c.units[0].vocab[0].pos = 'noun';   // error in u01
  c.units[1].vocab[0].pos = 'noun';   // error in u02
  const r = validateCourse(c, { only: ['u02'] });
  assert.ok(r.errors.every((e) => e.file === 'u02.json') && r.errors.length >= 1);
  assert.equal(r.stats.units, 1);
  // u02 is still checked against u01's vocab: no false "unknown vocab" for earlier items
  const clean = validateCourse(clone(course()), { only: ['u02'] });
  assert.equal(clean.errors.length, 0);
});

test('malformed input never throws', () => {
  for (const bad of [{}, { units: [null, 3, 'x', []] }, { units: [{}], kana: null, characters: null }, { units: [{ id: 'u01', vocab: 5, sentences: [1, { tokens: 'x' }], kanji: [null], grammar: [7], dialogue: 'no' }] }]) {
    assert.doesNotThrow(() => validateCourse(bad));
  }
  assert.ok(validateCourse({ units: [{}] }).errors.length > 0);
});

test('buildIndex follows the SPEC format', () => {
  const idx = buildIndex(course().units);
  assert.equal(idx.units.length, 2);
  assert.deepEqual(idx.units[1], {
    id: 'u02', n: 2, level: 'N5', title: 'Agua', theme: 'bebidas', character: 'c:tanaka',
    counts: { kana: 0, vocab: 2, kanji: 1, grammar: 1, sentences: 8 },
  });
});

// ---- lectura larga (optional "reading")
const RL = (toks, es = 'x') => ({ jp: toks.map((t) => t.t).join(''), es, tokens: toks });
const MIZU = () => ({ t: '水', r: 'みず', v: 'v:水' });
const WO = () => ({ t: 'を', p: true, g: 'g:wo-objeto' });
const KUD = () => ({ t: 'ください', v: 'v:ください' });
const MARU = () => ({ t: '。', x: true });
const NOTE = (t = '筆者', r = 'ひっしゃ', n = 'quien escribe el texto') => ({ t, r, n });
const rsent = () => RL([MIZU(), WO(), KUD(), MARU()], 'Agua, por favor.');
const rq = (answer) => ({
  q: RL([MIZU(), WO(), { t: '？', x: true }], '¿Agua?'),
  options: [RL([MIZU()], 'agua'), RL([KUD()], 'por favor'), RL([MIZU(), WO()], 'agua (objeto)'), RL([MIZU(), WO(), KUD()], 'agua, por favor')],
  answer, why: 'Lo dice el primer párrafo.',
});
// 4 paragraphs x 5 sentences x 6 characters = 120: inside the N5 band (100–320)
function readingFx() {
  return {
    kind: 'carta', title: RL([MIZU(), NOTE()], 'El agua de quien escribe'), intro: 'Una carta de un cliente.',
    paras: [0, 1, 2, 3].map(() => [0, 1, 2, 3, 4].map(() => rsent())),
    questions: [rq(1), rq(2)],
  };
}
const withReading = (fn) => Object.assign((c) => { U(c).reading = readingFx(); fn(U(c).reading, c); }, { raw: !!fn.raw });

test('reading: a clean reading adds no issues and is counted in the stats', () => {
  const r = run(withReading(() => {}));
  assert.deepEqual(r.errors.map(formatIssue), []);
  assert.deepEqual(r.warnings.map(formatIssue), []);
  assert.equal(r.stats.levels.N5.readings, 1);
  assert.equal(r.stats.levels.kana.readings, 0);
  assert.equal(r.stats.totals.readings, 1);
  // note tokens are exempt from the taught rules, kanji included (火 and 封 are not taught)
  const n = run(withReading((rd) => { rd.paras[0][0] = RL([NOTE('火事', 'かじ', 'incendio'), { t: 'を', p: true }, KUD(), MARU()]); }));
  assert.deepEqual(n.errors.map(formatIssue), []);
});

test('reading: shape errors', () => {
  expectError((c) => { U(c).reading = 'x'; }, 'reading-shape', 'must be an object');
  expectError(withReading((rd) => { rd.paras = []; }), 'reading-shape', 'paras');
  expectError(withReading((rd) => { rd.paras[1] = []; }), 'reading-shape', 'paras[1]');
  expectError(withReading((rd) => { delete rd.kind; }), 'reading-shape', 'kind');
  expectError(withReading((rd) => { rd.intro = ''; }), 'reading-shape', 'intro');
  expectError(withReading((rd) => { delete rd.title; }), 'reading-shape', 'title');
  expectError(withReading((rd) => { rd.paras[0][0] = 'hola'; }), 'reading-shape', 'paras[0][0]');
  expectError(withReading((rd) => { rd.paras[0][0].jp = '水を ください。'; rd.paras[0][0].tokens[2].t = ' ください'; }), 'sentence-space');
});

test('reading: token rules are the unit-sentence rules', () => {
  expectError(withReading((rd) => { rd.paras[0][0].jp = '水をちょうだい。'; }), 'tokens-concat', 'paras[0][0]');
  expectError(withReading((rd) => { delete rd.paras[2][1].tokens[0].r; }), 'token-reading', 'has kanji');
  expectError(withReading((rd) => { delete rd.paras[0][0].tokens[3].x; }), 'token-marks', 'must be marked "x"');
  expectError(withReading((rd) => { rd.questions[0].options[1].tokens[0].p = true; }), 'token-marks', 'marked as v and p');
  expectError(withReading((rd) => { rd.paras[0][0].tokens[0].u = 'sí'; }), 'token-marks', '"u"');
  expectError(withReading((rd) => { rd.paras[0][0].tokens[2].v = 'v:nada'; }), 'token-vocab', 'not a vocab id');
  expectError(withReading((rd) => { rd.title.tokens[0].g = 'g:nada'; }), 'grammar-ref', 'not defined');
  // the underline mark and note fields are only known inside readings
  const ok = run(withReading((rd) => { rd.paras[0][0].tokens[0].u = true; }));
  assert.equal(ok.errors.length + ok.warnings.length, 0);
});

test('reading: only what this night or earlier taught (vocab, grammar, kanji); notes exempt', () => {
  // the reading sits in u01 but uses 水 (word, kanji) and を (grammar) taught in u02
  const { errors } = run((c) => { c.units[0].reading = readingFx(); });
  assert.ok(has(errors, 'token-vocab', 'taught later'), errors.map(formatIssue).join('\n'));
  assert.ok(has(errors, 'grammar-ref', 'taught later'));
  assert.ok(has(errors, 'kanji-untaught', 'not taught in u01'));
  assert.ok(errors.every((e) => !formatIssue(e).includes('筆者')), 'the note token 筆者 is exempt');
  expectError(withReading((rd) => { rd.paras[0][0].tokens.splice(0, 1, { t: '火', r: 'ひ' }); rd.paras[0][0].jp = '火をください。'; }), 'kanji-untaught', '火');
});

test('reading: note tokens', () => {
  expectError(withReading((rd) => { delete rd.title.tokens[1].r; }), 'reading-note', 'note token with kanji');
  expectError(withReading((rd) => { rd.title.tokens[1].n = ''; }), 'reading-note', 'non-empty Spanish gloss');
  expectError(withReading((rd) => { rd.title.tokens[1].v = 'v:水'; }), 'reading-note', 'cannot also have "v"');
  // a kana-only note needs no reading
  const kanaNote = run(withReading((rd) => { rd.paras[0][0] = RL([{ t: 'あい', n: 'amor (nota)' }, MARU()]); }));
  assert.deepEqual(kanaNote.errors.map(formatIssue), []);
  // at most 5 distinct notes (the same note twice counts once)
  const notes = (k) => withReading((rd) => {
    const words = [['一', 'いち'], ['二', 'に'], ['三', 'さん'], ['四', 'よん'], ['五', 'ご'], ['六', 'ろく']].slice(0, k);
    rd.paras[3][4] = RL([...words.map(([t, r]) => NOTE(t, r, 'número')), NOTE(), MARU()]);
  });
  expectError(notes(5), 'reading-notes', 'at most 5');
  assert.equal(run(notes(4)).errors.length, 0, '4 new + 筆者 = 5 distinct notes is fine');
});

test('reading: questions', () => {
  expectError(withReading((rd) => { rd.questions = [rq(0)]; }), 'reading-questions', 'at least 2');
  expectError(withReading((rd) => { rd.questions = 'x'; }), 'reading-questions', 'must be an array');
  expectError(withReading((rd) => { rd.questions[0].options.pop(); }), 'reading-options', 'exactly 4');
  expectError(withReading((rd) => { rd.questions[1].options.push(RL([KUD(), MARU()])); }), 'reading-options', 'found 5');
  expectError(withReading((rd) => { rd.questions[0].answer = 4; }), 'reading-answer', 'out of range');
  expectError(withReading((rd) => { rd.questions[0].answer = '1'; }), 'reading-answer');
  expectError(withReading((rd) => { rd.questions[1].why = ' '; }), 'reading-why');
  expectError(withReading((rd) => { delete rd.questions[1].why; }), 'reading-why');
  expectError(withReading((rd) => { rd.questions[0].options[3] = RL([MIZU()]); }), 'reading-options', 'identical');
  expectError(withReading((rd) => { delete rd.questions[0].q; }), 'reading-questions', '"q"');
});

test('reading: warnings (length band, question count, same answer index, missing Spanish)', () => {
  expectWarning(withReading((rd) => { rd.paras = [[rsent()]]; }), 'reading-length', 'passage has 6 characters; N5 readings run 100–320');
  expectWarning(withReading((rd) => { rd.paras = Array.from({ length: 11 }, () => [0, 1, 2, 3, 4].map(() => rsent())); }), 'reading-length', '330');
  expectWarning(withReading((rd) => { rd.questions = [rq(0), rq(1), rq(2), rq(3)]; }), 'reading-question-count', 'N5 readings have 2–3 questions, found 4');
  expectWarning(withReading((rd) => { rd.questions = [rq(2), rq(2)]; }), 'reading-answers-same', 'option 2');
  expectWarning(withReading((rd) => { delete rd.paras[1][2].es; }), 'reading-es', 'paras[1][2]');
  expectWarning(withReading((rd) => { rd.questions[0].options[2].es = ''; }), 'reading-es', 'questions[0].options[2]');
  expectWarning(withReading((rd) => { rd.title.extra = 1; }), 'unknown-field', 'extra');
  // N4 band: 280–520 characters and 3–4 questions
  const n4 = run(withReading((rd, c) => { U(c).level = 'N4'; }));
  assert.ok(has(n4.warnings, 'reading-length', 'N4 readings run 280–520'));
  assert.ok(has(n4.warnings, 'reading-question-count', 'N4 readings have 3–4'));
});

test('reading: words used only in a reading count for vocab coverage', () => {
  const extra = (c) => { U(c).vocab.push({ id: 'v:いい', jp: 'いい', kana: 'いい', es: ['bueno'], pos: 'adj-i' }); };
  expectWarning(extra, 'vocab-coverage', 'v:いい');
  const used = run(withReading((rd, c) => { extra(c); rd.questions[0].options[0] = RL([{ t: 'いい', v: 'v:いい' }], 'bueno'); }));
  assert.ok(!has(used.warnings, 'vocab-coverage'), used.warnings.map(formatIssue).join('\n'));
  // a later unit's reading (within two nights) counts too
  const later = run((c) => {
    extra(c);
    const u3 = clone(c.units[1]);
    Object.assign(u3, { id: 'u03', n: 3, vocab: [], kanji: [], grammar: [], sentences: u3.sentences.map((s, i) => ({ ...s, id: `s:u03-0${i + 1}` })) });
    u3.dialogue = { ...u3.dialogue, lines: u3.dialogue.lines.map((l, i) => ({ ...l, s: `s:u03-0${i + 1}` })) };
    u3.reading = readingFx();
    u3.reading.paras[0][0] = RL([{ t: 'いい', v: 'v:いい' }, MARU()]);
    c.units.push(u3);
  });
  assert.ok(!has(later.warnings, 'vocab-coverage', 'v:いい'), later.warnings.map(formatIssue).join('\n'));
});

test('reading: "br" (line break after a sentence) is allowed on passage sentences only, and must be true', () => {
  const ok = run(withReading((rd) => { rd.paras[0][0].br = true; }));
  assert.deepEqual(ok.errors.map(formatIssue), []);
  assert.deepEqual(ok.warnings.map(formatIssue), []);
  expectError(withReading((rd) => { rd.paras[0][0].br = 'si'; }), 'reading-shape', 'br');
  expectError(withReading((rd) => { rd.title.br = true; }), 'reading-shape', 'br');
  expectError(withReading((rd) => { rd.questions[0].q.br = true; }), 'reading-shape', 'br');
});
