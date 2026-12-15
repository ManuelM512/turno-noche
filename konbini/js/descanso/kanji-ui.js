// Kanji del día: the game screen (word variant and the simple "kana escondido" variant).
import { h, clear, renderSentence, reducedMotion } from '../ui/dom.js';
import { usableSentences } from '../core/content.js';
import { toHiragana } from '../core/kana.js';
import { getPuzzle, setPuzzle, furiganaFor, kanaKey, kanjiPool, MIN_KANJI_WORDS, KANA_SET } from './common.js';
import { MAX_TRIES, KANA_TRIES, evaluate, pickWord, knownReadings, kanaChallenge, exampleFor } from './kanji.js';
import { kanaKeyboard, createEntry, listenButton, resultCard, wordNode, sfx, delay } from './ui-common.js';

const MARK_TEXT = { hit: 'en su lugar', near: 'en otro lugar', miss: 'no está' };

/** ctx: { app, mode:'hoy'|'practica', record, rng, finish(result) -> Promise<{isBest}>, leave() } */
export function mountKanji(host, ctx) {
  const { app } = ctx;
  const st = app.state;
  const content = app.content;
  const seen = st.seen || {};
  const now = app.now();
  const cleanups = [];

  // ----- which puzzle: today's stored one (record) or a fresh one (practice)
  let puzzle = ctx.record ? getPuzzle(st, 'kanji', now) : null;
  if (!puzzle) {
    if (kanjiPool(content, seen).length >= MIN_KANJI_WORDS) {
      const item = pickWord(content, seen, ctx.rng);
      puzzle = item ? { variant: 'word', id: item.id, guesses: [] } : null;
    }
    if (!puzzle) {
      const ch = kanaChallenge(content, seen, ctx.rng);
      puzzle = ch ? { variant: 'kana', id: ch.target.id, options: ch.options.map((k) => k.id), picks: [] } : null;
    }
    if (puzzle && ctx.record) app.commit(setPuzzle(app.state, 'kanji', now, puzzle));
  }
  if (!puzzle) {
    host.append(h('p.dg-empty', 'Todavía no hay con qué armar este juego. Pasá por el turno y volvé.'));
    return () => {};
  }
  const save = (p) => { if (ctx.record) app.commit(setPuzzle(app.state, 'kanji', app.now(), p)); };
  const cleanup = puzzle.variant === 'kana' ? playKana(host, ctx, puzzle, save) : playWord(host, ctx, puzzle, save);
  cleanups.push(cleanup);
  return () => cleanups.forEach((c) => c && c());
}

