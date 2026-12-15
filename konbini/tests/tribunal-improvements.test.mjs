import test from 'node:test';
import assert from 'node:assert/strict';
import * as answer from '../js/core/answer.js';
import * as pico from '../js/descanso/pico.js';
import { realContent } from './helpers/realdata.mjs';
import { rngFrom } from '../js/core/rng.js';
import { generateBoard, verifyBoard } from '../js/descanso/conexiones.js';
import { firstKana, lastKana, tenchoOpen } from '../js/descanso/shiritori.js';
import { testDom } from './helpers/tribunal-dom.mjs';
import { defaultState, migrate } from '../js/core/store.js';
import { getPuzzle, isBetter, recordPlay, setPuzzle, todayResult } from '../js/descanso/common.js';
import { readFile } from 'node:fs/promises';

test('escritura: el diff conserva el texto y alinea kana equivalentes entre alfabetos', () => {
  const samples = [
    ['みず', 'みず', '', ''],
    ['ミズ', 'みず', '', ''],
    ['かた', 'かった', '', 'っ'],
    ['たべる', 'だべる', 'た', 'だ'],
    ['こーひ', 'こーひー', '', 'ー'],
    ['コーヒ', 'コーヒー', '', 'ー'],
    ['コーヒーー', 'こーひー', 'ー', ''],
    ['', 'みず', '', 'みず'],
    ['ｶﾞ', 'が', '', ''],
    ['か\u3099', 'ガ', '', ''],
    ['𠮷の', '𠮷', 'の', ''],
  ];
  for (const [given, expected, bad, want] of samples) {
    const diff = answer.diffKana(given, expected);
    assert.equal(diff.given.map(({ ch }) => ch).join(''), given);
    assert.equal(diff.expected.map(({ ch }) => ch).join(''), expected);
    assert.equal(diff.given.filter(({ ok }) => !ok).map(({ ch }) => ch).join(''), bad);
    assert.equal(diff.expected.filter(({ ok }) => !ok).map(({ ch }) => ch).join(''), want);
  }
});

const now = new Date(2026, 11, 15, 12).getTime();

test('Cartel a mano: De memoria oculta las referencias y muestra el modelo solo durante el vistazo', async (t) => {
  const host = testDom(t);
  const data = JSON.parse(await readFile(new URL('../data/strokes.json', import.meta.url), 'utf8'));
  t.mock.method(globalThis, 'fetch', async () => ({ ok: true, json: () => data }));
  const { strokeSheet } = await import('../js/ui/trazos.js');
  let close;
  const app = { pace: 0.01, sheet({ title, body, onClose }) {
    host.append(title, body);
    close = onClose;
    return { el: body };
  } };
  strokeSheet('きゃ', { app, mode: 'trazar' });
  await new Promise((resolve) => setImmediate(resolve));
  const toggle = host.querySelector('[data-act="memory"]');
  assert.ok(toggle);
  const guide = host.querySelector('.tz-guide');
  const model = host.querySelector('.tz-layer-model');
  const peek = host.querySelector('[data-act="peek"]');
  const titleChar = host.querySelector('.tz-title__ch');
  const selector = host.querySelector('.tz-charbtn').parent;
  const svg = host.querySelector('.tz-svg');
  assert.equal(titleChar.textContent, 'きゃ');
  assert.equal(selector.classList.contains('is-hidden'), false);
  assert.match(svg.getAttribute('aria-label'), /き/);
  assert.equal(guide.getAttribute('visibility'), 'visible');
  toggle.click();
  assert.equal(toggle.getAttribute('aria-pressed'), 'true');
  assert.equal(guide.getAttribute('visibility'), 'hidden');
  assert.equal(titleChar.textContent, '');
  assert.equal(selector.classList.contains('is-hidden'), true);
  assert.doesNotMatch(svg.getAttribute('aria-label'), /き/);
  peek.click();
  assert.equal(model.getAttribute('visibility'), 'visible');
  assert.equal(titleChar.textContent, '');
  const down = new Event('pointerdown', { cancelable: true });
  Object.assign(down, { pointerType: 'touch', pointerId: 1, clientX: 20, clientY: 20 });
  svg.dispatchEvent(down);
  assert.equal(model.getAttribute('visibility'), 'hidden');
  const cancel = new Event('pointercancel');
  cancel.pointerId = 1;
  svg.dispatchEvent(cancel);
  peek.click();
  await new Promise((resolve) => setTimeout(resolve, 25));
  assert.equal(model.getAttribute('visibility'), 'hidden');
  toggle.click();
  assert.equal(titleChar.textContent, 'きゃ');
  assert.equal(selector.classList.contains('is-hidden'), false);
  assert.match(svg.getAttribute('aria-label'), /き/);
  toggle.click();
  peek.click();
  host.querySelector('[data-mode="mirar"]').click();
  assert.equal(model.getAttribute('visibility'), 'hidden');
  assert.equal(titleChar.textContent, 'きゃ');
  assert.equal(selector.classList.contains('is-hidden'), false);
  host.querySelector('[data-mode="trazar"]').click();
  host.querySelector('[data-act="memory"]').click();
  host.querySelector('[data-act="peek"]').click();
  const reopenedModel = host.querySelector('.tz-layer-model');
  close();
  assert.equal(reopenedModel.getAttribute('visibility'), 'hidden');
});

