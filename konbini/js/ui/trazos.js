// "Cartel a mano": 店長 teaches how a letter is written by hand, stroke by stroke. Practice only:
// nothing here is scored, stored or sent to the engine. Two modes in one bottom sheet:
//   Mirar  — the character drawn in order (animated), with the number of each stroke;
//   Trazar — the player draws each stroke with the finger / mouse / pen; judgeStroke (core/strokes.js)
//            decides, 店長 answers kindly. Round 1 with a pale guide, round 2 without it.
// The stroke data (data/strokes.json, KanjiVG) is fetched the first time a sheet opens, never at startup.
import { h, clear, reducedMotion } from './dom.js';
import { loadStrokes, strokesFor, judgeStroke, strokeLength, parsePath, samplePath, BOX } from '../core/strokes.js';

const NS = 'http://www.w3.org/2000/svg';
function s(tag, attrs, ...kids) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs || {})) if (v != null && v !== false) el.setAttribute(k, v === true ? '' : v);
  for (const c of kids.flat()) if (c != null) el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return el;
}

const fetchJson = (p) => fetch(p).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
let DATA = null; // set once loaded; lets entry buttons hide themselves for characters without strokes

/** A small drawn brush (line icon, same conventions as the navbar icons). */
export function brushIcon() {
  return s('svg', { viewBox: '0 0 24 24', class: 'tz-ico', 'aria-hidden': 'true', focusable: 'false' },
    s('path', { d: 'M20.5 3.5 12.6 11.4' }),
    s('path', { d: 'M12.6 11.4c-2.4-1-4.9.4-5 2.8-.1 1.6-.9 2.7-3.1 3.4 3.9 1.7 8.1.6 9.1-2.4.4-1.2 0-2.8-1-3.8z' }));
}

// ------------------------------------------------------------------ 店長's words
const SAY = {
  ok: ['¡Así!', 'Bien firme.', 'Ese trazo quedó lindo.', 'Perfecto, seguí.', 'Justo ahí.'],
  direction: ['Ese va para el otro lado: empezá donde está el punto.', 'Al revés, che: arrancá por el punto y seguí la línea.'],
  place: ['Casi, pero ese trazo va en otro lugar. Mirá dónde empieza.', 'Ese trazo cae en otro sitio del cartel. Probá de nuevo.'],
  short: ['Quedó cortito: llevá el trazo hasta el final.', 'Seguí un poco más, que el trazo no termina ahí.'],
  shape: ['La forma se me escapa: seguí la línea con calma, sin apuro.', 'Casi: ese trazo hace una curva distinta. Despacito.'],
  place2: ['Ese no va ahí. Si te trabás, tocá «Ver el trazo».'],
  demo: 'Mirá cómo va, una sola vez, y probá vos.',
  start1: 'Seguí la línea clara, desde el punto.',
  start2: 'Ahora sin guía: acordate de dónde va cada trazo.',
  round1: '¡Lindo cartel! Ahora probá sin guía.',
  done: '¡Cartel terminado! Lo pego en la vidriera.',
};
const pick = (arr, i) => arr[i % arr.length];

// ------------------------------------------------------------------ pad pieces
function padSvg(label) {
  const svg = s('svg', { viewBox: `0 0 ${BOX} ${BOX}`, class: 'tz-svg', role: 'img', 'aria-label': label, focusable: 'false' });
  svg.append(s('rect', { class: 'tz-paper', x: 0.75, y: 0.75, width: BOX - 1.5, height: BOX - 1.5, rx: 3 }),
    s('path', { class: 'tz-cross', d: `M${BOX / 2} 4V${BOX - 4}M4 ${BOX / 2}H${BOX - 4}` }));
  return svg;
}
const strokePath = (d, cls) => s('path', { d, class: 'tz-stroke ' + (cls || ''), pathLength: '1' });
function startOf(d) { const m = parsePath(d)[0]; return m ? [m.x, m.y] : [BOX / 2, BOX / 2]; }
const clampN = (v) => Math.max(5, Math.min(BOX - 5, v));

