// mc-meaning: a customer asks for something in Japanese; you hand over one of four products.
import { h, choiceFlow, jpText, sayLine, romajiCrib } from './common.js';

export const id = 'mc-meaning';
export const canRun = () => true;

export function promptNode(prompt) {
  if (!prompt) return null;
  if (prompt.kind === 'word') return h('p.prompt-big.jp', jpText(prompt));
  if (prompt.kind === 'pattern') return h('p.prompt-pattern.jp', { lang: 'ja' }, prompt.text);
  const long = Array.from(String(prompt.text)).length > 2;
  return h('div.sign-card', { class: long ? 'sign-card--word' : '' }, h('span.sign-card__glyph', { lang: 'ja' }, prompt.text));
}

export function render(el, task, api) {
  const d = task.data;
  const p = d.prompt || {};
  const isWord = p.kind === 'word';
  const ask = isWord ? '¿Qué te está pidiendo?' : p.kind === 'pattern' ? '¿Qué significa esta estructura?' : p.kind === 'kana' ? '¿Cómo se lee este cartel?' : '¿Qué dice este cartel?';
  const line = isWord
    ? sayLine(api.who, [promptNode(p), romajiCrib(d.romaji)], { es: ask })
    : sayLine(api.who, h('p.say-text', ask));
  const choices = h('div.choices', { class: p.kind === 'kana' ? 'choices--romaji' : '' });
  el.append(line, h('div.counter', isWord ? null : h('div.counter__item', promptNode(p)), choices));
  return choiceFlow(api, task, {
    container: choices, options: d.options, answer: d.answer, hint: true,
    label: isWord ? 'Entregar' : 'Es eso',
    renderOpt: (o) => (p.kind === 'kana' ? h('span.choice__es.mono', o.text) : h('span.choice__es', o.text)),
  });
}

export default { id, canRun, render };
