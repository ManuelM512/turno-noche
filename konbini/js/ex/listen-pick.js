// listen-pick: the customer talks through the door intercom; pick what they said.
// Only scheduled with a Japanese voice. If speech fails anyway, the intercom shows the text
// so nothing looks broken.
import { h, choiceFlow, sayLine } from './common.js';

export const id = 'listen-pick';
export const canRun = (ctx) => !!(ctx && ctx.caps && ctx.caps.voice);

export function render(el, task, api) {
  const d = task.data;
  const screen = h('p.intercom__screen', { lang: 'ja', 'aria-live': 'polite' }, '・・・');
  const play = async () => {
    screen.textContent = '♪ ♪ ♪';
    const ok = await api.speak(d.speak);
    if (!ok) { screen.textContent = d.speak; screen.classList.add('is-text'); }
    else screen.textContent = '・・・';
  };
  const box = h('div.intercom',
    h('div.intercom__grill', { 'aria-hidden': 'true' }),
    screen,
    h('button.btn.btn--secondary.intercom__btn', { on: { click: play }, 'aria-label': 'Escuchar otra vez' }, '🔊 Escuchar'));
  const line = sayLine(api.who, h('p.say-text', 'Te habla desde el intercomunicador de la puerta…'));
  const choices = h('div.choices', { class: d.show === 'kana' ? '' : '' });
  el.append(line, h('div.counter', box, choices));
  play();
  return choiceFlow(api, task, {
    container: choices, options: d.options, answer: d.answer, hint: true, label: 'Es eso',
    renderOpt: (o) => (d.show === 'kana' ? h('span.choice__jp', { lang: 'ja' }, o.text) : h('span.choice__es', o.text)),
  });
}

export default { id, canRun, render };