// =========================================================================== word variant
function playWord(host, ctx, puzzle, save) {
  const { app } = ctx;
  const content = app.content;
  const seen = app.state.seen || {};
  const item = content.items[puzzle.id];
  const secret = kanaKey(item.kana);
  const L = Array.from(secret).length;
  const known = knownReadings(content, seen);
  let guesses = puzzle.guesses.slice();
  let hinted = !!puzzle.hinted;
  let finished = false;
  let busy = false;
  const notes = {};
  const bigWords = L >= 5;

  const status = h('p.kg__status', { 'aria-live': 'polite' });
  const board = h('div.kg__board', { style: { '--cols': L }, 'aria-label': 'Intentos' });
  const note = h('p.kg__note', { 'aria-live': 'polite' });
  const kbd = kanaKeyboard({ onKey: (c) => { if (!finished && !busy) entry.push(c); }, onDelete: () => { if (!finished && !busy) entry.back(); }, onEnter: () => submit(), enterLabel: 'Probar' });
  const meaning = h('div.kg__meaning');
  const wrap = h('div.kg', { class: bigWords ? 'kg--wide' : '' }, h('p.kg__hint', `Una palabra de ${L} kana que ya conocés. Escribí en romaji o tocá las teclas.`), status, board, note, meaning);
  const endBox = h('div.kg__end');
  host.append(wrap, endBox, kbd.el);

  const entry = createEntry({ max: L, onChange: () => { renderBoard(); }, onEnter: () => submit(), onEscape: () => ctx.leave(), active: () => !finished && !busy });
  const result0 = evaluate(secret, guesses);

  function paintMeaning() {
    clear(meaning);
    if (finished || guesses.length < 3) return;
    if (hinted) {
      meaning.append(h('p', { role: 'status' }, `Significado: ${item.es.join(', ')}`));
      return;
    }
    meaning.append(h('button.btn.btn--secondary', { dataset: { act: 'meaning-hint' }, on: { click: () => {
      if (busy || finished || hinted) return;
      hinted = true;
      puzzle = { ...puzzle, hinted };
      save(puzzle);
      paintMeaning();
      kbd.enterButton.focus({ preventScroll: true });
    } } }, '💡 Ver significado'));
  }

  function renderBoard(reveal) {
    clear(board);
    const ev = evaluate(secret, guesses);
    wrap.classList.toggle('has-guess', guesses.length > 0);
    for (let r = 0; r < MAX_TRIES; r++) {
      const row = h('div.kg__row', { role: 'row', dataset: { row: r } });
      if (r < guesses.length) {
        const chars = Array.from(guesses[r]);
        const fresh = reveal && r === guesses.length - 1;
        chars.forEach((c, i) => row.append(h('div.kg__tile', { lang: 'ja', class: 'is-' + ev.marks[r][i] + (fresh ? ' is-flip' : ''), style: fresh ? { '--d': i * 120 + 'ms' } : null,
          'aria-label': `${c}, ${MARK_TEXT[ev.marks[r][i]]}` }, c, h('span.kg__mark', { 'aria-hidden': 'true' }))));
        if (notes[r]) row.dataset.note = '1';
      } else if (r === guesses.length && !finished) {
        const kana = Array.from(entry.value());
        const chars = [];
        let pendingShown = false;
        for (const c of kana) chars.push(c);
        for (let i = 0; i < L; i++) {
          const c = chars[i];
          const isPending = c && /[a-z]/i.test(c);
          if (isPending) pendingShown = true;
          row.append(h('div.kg__tile', { lang: 'ja', class: (c ? 'is-typed' : '') + (isPending ? ' is-pending' : '') + (i === chars.length ? ' is-cursor' : '') }, c || ''));
        }
        void pendingShown;
      } else {
        for (let i = 0; i < L; i++) row.append(h('div.kg__tile'));
      }
      board.append(row);
    }
    kbd.setStates(ev.keys);
  }

  function say(text, kind = '') { status.textContent = text; status.className = 'kg__status' + (kind ? ' is-' + kind : ''); }
  function shake() { if (reducedMotion()) return; const row = board.querySelector(`[data-row="${guesses.length}"]`); if (row) { row.classList.remove('is-shake'); void row.offsetWidth; row.classList.add('is-shake'); } }

  async function submit() {
    if (finished || busy) return;
    const word = entry.kanaOnly();
    if (word == null || !word) { say('Faltan kana: terminá la sílaba (por ejemplo ka, shi, tsu).', 'warn'); shake(); sfx(app, 'almost'); return; }
    const chars = Array.from(word);
    if (chars.length !== L) { say(chars.length < L ? `Te faltan ${L - chars.length} kana.` : `Sobran ${chars.length - L} kana.`, 'warn'); shake(); sfx(app, 'almost'); return; }
    if (!chars.every((c) => KANA_SET.has(c))) { say('Solo kana, por favor.', 'warn'); shake(); return; }
    const hira = toHiragana(word);
    busy = true;
    guesses = [...guesses, hira];
    puzzle = { ...puzzle, guesses };
    save(puzzle);
    entry.clear();
    const idx = guesses.length - 1;
    if (!known.has(hira) && hira !== secret) { notes[idx] = true; note.textContent = `«${hira}» no es una palabra que hayas visto en el cuaderno, pero vale como intento.`; } else note.textContent = '';
    renderBoard(true);
    sfx(app, 'tap');
    const ev = evaluate(secret, guesses);
    await delay(reducedMotion() ? 40 : (L * 120 + 380) * app.pace);
    busy = false;
    if (ev.won) { finished = true; sfx(app, 'fanfare'); return end(true); }
    if (ev.over) { finished = true; sfx(app, 'wrong'); return end(false); }
    say(`Intento ${guesses.length + 1} de ${MAX_TRIES}`);
    renderBoard();
    paintMeaning();
  }

  async function end(won) {
    renderBoard();
    paintMeaning();
    kbd.el.classList.add('is-hidden');
    status.textContent = '';
    const r = await ctx.finish({ won, tries: guesses.length, word: item.id, variant: 'word', hinted });
    const furi = furiganaFor(app.state, item.id);
    const ex = exampleFor(content, seen, item.id, usableSentences);
    const exNode = ex ? h('div.kg__example', renderSentence({ ...ex, tokens: ex.tokens.map((t) => ({ ...t, furigana: t.v ? furiganaFor(app.state, t.v) : true })) }, { tappable: false }), h('p.kg__example-es', ex.es)) : null;
    const hasKanji = item.jp !== item.kana;
    endBox.append(resultCard({
      icon: won ? '🎉' : '🌙',
      title: won ? (guesses.length === 1 ? '¡A la primera!' : `¡Era esa! En ${guesses.length} de ${MAX_TRIES}`) : 'Hoy no salió, pero ahora la sabés',
      tone: won ? 'win' : 'soft',
      lines: [],
      extra: [
        h('div.kg__reveal', h('span.kg__reveal-word', { lang: 'ja' }, wordNode(item, furi)), hasKanji ? h('span.kg__reveal-read', { lang: 'ja' }, item.kana) : null, h('span.kg__reveal-es', item.es.join(', ')), listenButton(app.audio, [item.kana, item.jp])),
        exNode,
        resultNote(ctx, r),
      ],
      actions: resultActions(ctx),
    }));
    endBox.scrollIntoView && endBox.scrollIntoView({ block: 'nearest' });
  }

  if (result0.over) { finished = true; say(''); end(result0.won); } else { say(`Intento ${guesses.length + 1} de ${MAX_TRIES}`); renderBoard(); paintMeaning(); }
  return () => entry.destroy();
}

