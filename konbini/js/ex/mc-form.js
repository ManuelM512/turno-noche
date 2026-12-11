// mc-form: meaning (or romaji) -> pick the right Japanese label among four to stick on the product.
import { h, choiceFlow, jpText, sayLine, romajiCrib, cueOf } from './common.js';

export const id = 'mc-form';
export const canRun = () => true;

export function render(el, task, api) {
  const d = task.data;
  const p = d.prompt || {};
  const kana = p.kind === 'romaji';
  const card = h('div.price-card',
    h('span.price-card__cap', kana ? 'Suena' : 'Producto'),
    h('span.price-card__text', { class: kana ? 'mono' : '' }, kana ? p.text : cueOf(p)),
    kana && p.script ? h('span.price-card__sub', p.script === 'k' ? 'en katakana' : 'en hiragana') : null);
  const line = sayLine(api.who, h('p.say-text', kana ? 'Necesito el cartel de este sonido. ¿Cuál es?' : '¿Qué etiqueta le ponés a esto?'));
  const choices = h('div.choices');
  el.append(line, h('div.counter', h('div.counter__item', card), choices, romajiCrib(d.romaji)));
  return choiceFlow(api, task, {
    container: choices, options: d.options, answer: d.answer, hint: true, label: 'Pegar etiqueta',
    renderOpt: (o) => h('span.choice__jp', jpText(o)),
  });
}

export default { id, canRun, render };
