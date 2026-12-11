import test from 'node:test';
import assert from 'node:assert/strict';
import { conjugate, conjugateAlts, conjugateWritten, conjugateWrittenAlts, FORMS } from '../js/core/conjugate.js';

const ORDER = ['masu', 'masen', 'mashita', 'masendeshita', 'te', 'ta', 'nai', 'nakatta', 'tai',
  'potential', 'volitional', 'ba', 'tara', 'passive', 'causative', 'imperative', 'mashou'];

// [kana, pos, 17 forms in ORDER]  (hand-checked)
const FULL = [
  // ---- godan, all nine endings
  ['かう', 'v5', 'かいます かいません かいました かいませんでした かって かった かわない かわなかった かいたい かえる かおう かえば かったら かわれる かわせる かえ かいましょう'],
  ['かく', 'v5', 'かきます かきません かきました かきませんでした かいて かいた かかない かかなかった かきたい かける かこう かけば かいたら かかれる かかせる かけ かきましょう'],
  ['いそぐ', 'v5', 'いそぎます いそぎません いそぎました いそぎませんでした いそいで いそいだ いそがない いそがなかった いそぎたい いそげる いそごう いそげば いそいだら いそがれる いそがせる いそげ いそぎましょう'],
  ['はなす', 'v5', 'はなします はなしません はなしました はなしませんでした はなして はなした はなさない はなさなかった はなしたい はなせる はなそう はなせば はなしたら はなされる はなさせる はなせ はなしましょう'],
  ['まつ', 'v5', 'まちます まちません まちました まちませんでした まって まった またない またなかった まちたい まてる まとう まてば まったら またれる またせる まて まちましょう'],
  ['しぬ', 'v5', 'しにます しにません しにました しにませんでした しんで しんだ しなない しななかった しにたい しねる しのう しねば しんだら しなれる しなせる しね しにましょう'],
  ['あそぶ', 'v5', 'あそびます あそびません あそびました あそびませんでした あそんで あそんだ あそばない あそばなかった あそびたい あそべる あそぼう あそべば あそんだら あそばれる あそばせる あそべ あそびましょう'],
  ['よむ', 'v5', 'よみます よみません よみました よみませんでした よんで よんだ よまない よまなかった よみたい よめる よもう よめば よんだら よまれる よませる よめ よみましょう'],
  ['とる', 'v5', 'とります とりません とりました とりませんでした とって とった とらない とらなかった とりたい とれる とろう とれば とったら とられる とらせる とれ とりましょう'],
  ['おもう', 'v5', 'おもいます おもいません おもいました おもいませんでした おもって おもった おもわない おもわなかった おもいたい おもえる おもおう おもえば おもったら おもわれる おもわせる おもえ おもいましょう'],
  ['のむ', 'v5', 'のみます のみません のみました のみませんでした のんで のんだ のまない のまなかった のみたい のめる のもう のめば のんだら のまれる のませる のめ のみましょう'],
  // ---- godan-る that look ichidan
  ['かえる', 'v5', 'かえります かえりません かえりました かえりませんでした かえって かえった かえらない かえらなかった かえりたい かえれる かえろう かえれば かえったら かえられる かえらせる かえれ かえりましょう'],
  ['はいる', 'v5', 'はいります はいりません はいりました はいりませんでした はいって はいった はいらない はいらなかった はいりたい はいれる はいろう はいれば はいったら はいられる はいらせる はいれ はいりましょう'],
  ['はしる', 'v5', 'はしります はしりません はしりました はしりませんでした はしって はしった はしらない はしらなかった はしりたい はしれる はしろう はしれば はしったら はしられる はしらせる はしれ はしりましょう'],
  // ---- 行く
  ['いく', 'v5', 'いきます いきません いきました いきませんでした いって いった いかない いかなかった いきたい いける いこう いけば いったら いかれる いかせる いけ いきましょう'],
  ['もっていく', 'v5', 'もっていきます もっていきません もっていきました もっていきませんでした もっていって もっていった もっていかない もっていかなかった もっていきたい もっていける もっていこう もっていけば もっていったら もっていかれる もっていかせる もっていけ もっていきましょう'],
  // ---- ichidan
  ['たべる', 'v1', 'たべます たべません たべました たべませんでした たべて たべた たべない たべなかった たべたい たべられる たべよう たべれば たべたら たべられる たべさせる たべろ たべましょう'],
  ['みる', 'v1', 'みます みません みました みませんでした みて みた みない みなかった みたい みられる みよう みれば みたら みられる みさせる みろ みましょう'],
  ['おきる', 'v1', 'おきます おきません おきました おきませんでした おきて おきた おきない おきなかった おきたい おきられる おきよう おきれば おきたら おきられる おきさせる おきろ おきましょう'],
  ['ねる', 'v1', 'ねます ねません ねました ねませんでした ねて ねた ねない ねなかった ねたい ねられる ねよう ねれば ねたら ねられる ねさせる ねろ ねましょう'],
  ['あける', 'v1', 'あけます あけません あけました あけませんでした あけて あけた あけない あけなかった あけたい あけられる あけよう あければ あけたら あけられる あけさせる あけろ あけましょう'],
  ['おしえる', 'v1', 'おしえます おしえません おしえました おしえませんでした おしえて おしえた おしえない おしえなかった おしえたい おしえられる おしえよう おしえれば おしえたら おしえられる おしえさせる おしえろ おしえましょう'],
  // ---- する, Xする, くる
  ['する', 'vs', 'します しません しました しませんでした して した しない しなかった したい できる しよう すれば したら される させる しろ しましょう'],
  ['べんきょうする', 'vs', 'べんきょうします べんきょうしません べんきょうしました べんきょうしませんでした べんきょうして べんきょうした べんきょうしない べんきょうしなかった べんきょうしたい べんきょうできる べんきょうしよう べんきょうすれば べんきょうしたら べんきょうされる べんきょうさせる べんきょうしろ べんきょうしましょう'],
  ['くる', 'vk', 'きます きません きました きませんでした きて きた こない こなかった きたい こられる こよう くれば きたら こられる こさせる こい きましょう'],
  ['もってくる', 'vk', 'もってきます もってきません もってきました もってきませんでした もってきて もってきた もってこない もってこなかった もってきたい もってこられる もってこよう もってくれば もってきたら もってこられる もってこさせる もってこい もってきましょう'],
];

