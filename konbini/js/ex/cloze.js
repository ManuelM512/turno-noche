// cloze: a coffee-stained note (or an order said halfway) with a gap: a particle or a word.
// Choice or typed, as the engine decides.
import { checkSynonym } from '../core/engine.js';
import { h, choiceFlow, sayLine, renderSentence, kanaInput, typedFlow, romajiCrib, charNameShort } from './common.js';

export const id = 'cloze';
export const canRun = () => true;

export function render(el, task, api) {
  const d = task.data;
  const blank = h('span.blank.is-active', { 'aria-label': 'hueco' }, ' ');
  const text = renderSentence(d.sentence, { blank: () => blank, cls: 'note__text', kanaNight: !!d.romaji });
  const hintLine = h('p.note__hint', d.es ? `«${d.es}»` : '');
  const who = (d.sentence && d.sentence.who && d.sentence.who !== 'c:you') ? d.sentence.who : api.who;
  const note = h('div.note', { dataset: { glossHost: '' } }, h('p.note__who', `Nota de ${charNameShort(who)}`), text, hintLine, romajiCrib(d.romaji));
  const line = sayLine(api.who, h('p.say-text', d.input === 'type' ? 'Se me manchó la nota con café… ¿qué falta? Escribilo.' : 'Se me manchó la nota con café… ¿qué falta?'));
  el.append(line, h('div.counter', note));
  const fill = (txt, ok) => {
    blank.textContent = txt || ' ';
    blank.classList.remove('is-active');
    blank.classList.add(ok ? 'is-correct' : 'is-wrong');
  };
  const hintText = d.hint ? `Pista: ${d.hint}` : null;
  if (d.input === 'type') {
    const ki = kanaInput({ script: d.script, cls: 'note__input', placeholder: 'escribí lo que falta', label: 'Lo que falta',
      onInput: (v) => { blank.textContent = v || ' '; } });
    note.append(h('div.note__write', ki.input));
    return typedFlow(api, ki, d.target, {
      synonym: (v) => checkSynonym(task, v),
      hint: hintText ? () => { hintLine.textContent = hintText; hintLine.classList.add('is-hint'); return true; } : null,
      onCheck: (st, res) => {
        if (st === 'near') { hintLine.textContent = res.message + ' Probá de nuevo.'; hintLine.classList.add('is-hint'); return; }
        fill(st === 'ok' ? d.answerText : ki.value(), st === 'ok');
      },
    });
  }
  const opts = h('div.opts.opts--center');
  note.after(opts);
  return choiceFlow(api, task, {
    container: opts, options: d.options, answer: d.answer, itemTag: 'button.opt', label: 'Completar',
    hint: hintText ? () => { hintLine.textContent = hintText; hintLine.classList.add('is-hint'); return true; } : false,
    hintLabel: 'Pista',
    renderOpt: (o) => h('span', { lang: 'ja' }, o.text),
    onReveal: (ok, given) => fill(ok ? d.answerText : given && given.text, ok),
  }).then((o) => {
    if (!o.correct) setTimeout(() => { blank.textContent = d.answerText; blank.classList.add('is-fixed'); }, 700 * api.pace);
    return o;
  });
}

export default { id, canRun, render };
