import test from 'node:test';
import assert from 'node:assert/strict';
import {
  romajiToKana, toHiragana, toKatakana, isKana, isHiragana, isKatakana, isKanji, hasKanji,
  kanaToRomaji, normalizeAnswer, answersMatch, splitKana,
} from '../js/core/kana.js';

const H = (s, o) => romajiToKana(s, { script: 'h', final: true, ...o });
const K = (s) => romajiToKana(s, { script: 'k', final: true });

const HIRA_CASES = [
  // basics
  ['a', 'あ'], ['aiueo', 'あいうえお'], ['ka', 'か'], ['sake', 'さけ'], ['tsukue', 'つくえ'],
  ['nihongo', 'にほんご'], ['sushi', 'すし'], ['ocha', 'おちゃ'], ['fuji', 'ふじ'], ['wasabi', 'わさび'],
  ['watashi', 'わたし'], ['arigatou', 'ありがとう'], ['sayounara', 'さようなら'], ['ohayou', 'おはよう'],
  ['genki', 'げんき'], ['ringo', 'りんご'], ['mizu', 'みず'], ['tabemasu', 'たべます'],
  // kunrei / wapuro variants
  ['si', 'し'], ['shi', 'し'], ['ti', 'ち'], ['chi', 'ち'], ['tu', 'つ'], ['tsu', 'つ'],
  ['hu', 'ふ'], ['fu', 'ふ'], ['zi', 'じ'], ['ji', 'じ'], ['sya', 'しゃ'], ['sha', 'しゃ'],
  ['tya', 'ちゃ'], ['cha', 'ちゃ'], ['zya', 'じゃ'], ['jya', 'じゃ'], ['ja', 'じゃ'],
  ['syu', 'しゅ'], ['tyo', 'ちょ'], ['jyu', 'じゅ'], ['zyo', 'じょ'], ['du', 'づ'], ['di', 'ぢ'],
  ['wo', 'を'], ['kyou', 'きょう'], ['byouin', 'びょういん'], ['hyaku', 'ひゃく'], ['nyuuin', 'にゅういん'],
  ['gyuunyuu', 'ぎゅうにゅう'], ['pyon', 'ぴょん'], ['myaku', 'みゃく'], ['ryokou', 'りょこう'],
  ['toukyou', 'とうきょう'],
  // dakuten / handakuten
  ['gagigugego', 'がぎぐげご'], ['zazuzezo', 'ざずぜぞ'], ['dadedo', 'だでど'], ['babibubebo', 'ばびぶべぼ'],
  ['papipupepo', 'ぱぴぷぺぽ'],
  // greetings
  ['konnichiwa', 'こんにちわ'], ['konnichiha', 'こんにちは'], ['konbanwa', 'こんばんわ'],
  // n rules
  ["kon'ya", 'こんや'], ['konya', 'こにゃ'], ["sen'en", 'せんえん'], ['shinbun', 'しんぶん'],
  ['kanna', 'かんな'], ['kannnai', 'かんない'], ['hon', 'ほん'], ['honda', 'ほんだ'], ['nn', 'ん'],
  ['kinyoubi', 'きにょうび'], ["kin'youbi", 'きんようび'], ['tanoshii', 'たのしい'], ['onna', 'おんな'],
  ['konnyaku', 'こんにゃく'],
  // sokuon
  ['kitte', 'きって'], ['matcha', 'まっちゃ'], ['zasshi', 'ざっし'], ['gakkou', 'がっこう'],
  ['hokkaidou', 'ほっかいどう'], ['issho', 'いっしょ'], ['tcha', 'っちゃ'], ['sappari', 'さっぱり'],
  // long vowel mark & small kana
  ['ra-men', 'らーめん'], ['xtu', 'っ'], ['ltu', 'っ'], ['xtsu', 'っ'], ['xya', 'ゃ'], ['lyu', 'ゅ'],
  ['xa', 'ぁ'], ['xwa', 'ゎ'], ['kixyo', 'きょ'],
  // case, pass-through, punctuation
  ['KONNICHIWA', 'こんにちわ'], ['Sushi', 'すし'], ['こんにちは', 'こんにちは'], ['すし', 'すし'],
  ['おhayou', 'おはよう'], ['ka ki', 'か き'], ['ha?', 'は?'], ['123', '123'],
  // extended in hiragana
  ['fa', 'ふぁ'], ['she', 'しぇ'], ['je', 'じぇ'], ['che', 'ちぇ'], ['tsa', 'つぁ'], ['wi', 'うぃ'],
];