test('verb tables: at least 25 verbs x 17 forms', () => {
  assert.ok(FULL.length >= 25, `only ${FULL.length}`);
  for (const [kana, pos, forms] of FULL) {
    const exp = forms.split(' ');
    assert.equal(exp.length, ORDER.length, `row ${kana}`);
    ORDER.forEach((form, i) => assert.equal(conjugate(kana, pos, form), exp[i], `${kana} ${form}`));
  }
});

const PARTIAL = {
  // ある: negative is ない (not あらない); everything else regular
  'ある|v5': { masu: 'あります', masen: 'ありません', mashita: 'ありました', masendeshita: 'ありませんでした',
    te: 'あって', ta: 'あった', nai: 'ない', nakatta: 'なかった', tara: 'あったら', ba: 'あれば', mashou: 'ありましょう' },
  'である|v5': { nai: 'でない', nakatta: 'でなかった', te: 'であって', masu: 'であります' },
  // honorific godan: ます-stem in い
  'くださる|v5': { masu: 'くださいます', masen: 'くださいません', mashita: 'くださいました', masendeshita: 'くださいませんでした',
    te: 'くださって', ta: 'くださった', nai: 'くださらない', nakatta: 'くださらなかった', imperative: 'ください',
    mashou: 'くださいましょう' },
  'いらっしゃる|v5': { masu: 'いらっしゃいます', masen: 'いらっしゃいません', te: 'いらっしゃって', ta: 'いらっしゃった',
    nai: 'いらっしゃらない', imperative: 'いらっしゃい', mashita: 'いらっしゃいました' },
  'なさる|v5': { masu: 'なさいます', te: 'なさって', nai: 'なさらない', imperative: 'なさい', ta: 'なさった' },
  'おっしゃる|v5': { masu: 'おっしゃいます', te: 'おっしゃって', nai: 'おっしゃらない', imperative: 'おっしゃい', mashita: 'おっしゃいました' },
  'ござる|v5': { masu: 'ございます', masen: 'ございません', mashita: 'ございました', masendeshita: 'ございませんでした', mashou: 'ございましょう' },
  // verbs sharing endings with the honorific ones but NOT honorific
  'ちる|v5': { masu: 'ちります' },
  'わらう|v5': { masu: 'わらいます', nai: 'わらわない' },
  'いう|v5': { masu: 'いいます', nai: 'いわない', te: 'いって', ta: 'いった', potential: 'いえる', volitional: 'いおう' },
  'とぶ|v5': { te: 'とんで', nai: 'とばない' },
  'あるく|v5': { te: 'あるいて', ta: 'あるいた', nai: 'あるかない' },
  'およぐ|v5': { te: 'およいで', ta: 'およいだ', ba: 'およげば' },
  'かす|v5': { te: 'かして', ta: 'かした', passive: 'かされる' },
  'きる|v1': { te: 'きて', ta: 'きた', nai: 'きない', potential: 'きられる' },
  'みる|v1': { te: 'みて' },
  'きる|v5': { te: 'きって', ta: 'きった', nai: 'きらない', masu: 'きります' },
  'ふくしゅうする|vs': { te: 'ふくしゅうして', nai: 'ふくしゅうしない', potential: 'ふくしゅうできる' },
};