/** Animate a stroke with stroke-dashoffset. -> { done: Promise, finish() } (instant when motion is reduced). */
function drawIn(path, ms) {
  path.removeAttribute('visibility');
  if (reducedMotion() || typeof path.animate !== 'function' || ms <= 0) return { done: Promise.resolve(), finish() {} };
  const a = path.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: ms, easing: 'cubic-bezier(.35,.1,.3,1)' });
  return { done: a.finished.catch(() => {}), finish() { try { a.finish(); } catch { /* ignore */ } } };
}
const strokeMs = (d, pace) => Math.round(Math.min(950, Math.max(320, strokeLength(d) * 11)) * pace);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ------------------------------------------------------------------ Mirar
function mirar(ctx) {
  const { strokes, pad, ctrl, msg, prog, pace, ch } = ctx;
  const svg = padSvg(`Orden de los trazos de ${ch}: ${strokes.length}`);
  pad.append(svg);
  const paths = strokes.map((d) => { const p = strokePath(d, 'tz-ink'); p.setAttribute('visibility', 'hidden'); svg.append(p); return p; });
  const placed = [];
  const nums = strokes.map((d, i) => {
    // the number sits just behind the pen-down point, opposite to where the stroke heads; two strokes that start together do not overlap
    const [x, y] = startOf(d);
    const q = samplePath(d, 8)[1];
    let dx = x - q[0]; let dy = y - q[1];
    const l = Math.hypot(dx, dy) || 1;
    dx /= l; dy /= l;
    let nx = x + dx * 7; let ny = y + dy * 7 + 2.5;
    for (let k = 0; k < 6 && placed.some((p) => Math.hypot(p[0] - nx, p[1] - ny) < 7); k++) { nx += -dy * 6 + dx * 2; ny += dx * 6 + dy * 2; }
    placed.push([nx, ny]);
    const t = s('text', { class: 'tz-num', x: clampN(nx), y: clampN(ny), 'text-anchor': 'middle', visibility: 'hidden', 'aria-hidden': 'true' }, String(i + 1));
    svg.append(t);
    return t;
  });
  let gen = 0;
  let shown = 0;
  let cur = null;
  let curIdx = -1;
  const n = strokes.length;

  const label = () => {
    prog.textContent = shown >= n ? `Los ${n} trazos` : shown ? `Trazo ${shown} de ${n}` : `${n} ${n === 1 ? 'trazo' : 'trazos'}`;
    next.disabled = shown >= n;
  };
  const reset = () => {
    gen++;
    if (cur) cur.finish();
    cur = null;
    paths.forEach((p) => p.setAttribute('visibility', 'hidden'));
    nums.forEach((t) => t.setAttribute('visibility', 'hidden'));
    shown = 0;
    label();
  };
  const complete = (i) => { paths[i].removeAttribute('visibility'); nums[i].removeAttribute('visibility'); shown = Math.max(shown, i + 1); label(); };
  async function drawOne(i, g) {
    curIdx = i;
    cur = drawIn(paths[i], strokeMs(strokes[i], pace));
    await cur.done;
    cur = null;
    complete(i);
    return g === gen;
  }
  async function play() {
    if (reducedMotion()) { paths.forEach((_, i) => complete(i)); msg.textContent = 'Así se escribe, trazo por trazo.'; return; }
    reset();
    const g = gen;
    msg.textContent = 'Mirá el orden de los trazos.';
    for (let i = 0; i < n; i++) {
      if (!(await drawOne(i, g))) return;
      await sleep(Math.round(260 * pace));
      if (g !== gen) return;
    }
    msg.textContent = 'Así se escribe. Probá en «Trazar».';
  }
  async function step() {
    if (shown >= n) return;
    const g = ++gen; // stops the autoplay
    if (cur) { cur.finish(); cur = null; complete(curIdx); } // the running stroke is finished at once
    if (shown >= n) return;
    msg.textContent = `Trazo ${shown + 1} de ${n}.`;
    await drawOne(shown, g);
  }
  const next = h('button.btn.btn--secondary.btn--sm', { dataset: { act: 'next' }, on: { click: () => step() } }, 'Trazo siguiente');
  ctrl.append(h('button.btn.btn--secondary.btn--sm', { dataset: { act: 'replay' }, on: { click: () => play() } }, 'Otra vez'), next);
  play();
  return { stop() { gen++; if (cur) cur.finish(); } };
}