function gameContext(content, state = defaultState(now), canSay = () => false) {
  const results = [];
  const spoken = [];
  const app = {
    state, content, now: () => now, pace: 0,
    commit(next) { this.state = next; },
    audio: { canSay, speak: (text) => spoken.push(text), sfx() {} },
  };
  return { app, record: true, rng: rngFrom('tribunal'), results, spoken, finish: (result) => { results.push(result); } };
}

test('Hora pico: repasa los errores sin reloj y vuelve al mismo resultado', async (t) => {
  const host = testDom(t);
  const { mountPico } = await import('../js/descanso/pico-ui.js');
  const content = await realContent();
  const kana = content.itemsByType.kana.filter((item) => !item.concept).slice(0, 8);
  const state = { ...defaultState(now), seen: Object.fromEntries(kana.map((item) => [item.id, 1])) };
  let elapsed = 0;
  t.mock.method(performance, 'now', () => elapsed);
  let tick;
  let advance;
  t.mock.method(globalThis, 'setInterval', (fn) => { tick = fn; return 1; });
  t.mock.method(globalThis, 'clearInterval', () => { tick = undefined; });
  t.mock.method(globalThis, 'setTimeout', (fn) => { advance = fn; });
  const ctx = gameContext(content, state, () => true);
  let stop = mountPico(host, ctx);
  const click = (selector) => host.querySelector(selector).click();
  click('[data-act="start"]');
  const prompts = [];
  for (let i = 0; i < 2; i++) {
    const jp = host.querySelector('.pico__glyph').textContent;
    const correct = kana.find((item) => item.ch === jp).ro;
    const buttons = host.querySelectorAll('.pico__opt');
    const index = buttons.findIndex((button) => button.querySelector('.pico__opt-t').textContent !== correct);
    prompts.push({ jp, index, options: buttons.map((button) => button.textContent) });
    buttons[index].click();
    advance();
    advance = undefined;
  }
  elapsed += 60000;
  tick();
  await Promise.resolve();
  assert.deepEqual(ctx.results, [{ score: 0, bestCombo: 0, answered: 2 }]);
  click('[data-act="review"]');
  assert.equal(host.querySelector('.pico__time'), null);
  assert.ok(host.querySelector('.pico__queue').classList.contains('is-hidden'));
  for (const [i, prompt] of prompts.entries()) {
    assert.equal(host.querySelector('.pico__glyph').textContent, prompt.jp);
    assert.deepEqual(host.querySelectorAll('.pico__opt').map((button) => button.textContent), prompt.options);
    host.querySelectorAll('.pico__opt')[prompt.index].click();
    elapsed += 61000;
    assert.equal(tick, undefined);
    assert.equal(advance, undefined);
    assert.equal(host.querySelector('.pico__glyph').textContent, prompt.jp);
    assert.ok(host.querySelector('.pico__correction'));
    if (i === 0) click('.dg-listen');
    else assert.equal(host.querySelector('.dg-listen'), null);
    ctx.app.audio.canSay = () => false;
    assert.equal(document.activeElement.textContent, 'Siguiente');
    document.activeElement.click();
  }
  assert.ok(host.querySelector('.dg-result'));
  assert.equal(ctx.results.length, 1);
  assert.deepEqual(ctx.spoken, [prompts[0].jp]);
  stop();
  host.textContent = '';
  stop = mountPico(host, gameContext(content, state));
  click('[data-act="start"]');
  elapsed += 60000;
  tick();
  await Promise.resolve();
  assert.equal(host.querySelector('[data-act="review"]'), null);
  stop();
});