test('irregular and special verbs', () => {
  for (const [key, forms] of Object.entries(PARTIAL)) {
    const [kana, pos] = key.split('|');
    for (const [form, exp] of Object.entries(forms)) assert.equal(conjugate(kana, pos, form), exp, `${key} ${form}`);
  }
  // honorific godan: rarely used forms are null (not exercises)
  for (const k of ['くださる', 'いらっしゃる', 'なさる', 'おっしゃる', 'ござる']) {
    for (const f of ['potential', 'passive', 'causative', 'volitional']) assert.equal(conjugate(k, 'v5', f), null, `${k} ${f}`);
  }
  for (const k of ['くださる', 'いらっしゃる', 'なさる', 'おっしゃる']) assert.ok(conjugate(k, 'v5', 'imperative'), k);
  // ござる: only the ます family
  for (const f of ['te', 'ta', 'tara', 'nai', 'nakatta', 'tai', 'ba', 'imperative']) assert.equal(conjugate('ござる', 'v5', f), null, f);
});

test('adjectives: i, irregular いい/よい, na', () => {
  const I = [
    ['たかい', 'たかくない', 'たかかった', 'たかくなかった', 'たかくて', 'たかく', 'たかければ'],
    ['おおきい', 'おおきくない', 'おおきかった', 'おおきくなかった', 'おおきくて', 'おおきく', 'おおきければ'],
    ['おいしい', 'おいしくない', 'おいしかった', 'おいしくなかった', 'おいしくて', 'おいしく', 'おいしければ'],
    ['あたらしい', 'あたらしくない', 'あたらしかった', 'あたらしくなかった', 'あたらしくて', 'あたらしく', 'あたらしければ'],
    ['かわいい', 'かわいくない', 'かわいかった', 'かわいくなかった', 'かわいくて', 'かわいく', 'かわいければ'], // regular!
    ['いい', 'よくない', 'よかった', 'よくなかった', 'よくて', 'よく', 'よければ'],
    ['よい', 'よくない', 'よかった', 'よくなかった', 'よくて', 'よく', 'よければ'],
    ['かっこいい', 'かっこよくない', 'かっこよかった', 'かっこよくなかった', 'かっこよくて', 'かっこよく', 'かっこよければ'],
  ];
  const adjForms = ['neg', 'past', 'pastneg', 'te', 'adv', 'ba'];
  for (const [kana, ...exp] of I) adjForms.forEach((f, i) => assert.equal(conjugate(kana, 'adj-i', f), exp[i], `${kana} ${f}`));
  const NA = [
    ['きれい', 'きれいじゃない', 'きれいだった', 'きれいじゃなかった', 'きれいで', 'きれいに'],
    ['しずか', 'しずかじゃない', 'しずかだった', 'しずかじゃなかった', 'しずかで', 'しずかに'],
    ['べんり', 'べんりじゃない', 'べんりだった', 'べんりじゃなかった', 'べんりで', 'べんりに'],
    ['すき', 'すきじゃない', 'すきだった', 'すきじゃなかった', 'すきで', 'すきに'],
  ];
  for (const [kana, ...exp] of NA) ['neg', 'past', 'pastneg', 'te', 'adv'].forEach((f, i) => assert.equal(conjugate(kana, 'adj-na', f), exp[i], `${kana} ${f}`));
});

