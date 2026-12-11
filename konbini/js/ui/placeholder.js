// "Próximamente" screens for the bottom bar. Each is registered in routes.js with one line;
// replace that line with the real screen when it exists.
import { h, storefront, sayLine } from './dom.js';

export function placeholder({ id, label, icon, order, line }) {
  return {
    id, path: id, nav: { label, icon, order },
    mount(view) {
      view.root.append(storefront({ time: '22:00', label: 'Turno noche' }),
        h('main.screen.placeholder',
          h('h1', h('span', { 'aria-hidden': 'true' }, icon + ' '), label),
          sayLine('c:tencho', h('p.say-text', line || 'Esto todavía lo estamos acomodando. Próximamente.')),
          h('a.btn.btn--secondary', { href: '#/' }, 'Volver al local')));
    },
  };
}