// ------------------------------------------------------------------ Trazar
function trazar(ctx) {
  const { strokes, pad, ctrl, msg, prog, pace, ch, app, closeSheet, showReferences } = ctx;
  const n = strokes.length;
  const padLabel = (target) => `Superficie para trazar${target} con el dedo, el mouse o el lápiz. Trazo a trazo.`;
  const svg = padSvg(padLabel(` ${ch}`));
  svg.classList.add('tz-svg--draw');
  const modelLayer = s('g', { class: 'tz-layer-model', visibility: 'hidden', 'aria-hidden': 'true' },
    ...strokes.map((d) => strokePath(d, 'tz-model')));
  const inkLayer = s('g', { class: 'tz-layer-ink' });
  const guide = s('path', { class: 'tz-stroke tz-guide', pathLength: '1', visibility: 'hidden' });
  const dot = s('circle', { class: 'tz-dot', r: 3.6, visibility: 'hidden' });
  const ring = s('circle', { class: 'tz-dot-ring', r: 7, visibility: 'hidden' });
  const user = s('path', { class: 'tz-user', d: '' });
  svg.append(modelLayer, inkLayer, guide, ring, dot, user);
  pad.append(svg);
  const stamp = h('div.stamp.tz-stamp.is-pending', { 'aria-hidden': 'true' }, h('span.stamp__big', { lang: 'ja' }, '済'));
  pad.append(stamp);

  let round = 1; let idx = 0; let misses = 0; let hinted = false;
  let memory = false; let peekTimer = null;
  let busy = false; let over = false; let alive = true;
  let pid = null; let pts = [];
  const timers = new Set();
  const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); if (alive) fn(); }, ms); timers.add(t); };

  const say = (t, kind) => { msg.textContent = t; msg.dataset.kind = kind || ''; };
  const showProg = () => { prog.textContent = over ? `Ronda ${round}: terminada` : `Trazo ${idx + 1} de ${n} · ${memory ? 'de memoria' : round === 1 ? 'con guía' : 'sin guía'}`; };

  function setTarget() {
    const d = strokes[idx];
    const [x, y] = startOf(d);
    dot.setAttribute('cx', x); dot.setAttribute('cy', y);
    ring.setAttribute('cx', x); ring.setAttribute('cy', y);
    guide.setAttribute('d', d);
    const guided = !memory && round === 1;
    guide.setAttribute('visibility', guided || peekTimer !== null ? 'visible' : 'hidden');
    const showDot = guided || hinted;
    dot.setAttribute('visibility', showDot ? 'visible' : 'hidden');
    ring.setAttribute('visibility', showDot ? 'visible' : 'hidden');
    showProg();
  }
  function hideTarget() { for (const e of [guide, dot, ring]) e.setAttribute('visibility', 'hidden'); }
  function hideModel() {
    clearTimeout(peekTimer);
    peekTimer = null;
    modelLayer.setAttribute('visibility', 'hidden');
  }
  const clearUser = () => { user.setAttribute('d', ''); user.classList.remove('is-fading'); };

  function addInk(i, animate) {
    const p = strokePath(strokes[i], 'tz-ink');
    inkLayer.append(p);
    if (animate && !reducedMotion()) drawIn(p, Math.round(240 * pace));
    return p;
  }

  function accept() {
    hideModel();
    clearUser();
    addInk(idx, true);
    idx++; misses = 0; hinted = false;
    if (idx >= n) return finish();
    say(pick(SAY.ok, idx), 'ok');
    setTarget();
  }

  function finish() {
    over = true;
    hideTarget();
    showProg();
    ctrl.querySelectorAll('[data-live]').forEach((b) => { b.disabled = true; });
    clear(ctrl);
    if (round === 1) {
      say(SAY.round1, 'ok');
      ctrl.append(h('button.btn.btn--primary.btn--sm', { dataset: { act: 'round2' }, on: { click: () => startRound(2) } }, 'Sin guía'),
        h('button.btn.btn--ghost.btn--sm', { dataset: { act: 'close' }, on: { click: closeSheet } }, 'Listo'));
      return;
    }
    say(SAY.done, 'ok');
    stamp.classList.remove('is-pending'); stamp.classList.add('is-stamping');
    try { app && app.audio && app.audio.sfx('stamp'); } catch { /* ignore */ }
    ctrl.append(h('button.btn.btn--secondary.btn--sm', { dataset: { act: 'again' }, on: { click: () => startRound(1) } }, 'Otra vez'),
      h('button.btn.btn--primary.btn--sm', { dataset: { act: 'close' }, on: { click: closeSheet } }, 'Listo'));
  }

  function liveControls() {
    clear(ctrl);
    const peek = h('button.btn.btn--secondary.btn--sm', { class: memory ? '' : 'is-hidden', dataset: { act: 'peek', live: '' }, on: { click: () => {
      if (!memory || busy || over || pid !== null) return;
      hideModel();
      modelLayer.setAttribute('visibility', 'visible');
      peekTimer = setTimeout(() => {
        hideModel();
        setTarget();
      }, 1400 * pace);
      setTarget();
    } } }, 'Ver modelo');
    const memoryBtn = h('button.btn.btn--secondary.btn--sm', { dataset: { act: 'memory', live: '' }, 'aria-pressed': String(memory), on: { click: () => {
      if (busy || over || pid !== null) return;
      memory = !memory;
      hinted = false;
      hideModel();
      showReferences(!memory);
      svg.setAttribute('aria-label', padLabel(memory ? '' : ` ${ch}`));
      memoryBtn.setAttribute('aria-pressed', String(memory));
      peek.classList.toggle('is-hidden', !memory);
      say(memory ? 'Dibujá el carácter de memoria.' : round === 1 ? SAY.start1 : SAY.start2, '');
      setTarget();
    } } }, 'De memoria');
    ctrl.append(h('button.btn.btn--secondary.btn--sm', { dataset: { act: 'demo', live: '' }, on: { click: () => demo(true) } }, 'Ver el trazo'),
      h('button.btn.btn--ghost.btn--sm', { dataset: { act: 'skip', live: '' }, on: { click: skip } }, 'Saltar trazo'), memoryBtn, peek);
  }

  function startRound(r) {
    round = r; idx = 0; misses = 0; hinted = false; over = false; busy = false;
    clear(inkLayer); clearUser();
    stamp.classList.remove('is-stamping'); stamp.classList.add('is-pending');
    liveControls();
    say(memory ? 'Dibujá el carácter de memoria.' : r === 1 ? SAY.start1 : SAY.start2, '');
    setTarget();
  }

  function skip() { if (busy || over) return; accept(); }

  // 店長 shows the stroke once (animated), then the player tries again
  async function demo(manual) {
    if (busy || over) return;
    hideModel();
    busy = true;
    clearUser();
    const d = strokes[idx];
    const demoPath = strokePath(d, 'tz-demo');
    demoPath.setAttribute('visibility', 'hidden');
    svg.insertBefore(demoPath, ring);
    if (!manual) say(SAY.demo, 'demo'); else say('Así va este trazo.', 'demo');
    hinted = true;
    setTarget();
    const a = drawIn(demoPath, Math.round(Math.max(700, strokeMs(d, 1) * 1.6) * pace));
    await a.done;
    await sleep(Math.round((reducedMotion() ? 900 : 500) * pace));
    demoPath.remove();
    if (!alive) return;
    misses = 0; busy = false;
    setTarget();
  }

  function reject(reason) {
    user.classList.add('is-fading');
    const line = user;
    later(() => { if (line.classList.contains('is-fading')) clearUser(); }, 320);
    misses++;
    let text = pick(SAY[reason] || SAY.shape, idx + misses);
    if (round === 2 && reason === 'place') text = pick(SAY.place2, 0);
    say(text, 'miss');
    if (misses >= 2) { busy = true; later(() => { busy = false; demo(false); }, 450); return; }
    if (round === 2 && !memory) { hinted = true; setTarget(); }
  }

  // ---- pointer drawing
  const at = (e) => {
    const r = svg.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * BOX, ((e.clientY - r.top) / r.height) * BOX];
  };
  const push = (p) => {
    const l = pts[pts.length - 1];
    if (!l || Math.hypot(p[0] - l[0], p[1] - l[1]) >= 0.6) pts.push(p);
  };
  const draw = () => user.setAttribute('d', pts.length ? 'M' + pts.map((p) => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join('L') + (pts.length === 1 ? 'l0.01,0' : '') : '');
  svg.addEventListener('pointerdown', (e) => {
    if (busy || over || pid !== null) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    if (peekTimer !== null) {
      hideModel();
      setTarget();
    }
    pid = e.pointerId;
    try { svg.setPointerCapture(pid); } catch { /* ignore */ }
    clearUser();
    pts = [at(e)];
    draw();
  });
  svg.addEventListener('pointermove', (e) => {
    if (e.pointerId !== pid) return;
    e.preventDefault();
    const evs = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [];
    for (const c of (evs.length ? evs : [e])) push(at(c));
    draw();
  });
  const release = () => { try { svg.releasePointerCapture(pid); } catch { /* ignore */ } pid = null; };
  svg.addEventListener('pointerup', (e) => {
    if (e.pointerId !== pid) return;
    e.preventDefault();
    push(at(e));
    release();
    draw();
    const r = judgeStroke(pts, strokes[idx]);
    pts = [];
    if (r.ok) accept(); else reject(r.reason);
  });
  svg.addEventListener('pointercancel', (e) => { if (e.pointerId !== pid) return; release(); pts = []; clearUser(); });
  svg.addEventListener('contextmenu', (e) => e.preventDefault());

  startRound(1);
  return { stop() { alive = false; hideModel(); hideTarget(); for (const t of timers) clearTimeout(t); timers.clear(); } };
}

