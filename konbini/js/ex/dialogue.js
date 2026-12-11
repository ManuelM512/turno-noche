// dialogue: the regular's episode that closes the night. Lines appear one at a time (tap any word
// for its gloss), narration is set apart from speech, then comprehension questions, then the hook.
import { h, sayLine, renderSentence, romajiCrib } from './common.js';
import { wait, reducedMotion } from '../ui/dom.js';

export const id = 'dialogue';
export const canRun = () => true;

export function render(el, task, api) {
  const d = task.data;
  return new Promise((resolve) => {
    const lines = d.lines || [];
    const qs = d.questions || [];
    let li = 0;
    let right = 0;
    let busy = false;
    const head = h('header.ep-head',
      h('p.ep-head__eyebrow', `Episodio · noche ${d.n}`),
      h('h2.ep-head__title', d.title || 'Episodio'),
      d.recap ? h('p.ep-head__recap', h('b', 'Antes: '), d.recap) : null);
    const log = h('div.ep-log', { dataset: { glossHost: '' } });
    el.append(...[head, log, romajiCrib(d.romaji)].filter(Boolean));
    const scrollTo = (node) => { try { node.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' }); } catch { /* ignore */ } };

    const bar = api.bar({ label: 'Siguiente', submit: () => next(), enabled: true });

    async function showLine(ln) {
      if (ln.narr != null) {
        const n = h('p.ep-narr', ln.narr);
        log.append(n); scrollTo(n);
        return;
      }
      const you = ln.who === 'c:you';
      const typing = sayLine(ln.who, h('span.bubble__typing', { 'aria-label': 'Escribiendo' }, h('i'), h('i'), h('i')), { you, noName: you });
      log.append(typing); scrollTo(typing);
      await wait(420 * api.pace);
      const es = h('span.bubble__es.ep-es', { hidden: true }, ln.sentence.es);
      const reveal = h('button.ep-what', { on: { click: (e) => { e.stopPropagation(); es.hidden = !es.hidden; reveal.textContent = es.hidden ? '¿qué dijo?' : 'ocultar'; } } }, '¿qué dijo?');
      const line = sayLine(ln.who, [renderSentence(ln.sentence, { kanaNight: !!d.romaji }), es, reveal], { you, noName: you, cls: 'ep-line' });
      typing.replaceWith(line);
      scrollTo(line);
      if (api.caps.voice && ln.speak) api.speak(ln.speak);
    }

    async function next() {
      if (busy) return;
      busy = true;
      bar.setEnabled(false);
      if (li < lines.length) {
        await showLine(lines[li++]);
        api.sfx('tap');
        if (li >= lines.length) bar.setLabel(qs.length ? 'A ver si entendiste' : 'Seguir');
        busy = false; bar.setEnabled(true);
        return;
      }
      busy = false;
      if (qs.length) askQuestions(); else closing();
    }

    async function askQuestions() {
      for (let qi = 0; qi < qs.length; qi++) {
        const q = qs[qi];
        const box = h('section.ep-q', h('p.ep-q__n', `Pregunta ${qi + 1} de ${qs.length}`), h('p.ep-q__q', q.q));
        const choices = h('div.choices.choices--list');
        box.append(choices);
        log.append(box); scrollTo(box);
        await new Promise((res) => {
          const btns = q.options.map((o, i) => {
            const b = h('button.choice', { dataset: { idx: i, q: qi }, on: { click: () => pick(i) } }, h('span.key-hint', { 'aria-hidden': 'true' }, String(i + 1)), h('span.choice__es', o));
            choices.append(b);
            return b;
          });
          let done = false;
          function pick(i) {
            if (done) return;
            done = true;
            const ok = i === q.answer;
            if (ok) right++;
            api.sfx(ok ? 'correct' : 'almost');
            btns.forEach((b, j) => { b.disabled = true; b.classList.add(j === q.answer ? 'is-correct' : j === i ? 'is-wrong' : 'is-dimmed'); });
            bar.setLabel(qi + 1 < qs.length ? 'Siguiente pregunta' : 'Seguir');
            bar.setEnabled(true);
            bar.onSubmit(() => res());
          }
          bar.setLabel('Elegí una respuesta');
          bar.setEnabled(false);
          api.keys((n) => pick(n - 1));
        });
      }
      closing();
    }

    function closing() {
      const ok = !qs.length || right / qs.length >= 0.5;
      const card = h('section.ep-hook',
        qs.length ? h('p.ep-hook__score', `Entendiste ${right} de ${qs.length}.`) : null,
        d.hook ? [h('p.ep-hook__eyebrow', 'Continuará…'), h('p.ep-hook__text', d.hook)] : h('p.ep-hook__text', 'Fin del episodio.'));
      log.append(card); scrollTo(card);
      api.sfx('chime');
      bar.setLabel('Cerrar el episodio');
      bar.setEnabled(true);
      bar.onSubmit(() => resolve({ correct: ok, ms: api.elapsed(), hintUsed: false, firstTry: true, given: `${right}/${qs.length}`, right, of: qs.length }));
    }

    next();
  });
}

export default { id, canRun, render };
