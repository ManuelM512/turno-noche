// The turn runner ("el turno"): one night at the counter. Clock + sky advance with each task,
// door chime when a new customer comes in, the exercise in its counter object, the action bar,
// then the feedback panel, then on. Scores are submitted as soon as an answer is final, so a
// reload never loses them (the engine resumes the turn).
import { startTurn, currentTask, submit, finishTurn, previewTomorrow, speakOf } from '../core/engine.js';
import { h, clear, storefront, setClock, setSeg, skyHour, charName, avatar, sayLine, renderSentence, rubyNodes, looksJa, closeGloss, wait, reducedMotion } from './dom.js';
import { sceneFor, hasScene } from './art.js';
import { exerciseFor } from '../ex/index.js';

const OK_TITLES = ['¡Eso es!', '¡Justo eso!', '¡Bien ahí!', '¡Perfecto!', '¡Impecable!'];
const OK_REACT = ['{n} se va con una sonrisa.', '{n} asiente y paga.', '{n} sonríe: «ありがとう».', '{n} guarda su compra, conforme.'];
// the people who work here do not pay or leave: they nod from behind the counter
const STAFF = ['c:tencho', 'c:tao', 'c:mio'];
const OK_REACT_STAFF = ['{n} asiente.', '{n} levanta el pulgar.', '{n} sonríe: «いいね».', '{n} sigue acomodando, conforme.'];
const WRONG_REACT = ['{n} te señala la correcta, sin drama.', '{n} se ríe: «¡a mí también me pasa!».', '{n} te lo muestra con paciencia.'];
const NEAR_REACT = ['{n} entiende igual, pero te corrige suave.'];
const pick = (arr, n) => arr[Math.abs(n | 0) % arr.length];

/** Split "水（みず）= agua" into Japanese nodes + Spanish text for the feedback panel. */
export function revealParts(str) {
  const s = String(str || '');
  const i = s.indexOf(' = ');
  let jp = i >= 0 ? s.slice(0, i) : s;
  let es = i >= 0 ? s.slice(i + 3) : '';
  if (!looksJa(jp) && looksJa(es)) [jp, es] = [es, jp];
  const m = jp.match(/^(.+?)（(.+?)）$/);
  const nodes = m && looksJa(m[2]) && !/[a-z]/i.test(m[2]) ? rubyNodes(m[1], m[2]) : [jp];
  return { nodes, es, ja: looksJa(jp) };
}

function answerBlock(task) {
  const d = task.data;
  const lbl = (t) => h('span.feedback__answer-label', t);
  if (task.kind === 'cloze' && d.sentence) {
    const toks = d.sentence.tokens.map((t) => (t.blank ? { t: d.answerText, p: t.p, fill: true } : t));
    const p = renderSentence({ ...d.sentence, tokens: toks }, { tappable: false });
    return h('div.feedback__answer', lbl('Decía'), p, h('span.feedback__answer-es', d.es || d.sentence.es));
  }
  if ((task.kind === 'translate-pick' || task.kind === 'build') && d.sentence) {
    return h('div.feedback__answer', lbl(task.kind === 'build' ? 'Se dice' : 'Te dijo'), renderSentence(d.sentence, { tappable: false }),
      h('span.feedback__answer-es', d.sentence.es || d.es || ''));
  }
  if (task.kind === 'pairs') {
    return h('div.feedback__answer', lbl('La góndola'), h('p.feedback__pairs', String(d.reveal || '').split(' · ').map((x) => {
      const r = revealParts(x);
      return h('span.fpair', h('span', { lang: 'ja' }, r.nodes), r.es ? h('small', ' ' + r.es) : null);
    })));
  }
  if (task.kind === 'conjugate') {
    return h('div.feedback__answer', lbl(d.form && d.form.es ? `En ${d.form.es}` : 'Sale'), h('span.jp', { lang: 'ja' }, revealParts(d.reveal).nodes),
      h('span.feedback__answer-es', `${d.word.jp} · ${d.word.es}`));
  }
  const r = revealParts(d.reveal || d.answerText || '');
  return h('div.feedback__answer', lbl('Respuesta'), r.ja ? h('span.jp', { lang: 'ja' }, r.nodes) : h('span.feedback__answer-txt', r.nodes), r.es ? h('span.feedback__answer-es', r.es) : null);
}