// ------------------------------------------------------------------ the sheet
/**
 * Open the "Cartel a mano" sheet for a character (or a two-character kana such as きゃ).
 * opts: { app (required, for the sheet), label (small caption, e.g. the meaning), mode ('mirar'|'trazar'), onClose }
 */
export function strokeSheet(ch, opts = {}) {
  const { app, label } = opts;
  const chars = Array.from(String(ch || ''));
  const body = h('div.tz');
  const titleChar = h('span.tz-title__ch', { lang: 'ja' }, chars.join(''));
  const ref = app.sheet({ title: h('span', 'Cartel a mano ', titleChar), body, onClose: () => { if (view) view.stop(); if (opts.onClose) opts.onClose(); } });
  let view = null;
  let mode = opts.mode === 'trazar' ? 'trazar' : 'mirar';
  let ci = 0;
  let data = null;

  const status = h('p.tz-status', { role: 'status' }, 'Preparando el cartel…');
  body.append(status);
  loadStrokes(fetchJson).then((d) => { DATA = d; data = d; ready(); }, () => {
    clear(body).append(h('p.tz-status', { role: 'status' }, 'No pude abrir los trazos. Si estás sin conexión, probá de nuevo cuando vuelva.'),
      h('button.btn.btn--secondary.btn--block', { on: { click: () => { ref.close(); strokeSheet(ch, opts); } } }, 'Reintentar'));
  });

  function ready() {
    const usable = chars.filter((c) => strokesFor(data, c));
    if (!usable.length) {
      clear(body).append(h('p.tz-status', 'Todavía no tengo los trazos de este.'), h('button.btn.btn--secondary.btn--block', { on: { click: () => ref.close() } }, 'Cerrar'));
      return;
    }
    const list = usable;
    clear(body);
    const modeBtns = [['mirar', 'Mirar'], ['trazar', 'Trazar']].map(([id, text]) => h('button.seg__btn', { dataset: { mode: id }, 'aria-pressed': String(id === mode), class: id === mode ? 'is-on' : '',
      on: { click: () => { if (mode !== id) { mode = id; draw(); } } } }, text));
    const charBtns = list.length > 1 ? list.map((c, i) => h('button.seg__btn.tz-charbtn', { lang: 'ja', dataset: { ch: c }, 'aria-label': `Letra ${c}`, 'aria-pressed': String(i === ci), class: i === ci ? 'is-on' : '',
      on: { click: () => { if (ci !== i) { ci = i; draw(); } } } }, c)) : [];
    const charSelector = charBtns.length ? h('div.seg', { role: 'group', 'aria-label': 'Letra' }, charBtns) : null;
    const head = h('div.tz-head', h('div.seg', { role: 'group', 'aria-label': 'Modo' }, modeBtns), charSelector);
    const cap = h('p.tz-cap', label ? h('span', label) : null);
    const prog = h('span.tz-prog', { 'aria-live': 'off' });
    const pad = h('div.tz-pad');
    const msg = h('p.tz-msg', { role: 'status', 'aria-live': 'polite' });
    const ctrl = h('div.tz-ctrl');
    body.append(head, h('div.tz-capline', cap, prog), pad, h('div.tz-say', h('span.tz-say__who', { lang: 'ja' }, '店長'), msg), ctrl);

    function showReferences(show) {
      titleChar.textContent = show ? chars.join('') : '';
      charSelector?.classList.toggle('is-hidden', !show);
    }

    function draw() {
      if (view) view.stop();
      showReferences(true);
      modeBtns.forEach((b) => { const on = b.dataset.mode === mode; b.setAttribute('aria-pressed', String(on)); b.classList.toggle('is-on', on); });
      charBtns.forEach((b, i) => { const on = i === ci; b.setAttribute('aria-pressed', String(on)); b.classList.toggle('is-on', on); });
      clear(pad); clear(ctrl); msg.textContent = ''; msg.dataset.kind = '';
      const c = list[ci];
      const ctx = { strokes: strokesFor(data, c), pad, ctrl, msg, prog, pace: app && app.pace != null ? app.pace : 1, ch: c, app, showReferences, closeSheet: () => ref.close() };
      body.dataset.mode = mode;
      view = mode === 'mirar' ? mirar(ctx) : trazar(ctx);
      if (mode === 'mirar') ctrl.append(h('button.btn.btn--ghost.btn--sm', { dataset: { act: 'close' }, on: { click: () => ref.close() } }, 'Listo'));
    }
    draw();
    // the sheet opened before the data arrived, so its own focus step found nothing: focus the mode switch
    const first = modeBtns.find((b) => b.dataset.mode === mode);
    if (first && ref.el.isConnected) first.focus({ preventScroll: true });
  }
  return ref;
}

