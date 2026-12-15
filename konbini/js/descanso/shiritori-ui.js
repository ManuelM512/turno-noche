// Shiritori against 店長: each word starts with the last kana of the previous one.
import { h, clear, jpWord, avatar, reducedMotion } from '../ui/dom.js';
import { hasKanji, furiganaFor } from './common.js';
import { buildDict, newGame, judgeWord, playWord, tenchoMove, tenchoOpen, hintFor, chainLength, lastKana, MAX_ENTRY_KANA } from './shiritori.js';
import { kanaKeyboard, createEntry, listenButton, resultCard, sfx, delay } from './ui-common.js';

const WHY = {
  empty: 'Escribí una palabra.',
  'no-kana': 'Tiene que estar en kana: tocá las teclas o escribila en romaji.',
  short: 'Tiene que tener al menos dos kana.',
  repeat: 'Esa ya salió en la cadena.',
  unknown: 'Esa no la tengo ni en el cuaderno: probá otra.',
};

export function mountShiritori(host, ctx) {
  const { app } = ctx;
  const content = app.content;
  const seen = app.state.seen || {};
  const dict = buildDict(content, seen);
  const rng = ctx.rng;
  let game = newGame();
  let hints = 3;
  let busy = true;
  let finished = false;
  let giveUpLine = null;

  const chainEl = h('div.sh__chain', { role: 'log', 'aria-live': 'polite', 'aria-label': 'Cadena de palabras' });
  const needEl = h('p.sh__need');
  const latest = h('div.sh__latest');
  const status = h('div.sh__status', latest, needEl);
  const field = h('div.sh__field', { lang: 'ja', 'aria-label': 'Tu palabra' });
  const msg = h('p.sh__msg', { 'aria-live': 'polite' });
  const hintBtn = h('button.btn.btn--ghost.btn--sm', { dataset: { act: 'hint' }, on: { click: () => hint() } }, '💡 Pista (3)');
  const quitBtn = h('button.btn.btn--ghost.btn--sm', { dataset: { act: 'quit' }, on: { click: () => quit() } }, '🏳️ Me rindo');
  const kbd = kanaKeyboard({ onKey: (c) => { if (!busy && !finished) entry.push(c); }, onDelete: () => { if (!busy && !finished) entry.back(); }, onEnter: () => submit(), enterLabel: 'Decir', enterId: 'say' });
  const endBox = h('div.sh__end');
  const play = h('div.sh__play', status, field, msg, h('div.sh__tools', hintBtn, h('span.grow'), quitBtn), kbd.el);
  const root = h('div.sh', h('p.sh__hint', 'Cada palabra empieza con la última kana de la anterior. Si termina en ', h('span', { lang: 'ja' }, 'ん'), ', perdés.'), chainEl, play, endBox);
  host.append(root);

  const entry = createEntry({ max: MAX_ENTRY_KANA, onChange: paintField, onEnter: () => submit(), onEscape: () => ctx.leave(), active: () => !finished });

  function paintField() {
    clear(field);
    const v = entry.value();
    if (!v) field.append(h('span.sh__placeholder', '…'));
    else field.append(h('span.sh__typed', v), h('span.sh__cursor', { 'aria-hidden': 'true' }));
  }

  function wordNodeFor(w) {
    const item = w.itemId ? content.items[w.itemId] : null;
    const seenIt = item && seen[item.id];
    if (item && seenIt) {
      const hk = hasKanji(item.jp);
      return [h('span.sh-word__jp', { lang: 'ja' }, jpWord(item.jp, item.kana, { furigana: hk && furiganaFor(app.state, item.id) })), h('span.sh-word__es', item.es[0])];
    }
    return [h('span.sh-word__jp', { lang: 'ja' }, w.key), w.provisional ? h('span.sh-word__es.is-prov', 'no la tengo en el cuaderno, pero te la creo') : null];
  }

  function speakWord(w) {
    if (w.who === 'you') return null;
    const item = content.items[w.itemId];
    return listenButton(app.audio, [item?.kana, w.key, item?.jp], { compact: true });
  }

  function paintChain(typing) {
    clear(chainEl);
    game.words.forEach((w, i) => {
      const you = w.who === 'you';
      const last = i === game.words.length - 1;
      chainEl.append(h('div.sh-line', { class: you ? 'is-you' : '' },
        you ? null : h('span.sh-line__who', avatar('c:tencho', 'sm')),
        h('div.sh-word', { class: (you ? 'sh-word--you ' : 'sh-word--tencho ') + (last ? 'is-last' : '') }, h('span.sh-word__n', String(i + 1)), h('div.sh-word__body', wordNodeFor(w)), speakWord(w))));
    });
    if (giveUpLine) chainEl.append(h('div.sh-line', h('span.sh-line__who', avatar('c:tencho', 'sm')), h('div.sh-word.sh-word--tencho.is-say', h('span.sh-word__es.is-say', giveUpLine))));
    if (typing) chainEl.append(h('div.sh-line', h('span.sh-line__who', avatar('c:tencho', 'sm')), h('div.sh-word.sh-word--tencho.is-typing', h('span.typing', h('i'), h('i'), h('i')))));
    chainEl.scrollTop = chainEl.scrollHeight;
  }

  function paintNeed() {
    clear(needEl);
    clear(latest);
    if (finished) return;
    const last = game.words.at(-1);
    if (last) latest.append(last.who === 'you' ? h('span.sh__who', 'Vos') : h('span.sh__who', { lang: 'ja' }, '店長'),
      h('div.sh-word__body', wordNodeFor(last)), speakWord(last));
    if (!busy && game.needed) needEl.append('Te toca con ', h('span.sh__kana', { lang: 'ja' }, game.needed), ` · cadena de ${chainLength(game)}`);
    else needEl.append(h('span', { lang: 'ja' }, '店長'), ' está pensando…');
    hintBtn.textContent = `💡 Pista (${hints})`;
    hintBtn.disabled = hints <= 0 || busy || finished;
    quitBtn.disabled = finished;
  }

  async function tencho(first) {
    busy = true;
    paintChain(true); paintNeed(); kbd.setEnabled(false);
    await delay((reducedMotion() ? 200 : 750) * app.pace);
    if (finished) return;
    const mv = first ? tenchoOpen(dict, rng) : tenchoMove(dict, game, rng);
    if (!mv || mv.giveUp) {
      giveUpLine = mv && mv.why === 'duda' ? 'Mmm… se me fue la palabra. ¡Esta te la dejo!' : `Mmm… con 「${game.needed}」 no se me ocurre ninguna.`;
      game = { ...game, over: true, outcome: 'win' };
      return end('win');
    }
    game = playWord(game, { key: mv.key, kind: 'course', item: mv.item, endsN: false }, 'tencho');
    sfx(app, 'tap');
    busy = false;
    kbd.setEnabled(true);
    paintChain(); paintNeed(); paintField();
    msg.textContent = '';
    root.classList.toggle('has-moves', game.words.length > 1);
  }

  function submit() {
    if (finished || busy) return;
    const word = entry.kanaOnly();
    const v = judgeWord(dict, game, word == null ? entry.value() : word);
    if (!v.ok) {
      msg.textContent = v.reason === 'wrong-start' ? `Tiene que empezar con 「${game.needed}」.` : (WHY[v.reason] || 'Probá otra.');
      sfx(app, 'almost');
      if (!reducedMotion()) { field.classList.remove('is-shake'); void field.offsetWidth; field.classList.add('is-shake'); }
      return;
    }
    game = playWord(game, v, 'you');
    entry.clear();
    sfx(app, v.kind === 'provisional' ? 'almost' : 'correct');
    msg.textContent = v.kind === 'provisional' ? `No la tengo en el cuaderno, pero te la creo (${game.provisional} de 2).` : '';
    paintChain();
    if (v.endsN) { return end('lose'); }
    tencho(false);
  }

  function hint() {
    if (finished || busy || hints <= 0) return;
    const hnt = hintFor(dict, game, rng);
    if (!hnt) { msg.textContent = 'Mmm, de las que ya viste no se me ocurre ninguna. ¡Probá con otra que conozcas!'; return; }
    hints--;
    const len = Array.from(hnt.key).length;
    msg.textContent = `Una que ya viste: empieza con 「${hnt.first}」, tiene ${len} kana y significa «${hnt.item.es[0]}».`;
    paintNeed();
  }

  function quit() { if (finished) return; game = { ...game, over: true, outcome: 'quit' }; end('quit'); }

  async function end(outcome) {
    finished = true; busy = true;
    paintChain(); paintNeed();
    play.classList.add('is-hidden');
    const chain = chainLength(game);
    sfx(app, outcome === 'win' ? 'fanfare' : outcome === 'lose' ? 'wrong' : 'tap');
    const r = await ctx.finish({ chain, outcome });
    const best = app.state.meta.descanso && app.state.meta.descanso.best && app.state.meta.descanso.best.shiritori;
    const title = outcome === 'win' ? '¡Ganaste! 店長 se quedó sin palabras' : outcome === 'lose' ? 'Terminó en ん: ahí se corta' : 'Cadena cerrada';
    endBox.append(resultCard({
      icon: outcome === 'win' ? '🎉' : '🔗', title,
      tone: outcome === 'win' ? 'win' : 'soft',
      lines: [chain === 1 ? 'La cadena quedó en 1 palabra.' : `La cadena quedó en ${chain} palabras.`,
        r && r.isBest ? '¡Es tu cadena más larga!' : best ? `Tu más larga: ${best.chain}.` : ''].filter(Boolean),
      extra: [h('p.dg-note', ctx.record ? (r && r.recorded === false ? 'Hoy ya tenías tu partida anotada.' : 'Anotado en la sala de descanso.') : 'Partida de práctica: no cambia el récord del día.')],
      actions: [
        h('button.btn.btn--primary', { dataset: { act: 'back' }, on: { click: () => ctx.leave() } }, 'Volver a la sala'),
        h('button.btn.btn--secondary', { dataset: { act: 'again' }, on: { click: () => ctx.again() } }, 'Otra de práctica'),
      ],
    }));
    void lastKana;
  }

  paintField();
  tencho(true);
  return () => { entry.destroy(); finished = true; };
}