function feedbackPanel(task, outcome, extras) {
  const d = task.data;
  const n = charName(task.who, { short: true }) || 'El cliente';
  const near = outcome.correct && (outcome.nearMiss || outcome.hintUsed);
  const cls = outcome.correct ? (near ? 'feedback--almost' : '') : 'feedback--wrong';
  const icon = outcome.correct ? (near ? '≈' : '✓') : '↻';
  const title = outcome.correct
    ? (outcome.nearMiss ? 'Casi perfecto: ¡cobrado!' : outcome.hintUsed ? 'Bien, con una ayudita' : pick(OK_TITLES, task.n))
    : 'Esta vuelve en un rato';
  const react = (outcome.correct ? (near ? NEAR_REACT : (STAFF.includes(task.who) ? OK_REACT_STAFF : OK_REACT)) : WRONG_REACT);
  const why = [d.explain, d.contrast].filter(Boolean).join(' ');
  const given = !outcome.correct && outcome.given && task.kind !== 'pairs' ? h('p.feedback__given', 'Pusiste: ', h('span', { lang: looksJa(outcome.given) ? 'ja' : null }, outcome.given)) : null;
  return h('section.feedback', { class: cls, 'aria-live': 'polite' },
    h('div.feedback__head', h('span.feedback__icon', { 'aria-hidden': 'true' }, icon), h('h3.feedback__title', title)),
    h('p.feedback__react', avatar(task.who, 'sm'), h('span', pick(react, task.n + 1).replace('{n}', n))),
    answerBlock(task),
    outcome.note ? h('p.feedback__why', h('b', '✎ '), outcome.note) : null,
    outcome.nearMessage ? h('p.feedback__why', outcome.nearMessage) : null,
    given,
    why ? h('p.feedback__why', why) : null,
    extras.map((x) => h('p.feedback__extra', '✨ ', x)),
    h('div.feedback__actions', h('button.btn.btn--primary', { dataset: { act: 'continue' } }, outcome.correct ? 'Seguir' : 'Entendido')));
}

/**
 * The counter: renders tasks with their exercise module, owns the action bar / feedback panel and
 * the keyboard. Used by the turn screen and by the self-test gallery.
 * -> { runTask(task) -> Promise<Outcome>, showFeedback(task, outcome) -> Promise, setBottom(el), extras: [], destroy() }
 */
/**
 * The scene above the counter: the shop seen from behind the register with whoever is talking
 * (js/ui/art.js), the customer's speech bubble laid over it (wide) or right under it (narrow).
 * Cross-fades when the speaker changes. Art is decoration: the panel keeps its colour and size
 * without the image, and the bubble never sits on the picture without its own paper.
 */
function createScene(app) {
  const art = h('div.scene__art', { 'aria-hidden': 'true' });
  const who = h('div.scene__who', { 'aria-hidden': 'true' });
  const slot = h('div.scene__say');
  const el = h('section.scene', { 'aria-label': 'Mostrador' }, art, who, slot);
  let cur = null;
  let curImg = null;
  function show(id) {
    if (!id || id === 'c:you') return;
    const src = sceneFor(id);
    el.dataset.who = id;
    el.classList.toggle('has-figure', hasScene(id));
    el.dataset.who = id || '';
    if (id !== cur) {
      cur = id;
      clear(who);
      if (!hasScene(id)) who.append(avatar(id, 'lg'), h('span.scene__name', { lang: 'ja' }, charName(id, { short: true }) || 'Cliente'));
    }
    if (curImg && curImg.dataset.src === src) return;
    const img = h('img.scene__img', { src, alt: '', decoding: 'async', draggable: 'false', dataset: { src } });
    const prev = curImg;
    curImg = img;
    art.append(img);
    if (!prev || reducedMotion() || app.pace < 1) { img.classList.add('is-on'); if (prev) prev.remove(); return; }
    requestAnimationFrame(() => requestAnimationFrame(() => img.classList.add('is-on')));
    setTimeout(() => prev.remove(), 700);
  }
  return { el, slot, show };
}

const SPEAKER_KINDS = new Set(['mc-meaning', 'translate-pick', 'listen-pick']);