test('Conexiones: guarda la ayuda al activarla y distingue el resultado incluso tras recargar', async (t) => {
  const host = testDom(t);
  const { mountConexiones } = await import('../js/descanso/conexiones-ui.js');
  const content = await realContent();
  const ids = content.itemsByType.vocab.slice(0, 9).map((item) => item.id);
  const board = { size: 3, ids, groups: [0, 3, 6].map((i) => ({ ids: ids.slice(i, i + 3), label: 'Grupo' })) };
  const puzzle = { board, solved: [0, 1], mistakes: 0, tried: [] };
  for (const assisted of [true, false]) {
    const ctx = gameContext(content, setPuzzle(defaultState(now), 'conexiones', now, puzzle));
    let stop = mountConexiones(host, ctx);
    const click = (selector) => host.querySelector(selector).click();
    if (assisted) {
      click('[data-act="gloss"]');
      assert.equal(getPuzzle(ctx.app.state, 'conexiones', now).assisted, true);
      stop();
      host.textContent = '';
      stop = mountConexiones(host, ctx);
    }
    for (const id of board.groups[2].ids) click(`[data-id="${id}"]`);
    click('[data-act="submit"]');
    await Promise.resolve();
    assert.equal(ctx.results[0].assisted, assisted);
    assert.equal(host.querySelector('.cx__assist').textContent, assisted ? 'Con ayuda' : 'Sin ayuda');
    click('[data-act="gloss"]');
    assert.equal(getPuzzle(ctx.app.state, 'conexiones', now).assisted, assisted);
    assert.ok(host.querySelector('small'));
    stop();
    host.textContent = '';
  }
});

test('Shiritori: el último turno y el kana están junto al campo y el audio depende de su disponibilidad', async (t) => {
  const host = testDom(t);
  const { mountShiritori } = await import('../js/descanso/shiritori-ui.js');
  const words = [
    { id: 'v:酒', jp: '酒', kana: 'さけ', es: ['sake'] },
    { id: 'v:煙', jp: '煙', kana: 'けむり', es: ['humo'] },
  ];
  const content = { itemsByType: { vocab: words }, items: Object.fromEntries(words.map((item) => [item.id, item])) };
  const state = { ...defaultState(now), seen: { 'v:酒': 1, 'v:煙': 1 } };
  for (const withAudio of [true, false]) {
    const ctx = gameContext(content, state, (value) => withAudio && value === 'さけ');
    const stop = mountShiritori(host, ctx);
    await new Promise((resolve) => setTimeout(resolve, 5));
    const status = host.querySelector('.sh__status');
    assert.equal(status.parent.children[1], host.querySelector('.sh__field'));
    assert.match(status.querySelector('.sh__latest').textContent, /酒/);
    assert.equal(status.querySelector('.sh__kana').textContent, 'け');
    const audio = status.querySelector('.sh-word__speak');
    if (withAudio) {
      for (const button of [audio, host.querySelector('.sh__chain .sh-word__speak')]) {
        const name = button.querySelector('.visually-hidden');
        assert.equal(name?.textContent, 'Escuchar さけ');
        assert.equal(name.querySelector('span').getAttribute('lang'), 'ja');
      }
      audio.click();
      assert.deepEqual(ctx.spoken, ['さけ']);
    } else assert.equal(audio, null);
    stop();
    host.textContent = '';
  }
});