test('unsupported combinations return null', () => {
  assert.equal(conjugate('たかい', 'adj-i', 'masu'), null);
  assert.equal(conjugate('たべる', 'v1', 'neg'), null);
  assert.equal(conjugate('たべる', 'v1', 'adv'), null);
  assert.equal(conjugate('きれい', 'adj-na', 'ba'), 'きれいなら');
  assert.equal(conjugate('きれい', 'adj-na', 'potential'), null);
  assert.equal(conjugate('きれい', 'adj-na', 'nai'), null);
  assert.equal(conjugate('みず', 'n', 'te'), null);
  assert.equal(conjugate('たべる', 'v1', 'nonsense'), null);
  assert.equal(conjugate('たべる', 'v5', 'te') !== null, true); // る is a valid godan ending
  assert.equal(conjugate('たべ', 'v1', 'te'), null);
  assert.equal(conjugate('たべる', 'vs', 'te'), null);
  assert.equal(conjugate('たべる', 'vk', 'te'), null);
  assert.equal(conjugate('たかい', 'adj-i', 'te') !== null, true);
  assert.equal(conjugate('たか', 'adj-i', 'neg'), null);
  assert.equal(conjugate('', 'v1', 'te'), null);
  assert.equal(conjugate('たべる', 'v5x', 'te'), null);
  assert.equal(conjugate('かう', 'v5', 'te'), 'かって');
  assert.equal(conjugate('か', 'v5', 'te'), null);
});

test('FORMS metadata is consistent', () => {
  assert.ok(FORMS.length >= 20);
  const ids = new Set();
  for (const f of FORMS) {
    assert.ok(!ids.has(f.id), `dup ${f.id}`); ids.add(f.id);
    assert.ok(f.es && typeof f.es === 'string');
    assert.ok(['N5', 'N4'].includes(f.level));
    assert.ok(Array.isArray(f.appliesTo) && f.appliesTo.length);
    assert.ok(typeof f.note === 'string' && f.note.trim().length > 0, `note ${f.id}`);
  }
  for (const id of ORDER) assert.ok(ids.has(id), id);
  for (const id of ['neg', 'past', 'pastneg', 'te', 'adv', 'ba']) assert.ok(ids.has(id), id);
  assert.equal(FORMS.find((f) => f.id === 'te').es, 'forma て');
  // every advertised (form, pos) works on a model word
  const model = { v1: 'たべる', v5: 'のむ', vs: 'する', vk: 'くる', 'adj-i': 'たかい', 'adj-na': 'きれい' };
  for (const f of FORMS) for (const pos of f.appliesTo) assert.ok(conjugate(model[pos], pos, f.id), `${f.id} ${pos}`);
  // and nothing unadvertised works
  for (const f of FORMS) for (const pos of Object.keys(model)) {
    if (!f.appliesTo.includes(pos)) assert.equal(conjugate(model[pos], pos, f.id), null, `${f.id} ${pos}`);
  }
});

test('conjugateWritten', () => {
  const W = conjugateWritten;
  assert.equal(W('食べる', 'たべる', 'v1', 'te'), '食べて');
  assert.equal(W('食べる', 'たべる', 'v1', 'nakatta'), '食べなかった');
  assert.equal(W('見る', 'みる', 'v1', 'masu'), '見ます');
  assert.equal(W('起きる', 'おきる', 'v1', 'potential'), '起きられる');
  assert.equal(W('来る', 'くる', 'vk', 'te'), '来て');
  assert.equal(W('来る', 'くる', 'vk', 'nai'), '来ない');
  assert.equal(W('来る', 'くる', 'vk', 'masu'), '来ます');
  assert.equal(W('来る', 'くる', 'vk', 'ba'), '来れば');
  assert.equal(W('来る', 'くる', 'vk', 'imperative'), '来い');
  assert.equal(W('持って来る', 'もってくる', 'vk', 'ta'), '持って来た');
  assert.equal(W('勉強する', 'べんきょうする', 'vs', 'te'), '勉強して');
  assert.equal(W('勉強する', 'べんきょうする', 'vs', 'potential'), '勉強できる');
  assert.equal(W('する', 'する', 'vs', 'masu'), 'します');
  assert.equal(W('行く', 'いく', 'v5', 'te'), '行って');
  assert.equal(W('行く', 'いく', 'v5', 'masu'), '行きます');
  assert.equal(W('書く', 'かく', 'v5', 'te'), '書いて');
  assert.equal(W('話す', 'はなす', 'v5', 'nai'), '話さない');
  assert.equal(W('買う', 'かう', 'v5', 'nai'), '買わない');
  assert.equal(W('帰る', 'かえる', 'v5', 'ta'), '帰った');
  assert.equal(W('入る', 'はいる', 'v5', 'masu'), '入ります');
  assert.equal(W('有る', 'ある', 'v5', 'nai'), 'ない'); // falls back to kana: no shared okurigana tail to replace
  assert.equal(W('高い', 'たかい', 'adj-i', 'neg'), '高くない');
  assert.equal(W('大きい', 'おおきい', 'adj-i', 'past'), '大きかった');
  assert.equal(W('良い', 'よい', 'adj-i', 'neg'), '良くない');
  assert.equal(W('綺麗', 'きれい', 'adj-na', 'neg'), '綺麗じゃない');
  assert.equal(W('静か', 'しずか', 'adj-na', 'past'), '静かだった');
  assert.equal(W('コーヒー', 'コーヒー', 'adj-na', 'te'), 'コーヒーで');
  assert.equal(W('食べる', 'たべる', 'adj-i', 'neg'), null);
  assert.equal(W('食べる', 'たべる', 'v1', 'xx'), null);
  assert.equal(W('', 'たべる', 'v1', 'te'), 'たべて'); // no written form: kana result
});

