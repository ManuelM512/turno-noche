// trucha: "etiqueta trucha" — the labels look alike; only one is printed right.
import { h, choiceFlow, sayLine, cueOf } from './common.js';

export const id = 'trucha';
export const canRun = () => true;

export function render(el, task, api) {
  const d = task.data;
  const p = d.prompt || {};
  const jpPrompt = p.lang === 'ja';
  const optsJa = d.options.some((o) => /[぀-ヿ㐀-鿿]/.test(o.text));
  const target = jpPrompt
    ? h('b.trucha__target', { lang: 'ja' }, p.text)
    : h('b.trucha__target', { class: p.kind === 'romaji' ? 'mono' : '' }, cueOf(p));
  const ask = jpPrompt
    ? ['Salieron etiquetas mal impresas. ¿Cuál corresponde a ', target, '?']
    : ['Salieron etiquetas mal impresas. ¿Cuál dice ', target, p.script ? (p.script === 'k' ? ' (katakana)' : ' (hiragana)') : '', '?'];
  const line = sayLine(api.who, h('p.say-text', ask));
  const labels = h('div.plabels');
  el.append(line, h('div.counter', jpPrompt ? h('div.counter__item', h('div.sign-card', { class: Array.from(p.text).length > 2 ? 'sign-card--word' : '' }, h('span.sign-card__glyph', { lang: 'ja' }, p.text))) : null, labels));
  const keys = 'ABCDEFGH';
  return choiceFlow(api, task, {
    container: labels, options: d.options, answer: d.answer, itemTag: 'button.plabel', label: 'Esa es la buena', hint: false,
    renderOpt: (o, i) => {
      const long = Array.from(o.text).length > 1 || !optsJa;
      return [h('span.plabel__key', { 'aria-hidden': 'true' }, keys[i]),
        h('span.plabel__glyph', { class: (long ? 'plabel__glyph--word ' : '') + (optsJa ? '' : 'mono'), lang: optsJa ? 'ja' : null }, o.text)];
    },
  });
}

export default { id, canRun, render };