test('Guardado: las ayudas sobreviven la migración y los récords viejos se comparan igual', () => {
  for (const [game, flag, score] of [
    ['conexiones', 'assisted', { won: true, mistakes: 1 }],
    ['kanji', 'hinted', { won: true, tries: 4 }],
  ]) {
    const older = recordPlay(defaultState(now), game, score, now - 86400000, { record: true }).state;
    assert.equal(todayResult(migrate(JSON.parse(JSON.stringify(older))), game, now - 86400000)[flag], undefined);
    const result = { ...score, [flag]: true };
    assert.equal(isBetter(game, result, score), false);
    const puzzle = setPuzzle(older, game, now, { [flag]: true });
    const saved = recordPlay(puzzle, game, result, now, { record: true });
    const reopened = migrate(JSON.parse(JSON.stringify(saved.state)));
    assert.equal(saved.isBest, false);
    assert.deepEqual(todayResult(reopened, game, now), result);
    assert.equal(getPuzzle(reopened, game, now)[flag], true);
  }
});

test('Kanji del día: la pista aparece después del tercer error, persiste y la revelación puede leerse', async (t) => {
  const host = testDom(t);
  const { mountKanji } = await import('../js/descanso/kanji-ui.js');
  const content = await realContent();
  const id = 'v:学校';
  const item = content.items[id];
  const ctx = gameContext(content, setPuzzle(defaultState(now), 'kanji', now, {
    variant: 'word', id, guesses: ['ああああ', 'いいいい'],
  }), (text) => text === item.kana);
  let stop = mountKanji(host, ctx);
  const hint = () => host.querySelector('[data-act="meaning-hint"]');
  assert.equal(hint(), null);
  const guess = (chars) => {
    for (const c of chars) {
      const key = host.querySelector(`[data-k="${c}"]`);
      assert.ok(key, c);
      key.click();
    }
    host.querySelector('.kbd__enter').click();
  };
  guess('うううう');
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.ok(hint());
  hint().click();
  assert.equal(getPuzzle(ctx.app.state, 'kanji', now).hinted, true);
  assert.match(host.querySelector('.kg__meaning').textContent, /Significado/);
  stop();
  host.textContent = '';
  stop = mountKanji(host, ctx);
  assert.match(host.querySelector('.kg__meaning').textContent, /Significado/);
  assert.equal(hint(), null);
  stop();
  host.textContent = '';
  ctx.app.state = setPuzzle(ctx.app.state, 'kanji', now, { ...getPuzzle(ctx.app.state, 'kanji', now), guesses: ['ああああ', 'いいいい', 'うううう', 'がっこう'] });
  stop = mountKanji(host, ctx);
  await Promise.resolve();
  assert.equal(ctx.results[0].hinted, true);
  assert.equal(hint(), null);
  host.querySelector('.dg-listen').click();
  assert.deepEqual(ctx.spoken, [item.kana]);
  stop();
});

test('Shiritori: una sola salida legal gana frente a repeticiones y palabras que pierden', () => {
  const dictionary = (...keys) => ({ mine: keys.map((key) => ({ key, first: firstKana(key), last: lastKana(key) })) });
  const dict = dictionary('すし', 'しん', 'しりん', 'もも', 'もも', 'さけ', 'けむり', 'パン');
  for (let seed = 0; seed < 30; seed++) {
    assert.equal(tenchoOpen(dict, rngFrom('open', seed)).key, 'さけ');
  }
  const rng = rngFrom('fallback');
  const noSafeReply = dictionary('すし', 'しん', 'ねこ');
  const openings = new Set(Array.from({ length: 30 }, (_, seed) => tenchoOpen(noSafeReply, rngFrom('no-safe-reply', seed)).key));
  assert.deepEqual(openings, new Set(['すし', 'ねこ']));
  assert.equal(tenchoOpen(dictionary('すし', 'パン'), rng).key, 'すし');
  assert.equal(tenchoOpen(dictionary('パン'), rng), null);
  assert.equal(tenchoOpen(dictionary(), rng), null);
});