test('conjugateAlts', () => {
  const A = conjugateAlts;
  assert.deepEqual(A('たべる', 'v1', 'potential'), ['たべれる']);
  assert.deepEqual(A('みる', 'v1', 'potential'), ['みれる']);
  assert.deepEqual(A('おきる', 'v1', 'potential'), ['おきれる']);
  assert.deepEqual(A('くる', 'vk', 'potential'), ['これる']);
  assert.deepEqual(A('もってくる', 'vk', 'potential'), ['もってこれる']);
  assert.deepEqual(A('いらっしゃる', 'v5', 'te'), ['いらして']);
  assert.deepEqual(A('いらっしゃる', 'v5', 'ta'), ['いらした']);
  assert.deepEqual(A('かう', 'v5', 'causative'), ['かわす']);
  assert.deepEqual(A('よむ', 'v5', 'causative'), ['よます']);
  assert.deepEqual(A('かく', 'v5', 'causative'), ['かかす']);
  assert.deepEqual(A('いそぐ', 'v5', 'causative'), ['いそがす']);
  assert.deepEqual(A('はなす', 'v5', 'causative'), []); // ends in す
  assert.deepEqual(A('いらっしゃる', 'v5', 'causative'), []);
  assert.deepEqual(A('きれい', 'adj-na', 'neg'), ['きれいではない']);
  assert.deepEqual(A('しずか', 'adj-na', 'pastneg'), ['しずかではなかった']);
  assert.deepEqual(A('すき', 'adj-na', 'ba'), ['すきならば']);
  assert.deepEqual(A('きれい', 'adj-na', 'past'), []);
  assert.deepEqual(A('たかい', 'adj-i', 'neg'), []);
  assert.deepEqual(A('たべる', 'v1', 'nai'), []);
  assert.deepEqual(A('たべる', 'v1', 'imperative'), []); // no literary よ
  assert.deepEqual(A('する', 'vs', 'imperative'), []);   // no せよ
  assert.deepEqual(A('たべる', 'v1', 'nonsense'), []);
  assert.deepEqual(A('たべる', 'vs', 'potential'), []);
  assert.deepEqual(A('', 'v1', 'potential'), []);
});

test('alternates never equal the main result', () => {
  const words = [['たべる', 'v1'], ['くる', 'vk'], ['する', 'vs'], ['かう', 'v5'], ['はなす', 'v5'], ['いらっしゃる', 'v5'],
    ['くださる', 'v5'], ['ござる', 'v5'], ['きれい', 'adj-na'], ['たかい', 'adj-i']];
  for (const [k, pos] of words) for (const f of FORMS) {
    const main = conjugate(k, pos, f.id);
    for (const a of conjugateAlts(k, pos, f.id)) { assert.notEqual(a, main); assert.ok(main !== null); }
  }
});

test('conjugateWrittenAlts', () => {
  const W = conjugateWrittenAlts;
  assert.deepEqual(W('食べる', 'たべる', 'v1', 'potential'), ['食べれる']);
  assert.deepEqual(W('来る', 'くる', 'vk', 'potential'), ['来れる']);
  assert.deepEqual(W('持って来る', 'もってくる', 'vk', 'potential'), ['持って来れる']);
  assert.deepEqual(W('買う', 'かう', 'v5', 'causative'), ['買わす']);
  assert.deepEqual(W('綺麗', 'きれい', 'adj-na', 'neg'), ['綺麗ではない']);
  assert.deepEqual(W('綺麗', 'きれい', 'adj-na', 'ba'), ['綺麗ならば']);
  assert.deepEqual(W('きれい', 'きれい', 'adj-na', 'neg'), ['きれいではない']);
  assert.deepEqual(W('食べる', 'たべる', 'v1', 'nai'), []);
  assert.deepEqual(W('食べる', 'たべる', 'adj-i', 'neg'), []);
  assert.equal(conjugateWritten('綺麗', 'きれい', 'adj-na', 'ba'), '綺麗なら');
});
