// translate-pick: "¿Qué te acaba de decir?" — the customer says a sentence; pick its meaning.
import { h, choiceFlow, sayLine, renderSentence, romajiCrib } from './common.js';

export const id = 'translate-pick';
export const canRun = () => true;

export function render(el, task, api) {
  const d = task.data;
  const line = sayLine(api.who, [renderSentence(d.sentence, { kanaNight: !!d.romaji }), romajiCrib(d.romaji)]);
  const choices = h('div.choices.choices--list');
  el.append(line, h('p.counter-ask', '¿Qué te acaba de decir?'), h('div.counter', choices));
  if (api.caps.voice && d.speak) api.speak(d.speak);
  return choiceFlow(api, task, {
    container: choices, options: d.options, answer: d.answer, hint: true, label: 'Eso dijo',
    renderOpt: (o) => h('span.choice__es', o.text),
  });
}

export default { id, canRun, render };