test(`romaji -> hiragana table (${HIRA_CASES.length} cases)`, () => {
  assert.ok(HIRA_CASES.length >= 60);
  for (const [ro, ka] of HIRA_CASES) {
    assert.equal(H(ro), ka, `romaji ${ro}`);
  }
});

const KATA_CASES = [
  ['ko-hi-', 'コーヒー'], ['fairu', 'ファイル'], ['pa-ti-', 'パーティー'], ['vaiorin', 'ヴァイオリン'],
  ['ra-men', 'ラーメン'], ['te-pu', 'テープ'], ['konpyu-ta-', 'コンピューター'],
  ['difenda-', 'ディフェンダー'], ['wain', 'ワイン'], ['fo-ku', 'フォーク'], ['fe', 'フェ'],
  ['fi-ru', 'フィール'], ['wi-ku', 'ウィーク'], ['we-bu', 'ウェーブ'], ['wo-ta-', 'ウォーター'],
  ['va', 'ヴァ'], ['vi', 'ヴィ'], ['vu', 'ヴ'], ['ve', 'ヴェ'], ['vo', 'ヴォ'], ['shefu', 'シェフ'],
  ['jenga', 'ジェンガ'], ['chekku', 'チェック'], ['kattaa', 'カッタア'], ['tsuaa', 'ツアア'],
  ['tsa', 'ツァ'], ['dyu-su', 'デュース'], ['di-zeru', 'ディーゼル'], ['ti-mu', 'ティーム'],
  ['chi-mu', 'チーム'], ['bi-ru', 'ビール'], ['su-pa-', 'スーパー'], ['kyanpu', 'キャンプ'],
  ['rippu', 'リップ'], ['kon', 'コン'], ['tisshu', 'ティッシュ'], ['sya', 'シャ'], ['tu', 'ツ'],
];

test('romaji -> katakana (extended combinations)', () => {
  for (const [ro, ka] of KATA_CASES) assert.equal(K(ro), ka, `romaji ${ro}`);
  assert.equal(romajiToKana('ko-hi-', { script: 'k' }), 'コーヒー');
  assert.equal(romajiToKana('KO-HI-', { script: 'k' }), 'コーヒー');
  assert.equal(romajiToKana('こーひー', { script: 'k' }), 'こーひー'); // kana passes through
});

