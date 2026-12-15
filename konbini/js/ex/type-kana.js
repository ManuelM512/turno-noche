// type-kana: the green LCD of the cash register. Type to charge: romaji turns into kana live
// (or use a Japanese IME / kana keyboard). One free retry on a near miss (answer.js).
import { h, clear, sayLine, answerDiff, kanaInput, typedFlow, echoParts, posLabel, cueOf } from './common.js';
import { checkSynonym } from '../core/engine.js';
import { splitKana } from '../core/kana.js';

export const id = 'type-kana';
export const canRun = (ctx) => !ctx || !ctx.caps || ctx.caps.keyboard !== false;

/** The register LCD with a live kana echo. Returns { el, ki, setState(state, text) }. */
export function register({ prompt, ask, script, placeholder }) {
  const echo = h('p.register__echo', { lang: 'ja', 'aria-hidden': 'true' });
  const status = h('span.register__status');
  const lcd = h('div.register__lcd', status, h('p.register__prompt', prompt), ask ? h('div.register__ask', ask) : null, echo);
  const msg = h('p.register__msg', { 'aria-live': 'polite' });
  const paint = (txt) => {
    const { kana, pending } = echoParts(txt);
    clear(echo).append(...[kana, pending ? h('span.register__pending', pending) : null, h('span.register__cursor', { 'aria-hidden': 'true' })].filter((x) => x != null && x !== ''));
  };
  const ki = kanaInput({ script, cls: 'register__input', placeholder: placeholder || (script === 'k' ? 'romaji → カタカナ' : 'romaji → かな'), onInput: paint });
  const el = h('div.register', h('div.register__brand', 'YORU-REG 24'), lcd, ki.input, msg, h('div.register__keys', { 'aria-hidden': 'true' }));
  paint('');
  el.addEventListener('click', (e) => { if (e.target !== ki.input) ki.focus(); });
  return {
    el, ki,
    setState(st, text) {
      el.classList.toggle('is-correct', st === 'ok');
      el.classList.toggle('is-wrong', st === 'wrong' || st === 'near');
      status.textContent = st === 'ok' ? 'COBRADO' : st === 'near' ? 'CASI' : st === 'wrong' ? 'REVISÁ' : '';
      msg.textContent = text || '';
      msg.classList.toggle('is-on', !!text);
    },
    paint,
  };
}

export function render(el, task, api) {
  const d = task.data;
  const p = d.prompt || {};
  let ask; let promptText; let line;
  if (d.mode === 'reading') {
    promptText = 'Cobrar · escribí cómo se lee';
    ask = h('span.register__word', { lang: 'ja' }, Array.from(p.text).map((c) => (c === p.highlight ? h('mark.hl', c) : c)));
    line = sayLine(api.who, h('p.say-text', `Esto en la etiqueta… ¿cómo se lee? Es «${p.es}».`));
  } else if (d.mode === 'audio') {
    promptText = 'Cobrar · escribí lo que escuchás';
    ask = h('button.btn.btn--secondary.btn--sm', { on: { click: () => api.speak(d.speak) } }, '🔊 Otra vez');
    line = sayLine(api.who, h('p.say-text', 'Te lo digo desde la puerta… ¡escuchá!'));
  } else {
    promptText = 'Cobrar · escribilo en japonés';
    ask = h('span.register__es', cueOf(p), p.pos ? h('small', ' · ' + posLabel(p.pos)) : null);
    line = sayLine(api.who, h('p.say-text', `Quiero «${p.text}». ¿Me lo cobrás?`));
  }
  const reg = register({ prompt: promptText, ask, script: d.script });
  reg.ki.input.setAttribute('autocapitalize', 'off');
  const counter = h('div.counter', reg.el);
  el.append(line, counter);
  if (d.mode === 'audio') api.speak(d.speak);
  const morae = splitKana(d.target.kana || '');
  let shown = 0;
  return typedFlow(api, reg.ki, d.target, {
    label: 'Cobrar', sfx: 'coin',
    synonym: (v) => checkSynonym(task, v),
    hint: () => {
      shown = Math.min(morae.length - 1, shown + 1);
      if (shown < 1) return false;
      reg.setState('', `Empieza con: ${morae.slice(0, shown).join('')}…`);
      return true;
    },
    hintLabel: 'Pista',
    onCheck: (st, res, value) => {
      reg.setState(st, st === 'near' ? res.message + ' Probá de nuevo.' : st === 'ok' ? (res.note || '') : '');
      reg.paint(reg.ki.raw());
      if (st === 'wrong') counter.append(answerDiff(value, d.target));
    },
  });
}

export default { id, canRun, render, register };
