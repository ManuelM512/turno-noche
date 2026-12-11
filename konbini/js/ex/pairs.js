// pairs: restock the shelf — match 5 boxes (Japanese) with 5 price tags (meaning / romaji).
// Tap a box, then its tag (either order). Only the task's target pair is scored.
import { h, sayLine, jpText } from './common.js';

export const id = 'pairs';
export const canRun = () => true;

export function render(el, task, api) {
  const d = task.data;
  return new Promise((resolve) => {
    let selBox = null;
    let selTag = null;
    let matched = 0;
    const targets = new Set(d.targets && d.targets.length ? d.targets : [d.target]);
    const missed = new Set();
    let misses = 0;
    const boxes = d.left.map((o, i) => h('button.box', { dataset: { key: o.key, side: 'l', idx: i }, lang: 'ja', on: { click: () => tap('l', i) } }, jpText(o)));
    const tags = d.right.map((o, i) => h('button.tag', { dataset: { key: o.key, side: 'r', idx: i }, class: d.rightKind === 'romaji' ? 'mono' : '', on: { click: () => tap('r', i) } }, o.text));
    const count = h('span.shelf__count', `0 / ${boxes.length}`);
    const shelf = h('div.shelf',
      h('div.shelf__head', h('span', 'Cajas'), count, h('span', d.rightKind === 'romaji' ? 'Carteles' : 'Etiquetas')),
      h('div.shelf__cols', h('div.shelf__col', boxes), h('div.shelf__col', tags)));
    const msg = task.phase === 'batch' ? 'Acomodemos lo que acabás de aprender: cada etiqueta con su caja.'
      : task.phase === 'review-pairs' ? 'Estos productos están al 半額: reponelos con su etiqueta antes de que se pongan feos.'
      : 'Llegó el camión. Poné cada etiqueta con su caja, así reponemos la góndola.';
    const line = sayLine(api.who, h('p.say-text', msg));
    el.append(line, h('div.counter', shelf));
    const bar = api.bar({ label: 'Reponé las cajas', submit: () => {}, enabled: false });

    function tap(side, i) {
      const btn = side === 'l' ? boxes[i] : tags[i];
      if (!btn || btn.classList.contains('is-matched')) return;
      api.sfx('tap');
      if (side === 'l') { selBox = selBox === i ? null : i; } else { selTag = selTag === i ? null : i; }
      boxes.forEach((b, j) => b.classList.toggle('is-selected', j === selBox));
      tags.forEach((b, j) => b.classList.toggle('is-selected', j === selTag));
      if (selBox != null && selTag != null) check();
    }
    function check() {
      const b = boxes[selBox];
      const t = tags[selTag];
      b.classList.remove('is-selected'); t.classList.remove('is-selected');
      if (b.dataset.key === t.dataset.key) {
        b.classList.add('is-matched'); t.classList.add('is-matched');
        b.disabled = true; t.disabled = true;
        matched++;
        count.textContent = `${matched} / ${boxes.length}`;
        api.sfx('place');
        if (matched === boxes.length) finish();
      } else {
        misses++;
        for (const k of [b.dataset.key, t.dataset.key]) if (targets.has(k)) missed.add(k);
        api.sfx('almost');
        b.classList.add('is-wrong'); t.classList.add('is-wrong');
        setTimeout(() => { b.classList.remove('is-wrong'); t.classList.remove('is-wrong'); }, 650 * api.pace);
      }
      selBox = null; selTag = null;
    }
    function finish() {
      bar.setLabel('¡Góndola lista!');
      const correct = missed.size === 0;
      for (const x of boxes) if (missed.has(x.dataset.key)) x.classList.add('is-target');
      setTimeout(() => resolve({ correct, ms: api.elapsed(), hintUsed: false, firstTry: true, missed: [...missed], given: misses ? `${misses} ${misses === 1 ? 'cruce' : 'cruces'}` : 'sin errores', sfx: 'place' }), 380 * api.pace);
    }
    // keys: 1-5 pick a box, then 1-5 pick a tag
    api.keys((n) => {
      const i = n - 1;
      if (selBox == null) { const free = boxes.map((b, j) => j).filter((j) => !boxes[j].classList.contains('is-matched')); if (free.includes(i)) tap('l', i); }
      else tap('r', i);
    });
  });
}

export default { id, canRun, render };
