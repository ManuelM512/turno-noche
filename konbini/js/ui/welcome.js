// First run: 店長 welcomes you, two quick questions in his voice (how many shifts a day, how much Japanese
// you read already) and, if you read some, a short adaptive placement check. A beginner is in the
// first exercise after two taps. Exports kept from the provisional version: WELCOME, welcomeScreen,
// firstRunGuard, default.
import { applyPlacement } from '../core/engine.js';
import { h, clear, storefront, sayLine, setClock, setSeg, fmt } from './dom.js';
import { createCounter } from './session.js';
import { createLadder, assumedKnown } from './chequeo.js';
import { plural, put } from './meta-util.js';
import { playPrologue } from './prologo.js';

export const WELCOME = 'Llegaste justo: el delantal está colgado atrás. Hoy no entendés ni las etiquetas, y está bien: turno a turno te prometo que vas a leer todo lo que pasa por esta caja.';

const LEVELS = [
  { id: 'nada', title: 'Nada todavía', sub: 'Empiezo de cero, con las primeras letras', primary: true },
  { id: 'kana', title: 'Hiragana y katakana', sub: 'Los leo, aunque despacio' },
  { id: 'basics', title: 'Algo de lo básico', sub: 'Ya sé kana y algunas palabras y frases' },
];

export const welcomeScreen = {
  id: 'bienvenida',
  path: 'bienvenida',
  navbar: false,
  mount(view, app) {
    let alive = true;
    let goal = Math.min(3, Math.max(1, app.state.settings.dailyGoal || 1));
    const header = storefront({ time: '22:00', label: 'Tu turno empieza' });
    const main = h('main.screen.welcome');
    view.root.append(header, main);
    let counter = null;
    let stopPrologue = null;

    const withFlags = (s, extra = {}) => ({ ...s, meta: { ...s.meta, flags: { ...s.meta.flags, onboarded: true, firstRunAt: s.meta.flags.firstRunAt || app.now(), ...extra } } });
    const saveGoal = () => { const s = app.state; if (s.settings.dailyGoal !== goal) app.commit({ ...s, settings: { ...s.settings, dailyGoal: goal } }); };
    const unlock = () => { try { app.audio.unlockAudio(); } catch { /* ignore */ } };

    function startFromZero() {
      unlock();
      saveGoal();
      const seen = (app.state.meta.flags || {}).prologueSeen;
      if (seen || app.selftest) { app.commit(withFlags(app.state, { prologueSeen: true })); app.go('#/turno'); return; }
      // the prologue is a scripted scene: it writes nothing but this flag, and only when it ends (or is skipped)
      const leave = () => { stopPrologue = null; app.commit(withFlags(app.state, { prologueSeen: true })); app.go('#/turno'); };
      stopPrologue = playPrologue(view.root, app, { onDone: leave, onSkip: leave });
    }

    // ---- step 1: welcome + two questions
    function hello() {
      clear(main);
      const goalSeg = h('div.seg.seg--block.bv-goal', { role: 'group', 'aria-label': 'Turnos por día' },
        [1, 2, 3].map((n) => h('button.seg__btn', { dataset: { goal: String(n) }, 'aria-pressed': String(n === goal), class: n === goal ? 'is-on' : '',
          on: { click: () => { goal = n; goalSeg.querySelectorAll('button').forEach((b) => { const on = Number(b.dataset.goal) === n; b.setAttribute('aria-pressed', String(on)); b.classList.toggle('is-on', on); }); goalHelp.textContent = goalText(); } } },
        String(n))));
      // honest pace (tests/helpers/pacing.mjs, good learner on the real course): the 15 kana nights
      // take about 150 days at one turn a day, 57 at two, 33 at three
      const goalText = () => (goal === 1 ? 'Uno por día: unos 5 minutos. Mantiene la racha; a este paso leés todas las letras en unos 5 meses.' : goal === 2 ? 'Dos por día: unos 10 minutos. Todas las letras en unos 2 meses: el ritmo que recomienda 店長.' : 'Tres por día: unos 15 minutos. Todas las letras en poco más de un mes.');
      const goalHelp = h('p.bv-help', goalText());
      main.append(
        h('p.eyebrow', 'Turno noche · primer día'),
        h('h1.welcome__title', h('span', { lang: 'ja' }, 'ヨルマート'), ' te da la bienvenida'),
        sayLine('c:tencho', h('p.say-text.welcome__line', WELCOME), { size: 'lg' }),
        h('section.bv-q', sayLine('c:tencho', h('p.say-text', '¿Cuántos turnos por día te animás a hacer?'), { size: 'sm', noName: true }), goalSeg, goalHelp),
        h('section.bv-q', sayLine('c:tencho', h('p.say-text', '¿Y de japonés, ya leés algo?'), { size: 'sm', noName: true }),
          h('div.bv-levels', LEVELS.map((l) => h('button.btn.btn--block.bv-level', { class: l.primary ? 'btn--primary btn--lg' : 'btn--secondary', dataset: { act: 'level', level: l.id },
            on: { click: () => (l.id === 'nada' ? startFromZero() : placement(l.id)) } },
          h('span.bv-level__t', l.primary ? '🔑 ' + l.title : l.title), h('span.bv-level__s', l.sub))))));
    }

    // ---- step 2: placement check
    async function placement(level) {
      unlock();
      saveGoal();
      const base = withFlags(app.state, { prologueSeen: true });
      clear(main);
      main.classList.remove('welcome');
      main.classList.add('turn-screen');
      setClock(header, '22:00'); setSeg(header, 1, 14);
      const ladder = createLadder(app.state, app.content, level, 'p' + Math.floor(app.now() / 60000));
      counter = createCounter(app, view, { header, main, onPause: () => pause() });
      const pause = () => app.sheet({
        title: 'Prueba de ubicación',
        body: h('p.small.soft', 'Son unas preguntas rápidas para saber en qué noche sentarte. No hay nota ni castigo.'),
        actions: [{ id: 'stay', label: 'Seguir', kind: 'primary' },
          { id: 'zero', label: 'Mejor empiezo de cero', kind: 'ghost', onClick: () => { alive = false; startFromZero(); } }],
      });
      let t;
      while (alive && (t = ladder.next())) {
        const asked = ladder.asked;
        const task = { ...t, n: asked + 1, of: Math.max(ladder.bands.length * 2 + 2, asked + 3) };
        const outcome = await counter.runTask(task);
        if (!alive) return;
        ladder.answer(!!outcome.correct);
        await new Promise((r) => setTimeout(r, 420 * app.pace));
      }
      if (!alive) return;
      const res = ladder.result() || { night: 1, passedBands: 0, asked: ladder.asked };
      counter.setBottom(null);
      counter.destroy();
      counter = null;
      result(res, base);
    }

    // ---- step 3: result
    function result(res, base) {
      const c = app.content;
      const night = Math.min(res.night, c.units[c.units.length - 1].n);
      const placed = night > 1 ? applyPlacement(base, c, night, app.now()).state : base;
      app.commit(placed);
      app.setHour('5');
      clear(main);
      main.classList.add('welcome'); main.classList.remove('turn-screen');
      setClock(header, '22:00'); setSeg(header, 0, 1);
      const u = c.unitByN[night] || c.units.find((x) => x.n === night);
      const k = assumedKnown(c, night);
      const bits = [];
      if (k.kana) bits.push(`${fmt(k.kana)} kana`);
      if (k.vocab) bits.push(`${fmt(k.vocab)} palabras`);
      if (k.kanji) bits.push(`${fmt(k.kanji)} kanji`);
      if (k.grammar) bits.push(`${fmt(k.grammar)} ${plural(k.grammar, 'punto de gramática', 'puntos de gramática')}`);
      put(main, 
        h('p.eyebrow', 'Resultado de la prueba'),
        h('h1.bv-result__title', night === 1 ? 'Empezás en la noche 1' : `Empezás en la noche ${night}`),
        u ? h('p.bv-result__night', `«${u.title}»`) : null,
        night === 1
          ? sayLine('c:tencho', h('p.say-text', 'Vamos desde las primeras letras. Con lo que ya viste, las primeras noches van a pasar volando.'))
          : sayLine('c:tencho', h('p.say-text', `Por lo que respondiste, doy por sabido hasta la noche ${night - 1}: ${bits.join(', ')}. No lo borro: te lo voy a hacer repasar de a poco, unas pocas cosas por turno, para confirmar que está firme.`)),
        res.allPassed ? h('p.small.soft', 'Respondiste todo bien. Lo que más avanzado está escrito hoy es esta noche; si querés, después podés rendir las siguientes desde el cuaderno.') : null,
        h('div.stack.stack--3.bv-result__go',
          h('button.btn.btn--primary.btn--lg.btn--block', { dataset: { act: 'start-placed' }, on: { click: () => { unlock(); app.go('#/turno'); } } }, night === 1 ? '🔑 Ponerme el delantal' : `🔑 Empezar en la noche ${night}`),
          night > 1 ? h('button.btn.btn--ghost.btn--block', { dataset: { act: 'start-one' }, on: { click: () => { unlock(); app.commit(base); app.go('#/turno'); } } }, 'Prefiero empezar desde la noche 1') : null));
    }

    hello();
    return () => { alive = false; if (counter) counter.destroy(); if (stopPrologue) stopPrologue(); };
  },
};

/** Guard: until onboarded, the home route shows the welcome. */
export function firstRunGuard(route, app) {
  const flags = app.state.meta.flags || {};
  if (!flags.onboarded && route && route.screen.id === 'home') return '#/bienvenida';
  return null;
}

export default welcomeScreen;
