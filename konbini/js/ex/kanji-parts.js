// kanji-parts: the magnet board in the shop window — put each part of the kanji in its place.
// Tap a magnet, then the zone (tap a filled zone to take the magnet back).
import { h, sayLine } from './common.js';

export const id = 'kanji-parts';
export const canRun = () => true;

const SLOT_ES = { whole: 'acá', left: 'izquierda', right: 'derecha', middle: 'medio', top: 'arriba', bottom: 'abajo', outer: 'afuera', inner: 'adentro' };

// Can the available fonts draw this glyph? Compare it on a canvas against a surely-missing one.
const glyphCache = new Map();
const FONT = '48px "Yu Gothic", "Yu Gothic UI", Meiryo, "Hiragino Sans", "Noto Sans JP", "MS Gothic", sans-serif';
function pixels(ctx, ch) {
  ctx.clearRect(0, 0, 64, 64);
  ctx.fillText(ch, 8, 52);
  return ctx.getImageData(0, 0, 64, 64).data;
}
export function canRender(ch) {
  if (glyphCache.has(ch)) return glyphCache.get(ch);
  let ok = true;
  try {
    const cv = document.createElement('canvas');
    cv.width = 64; cv.height = 64;
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    ctx.font = FONT;
    const a = pixels(ctx, ch);
    const b = pixels(ctx, '\u{10FFFD}');
    let same = true;
    let ink = false;
    for (let i = 3; i < a.length; i += 4) { if (a[i] !== b[i]) same = false; if (a[i]) ink = true; }
    ok = ink && !same;
  } catch { ok = true; }
  glyphCache.set(ch, ok);
  return ok;
}

/** Single mode: the whole character is one magnet among a few lookalike pieces. */
function singleData(d) {
  const others = d.parts.filter((p) => p.p !== d.kanji && Array.from(p.p).length === 1 && canRender(p.p)).slice(0, 2);
  return {
    ...d, layout: 'single', slots: ['whole'],
    parts: [{ key: 'k', p: d.kanji, es: d.es }, ...others.map((p, i) => ({ ...p, key: 'o' + i }))].sort((a, b) => (a.key < b.key ? 1 : -1)),
    answer: ['k'], single: true,
  };
}

export function render(el, task, api) {
  let d = task.data;
  const bad = d.slots.length < 2 || d.layout === 'single' || d.parts.some((p) => !canRender(p.p));
  if (bad) d = singleData(d);
  return new Promise((resolve) => {
    let sel = null;
    let done = false;
    let hintUsed = false;
    const filled = d.slots.map(() => null);   // part key per slot
    const magnets = new Map();
    const tray = h('div.magnet-tray');
    d.parts.forEach((p, i) => {
      const m = h('button.magnet', { class: 'magnet--' + ((i % 4) + 1), lang: 'ja', dataset: { key: p.key }, 'aria-label': `${p.p}${p.es ? ' (' + p.es + ')' : ''}`,
        on: { click: (e) => { e.stopPropagation(); tapMagnet(p.key); } } }, p.p);
      const wrap = h('div.magnet-wrap', { dataset: { key: p.key } }, m, h('span.magnet__es', p.es || ''));
      magnets.set(p.key, { m, wrap, p });
      tray.append(wrap);
    });
    const n = d.slots.length;
    const board = h('div.magnet-board', { class: d.single ? 'magnet-board--single' : `magnet-board--${d.layout}${n === 3 ? '3' : ''}` });
    const zones = d.slots.map((s, i) => {
      const z = h('button.zone', { class: 'zone--' + 'abc'[i], dataset: { slot: i, hint: SLOT_ES[s] || s }, 'aria-label': `Zona: ${SLOT_ES[s] || s}`,
        on: { click: () => tapZone(i) } });
      board.append(z);
      return z;
    });
    const result = h('div.kanji-result', { 'aria-live': 'polite' });
    el.append(sayLine(api.who, h('p.say-text', d.single ? ['Se cayó un imán de la vidriera. Poné el kanji de ', h('b', `«${d.es}»`), ' en la pizarra.'] : ['Se cayeron los imanes de la vidriera. Armá el kanji de ', h('b', `«${d.es}»`), '.'])),
      h('div.counter', h('div.board-wrap', board, result), tray));
    const bar = api.bar({ label: 'Armar', submit, enabled: false, hint: () => hint(), hintLabel: 'Pista' });

    function tapMagnet(key) {
      if (done) return;
      const slot = filled.indexOf(key);
      if (slot >= 0) { tapZone(slot); return; }
      sel = sel === key ? null : key;
      for (const [k, x] of magnets) x.m.classList.toggle('is-selected', k === sel);
      api.sfx('tap');
    }
    function tapZone(i) {
      if (done) return;
      const z = zones[i];
      if (z.classList.contains('is-locked')) return;
      const cur = filled[i];
      if (cur != null && sel == null) { putBack(cur); filled[i] = null; z.classList.remove('is-filled'); update(); return; }
      if (sel == null) return;
      if (cur != null) putBack(cur);
      const { m } = magnets.get(sel);
      m.classList.remove('is-selected');
      z.append(m);
      z.classList.add('is-filled');
      filled[i] = sel;
      sel = null;
      api.sfx('place');
      update();
    }
    function putBack(key) {
      const x = magnets.get(key);
      x.wrap.prepend(x.m);
    }
    function update() { bar.setEnabled(filled.every((k) => k != null)); }
    function hint() {
      const k = d.answer[0];
      if (filled[0] != null && (d.parts.find((p) => p.key === filled[0]) || {}).p === (d.parts.find((p) => p.key === k) || {}).p) return;
      const at = filled.indexOf(k);
      if (at >= 0) { filled[at] = null; zones[at].classList.remove('is-filled'); putBack(k); }
      if (filled[0] != null) { putBack(filled[0]); filled[0] = null; }
      sel = k; tapZone(0);
      zones[0].classList.add('is-locked');
      hintUsed = true;
      bar.hideHint();
    }
    function submit() {
      if (done || !filled.every((k) => k != null)) return;
      done = true;
      const glyph = (k) => (d.parts.find((p) => p.key === k) || {}).p;
      const okAt = (i) => glyph(filled[i]) === glyph(d.answer[i]);
      const correct = filled.every((k, i) => okAt(i));
      zones.forEach((z, i) => { z.classList.add(okAt(i) ? 'is-correct' : 'is-wrong'); z.disabled = true; });
      for (const x of magnets.values()) x.m.disabled = true;
      result.append(h('span.kanji-result__eq', '='), h('span.kanji-result__ch', { lang: 'ja' }, d.kanji));
      resolve({ correct, ms: api.elapsed(), hintUsed, firstTry: true, given: filled.map((k) => magnets.get(k).p.p).join(' + '), sfx: correct ? 'stamp' : null });
    }
    api.keys((num) => {
      if (sel == null) { const k = d.parts[num - 1] && d.parts[num - 1].key; if (k != null) tapMagnet(k); }
      else if (num <= zones.length) tapZone(num - 1);
    });
  });
}

export default { id, canRun, render };
