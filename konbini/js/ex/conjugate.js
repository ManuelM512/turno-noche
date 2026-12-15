// conjugate: the label printer — the verb goes in, the requested form comes out.
import { h, sayLine, answerDiff, kanaInput, typedFlow, choiceFlow, jpText, renderSentence } from './common.js';

export const id = 'conjugate';
export const canRun = () => true;

export function render(el, task, api) {
  const d = task.data;
  const w = d.word;
  const out = h('div.printer__out');
  const printer = h('div.printer',
    h('div.printer__head', h('span', 'ETIQUETADORA'), h('i.printer__led', { 'aria-hidden': 'true' })),
    h('div.printer__io',
      h('div.printer__in', h('span.printer__cap', 'Entra'), h('span.printer__verb', jpText({ text: w.jp, reading: w.kana !== w.jp ? w.kana : null, furigana: w.furigana })), h('span.printer__gloss', Array.isArray(w.es) ? w.es.join(', ') : w.es)),
      h('span.printer__arrow', { 'aria-hidden': 'true' }, '→'),
      h('div.printer__form', h('span.printer__cap', 'Sale en'), h('span.form-badge', d.form.es))),
    h('div.printer__slot', { 'aria-hidden': 'true' }), out);
  const note = h('p.printer__note', d.form.note ? '' : '');
  const line = sayLine(api.who, h('p.say-text', `Pasá «${(w.base && w.base.jp) || w.jp}» por la etiquetadora: lo necesito en ${d.form.es}.`));
  el.append(line, h('div.counter', printer, note));
  const showNote = () => {
    const bits = [d.form.note];
    if (d.example) bits.push(null);
    note.textContent = d.form.note || 'Fijate en el ejemplo.';
    if (d.example) note.append(h('span.printer__ex', renderSentence(d.example, { tappable: false, gaps: false })));
    note.classList.add('is-on');
    return true;
  };
  const mark = (ok) => { printer.classList.toggle('is-correct', ok); printer.classList.toggle('is-wrong', !ok); };
  if (d.input === 'type') {
    const ki = kanaInput({ script: d.script, cls: 'printer__input', placeholder: ((w.base && w.base.kana) || w.kana || '').slice(0, 2) + '…', label: 'Forma pedida' });
    ki.input.setAttribute('autocapitalize', 'off');
    out.append(ki.input);
    return typedFlow(api, ki, d.target, {
      label: 'Imprimir', sfx: 'print',
      hint: d.form.note || d.example ? showNote : null,
      onCheck: (st, res, value) => {
        if (st === 'near') { note.textContent = res.message + ' Probá de nuevo.'; note.classList.add('is-on'); printer.classList.add('is-wrong'); return; }
        mark(st === 'ok');
        if (st === 'ok') out.classList.add('is-printed');
        if (st === 'wrong') out.append(answerDiff(value, d.target));
      },
    });
  }
  const opts = h('div.opts.opts--center');
  el.querySelector('.counter').append(opts);
  return choiceFlow(api, task, {
    container: opts, options: d.options, answer: d.answer, itemTag: 'button.opt', label: 'Imprimir', sfx: 'print',
    hint: d.form.note ? showNote : false, hintLabel: 'Pista',
    renderOpt: (o) => h('span', { lang: 'ja' }, o.text),
    onReveal: (ok) => { out.append(h('span.printer__text', { lang: 'ja' }, d.answerText)); mark(ok); out.classList.add('is-printed'); },
  });
}

export default { id, canRun, render };
