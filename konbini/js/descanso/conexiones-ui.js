// Conexiones: sixteen (or nine) tiles, find the groups that go together.
import { h, clear, jpWord, reducedMotion } from '../ui/dom.js';
import { getPuzzle, setPuzzle, furiganaFor, hasKanji, MIN_CONEXIONES_FULL } from './common.js';
import { generateBoard, judgeSelection, tilePool } from './conexiones.js';
import { resultCard, sfx, delay } from './ui-common.js';

export const MAX_MISTAKES = 4;
const BAND = ['moon', 'mint', 'indigo', 'rose'];

/** ctx: { app, mode, record, rng, finish(result), leave(), again() } */
export function mountConexiones(host, ctx) {
  const { app } = ctx;
  const content = app.content;
  const seen = app.state.seen || {};
  const now = app.now();

  let puzzle = ctx.record ? getPuzzle(app.state, 'conexiones', now) : null;
  if (!puzzle) {
    const full = tilePool(content, seen).length >= MIN_CONEXIONES_FULL;
    let gen = null;
    if (full) gen = generateBoard(content, seen, ctx.rng, { size: 4 });
    if (!gen) gen = generateBoard(content, seen, ctx.rng, { size: 3 });
    if (!gen) {
      host.append(h('p.dg-empty', 'Todavía no se puede armar un tablero con lo que viste. Probá después de otro turno.'));
      return () => {};
    }
    puzzle = { board: gen.board, solved: [], mistakes: 0, tried: [], fallback: gen.fallback };
    if (ctx.record) app.commit(setPuzzle(app.state, 'conexiones', now, puzzle));
  }
  const board = puzzle.board;
  const N = board.size;
  let solved = puzzle.solved.slice();
  let mistakes = puzzle.mistakes;
  let tried = puzzle.tried.slice();
  let selected = [];
  let finished = false;
  let busy = false;
  let showEs = false;
  let assisted = !!puzzle.assisted;
  let order = board.ids.slice();
  const save = () => { puzzle = { ...puzzle, solved, mistakes, tried, assisted }; if (ctx.record) app.commit(setPuzzle(app.state, 'conexiones', app.now(), puzzle)); };

  const lives = h('div.cx__lives', { 'aria-live': 'polite' });
  const msg = h('p.cx__msg', { 'aria-live': 'polite' });
  const solvedEl = h('div.cx__solved');
  const grid = h('div.cx__grid', { style: { '--n': N } });
  const shuffleBtn = h('button.btn.btn--ghost.btn--sm', { dataset: { act: 'shuffle' }, on: { click: () => { if (finished) return; order = ctx.rng.shuffle(order); paintGrid(); } } }, '🔀 Mezclar');
  const esBtn = h('button.btn.btn--ghost.btn--sm', { dataset: { act: 'gloss' }, 'aria-pressed': 'false', on: { click: toggleGloss } }, '👁 Ver significados');
  const clearBtn = h('button.btn.btn--secondary', { dataset: { act: 'clear' }, on: { click: () => { selected = []; paintGrid(); } } }, 'Soltar');
  const goBtn = h('button.btn.btn--primary', { dataset: { act: 'submit' }, on: { click: () => submit() } }, 'Probar');
  const bar = h('div.cx__actions', clearBtn, goBtn);
  const endBox = h('div.cx__end');
  host.append(h('div.cx', h('p.cx__hint', N === 4 ? 'Dieciséis palabras, cuatro grupos de cuatro. Elegí las que van juntas.' : 'Nueve palabras, tres grupos de tres. Elegí las que van juntas.'),
    h('div.cx__tools', lives, h('span.grow'), shuffleBtn, esBtn), solvedEl, grid, msg, bar, endBox));

  const wordOf = (id) => content.items[id];
  const furi = (id) => furiganaFor(app.state, id);
  const sizeCls = (jp) => { const n = Array.from(jp).length; return n >= 6 ? 'is-xs' : n >= 4 ? 'is-sm' : ''; };

  function toggleGloss() {
    showEs = !showEs;
    if (showEs && !finished && !assisted && mistakes < MAX_MISTAKES) {
      assisted = true;
      save();
    }
    esBtn.setAttribute('aria-pressed', String(showEs));
    esBtn.textContent = showEs ? '👁 Ocultar significados' : '👁 Ver significados';
    if (!finished) paintGrid();
    paintSolved(finished ? unsolvedGroups() : []);
  }

  const unsolvedGroups = () => board.groups.map((_, i) => i).filter((i) => !solved.includes(i));

  function tileNode(id) {
    const w = wordOf(id);
    return [h('span.cx-tile__jp', { lang: 'ja' }, jpWord(w.jp, w.kana, { furigana: hasKanji(w.jp) && furi(id) })), showEs ? h('span.cx-tile__es', (w.es || [])[0]) : null];
  }

  function paintLives() {
    clear(lives);
    lives.append(h('span.cx__lives-label', 'Te quedan'));
    for (let i = 0; i < MAX_MISTAKES; i++) lives.append(h('i.cx__life', { class: i >= MAX_MISTAKES - mistakes ? 'is-lost' : '', 'aria-hidden': 'true' }));
    lives.setAttribute('aria-label', `Errores: ${mistakes} de ${MAX_MISTAKES}`);
  }

  function paintSolved(extraIdx) {
    clear(solvedEl);
    const idxs = solved.concat(extraIdx || []);
    idxs.forEach((gi) => {
      const g = board.groups[gi];
      solvedEl.append(h('div.cx-band', { dataset: { band: BAND[gi % BAND.length] }, class: (extraIdx && extraIdx.includes(gi) ? 'is-missed' : '') },
        h('p.cx-band__label', g.label),
        h('p.cx-band__words', { lang: 'ja' }, g.ids.map((id) => h('span.cx-band__w', { lang: 'ja' }, jpWord(wordOf(id).jp, wordOf(id).kana, { furigana: hasKanji(wordOf(id).jp) && furi(id) }), showEs ? h('small', ` ${(wordOf(id).es || [])[0]}`) : null)))));
    });
  }

  function remaining() { const solvedIds = new Set(solved.flatMap((gi) => board.groups[gi].ids)); return order.filter((id) => !solvedIds.has(id)); }

  function paintGrid(wrongSel) {
    clear(grid);
    const rem = remaining();
    rem.forEach((id, i) => {
      const on = selected.includes(id);
      grid.append(h('button.cx-tile', { class: sizeCls(wordOf(id).jp) + (on ? ' is-selected' : '') + (wrongSel && wrongSel.includes(id) ? ' is-wrong' : ''), dataset: { id }, 'aria-pressed': String(on),
        on: { click: () => toggle(id) } }, i < 9 ? h('span.key-hint', { 'aria-hidden': 'true' }, String(i + 1)) : null, tileNode(id)));
    });
    goBtn.textContent = `Probar (${selected.length}/${N})`;
    goBtn.disabled = selected.length !== N || finished || busy;
    clearBtn.disabled = !selected.length || finished || busy;
    shuffleBtn.disabled = finished;
    paintLives();
  }

  function toggle(id) {
    if (finished || busy) return;
    if (selected.includes(id)) selected = selected.filter((x) => x !== id);
    else if (selected.length < N) selected = [...selected, id];
    else { msg.textContent = `Ya elegiste ${N}: soltá alguna o probá.`; return; }
    msg.textContent = '';
    sfx(app, 'tap');
    paintGrid();
  }

  async function submit() {
    if (finished || busy || selected.length !== N) return;
    const key = selected.slice().sort().join('|');
    if (tried.includes(key)) { msg.textContent = 'Ese grupo ya lo probaste.'; sfx(app, 'almost'); return; }
    const j = judgeSelection(board, selected);
    busy = true;
    if (j.full) {
      const gi = board.groups.indexOf(j.full);
      solved = [...solved, gi];
      selected = [];
      msg.textContent = '';
      save();
      sfx(app, 'correct');
      paintSolved();
      paintGrid();
      busy = false;
      if (solved.length === N) { finished = true; sfx(app, 'fanfare'); await end(true); }
      return;
    }
    mistakes++;
    tried = [...tried, key];
    const wrongSel = selected.slice();
    save();
    msg.textContent = j.best === N - 1 ? 'Casi: a una le toca otro grupo.' : 'Esas no van juntas.';
    sfx(app, 'wrong');
    paintGrid(wrongSel);
    if (!reducedMotion()) await delay(520 * app.pace);
    selected = [];
    busy = false;
    if (mistakes >= MAX_MISTAKES) { finished = true; await end(false); return; }
    paintGrid();
  }

  async function end(won) {
    paintSolved(unsolvedGroups());
    paintGrid();
    clear(grid);
    bar.classList.add('is-hidden');
    shuffleBtn.classList.add('is-hidden');
    msg.textContent = '';
    const r = await ctx.finish({ won, mistakes, size: N, groups: solved.length, assisted });
    endBox.append(resultCard({
      icon: won ? '🎉' : '🌙',
      title: won ? (mistakes === 0 ? '¡Sin un solo error!' : `¡Armaste todo! ${mistakes} ${mistakes === 1 ? 'error' : 'errores'}`) : 'Se acabaron los errores',
      tone: won ? 'win' : 'soft',
      lines: [h('p.cx__assist', assisted ? 'Con ayuda' : 'Sin ayuda'),
        won ? 'Todos los grupos están en su lugar.' : `Armaste ${solved.length} de ${N} grupos. Los demás quedaron a la vista: mirá cómo se conectaban.`],
      extra: [h('p.dg-note', ctx.record ? (r && r.recorded === false ? 'Hoy ya tenías tu partida anotada.' : r && r.isBest ? '¡Mejor marca! Quedó anotada en la sala.' : 'Anotado en la sala de descanso.') : 'Partida de práctica: no cambia el récord del día.')],
      actions: [
        h('button.btn.btn--primary', { dataset: { act: 'back' }, on: { click: () => ctx.leave() } }, 'Volver a la sala'),
        h('button.btn.btn--secondary', { dataset: { act: 'again' }, on: { click: () => ctx.again() } }, 'Otro tablero de práctica'),
      ],
    }));
  }

  const onKey = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (document.querySelector('.sheet-backdrop')) return;
    if (e.key === 'Escape') { e.preventDefault(); ctx.leave(); return; }
    if (finished) return;
    if (e.key === 'Enter') { if (e.target?.closest?.('button, a')) return; e.preventDefault(); submit(); return; }
    if (e.key === 'Backspace') { e.preventDefault(); selected = []; paintGrid(); return; }
    if (/^[1-9]$/.test(e.key)) { const id = remaining()[Number(e.key) - 1]; if (id) { e.preventDefault(); toggle(id); } }
  };
  document.addEventListener('keydown', onKey);

  paintSolved();
  if (solved.length === N || mistakes >= MAX_MISTAKES) { finished = true; end(solved.length === N); } else paintGrid();
  return () => document.removeEventListener('keydown', onKey);
}
