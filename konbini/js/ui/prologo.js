// Prólogo: a 40-second scripted scene before the first turn. 店長 shows two shelf labels (す, し), a
// customer says «すし？» and the player picks the right tray by reading it. Not part of the engine:
// it writes nothing to the spaced-repetition state. Skippable ("Saltar").
import { moraPattern, playMoraRhythm } from '../core/audio.js';
import { h, clear, sayLine } from './dom.js';

const TRAYS = [
  { jp: 'いか', price: 280, name: 'calamar' },
  { jp: 'すし', price: 350, name: 'sushi', right: true },
  { jp: 'さけ', price: 190, name: 'salmón' },
];
const LABELS = ['k:す', 'k:し'];
const FALLBACK = { 'k:す': { ch: 'す', ro: 'su', mn: '' }, 'k:し': { ch: 'し', ro: 'shi', mn: '' } };

/**
 * Play the prologue inside `root` (its content is replaced). opts: { onDone(), onSkip() }.
 * Returns a cleanup function.
 */
export function playPrologue(root, app, { onDone, onSkip }) {
  let alive = true;
  let keyHandler = null;
  const timers = new Set();
  const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); if (alive) fn(); }, ms * app.pace); timers.add(t); };
  const kana = (id) => ({ ...FALLBACK[id], ...((app.content.items && app.content.items[id]) || {}) });

  const stage = h('div.pr__stage', { 'aria-live': 'polite' });
  const foot = h('div.pr__foot');
  const skip = h('button.pr__skip', { type: 'button', dataset: { act: 'skip' }, on: { click: () => finish(onSkip) } }, 'Saltar');
  const scene = h('section.pr', { dataset: { beat: '1' } },
    h('img.pr__bg', { src: 'img/mostrador.webp', alt: '', 'aria-hidden': 'true', decoding: 'async' }),
    h('div.pr__scrim', { 'aria-hidden': 'true' }),
    h('div.pr__top', h('span.pr__tag', 'Antes de abrir'), skip),
    stage, foot);
  clear(root).append(scene);

  function finish(cb) {
    if (!alive) return;
    cleanup();
    cb && cb();
  }
  function cleanup() {
    alive = false;
    for (const t of timers) clearTimeout(t);
    timers.clear();
    if (keyHandler) document.removeEventListener('keydown', keyHandler);
    keyHandler = null;
  }
  const setKeys = (fn) => {
    if (keyHandler) document.removeEventListener('keydown', keyHandler);
    keyHandler = fn ? (e) => { if (alive && !e.ctrlKey && !e.metaKey && !e.altKey) fn(e); } : null;
    if (keyHandler) document.addEventListener('keydown', keyHandler);
  };
  const go = (label, fn, id) => {
    const b = h('button.btn.btn--primary.btn--lg.btn--block', { type: 'button', dataset: { act: id || 'next' }, on: { click: fn } }, label);
    clear(foot).append(b);
    try { b.focus({ preventScroll: true }); } catch { /* ignore */ }
    return b;
  };
  const mori = (text) => sayLine('c:tencho', h('p.say-text', text), { size: 'lg', cls: 'pr__say' });
  const customer = (children) => h('div.say.pr__say', h('span.avatar.avatar--lg', { style: { '--c': '#8fb8e8' }, 'aria-hidden': 'true' }, '🧑'),
    h('div.say__body', h('span.say__name', 'Cliente'), h('div.bubble', children)));

  /** Say a kana: the voice if there is one, the mora rhythm otherwise. */
  function sound(ch) {
    try { app.audio.unlockAudio(); } catch { /* ignore */ }
    if (app.caps.voice && app.audio.canSay(ch)) { app.audio.speak(ch); return; }
    if (moraPattern(ch).length) { try { playMoraRhythm(ch, { tempo: 130 }); } catch { /* ignore */ } }
  }
  const ping = (el) => { el.classList.add('is-on'); later(() => el.classList.remove('is-on'), 700); };

  function labelCard(id, i, { mini = false } = {}) {
    const k = kana(id);
    const b = h('button.pr-label', { type: 'button', class: mini ? 'pr-label--mini' : '', dataset: { kana: k.ch }, 'aria-label': `Etiqueta ${k.ch}, se lee ${k.ro}. Tocá para escucharla.`,
      on: { click: () => { sound(k.ch); ping(b); b.classList.add('is-heard'); } } },
    h('span.pr-label__glyph', { lang: 'ja' }, k.ch),
    h('span.pr-label__ro', k.ro, h('span.pr-label__spk', { 'aria-hidden': 'true' }, ' 🔊')),
    mini ? null : h('span.pr-label__mn', k.mn || ''));
    return b;
  }

  // ---- beat 1: two labels
  function beat1() {
    scene.dataset.beat = '1';
    clear(stage).append(mori('Antes de abrir, dos letras.'),
      h('div.pr-labels', LABELS.map((id, i) => labelCard(id, i))),
      h('p.pr__hint', 'Tocá cada etiqueta para escucharla.'));
    go('Ya las vi', beat2);
    setKeys((e) => {
      if (e.key === '1' || e.key === '2') { const b = stage.querySelectorAll('.pr-label')[Number(e.key) - 1]; if (b) b.click(); }
      else if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); beat2(); }
    });
  }

  // ---- beat 2: the customer and three trays
  function beat2() {
    scene.dataset.beat = '2';
    try { app.audio.sfx('chime'); } catch { /* ignore */ }
    let misses = 0;
    let done = false;
    let pending = -1;
    const moriBox = h('div.pr__mori');
    const reminder = h('div.pr-remind', { hidden: true }, LABELS.map((id, i) => labelCard(id, i, { mini: true })));
    const trays = h('div.pr-trays', { role: 'group', 'aria-label': 'Bandejas' }, TRAYS.map((t, i) => h('button.pr-tray', { type: 'button', dataset: { idx: String(i), tray: t.jp },
      'aria-label': `Bandeja ${i + 1}: ${t.jp}, ${t.price} yenes`, on: { click: () => choose(i) } },
    h('span.pr-tray__n', { 'aria-hidden': 'true' }, String(i + 1)),
    h('span.pr-tray__jp', { lang: 'ja' }, t.jp),
    h('span.pr-tray__price', `${t.price} yenes`))));
    const cust = customer(h('p.pr__ask', { lang: 'ja' }, 'すし？'));
    clear(stage).append(cust, moriBox, reminder, trays, h('p.pr__hint', 'Elegí la bandeja del cliente (tocá, o teclas 1 a 3).'));
    clear(foot);
    const btns = [...trays.children];
    const select = (i) => { pending = i; btns.forEach((b, j) => b.classList.toggle('is-selected', j === i)); try { btns[i].focus({ preventScroll: true }); } catch { /* ignore */ } };
    function choose(i) {
      if (done || btns[i].disabled) return;
      const t = TRAYS[i];
      if (t.right) {
        done = true;
        btns.forEach((b, j) => { b.disabled = true; b.classList.remove('is-selected', 'is-glow'); b.classList.add(j === i ? 'is-correct' : 'is-dimmed'); });
        try { app.audio.sfx('correct'); } catch { /* ignore */ }
        reminder.hidden = true;
        stage.querySelector('.pr__hint').hidden = true;
        clear(moriBox).append(mori('Listo: acabás de leer japonés de verdad. すし.'));
        cust.querySelector('.pr__ask').textContent = 'ありがとう。';
        later(() => { try { app.audio.sfx('coin'); } catch { /* ignore */ } }, 350);
        go('Seguir', beat3);
        setKeys((e) => { if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); beat3(); } });
        return;
      }
      misses++;
      btns[i].disabled = true;
      btns[i].classList.remove('is-selected');
      btns[i].classList.add('is-wrong');
      pending = -1;
      try { app.audio.sfx('almost'); } catch { /* ignore */ }
      reminder.hidden = false;
      clear(moriBox).append(mori(misses >= 2 ? 'Mirá las etiquetas: す… し… Fijate en la del medio.' : 'Mirá las etiquetas: す… し…'));
      if (misses >= 2) btns.forEach((b, j) => { if (TRAYS[j].right) b.classList.add('is-glow'); });
      const next = btns.find((b) => !b.disabled);
      if (next) try { next.focus({ preventScroll: true }); } catch { /* ignore */ }
    }
    setKeys((e) => {
      if (done) return;
      if (e.key >= '1' && e.key <= '3') { const i = Number(e.key) - 1; if (!btns[i].disabled) select(i); }
      else if (e.key === 'Enter' && pending >= 0 && !(e.target instanceof HTMLButtonElement && e.target.classList.contains('pr-tray'))) { e.preventDefault(); choose(pending); }
    });
  }

  // ---- beat 3: the promise
  function beat3() {
    scene.dataset.beat = '3';
    clear(stage).append(mori('Cada noche vas a poder leer un poco más del local. Empecemos por los carteles.'),
      h('div.pr-sign', h('span.pr-sign__jp', { lang: 'ja' }, 'すし'), h('span.pr-sign__es', 'Ya lo leíste vos')));
    go('Abrir el primer turno', () => finish(onDone), 'open');
    setKeys((e) => { if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); finish(onDone); } });
  }

  beat1();
  return cleanup;
}
