// The small invitation on the home screen: which of today's break-room games are still unplayed.
import { h } from '../ui/dom.js';
import { GAMES, GAME_INFO, availability, playedToday } from './common.js';

/** -> { games: [{ game, state:'done'|'todo'|'locked' }], todo: [game], done: n } */
export function descansoSummary(app) {
  const now = app.now();
  const av = availability(app.content, app.state);
  const games = GAMES.map((g) => ({ game: g, state: playedToday(app.state, g, now) ? 'done' : av[g].mode === 'closed' ? 'locked' : 'todo' }));
  return { games, todo: games.filter((x) => x.state === 'todo').map((x) => x.game), done: games.filter((x) => x.state === 'done').length, open: games.filter((x) => x.state !== 'locked').length };
}

export function descansoEntry(app) {
  const s = descansoSummary(app);
  const names = s.todo.map((g) => GAME_INFO[g].name);
  const sub = !s.open ? 'Se abre con tus primeras palabras: jugar acá también es repasar.'
    : !s.todo.length ? 'Hoy ya jugaste todo lo que hay. Mañana, juegos nuevos.'
      : s.todo.length > 2 ? `Hoy te esperan ${s.todo.length} juegos sin jugar.` : `Hoy sin jugar: ${names.join(' · ')}`;
  return h('a.dg-entry', { href: '#/descanso', dataset: { act: 'descanso' }, 'aria-label': `Sala de descanso. ${sub}` },
    h('span.dg-entry__icon', { 'aria-hidden': 'true' }, '☕'),
    h('span.dg-entry__main', h('span.dg-entry__title', 'Sala de descanso'), h('span.dg-entry__sub', sub)),
    h('span.dg-entry__dots', { 'aria-hidden': 'true' }, s.games.map((x) => h('i', { class: 'is-' + x.state, title: GAME_INFO[x.game].name }, x.state === 'done' ? '✓' : x.state === 'locked' ? '🔒' : GAME_INFO[x.game].icon))));
}