export function createCounter(app, view, { header, main, onPause }) {
  let bottom = null;
  let keyFn = null;
  let primary = null;
  let continueFn = null;
  let alive = true;
  const extras = [];
  const memo = app.memo;
  const setBottom = (el) => { if (bottom) bottom.remove(); bottom = el; if (el) view.root.append(el); };
  const scene = createScene(app);
  main.before(scene.el);
  // the dialogue's lines arrive one by one inside the log: follow whoever speaks last
  const follow = new MutationObserver(() => {
    if (main.dataset.kind !== 'dialogue') return;
    const lines = main.querySelectorAll('.ep-log > .say[data-who]:not(.say--you)');
    const last = lines[lines.length - 1];
    if (last) scene.show(last.dataset.who);
  });
  follow.observe(main, { childList: true, subtree: true });

  const onKey = (e) => {
    if (!alive || document.querySelector('.sheet-backdrop')) return;
    const tag = (e.target && e.target.tagName) || '';
    const inField = tag === 'INPUT' || tag === 'TEXTAREA';
    if (e.key === 'Escape') { if (onPause) { e.preventDefault(); onPause(); } return; }
    if (e.key === 'Enter') {
      if (inField && !continueFn) return; // the input handles its own Enter
      if (e.target && e.target.closest && e.target.closest('.navbar, .gloss, .ep-what, .rd button')) return;
      e.preventDefault();
      if (continueFn) { continueFn(); return; }
      if (primary && !primary.btn.disabled) primary.run();
      return;
    }
    if (!inField && /^[1-9]$/.test(e.key) && keyFn && !continueFn && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); keyFn(Number(e.key)); }
  };
  document.addEventListener('keydown', onKey);

  function makeApi(task) {
    const t0 = performance.now();
    keyFn = null;
    return {
      app, task, caps: app.caps, who: task.who, pace: app.pace,
      elapsed: () => Math.round(performance.now() - t0),
      speak: (text) => (app.caps.voice && text ? app.audio.speak(text) : Promise.resolve(false)),
      canSay: (text) => !!(app.caps.voice && text && app.audio.canSay(text)),
      sfx: (name) => { try { app.audio.sfx(name); } catch { /* ignore */ } },
      keys: (fn) => { keyFn = fn; },
      bar(o) {
        const btn = h('button.btn.btn--primary', { dataset: { act: 'primary' } }, o.label || 'Comprobar');
        let submitFn = o.submit || (() => {});
        const run = () => { if (!btn.disabled) submitFn(); };
        btn.addEventListener('click', run);
        btn.disabled = o.enabled === false;
        const hintBtn = o.hint ? h('button.btn.btn--secondary.btn--hint', { dataset: { act: 'hint' }, 'aria-label': o.hintLabel || 'Pista', on: { click: () => o.hint() } },
          h('span.hint-icon', { 'aria-hidden': 'true' }), h('span.btn--hint__txt', 'Pista')) : null;
        setBottom(h('div.action-bar', hintBtn, btn));
        primary = { btn, run };
        return {
          setEnabled: (v) => { btn.disabled = !v; },
          setLabel: (l) => { btn.textContent = l; },
          hideHint: () => { if (hintBtn) { hintBtn.disabled = true; hintBtn.classList.add('is-used'); } },
          onSubmit: (fn) => { submitFn = fn; },
        };
      },
    };
  }

  async function runTask(task) {
    const hour = task.hour || '22:00';
    if (header) {
      setClock(header, hour); setSeg(header, task.n || 1, task.of || 1);
      // the dialogue's scene strip sticks right under the header bar
      if (header.offsetHeight) view.root.style.setProperty('--bar-h', `${header.offsetHeight}px`);
    }
    app.setHour(skyHour(hour), hour);
    closeGloss();
    clear(main);
    try { window.scrollTo(0, 0); } catch { /* not in a browser */ }
    clear(scene.slot);
    main.dataset.kind = task.kind;
    scene.el.dataset.kind = task.kind;
    scene.show(task.who || 'c:tencho');
    const arriving = task.who && task.who !== memo.lastWho;
    memo.lastWho = task.who;
    if (arriving && task.kind !== 'dialogue' && task.kind !== 'reading') {
      scene.slot.append(h('p.arrival', { 'aria-live': 'polite' }, h('span.arrival__bell', { 'aria-hidden': 'true' }, '🔔'),
        STAFF.includes(task.who) ? `${charName(task.who, { short: true })} se acerca al mostrador` : `Entró ${charName(task.who, { short: true }) || 'un cliente'}`));
      try { app.audio.sfx('chime'); } catch { /* ignore */ }
    }
    if (task.leech) {
      main.append(h('aside.postit.postit--turn', h('p.postit__from', { lang: 'ja' }, '店長より'),
        h('p.postit__body', 'Esta te cuesta. ', task.leech.mn || task.leech.explain || ''), task.leech.contrast ? h('p.postit__body', task.leech.contrast) : null));
    }
    const mod = exerciseFor(task.kind);
    const api = makeApi(task);
    let outcome;
    try {
      if (!mod) throw new Error('Tipo de ejercicio desconocido: ' + task.kind);
      const p = mod.render(main, task, api);
      // the customer's line goes up into the scene, next to the person saying it
      const line = main.firstElementChild && main.firstElementChild.matches('.say') ? main.firstElementChild : null;
      if (line) {
        scene.slot.append(line);
        const bub = line.querySelector('.bubble');
        if (bub && app.caps.voice && task.data && task.data.speak && SPEAKER_KINDS.has(task.kind) && app.audio.canSay(task.data.speak)) {
          bub.classList.add('has-speak');
          bub.append(h('button.bubble__speak', { 'aria-label': 'Escuchar', on: { click: (e) => { e.stopPropagation(); api.speak(task.data.speak); } } }, '🔊'));
        }
      }
      scene.el.classList.toggle('has-line', !!line);
      if (arriving) { const s = line || main.querySelector('.say'); if (s) s.classList.add('is-arriving'); }
      // a product you already saw: a small 半額 price tag up in the scene, never on the answer area
      if (task.phase === 'review' || task.phase === 'review-pairs') {
        const tag = h('span.half-tag', { role: 'note', 'aria-label': 'Producto al 半額: ya lo viste' },
          h('span.half-tag__jp', { lang: 'ja' }, '半額'), h('span.half-tag__txt', 'ya lo viste'));
        (line || scene.el).append(tag);
      }
      if (app.hooks && app.hooks.onTask) app.hooks.onTask(task, main);
      outcome = await p;
    } catch (e) {
      console.error(e);
      if (app.hooks && app.hooks.onError) app.hooks.onError(e, task);
      outcome = { correct: true, ms: 0, hintUsed: false, firstTry: true, failed: true };
    }
    return outcome;
  }

  function showFeedback(task, outcome) {
    return new Promise((resolve) => {
      const fb = feedbackPanel(task, outcome, extras.splice(0));
      keyFn = null;
      primary = null;
      setBottom(fb);
      try { app.audio.sfx(outcome.correct ? (outcome.sfx || 'correct') : 'wrong'); } catch { /* ignore */ }
      if (outcome.correct && app.caps.voice && task.data.speak) app.audio.speak(task.data.speak);
      const btn = fb.querySelector('[data-act="continue"]');
      const go = () => { if (continueFn !== go) return; continueFn = null; resolve(); };
      continueFn = go;
      btn.addEventListener('click', go);
      setTimeout(() => { try { btn.focus({ preventScroll: true }); } catch { /* ignore */ } }, 60);
      if (app.hooks && app.hooks.onFeedback) app.hooks.onFeedback(task, outcome, fb);
    });
  }

  return {
    runTask, showFeedback, setBottom, extras,
    destroy() {
      alive = false;
      follow.disconnect();
      document.removeEventListener('keydown', onKey);
      closeGloss();
      try { app.audio.stopSpeaking(); } catch { /* ignore */ }
    },
  };
}

