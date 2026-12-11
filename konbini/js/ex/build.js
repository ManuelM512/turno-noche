// build: put together what YOU answer the customer, tile by tile (tap to place, tap to take back).
import { h, sayLine } from './common.js';
import { reducedMotion } from '../ui/dom.js';

export const id = 'build';
export const canRun = () => true;

/** FLIP: animate an element from its old rect to where it is now. */
function flip(el, from) {
  if (reducedMotion() || !from) return;
  const to = el.getBoundingClientRect();
  const dx = from.left - to.left;
  const dy = from.top - to.top;
  if (!dx && !dy) return;
  el.animate([{ transform: `translate(${dx}px, ${dy}px) scale(1.04)` }, { transform: 'none' }],
    { duration: 260, easing: 'cubic-bezier(.34,1.56,.64,1)' });
}

export function render(el, task, api) {
  const d = task.data;
  return new Promise((resolve) => {
    let hintUsed = false;
    let done = false;
    const placed = [];          // keys in line order
    const line = h('div.tray__line', { dataset: { empty: 'Tocá las fichas en orden…' }, 'aria-label': 'Tu respuesta' });
    const pool = h('div.tray__pool');
    const tiles = new Map();
    const ghosts = new Map();
    for (const c of d.chunks) {
      const t = h('button.tile', { lang: 'ja', dataset: { key: c.key }, on: { click: () => toggle(c.key) } }, c.text);
      const g = h('span.tile.is-ghost', { 'aria-hidden': 'true', lang: 'ja' }, c.text);
      g.hidden = true;
      tiles.set(c.key, t); ghosts.set(c.key, g);
      pool.append(g, t);
    }
    const tray = h('div.tray', h('p.tray__prompt', 'Respondele: ', h('q', d.es)), line, pool);
    el.append(sayLine(api.who, h('p.say-text', 'Te mira esperando tu respuesta…'), {}), h('div.counter', tray));
    const bar = api.bar({ label: 'Decir', submit, enabled: false, hint: () => hint(), hintLabel: 'Pista' });

    function toggle(key) {
      if (done) return;
      const t = tiles.get(key);
      const from = t.getBoundingClientRect();
      const i = placed.indexOf(key);
      if (i >= 0) {
        if (t.classList.contains('is-locked')) return;
        placed.splice(i, 1);
        ghosts.get(key).replaceWith(t);
        pool.append(ghosts.get(key)); ghosts.get(key).hidden = true;
        t.classList.remove('is-placed');
      } else {
        placed.push(key);
        const g = ghosts.get(key);
        t.replaceWith(g); g.hidden = false;
        line.append(t);
        t.classList.add('is-placed');
      }
      flip(t, from);
      api.sfx('place');
      bar.setEnabled(placed.length === d.chunks.length);
    }
    function hint() {
      const first = d.answer[0];
      if (placed[0] === first) return;
      // take everything back, then place the first chunk and lock it
      for (const k of placed.slice()) toggle(k);
      toggle(first);
      tiles.get(first).classList.add('is-locked');
      hintUsed = true;
      bar.hideHint();
    }
    function submit() {
      if (done || placed.length !== d.chunks.length) return;
      done = true;
      const textOf = (k) => d.chunks.find((c) => c.key === k).text;
      const said = placed.map(textOf).join('');
      const correct = d.acceptedText.includes(said);
      line.classList.add(correct ? 'is-correct' : 'is-wrong');
      placed.forEach((k, i) => {
        const t = tiles.get(k);
        t.disabled = true;
        t.classList.add(correct || d.answer[i] === k ? 'is-correct' : 'is-wrong');
      });
      for (const t of tiles.values()) t.disabled = true;
      resolve({ correct, ms: api.elapsed(), hintUsed, firstTry: true, given: said, sfx: correct ? 'stamp' : null });
    }
    api.keys((n) => { const c = [...tiles.keys()].filter((k) => !placed.includes(k))[n - 1]; if (c != null) toggle(c); });
  });
}

export default { id, canRun, render };