test('Shiritori: las aperturas cuentan solo continuaciones que entran en el campo', () => {
  const dict = (keys) => ({ mine: keys.map((key) => ({ key, first: firstKana(key), last: lastKana(key) })) });
  const withTooLong = dict(['えがお', 'おはようございます', 'おめでとうございます', 'さけ', 'けむり']);
  const withExactLimit = dict(['ねこ', 'さけ', 'けいさつしょまえ']);
  for (let seed = 0; seed < 30; seed++) {
    assert.equal(tenchoOpen(withTooLong, rngFrom('long-replies', seed)).key, 'さけ');
    assert.equal(tenchoOpen(withExactLimit, rngFrom('limit-reply', seed)).key, 'さけ');
  }
});

test('Hora pico: conserva el primer error completo por tipo e ítem', () => {
  const missed = new Map();
  const q = {
    type: 'meaning', itemId: 'v:水', prompt: { jp: '水', reading: 'みず', kind: 'word' },
    options: [{ text: 'agua' }, { text: 'té' }, { text: 'leche' }],
    answer: 0, reveal: { jp: '水', reading: 'みず', es: 'agua' },
  };
  const original = structuredClone(q);
  assert.equal(pico.recordMissed(missed, q), true);
  assert.deepEqual(q, original);
  q.options[0].text = 'otra';
  q.prompt.jp = '火';
  q.reveal.es = 'fuego';
  assert.equal(pico.recordMissed(missed, q), false);
  assert.equal(pico.recordMissed(missed, { ...original, type: 'kanjiword' }), true);
  assert.deepEqual([...missed.keys()], ['meaning:v:水', 'kanjiword:v:水']);
  assert.deepEqual(missed.get(pico.missedKey(original)), original);
});

test('Conexiones: los tableros normales tienen una sola partición y como máximo un grupo débil', async () => {
  const content = await realContent();
  const weak = new Set(['unit', 'char', 'start']);
  for (const size of [60, 120, 300]) {
    const vocab = content.itemsByType.vocab.slice(0, size);
    const seen = Object.fromEntries(vocab.map((item) => [item.id, 1]));
    for (const item of content.itemsByType.kanji) if (item.n <= vocab.at(-1).n) seen[item.id] = 1;
    let normal = 0;
    for (let seed = 0; seed < 40; seed++) {
      const generated = generateBoard(content, seen, rngFrom('cx', size, 4, seed));
      assert.ok(generated, `pool ${size}, semilla ${seed}`);
      const { board, fallback } = generated;
      const verification = verifyBoard(board, content, seen);
      assert.ok(verification.ok);
      assert.equal(verification.partitions, 1);
      if (fallback) continue;
      normal++;
      assert.ok(board.groups.filter((group) => weak.has(group.type)).length <= 1, `pool ${size}, semilla ${seed}`);
    }
    assert.ok(normal > 0, `pool ${size} generó tableros normales`);
  }
});

test('escritura: ambos ejercicios desactivan las ayudas del teclado y marcan el error final', async (t) => {
  const host = testDom(t);
  const { render: typeKana } = await import('../js/ex/type-kana.js');
  const { render: conjugate } = await import('../js/ex/conjugate.js');
  const target = { kana: 'かった', jp: '買った' };
  const tasks = [
    [typeKana, { prompt: { text: 'compré' }, target }],
    [conjugate, { input: 'type', word: { jp: '買う', kana: 'かう', es: 'comprar' }, form: { es: 'pasado' }, target }],
  ];
  for (const [render, data] of tasks) {
    host.textContent = '';
    let submit;
    const result = render(host, { data }, { bar: (opts) => { submit = opts.submit; }, elapsed: () => 10, sfx() {} });
    const input = host.querySelector('input');
    for (const [attr, value] of Object.entries({ autocomplete: 'off', autocorrect: 'off', autocapitalize: 'off', spellcheck: 'false' })) {
      assert.equal(input.getAttribute(attr), value);
    }
    input.value = 'かた';
    submit();
    assert.equal(host.querySelector('.diff-hint'), null, 'el primer casi acierto permite reintentar');
    submit();
    assert.equal((await result).correct, false);
    const hint = host.querySelector('.diff-hint');
    assert.equal(hint.querySelector('.diff-want').textContent, 'っ');
    assert.equal(hint.querySelector('.diff-bad'), null);
  }
});