function resultNote(ctx, r) {
  if (!ctx.record) return h('p.dg-note', 'Partida de práctica: no cambia el récord del día.');
  return h('p.dg-note', r && r.recorded === false ? 'Hoy ya tenías tu partida anotada.' : r && r.isBest ? '¡Mejor marca! Quedó anotada en la sala.' : 'Anotado en la sala de descanso.');
}
function resultActions(ctx) {
  return [
    h('button.btn.btn--primary', { dataset: { act: 'back' }, on: { click: () => ctx.leave() } }, 'Volver a la sala'),
    h('button.btn.btn--secondary', { dataset: { act: 'again' }, on: { click: () => ctx.again() } }, 'Otra de práctica'),
  ];
}

// =========================================================================== simple variant
function playKana(host, ctx, puzzle, save) {
  const { app } = ctx;
  const content = app.content;
  const target = content.items[puzzle.id];
  const options = puzzle.options.map((id) => content.items[id]);
  let picks = puzzle.picks.slice();
  let finished = false;
  const status = h('p.kg__status', { 'aria-live': 'polite' });
  const grid = h('div.kk__opts');
  const end = h('div.kg__end');
  const card = h('div.kk__card', h('p.kk__eyebrow', 'Pista del ', h('span', { lang: 'ja' }, '店長')), h('p.kk__mn', target.mn), h('p.kk__ask', `¿Qué kana es? Tenés ${KANA_TRIES} intentos.`));
  host.append(h('div.kk', h('p.kg__hint', 'Todavía no conocés suficientes palabras de 3 a 5 kana: mientras tanto, adiviná qué kana se esconde detrás de este truco.'), card, status, grid), end);

  const btns = options.map((k, i) => {
    const b = h('button.kk__opt', { lang: 'ja', dataset: { idx: i }, on: { click: () => pick(i) } }, h('span.key-hint', { 'aria-hidden': 'true' }, String(i + 1)), h('span.kk__glyph', k.ch));
    grid.append(b);
    return b;
  });
  const onKey = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (document.querySelector('.sheet-backdrop')) return;
    if (e.key === 'Escape') { e.preventDefault(); ctx.leave(); return; }
    if (/^[1-4]$/.test(e.key) && !finished) { e.preventDefault(); pick(Number(e.key) - 1); }
  };
  document.addEventListener('keydown', onKey);

  function paint() {
    btns.forEach((b, i) => {
      const k = options[i];
      b.classList.toggle('is-wrong', picks.includes(k.id) && k.id !== target.id);
      b.classList.toggle('is-correct', finished && k.id === target.id);
      b.disabled = finished || picks.includes(k.id);
    });
    if (!finished) status.textContent = picks.length ? `Ahí no. Te quedan ${KANA_TRIES - picks.length}.` : '';
  }
  async function pick(i) {
    if (finished) return;
    const k = options[i];
    if (picks.includes(k.id)) return;
    picks = [...picks, k.id];
    puzzle = { ...puzzle, picks };
    save(puzzle);
    const won = k.id === target.id;
    sfx(app, won ? 'correct' : 'wrong');
    if (won || picks.length >= KANA_TRIES) { finished = true; paint(); await finishUp(won); } else paint();
  }
  async function finishUp(won) {
    status.textContent = '';
    const r = await ctx.finish({ won, tries: picks.length, word: target.id, variant: 'kana' });
    end.append(resultCard({
      icon: won ? '🎉' : '🌙', title: won ? '¡Ese era!' : 'Era otro, mirá',
      tone: won ? 'win' : 'soft',
      extra: [h('div.kg__reveal', h('span.kg__reveal-word', { lang: 'ja' }, target.ch), h('span.kg__reveal-read', target.ro), h('span.kg__reveal-es', target.mn), listenButton(app.audio, [target.ch])), resultNote(ctx, r),
        h('p.dg-note', 'El Kanji del día completo se abre cuando conozcas unas 30 palabras de 3 a 5 kana.')],
      actions: resultActions(ctx),
    }));
  }
  if (picks.length >= KANA_TRIES || picks.includes(target.id)) { finished = true; paint(); finishUp(picks.includes(target.id)); } else paint();
  return () => document.removeEventListener('keydown', onKey);
}
