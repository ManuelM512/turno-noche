// "Rendir la noche": a short check over one night's own items. 85 % or more -> testOutUnit marks the
// night as done; otherwise we say kindly what to practise. Nothing is written until it passes.
import { unitStatus, testOutUnit } from '../core/engine.js';
import { h, clear, storefront, sayLine, setClock, setSeg, rubyNodes, stripWave, confetti } from './dom.js';
import { createCounter } from './session.js';
import { planTestOut, passed, PASS_RATE } from './chequeo.js';
import { hashQuery, plural } from './meta-util.js';

export const pruebaScreen = {
  id: 'prueba',
  path: 'prueba',
  navbar: false,
  mount(view, app) {
    const n = Number(hashQuery().get('noche'));
    const c = app.content;
    const u = c.units.find((x) => x.n === n);
    const st = u && unitStatus(app.state, c).find((x) => x.unit === u.id);
    const back = `#/cuaderno?noche=${n}`;
    if (!u || u.stub || !st || !['available', 'progress'].includes(st.status)) { setTimeout(() => app.go(u ? back : '#/cuaderno'), 0); return null; }
    let alive = true;
    const header = storefront({ time: '22:00', label: `Noche ${u.n}`, seg: { n: 1, of: 10 } });
    const main = h('main.screen.turn-screen.check');
    view.root.append(header, main);
    const leave = () => app.go(back);
    const counter = createCounter(app, view, {
      header, main,
      onPause: () => app.sheet({
        title: '¿Dejar la prueba?',
        body: h('p.small.soft', 'No se guarda nada de lo que respondiste. La noche sigue como estaba.'),
        actions: [{ id: 'stay', label: 'Seguir con la prueba', kind: 'primary' }, { id: 'leave', label: 'Salir', kind: 'ghost', onClick: leave }],
      }),
    });

    function intro() {
      clear(main);
      setClock(header, '22:00'); setSeg(header, 0, 10);
      main.append(h('p.eyebrow', `Noche ${u.n} · ${u.title}`),
        sayLine('c:tencho', h('p.say-text', 'Si ya conocés esta noche, no hace falta pasarla de nuevo. Te hago unas diez preguntas con lo que trae: si respondés bien el 85 % o más, la damos por hecha.')),
        h('p.small.soft', 'Si no llegás, no pasa nada: no se guarda nada y seguís con el turno de siempre. Tampoco hay yenes en juego.'));
      counter.setBottom(h('div.action-bar',
        h('a.btn.btn--ghost', { href: back }, 'Mejor no'),
        h('button.btn.btn--primary', { dataset: { act: 'start' }, on: { click: () => run() } }, 'Empezar la prueba')));
      app.setHour('23');
    }

    async function run() {
      const tasks = planTestOut(app.state, c, u.id, `${u.id}|${Math.floor(app.now() / 1000)}`);
      if (tasks.length < 4) {
        clear(main);
        main.append(sayLine('c:tencho', h('p.say-text', 'No me alcanza material para armar la prueba de esta noche. Mejor jugala de a poco.')));
        counter.setBottom(h('div.action-bar', h('a.btn.btn--primary', { href: back }, 'Volver')));
        return;
      }
      const results = [];
      for (const task of tasks) {
        if (!alive) return;
        const outcome = await counter.runTask(task);
        if (!alive) return;
        results.push({ task, ok: !!outcome.correct });
        await counter.showFeedback(task, outcome);
      }
      if (alive) result(results);
    }

    function result(results) {
      const right = results.filter((r) => r.ok).length;
      const total = results.length;
      const ok = passed(right, total);
      clear(main);
      setSeg(header, total + 1, total);
      app.setHour(ok ? '5' : '0');
      const missed = [...new Map(results.filter((r) => !r.ok).map((r) => [r.task.itemId, c.items[r.task.itemId]])).values()].filter(Boolean);
      const need = Math.ceil(total * PASS_RATE);
      if (ok) {
        const r = testOutUnit(app.state, c, u.id, app.now());
        app.commit(r.state);
        const card = h('section.chk-result.is-pass',
          h('h1', 'Noche rendida'),
          h('p.chk-result__score', `${right} de ${total}`),
          h('span.stamp.is-pending', h('span.stamp__big', { lang: 'ja' }, '済'), 'hecha'),
          h('p.say-text', `«${u.title}» queda marcada como hecha. Lo que traía pasa a tu repaso de a poco: lo vas a ir viendo al `, h('span.nowrap', { lang: 'ja' }, '半額'), ' en los próximos turnos para confirmar que sigue firme.'),
          missed.length ? h('p.small.soft', 'Tené a mano esto, que se te escapó: ', missedList(missed)) : null);
        main.append(card);
        const stamp = card.querySelector('.stamp');
        requestAnimationFrame(() => { stamp.classList.remove('is-pending'); stamp.classList.add('is-stamping'); confetti(card); });
        try { app.audio.sfx('fanfare'); } catch { /* ignore */ }
        counter.setBottom(h('div.action-bar', h('a.btn.btn--primary', { href: '#/cuaderno', dataset: { act: 'done' } }, 'Volver al cuaderno')));
      } else {
        main.append(h('section.chk-result',
          h('h1', 'Todavía no, y está bien'),
          h('p.chk-result__score', `${right} de ${total}`),
          sayLine('c:tencho', h('p.say-text', `Para rendirla hacían falta ${need}. Es una señal útil: esta noche todavía tiene cosas nuevas para vos, y jugarla es justo la forma de aprenderlas.`)),
          missed.length ? h('div.chk-missed', h('h2.section-title', 'Para practicar'), missedList(missed, true)) : null));
        counter.setBottom(h('div.action-bar',
          h('button.btn.btn--secondary', { dataset: { act: 'retry' }, on: { click: () => run() } }, 'Probar de nuevo'),
          h('a.btn.btn--primary', { href: '#/turno', dataset: { act: 'play' } }, 'Jugar el turno')));
      }
    }

    function missedList(items, block = false) {
      const nodes = items.slice(0, 8).map((it) => h(block ? 'li.chk-missed__it' : 'span.chk-missed__inline',
        h('span', { lang: 'ja' }, it.type === 'vocab' ? rubyNodes(stripWave(it.jp), stripWave(it.kana)) : (it.type === 'grammar' ? it.title : it.form)),
        ' ', h('span.soft', it.type === 'grammar' ? '' : `· ${(it.es && it.es[0]) || it.meaning}`)));
      if (block) return h('ul.chk-missed__list', nodes);
      return h('span', nodes.flatMap((x, i) => (i ? [', ', x] : [x])), items.length > 8 ? ` y ${items.length - 8} ${plural(items.length - 8, 'más', 'más')}` : '');
    }

    intro();
    return () => { alive = false; counter.destroy(); };
  },
};

export default pruebaScreen;