export const turnScreen = {
  id: 'turno',
  path: 'turno',
  navbar: false,
  mount(view, app) {
    let alive = true;
    let paused = false;
    const memo = app.memo;
    memo.turnEvents = memo.turnEvents || [];
    const header = storefront({ seg: { n: 1, of: 14 }, onPause: () => pause(), yen: app.state.meta.yen || 0 });
    const main = h('main.screen.turn-screen');
    view.root.append(header, main);
    const counter = createCounter(app, view, { header, main, onPause: () => pause() });

    function pause() {
      if (paused || !alive) return;
      paused = true;
      const t = currentTask(app.state);
      app.sheet({
        title: 'Pausa en la caja',
        body: h('p.small.soft', t ? `Vas por el cliente ${t.n} de ${t.of}. Lo que ya atendiste queda guardado; si te vas, retomás desde acá.` : 'El turno queda guardado.'),
        actions: [
          { id: 'resume', label: 'Seguir atendiendo', kind: 'primary', onClick: () => {} },
          { id: 'leave', label: 'Dejar el turno por ahora', kind: 'ghost', onClick: () => app.go('#/') },
        ],
        onClose: () => { paused = false; },
      });
    }

    function handleEvents(events) {
      for (const e of events || []) {
        if (e.type === 'furigana-off') { memo.turnEvents.push(e); counter.extras.push(e.text || 'Leíste una palabra sin ayuda.'); }
        else if (e.type === 'new-paused') app.toast(e.text || 'Bajemos el ritmo: seguimos con lo que ya viste.', { icon: '🍵', soft: true });
        else if (e.type === 'leech') app.toast('店長 pegó un post-it en la caja: esta te está costando.', { icon: '📌', soft: true });
        else if (['unit-done', 'episode-ready', 'production-unlocked'].includes(e.type)) memo.turnEvents.push(e);
      }
    }

    function finish() {
      const now = app.now();
      const f = finishTurn(app.state, app.content, now);
      app.commit(f.state);
      memo.ticket = { summary: f.summary, events: [...memo.turnEvents, ...(f.events || [])], at: now, preview: previewTomorrow(f.state, app.content, now) };
      memo.turnEvents = [];
      memo.lastWho = null;
      if (app.hooks && app.hooks.onTurnEnd) app.hooks.onTurnEnd(memo.ticket);
      if (alive) app.go('#/ticket');
    }

    function empty(text) {
      clear(main);
      setSeg(header, 0, 1);
      main.append(sayLine('c:tencho', h('p.say-text', text || 'No hay nada pendiente por ahora. Volvé más tarde.')));
      counter.setBottom(h('div.action-bar', h('button.btn.btn--primary', { on: { click: () => app.go('#/') } }, 'Volver al local')));
    }

    async function loop() {
      while (alive) {
        const task = currentTask(app.state);
        if (!task) { finish(); return; }
        const outcome = await counter.runTask(task);
        if (!alive) return;
        const clean = { correct: !!outcome.correct, ms: outcome.ms || 0, hintUsed: !!outcome.hintUsed, firstTry: outcome.firstTry !== false, n: task.n };
        if (outcome.nearMiss) clean.nearMiss = outcome.nearMiss;
        if (Array.isArray(outcome.missed)) clean.missed = outcome.missed;
        const res = submit(app.state, app.content, clean, app.now());
        app.commit(res.state);
        handleEvents(res.events);
        if (app.hooks && app.hooks.onSubmit) app.hooks.onSubmit(task, clean, res.events, outcome);
        if (task.kind === 'intro' || task.kind === 'dialogue' || outcome.failed) {
          try { app.audio.sfx(task.kind === 'intro' ? 'stamp' : 'chime'); } catch { /* ignore */ }
          await wait(120 * app.pace);
        } else {
          await counter.showFeedback(task, outcome);
        }
      }
    }

    // start or resume
    const now = app.now();
    const r = startTurn(app.state, app.content, now, { size: app.state.settings.turnSize, caps: app.caps });
    app.commit(r.state);
    // the recordings of this turn's words: fetched now, so they start at once and survive a lost connection
    try { if (app.caps.voice) app.audio.preloadSpeech(((r.state.turn && r.state.turn.queue) || []).map((x) => { const it = app.content.items[x.itemId]; return it ? speakOf(it) : null; })); } catch { /* ignore */ }
    const types = (r.events || []).map((e) => e.type);
    if (types.includes('turn-finished')) app.toast('Cerramos el turno que había quedado abierto.', { icon: '🧾', soft: true });
    if (types.includes('turn-resumed')) app.toast('Retomamos donde lo dejaste.', { icon: '↩︎', soft: true });
    if (types.includes('turn-start')) { memo.turnEvents = []; memo.lastWho = null; }
    handleEvents(r.events);
    if (!currentTask(app.state)) {
      const ev = (r.events || []).find((e) => e.type === 'turn-empty');
      empty(ev && ev.text);
    } else {
      loop().catch((e) => { console.error(e); if (app.hooks && app.hooks.onError) app.hooks.onError(e); });
    }

    return () => { alive = false; counter.destroy(); };
  },
};

export default turnScreen;
