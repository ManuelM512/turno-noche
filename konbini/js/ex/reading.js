// reading: the long reading at the end of a night (lectura larga, SPEC §11). The whole passage on
// paper (tap any word for its gloss), the （注） notes under it, then exam-style questions in Japanese
// appended one at a time below the text (the passage stays above, like the dialogue's questions),
// then a closing card. Outside the turn: nothing here touches cards; the screen stores the result.
//
// task.data = readingData() of js/core/reading.js. Optional task hooks (set by js/ui/lectura.js):
//   task.onResult({ right, of, ms, lookups }) -> { firstTime, reward } | null   (called once, before the closing card)
//   task.examMode: boolean (initial state of the toggle)  ·  task.onExamMode(on)   (remember the choice)
// Resolves { correct, ms, hintUsed:false, firstTry:true, right, of, lookups, action:'back'|'again' }.
import { h, renderSentence } from './common.js';
import { reducedMotion } from '../ui/dom.js';

export const id = 'reading';
export const canRun = () => true;

const pl = (n, one, many) => `${n} ${n === 1 ? one : many}`;

function aboutChars(n) {
  return n >= 100 ? Math.round(n / 10) * 10 : n;
}

function minutesText(ms) {
  const m = Math.round((ms || 0) / 60000);
  return m < 1 ? 'menos de un minuto' : pl(m, 'minuto', 'minutos');
}

/** One line of Japanese (title, sentence, question, option) as inline tokens. */
function jpLine(line, opts = {}) {
  return renderSentence(line, { tag: opts.tag || 'span', cls: opts.cls || '', tapReadings: true });
}