// ------------------------------------------------------------------ entry button
/** Can this text be written stroke by stroke? null = not known yet (data not loaded). */
export function hasStrokes(ch) {
  if (!DATA) return null;
  return Array.from(String(ch || '')).some((c) => strokesFor(DATA, c));
}

/**
 * The "Trazos" button for a kana or kanji (or null when the data is already loaded and has nothing for it).
 * It never loads the data by itself: that happens when the sheet opens.
 */
export function strokeButton(app, ch, { label, cls = '' } = {}) {
  if (!ch || hasStrokes(ch) === false) return null;
  const btn = h('button.btn.btn--secondary.btn--sm.tz-open', { class: cls, dataset: { act: 'trazos' }, 'aria-label': `Trazos: cómo se escribe ${ch}`,
    on: {
      click: () => {
        strokeSheet(ch, { app, label, onClose: () => { if (btn.isConnected) btn.focus({ preventScroll: true }); } });
        // once the data is known, a character without strokes retires its own button
        loadStrokes(fetchJson).then((d) => { DATA = d; if (hasStrokes(ch) === false) btn.remove(); }, () => {});
      },
      // the turn's Enter handler would swallow the click: this button keeps its own Enter
      keydown: (e) => { if (e.key === 'Enter') e.stopPropagation(); },
    } }, brushIcon(), h('span', 'Trazos'));
  return btn;
}