test('live typing behaviour', () => {
  const live = (s) => romajiToKana(s); // final = false
  assert.equal(live('k'), 'k');
  assert.equal(live('ka'), 'か');
  assert.equal(live('kan'), 'かn');
  assert.equal(live('kana'), 'かな');
  assert.equal(live('kann'), 'かん');
  assert.equal(live('kanna'), 'かんな');
  assert.equal(live('sh'), 'sh');
  assert.equal(live('shi'), 'し');
  assert.equal(live('ky'), 'ky');
  assert.equal(live('kyo'), 'きょ');
  assert.equal(live('kitt'), 'きっt');
  assert.equal(live('kitte'), 'きって');
  assert.equal(live('matc'), 'まtc');
  assert.equal(live('matcha'), 'まっちゃ');
  assert.equal(live("kon'"), 'こん');
  assert.equal(live('ny'), 'ny');
  assert.equal(live('n'), 'n');
  assert.equal(live('shinbun'), 'しんぶn');
  assert.equal(romajiToKana('shinbun', { final: true }), 'しんぶん');
  assert.equal(live('tsu'), 'つ');
  assert.equal(live('ts'), 'ts');
  assert.equal(live(''), '');
  // typing a word char by char never loses already-converted kana
  const word = "konnichiha";
  let prev = '';
  for (let i = 1; i <= word.length; i++) {
    const cur = live(word.slice(0, i));
    const prevKana = prev.replace(/[a-z']+$/, '');
    assert.ok(cur.startsWith(prevKana), `${word.slice(0, i)} -> ${cur} should keep ${prevKana}`);
    prev = cur;
  }
  assert.equal(prev, 'こんにちは');
});

test('round trip: every base kana via Hepburn romaji', () => {
  const hira = 'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわん' +
    'がぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽ';
  for (const ch of hira) {
    const ro = kanaToRomaji(ch);
    const back = H(ro);
    if (ch === 'ぢ') assert.equal(back, 'じ'); // Hepburn merges ぢ/じ and づ/ず
    else if (ch === 'づ') assert.equal(back, 'ず');
    else assert.equal(back, ch, `${ch} -> ${ro}`);
  }
  for (const ch of hira) {
    const k = toKatakana(ch);
    const ro = kanaToRomaji(k);
    const back = K(ro);
    if (ch === 'ぢ') assert.equal(back, 'ジ');
    else if (ch === 'づ') assert.equal(back, 'ズ');
    else assert.equal(back, k, `${k} -> ${ro}`);
  }
  // yoon
  const ys = ['き', 'し', 'ち', 'に', 'ひ', 'み', 'り', 'ぎ', 'じ', 'び', 'ぴ'];
  for (const b of ys) for (const y of ['ゃ', 'ゅ', 'ょ']) {
    const ch = b + y;
    assert.equal(H(kanaToRomaji(ch)), ch, ch);
    assert.equal(K(kanaToRomaji(toKatakana(ch))), toKatakana(ch));
  }
});

test('kanaToRomaji: Hepburn details', () => {
  const cases = [
    ['こんにちは', 'konnichiha'], ['きって', 'kitte'], ['まっちゃ', 'matcha'], ['りょこう', 'ryokou'],
    ['とうきょう', 'toukyou'], ['しんぶん', 'shinbun'], ['こんや', "kon'ya"], ['せんえん', "sen'en"],
    ['コーヒー', 'koohii'], ['ファイル', 'fairu'], ['パーティー', 'paatii'], ['ヴァイオリン', 'vaiorin'],
    ['しゃしん', 'shashin'], ['じてんしゃ', 'jitensha'], ['ちず', 'chizu'], ['つき', 'tsuki'],
    ['ふじさん', 'fujisan'], ['ぢ', 'ji'], ['づ', 'zu'], ['を', 'o'], ['ラーメン', 'raamen'],
    ['ざっし', 'zasshi'], ['シェフ', 'shefu'], ['ウィーク', 'wiiku'], ['ティッシュ', 'tisshu'],
    ['あっ', "a'"], ['abc', 'abc'], ['ほん', 'hon'],
  ];
  for (const [k, r] of cases) assert.equal(kanaToRomaji(k), r, k);
});

test('script conversion and predicates', () => {
  assert.equal(toHiragana('コーヒーとラーメン'), 'こーひーとらーめん');
  assert.equal(toKatakana('こーひー'), 'コーヒー');
  assert.equal(toHiragana('ヴ'), 'ゔ');
  assert.equal(toKatakana('ゔ'), 'ヴ');
  assert.equal(toHiragana('漢字abc'), '漢字abc');
  assert.ok(isHiragana('あ') && !isHiragana('ア') && !isHiragana('a') && !isHiragana('漢'));
  assert.ok(isKatakana('ア') && isKatakana('ー') && !isKatakana('あ'));
  assert.ok(isKana('あ') && isKana('ア') && isKana('ー') && !isKana('a') && !isKana('漢') && !isKana(''));
  assert.ok(isKanji('水') && isKanji('々') && !isKanji('あ') && !isKanji('a'));
  assert.ok(hasKanji('お水') && !hasKanji('おみず') && !hasKanji('') && hasKanji('abc山'));
});

test('normalizeAnswer', () => {
  assert.equal(normalizeAnswer('  コーヒー、 ください。 '), 'こーひーください');
  assert.equal(normalizeAnswer('ｺｰﾋｰ'), 'こーひー');
  assert.equal(normalizeAnswer('ＡＢＣ　ｄｅｆ'), 'abcdef');
  assert.equal(normalizeAnswer('これは・・・ペン！？'), 'これはぺん');
  assert.equal(normalizeAnswer('すみません...'), 'すみません');
  assert.equal(normalizeAnswer(''), '');
  assert.equal(normalizeAnswer(null), '');
});

test('answersMatch: accepts', () => {
  const water = { kana: 'みず', jp: '水', alts: ['おみず'] };
  assert.ok(answersMatch('みず', water));
  assert.ok(answersMatch('ミズ', water)); // script difference accepted
  assert.ok(answersMatch('水', water));
  assert.ok(answersMatch(' み ず ', water));
  assert.ok(answersMatch('おみず', water));
  assert.ok(answersMatch('みず。', water));
  const coffee = { kana: 'コーヒー', jp: 'コーヒー' };
  assert.ok(answersMatch('コーヒー', coffee));
  assert.ok(answersMatch('こーひー', coffee));
  assert.ok(answersMatch('コオヒイ', coffee)); // ー == doubled vowel for katakana words
  assert.ok(answersMatch('こおひい', coffee));
  assert.ok(answersMatch('ｺｰﾋｰ', coffee));
  assert.ok(answersMatch('ラーメン', { kana: 'ラーメン' }));
  assert.ok(answersMatch('ラアメン', { kana: 'ラーメン' }));
  assert.ok(answersMatch('スーパー', { kana: 'スーパー' }));
  assert.ok(answersMatch('スウパア', { kana: 'スーパー' }));
  assert.ok(answersMatch('たべる', { kana: 'たべる', jp: '食べる' }));
  assert.ok(answersMatch('食べる', { kana: 'たべる', jp: '食べる' }));
});

test('answersMatch: must NOT match', () => {
  assert.ok(!answersMatch('', { kana: 'みず' }));
  assert.ok(!answersMatch('。', { kana: 'みず' }));
  assert.ok(!answersMatch('みづ', { kana: 'みず' }));
  // おう vs おお
  assert.ok(!answersMatch('おおきい', { kana: 'おうきい' }));
  assert.ok(!answersMatch('おうきい', { kana: 'おおきい' }));
  assert.ok(!answersMatch('とおり', { kana: 'とうり' }));
  assert.ok(!answersMatch('とうきょう', { kana: 'とおきょお' }));
  // は / わ
  assert.ok(!answersMatch('こんにちわ', { kana: 'こんにちは' }));
  assert.ok(!answersMatch('こんにちは', { kana: 'こんにちわ' }));
  assert.ok(!answersMatch('わ', { kana: 'は' }));
  // を / お, へ / え
  assert.ok(!answersMatch('お', { kana: 'を' }));
  assert.ok(!answersMatch('え', { kana: 'へ' }));
  // long vowel mark is NOT the doubled vowel in hiragana targets
  assert.ok(!answersMatch('らあめん', { kana: 'らーめん' }));
  assert.ok(!answersMatch('おおきい', { kana: 'おーきい' }));
  // ー vs wrong vowel in a katakana word
  assert.ok(!answersMatch('コイヒイ', { kana: 'コーヒー' }));
  assert.ok(!answersMatch('コヒ', { kana: 'コーヒー' }));
  // small kana matter
  assert.ok(!answersMatch('きって', { kana: 'きて' }));
  assert.ok(!answersMatch('びよういん', { kana: 'びょういん' }));
  // different words
  assert.ok(!answersMatch('山', { kana: 'みず', jp: '水' }));
});

test('splitKana', () => {
  assert.deepEqual(splitKana('きょうと'), ['きょ', 'う', 'と']);
  assert.deepEqual(splitKana('きって'), ['き', 'って']);
  assert.deepEqual(splitKana('がっこう'), ['が', 'っこ', 'う']);
  assert.deepEqual(splitKana('コーヒー'), ['コ', 'ー', 'ヒ', 'ー']);
  assert.deepEqual(splitKana('ファイル'), ['ファ', 'イ', 'ル']);
  assert.deepEqual(splitKana('ティッシュ'), ['ティ', 'ッシュ']);
  assert.deepEqual(splitKana('しゃしん'), ['しゃ', 'し', 'ん']);
  assert.deepEqual(splitKana('あっ'), ['あっ']);
  assert.deepEqual(splitKana('ヴァイオリン'), ['ヴァ', 'イ', 'オ', 'リ', 'ン']);
  assert.deepEqual(splitKana(''), []);
  for (const w of ['りょこう', 'ラーメン', 'まっちゃ', 'おおきい']) assert.equal(splitKana(w).join(''), w);
});