export function render(el, task, api) {
  const d = task.data;
  return new Promise((resolve) => {
    const qs = d.questions || [];
    const lookups = new Set();
    let right = 0;
    let busy = false;
    let exam = !!task.examMode;

    const scrollTo = (node, block = 'start') => { try { node.scrollIntoView({ block, behavior: reducedMotion() ? 'auto' : 'smooth' }); } catch { /* ignore */ } };

    // ---- header: eyebrow, title, intro, length + exam time, the exam-mode toggle
    const examBtn = h('button.ep-what.rd-toggle', { 'aria-pressed': String(exam), on: { click: () => setExam(!exam) } }, 'Modo examen');
    const head = h('header.ep-head.rd-head', { dataset: { glossHost: '' } },
      h('p.ep-head__eyebrow', ['Lectura', `noche ${d.n}`, d.kind].filter(Boolean).join(' · ')),
      h('h2.ep-head__title.rd-title', { lang: 'ja' }, jpLine(d.title)),
      d.intro ? h('p.ep-head__recap', d.intro) : null,
      h('p.rd-meta', h('span', `≈ ${aboutChars(d.chars)} caracteres · en el examen, unos ${pl(d.minutes, 'minuto', 'minutos')}`), examBtn));

    // ---- the passage, whole, paragraph by paragraph; the Spanish waits for the end
    const paraEs = [];
    const text = h('article.rd-text', { 'aria-label': 'Texto' },
      d.paras.map((p, i) => {
        const es = h('p.rd-para__es', { hidden: true }, p.map((s) => s.es).filter(Boolean).join(' '));
        paraEs.push(es);
        return h('div.rd-para', { dataset: { glossHost: '' } },
          h('p.jp.rd-para__jp', { lang: 'ja', 'aria-label': `Párrafo ${i + 1}` }, p.map((s) => (s.br ? [jpLine(s, { cls: 'rd-sent' }), h('br')] : jpLine(s, { cls: 'rd-sent' })))), es);
      }),
      d.notes && d.notes.length ? h('aside.rd-notes', { 'aria-label': 'Notas' },
        d.notes.map((n) => h('p.rd-note', h('span.rd-note__tag', { lang: 'ja' }, '（注）'),
          h('span', { lang: 'ja' }, n.r ? h('ruby', n.t, h('rt', n.r)) : n.t, '：'), h('span.rd-note__es', n.n)))) : null);

    const log = h('div.ep-log.rd-log', text);
    const root = h('div.rd', { class: exam ? 'rd--exam' : '' }, head, log);
    el.append(root);

    // distinct words looked up (capture: the word's own handler stops the click from bubbling)
    root.addEventListener('click', (e) => {
      const w = e.target && e.target.closest ? e.target.closest('button.w') : null;
      if (!w || w.classList.contains('is-open')) return;
      lookups.add(w.dataset.v || w.dataset.g || w.getAttribute('aria-label') || w.textContent);
    }, true);

    function setExam(on) {
      exam = on;
      root.classList.toggle('rd--exam', on);
      examBtn.setAttribute('aria-pressed', String(on));
      if (task.onExamMode) { try { task.onExamMode(on); } catch { /* ignore */ } }
      api.sfx('tap');
    }

    const bar = api.bar({ label: qs.length ? 'Ya leí: a las preguntas' : 'Terminé de leer', submit: () => start(), enabled: true });

    function start() {
      if (busy) return;
      busy = true;
      if (qs.length) askQuestions(); else closing();
    }

    async function askQuestions() {
      for (let qi = 0; qi < qs.length; qi++) {
        const q = qs[qi];
        const qEs = h('p.rd-es', { hidden: true }, q.q.es);
        const box = h('section.ep-q.rd-q', { dataset: { glossHost: '' }, 'aria-label': `Pregunta ${qi + 1} de ${qs.length}` },
          h('p.ep-q__n', h('span', { lang: 'ja' }, `問い ${qi + 1} / ${qs.length}`), h('span.rd-q__es', `Pregunta ${qi + 1} de ${qs.length}`)),
          h('div.rd-q__q', h('p.jp', { lang: 'ja' }, jpLine(q.q)), qEs));
        const optEs = [];
        const rows = q.options.map((o, i) => {
          const es = h('p.rd-es', { hidden: true }, o.es);
          optEs.push(es);
          const pick = h('button.rd-pick', { 'aria-label': `Elegir la opción ${i + 1}`, on: { click: () => choose(i) } }, String(i + 1));
          return { li: h('li.rd-opt', pick, h('div.rd-opt__body', h('p.jp', { lang: 'ja' }, jpLine(o)), es)), pick };
        });
        box.append(h('ol.rd-opts', rows.map((r) => r.li)));
        log.append(box);
        scrollTo(box);
        let choose = () => {};
        await new Promise((res) => {
          let done = false;
          choose = (i) => {
            if (done || i < 0 || i >= rows.length) return;
            done = true;
            const ok = i === q.answer;
            if (ok) right++;
            api.sfx(ok ? 'correct' : 'almost');
            rows.forEach((r, j) => {
              r.pick.disabled = true;
              r.li.classList.add(j === q.answer ? 'is-correct' : j === i ? 'is-wrong' : 'is-dimmed');
            });
            const showEs = h('button.ep-what', { 'aria-expanded': 'false', on: { click: () => {
              const on = qEs.hidden;
              qEs.hidden = !on; optEs.forEach((x) => { x.hidden = !on; });
              showEs.textContent = on ? 'ocultar el español' : 'ver en español';
              showEs.setAttribute('aria-expanded', String(on));
            } } }, 'ver en español');
            const fb = h('div.rd-why', { 'aria-live': 'polite', class: ok ? 'is-ok' : 'is-miss' },
              h('p.rd-why__head', ok ? '✓ Eso es.' : `La respuesta es la ${q.answer + 1}.`),
              q.why ? h('p.rd-why__text', q.why) : null, showEs);
            box.append(fb);
            scrollTo(fb, 'nearest');
            bar.setLabel(qi + 1 < qs.length ? 'Siguiente pregunta' : 'Ver cómo te fue');
            bar.setEnabled(true);
            bar.onSubmit(() => res());
          };
          bar.setLabel('Elegí una respuesta');
          bar.setEnabled(false);
          api.keys((n) => choose(n - 1));
        });
        api.keys(() => {});
      }
      closing();
    }

    function closing() {
      const result = { right, of: qs.length, ms: api.elapsed(), lookups: lookups.size };
      let rec = null;
      if (task.onResult) { try { rec = task.onResult(result); } catch (e) { console.error(e); } }
      const done = (action) => resolve({ correct: !qs.length || right / qs.length >= 0.5, ms: result.ms, hintUsed: false, firstTry: true, ...result, action });
      const tr = d.paras.map((p, i) => {
        const es = h('p.rd-end__es', { hidden: true }, paraEs[i].textContent);
        const b = h('button.ep-what', { 'aria-expanded': 'false', on: { click: () => {
          es.hidden = !es.hidden;
          b.textContent = es.hidden ? `ver traducción · párrafo ${i + 1}` : `ocultar · párrafo ${i + 1}`;
          b.setAttribute('aria-expanded', String(!es.hidden));
        } } }, `ver traducción · párrafo ${i + 1}`);
        return h('div.rd-end__tr', b, es);
      });
      const card = h('section.ep-hook.rd-end', { 'aria-live': 'polite' },
        h('p.ep-hook__eyebrow', 'Fin de la lectura'),
        qs.length ? h('p.rd-end__score', `Entendiste ${right} de ${qs.length}.`) : null,
        h('ul.rd-end__stats',
          h('li', `Tardaste ${minutesText(result.ms)}; en el examen tendrías unos ${pl(d.minutes, 'minuto', 'minutos')}.`),
          h('li', result.lookups ? `Buscaste ${pl(result.lookups, 'palabra', 'palabras')}.` : 'No buscaste ninguna palabra.'),
          rec && rec.firstTime && rec.reward ? h('li.rd-end__yen', `Primera vez: +¥${rec.reward}`) : null),
        d.title.es ? h('p.rd-end__title', h('span', { lang: 'ja' }, d.title.jp), ` — ${d.title.es}`) : null,
        tr,
        qs.length && right < qs.length ? h('div.rd-end__actions', h('button.btn.btn--secondary.btn--block', { dataset: { act: 'again' }, on: { click: () => done('again') } }, 'Leerla otra vez')) : null);
      log.append(card);
      scrollTo(card);
      api.sfx('chime');
      api.keys(() => {});
      bar.setLabel('Volver al cuaderno');
      bar.setEnabled(true);
      bar.onSubmit(() => done('back'));
    }
  });
}

export default { id, canRun, render };
