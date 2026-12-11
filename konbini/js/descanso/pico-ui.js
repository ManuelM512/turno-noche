// Hora pico: 60 seconds at the till. Customers ask quick questions, three options each.
import { h, clear, jpWord, reducedMotion } from '../ui/dom.js';
import { DURATION_MS, QUEUE_START, ARRIVAL_MS, makeQuestion } from './pico.js';
import { furiganaFor } from './common.js';
import { resultCard, sfx } from './ui-common.js';

const FACES = ['🧑‍💼', '👵', '👦', '🧑‍🎓', '🧑‍🍳', '👩‍🦰', '🧓', '🧑‍🎤', '🧔', '👩‍🦳', '🧑‍🔧', '👨‍🦱', '👩‍💻', '🧒'];
const MAX_QUEUE = 12;
const SHOW_QUEUE = 8;

export function mountPico(host, ctx) {
  const { app } = ctx;
  const content = app.content;
  const seen = app.state.seen || {};
  const rng = ctx.rng;
  const pace = app.pace;
  let timer = null;
  let phase = 'intro';
  let queue = [];
  let served = 0;
  let combo = 0;
  let bestCombo = 0;
  let answered = 0;
  let locked = true;
  let q = null;
  let t0 = 0;
  let nextArrival = 0;
  let faceN = rng.int(FACES.length);
  const recent = [];
  const missed = new Map();

  const hud = h('div.pico__hud');
  const queueEl = h('div.pico__queue', { 'aria-label': 'Fila de clientes' });
  const stage = h('div.pico__stage');
  const flash = h('p.pico__flash', { 'aria-live': 'polite' });
  const root = h('div.pico', hud, queueEl, stage, flash);
  host.append(root);

  const face = () => FACES[faceN++ % FACES.length];
  const onKey = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (document.querySelector('.sheet-backdrop')) return;
    if (e.key === 'Escape') { e.preventDefault(); ctx.leave(); return; }
    if (phase === 'intro' && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); start(); return; }
    if (phase === 'play' && /^[1-3]$/.test(e.key)) { e.preventDefault(); choose(Number(e.key) - 1); }
  };
  document.addEventListener('keydown', onKey);

  // ------------------------------------------------------------------ intro
  function intro() {
    clear(hud); clear(queueEl); clear(stage); flash.textContent = '';
    queueEl.classList.add('is-hidden');
    const q0 = makeQuestion(content, seen, rng);
    if (!q0) { stage.append(h('p.dg-empty', 'Todavía no hay material para la hora pico.')); return; }
    stage.append(h('div.pico__intro',
      h('p.pico__lead', 'Llegó la hora pico: la fila se junta y todos tienen apuro.'),
      h('ul.pico__rules',
        h('li', h('b', '60 segundos'), ' para atender a cuantos puedas.'),
        h('li', 'Tres opciones por cliente: tocá o apretá ', h('kbd', '1'), ' ', h('kbd', '2'), ' ', h('kbd', '3'), '.'),
        h('li', 'Una equivocación no resta nada: solo corta la racha de aciertos.')),
      h('button.btn.btn--primary.btn--lg.btn--block', { dataset: { act: 'start' }, on: { click: () => start() } }, '¡Abrir la caja!'),
      ctx.record ? null : h('p.dg-note', 'Partida de práctica: no cambia el récord del día.')));
  }

  // ------------------------------------------------------------------ play
  function start() {
    if (phase !== 'intro') return;
    phase = 'play';
    queue = Array.from({ length: QUEUE_START }, face);
    queueEl.classList.remove('is-hidden');
    t0 = performance.now();
    nextArrival = ARRIVAL_MS;
    clear(stage);
    renderHud(0);
    nextQuestion();
    timer = setInterval(tick, 100);
  }

  function tick() {
    const el = (performance.now() - t0) / (app.selftest ? 0.05 : 1);
    while (el >= nextArrival && queue.length < MAX_QUEUE) { queue.push(face()); nextArrival += ARRIVAL_MS; renderQueue(); }
    if (el >= nextArrival) nextArrival += ARRIVAL_MS;
    if (el >= DURATION_MS) return end();
    renderHud(el);
  }

  function renderHud(el) {
    const left = Math.max(0, DURATION_MS - el);
    const s = Math.ceil(left / 1000);
    const bar = hud.querySelector('.pico__bar i');
    if (!bar) {
      clear(hud);
      hud.append(
        h('div.pico__time', { role: 'timer', 'aria-label': 'Tiempo' }, h('span.pico__clock', '⏱ '), h('b.pico__secs', String(s)), h('span', ' s')),
        h('div.pico__bar', h('i')),
        h('div.pico__score', h('span.pico__served', h('b', String(served)), ' atendidos'), h('span.pico__combo', { class: combo >= 3 ? 'is-hot' : '' }, '🔥 ×', h('b', String(combo)))));
      renderQueue();
    }
    hud.querySelector('.pico__secs').textContent = String(s);
    hud.querySelector('.pico__bar i').style.transform = `scaleX(${(left / DURATION_MS).toFixed(3)})`;
    hud.querySelector('.pico__time').classList.toggle('is-low', s <= 10);
    hud.querySelector('.pico__served b').textContent = String(served);
    const c = hud.querySelector('.pico__combo');
    c.querySelector('b').textContent = String(combo);
    c.classList.toggle('is-hot', combo >= 3);
  }

  function renderQueue(leaving) {
    clear(queueEl);
    const shown = queue.slice(0, SHOW_QUEUE);
    shown.forEach((f, i) => queueEl.append(h('span.pico__cust', { class: (i === 0 ? 'is-front ' : '') + (i === 0 && leaving ? 'is-leaving' : ''), 'aria-hidden': 'true' }, f)));
    if (queue.length > SHOW_QUEUE) queueEl.append(h('span.pico__more', `+${queue.length - SHOW_QUEUE}`));
    queueEl.setAttribute('aria-label', `Fila: ${queue.length} ${queue.length === 1 ? 'cliente' : 'clientes'}`);
  }

  function nextQuestion() {
    q = makeQuestion(content, seen, rng, { recent });
    if (!q) return end();
    recent.push(q.itemId); if (recent.length > 8) recent.shift();
    locked = false;
    flash.textContent = '';
    clear(stage);
    const promptEl = h('div.pico__prompt', { lang: 'ja' }, promptNode(q));
    stage.append(
      h('div.pico__ask', h('span.pico__face', { 'aria-hidden': 'true' }, queue[0] || '🙂'), h('span.pico__say', q.prompt.ask)),
      promptEl,
      h('div.pico__opts', q.options.map((o, i) => h('button.pico__opt', { dataset: { idx: i }, lang: o.ja ? 'ja' : null, on: { click: () => choose(i) } },
        h('span.key-hint', { 'aria-hidden': 'true' }, String(i + 1)), h('span.pico__opt-t', o.text)))));
  }

  function promptNode(qq) {
    const p = qq.prompt;
    if (p.kind === 'kana') return h('span.pico__glyph', p.jp);
    if (p.kind === 'price') {
      const kanjiIds = ['v:十', 'v:百', 'v:千'].filter((id) => p.jp.includes(id.slice(2)));
      const furi = !kanjiIds.length || kanjiIds.some((id) => furiganaFor(app.state, id));
      return h('span.pico__word', jpWord(p.jp, p.reading, { furigana: furi }));
    }
    if (p.kind === 'kanjiword') return h('span.pico__word', jpWord(p.jp, null, { furigana: false }));
    return h('span.pico__word', jpWord(p.jp, p.reading, { furigana: furiganaFor(app.state, qq.itemId) }));
  }

  function choose(i) {
    if (locked || phase !== 'play' || !q) return;
    locked = true;
    answered++;
    const ok = i === q.answer;
    const btns = stage.querySelectorAll('.pico__opt');
    btns.forEach((b, j) => { b.disabled = true; if (j === q.answer) b.classList.add('is-correct'); else if (j === i) b.classList.add('is-wrong'); else b.classList.add('is-dimmed'); });
    if (ok) {
      served++; combo++; bestCombo = Math.max(bestCombo, combo);
      sfx(app, combo > 0 && combo % 5 === 0 ? 'combo' : 'correct');
      queue.shift();
      renderQueue(true);
      setTimeout(() => { if (phase !== 'play') return; if (!queue.length) queue.push(face()); renderQueue(); nextQuestion(); }, 230 * pace);
    } else {
      combo = 0;
      sfx(app, 'wrong');
      if (!missed.has(q.itemId)) missed.set(q.itemId, q.reveal);
      flash.textContent = `${q.reveal.jp}${q.reveal.reading && q.reveal.reading !== q.reveal.jp ? '（' + q.reveal.reading + '）' : ''} = ${q.reveal.es}`;
      flash.lang = '';
      queue.push(queue.shift()); // the customer steps aside, no penalty
      setTimeout(() => { if (phase !== 'play') return; renderQueue(); nextQuestion(); }, 760 * pace);
    }
    renderHud((performance.now() - t0) / (app.selftest ? 0.05 : 1));
  }

  async function end() {
    if (phase === 'done') return;
    phase = 'done';
    clearInterval(timer); timer = null;
    locked = true;
    sfx(app, 'fanfare');
    queueEl.classList.add('is-hidden');
    clear(hud); clear(queueEl); clear(stage); flash.textContent = '';
    const r = await ctx.finish({ score: served, bestCombo, answered });
    const best = (app.state.meta.descanso && app.state.meta.descanso.best && app.state.meta.descanso.best.pico) || null;
    const miss = [...missed.values()].slice(0, 5);
    stage.append(resultCard({
      icon: '🧾', title: served === 1 ? 'Atendiste a 1 cliente' : `Atendiste a ${served} clientes`,
      tone: r && r.isBest ? 'win' : '',
      lines: [
        `Mejor racha de aciertos: ×${bestCombo}. ${answered ? `Acertaste ${served} de ${answered}.` : ''}`,
        r && r.isBest ? '¡Récord personal!' : best ? `Tu mejor: ${best.score} clientes.` : '',
      ].filter(Boolean),
      extra: [
        miss.length ? h('div.pico__missed', h('p.eyebrow', 'Para repasar'), h('ul', miss.map((m) => h('li', h('span', { lang: 'ja' }, m.jp), m.reading && m.reading !== m.jp ? h('small', { lang: 'ja' }, ` ${m.reading}`) : null, ' = ', m.es)))) : null,
        h('p.dg-note', ctx.record ? (r && r.recorded === false ? 'Hoy ya tenías tu partida anotada.' : 'Anotado en la sala de descanso.') : 'Partida de práctica: no cambia el récord del día.'),
      ],
      actions: [
        h('button.btn.btn--primary', { dataset: { act: 'back' }, on: { click: () => ctx.leave() } }, 'Volver a la sala'),
        h('button.btn.btn--secondary', { dataset: { act: 'again' }, on: { click: () => ctx.again() } }, 'Otra de práctica'),
      ],
    }));
  }

  intro();
  return () => { document.removeEventListener('keydown', onKey); if (timer) clearInterval(timer); phase = 'done'; };
}
