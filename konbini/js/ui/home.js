// Home: "el local". Calm and inviting — the status bar, the storefront at this hour, today's
// episode on paper, the 半額 shelf, the pinned memo with the encargos and one unmistakable
// action on the counter: abrir el turno.
import { dueCount, nextEpisode, unitStatus } from '../core/engine.js';
import { streakView, rankFor } from '../core/progress.js';
import { dayKey } from '../core/dates.js';
import { pendingReading } from '../core/reading.js';
import { h, avatar, charName, sayLine, fmt } from './dom.js';
import { facadeFor } from './art.js';
import { descansoEntry } from '../descanso/entry.js';

const PRODUCTS = ['🍙', '🥤', '🍞', '🍜', '🍫', '🧃', '🥛', '🍱', '🍡', '🧋', '🍪', '🍵'];

function clockNow(now) {
  const d = new Date(now);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function greeting(app, sv, turn) {
  if (turn) return 'Dejaste el turno a medias. El delantal sigue colgado: ¿seguimos?';
  if (sv.goal.met && sv.playedToday) return '¡Meta cumplida! Si te quedan ganas, la caja sigue abierta.';
  if (sv.playedToday) return 'Ya hiciste un turno hoy. Uno más y cumplís la meta.';
  if (sv.count >= 2) return `Van ${sv.count} noches seguidas. Hoy te toca de nuevo la caja.`;
  if (sv.repair && sv.repair.available) return 'Se cortó la racha, pero el local te espera igual. Empecemos de nuevo.';
  return 'Buenas noches. La caja está lista cuando vos digas.';
}

const icon = (txt) => h('span.chip__icon', { 'aria-hidden': 'true' }, txt);

/** The top bar: amber clock · today's turns · streak · francos · yen (→ tienda) · gear (→ ajustes). */
function statusBar(st, sv, now) {
  const g = sv.goal;
  const time = clockNow(now);
  const [hh, mm] = time.split(':');
  const turns = Math.min(g.turns, g.goal);
  return h('header.status-bar.on-dark', { 'aria-label': 'Estado del local' },
    h('div.clock.status-bar__clock', { role: 'timer', 'aria-label': `Son las ${time}` },
      h('span.clock__time', h('span', hh), h('span.clock__colon', ':'), h('span', mm))),
    h('span.chip.chip--goal', { class: g.met ? 'is-done' : '', title: 'Meta de hoy', 'aria-label': `Meta de hoy: ${turns} de ${g.goal} ${g.goal === 1 ? 'turno' : 'turnos'}` },
      h('span.chip__icon.chip__icon--clock', { 'aria-hidden': 'true' }), `${turns}/${g.goal}`, h('span.chip__label', g.goal === 1 ? 'turno' : 'turnos')),
    h('span.status-bar__gap'),
    h('span.chip.chip--streak', { class: sv.playedToday ? '' : 'is-idle', title: sv.playedToday ? 'Racha' : 'Racha · hoy no jugaste', 'aria-label': `Racha: ${sv.count} ${sv.count === 1 ? 'día' : 'días'}${sv.playedToday ? '' : ', hoy no jugaste'}` },
      icon('🔥'), String(sv.count), h('span.chip__label', sv.playedToday ? (sv.count === 1 ? 'día' : 'días') : 'hoy no')),
    h('span.chip.chip--franco', { class: sv.francos ? '' : 'is-empty', title: 'Francos: cubren un día sin turno', 'aria-label': `${sv.francos} ${sv.francos === 1 ? 'franco' : 'francos'}` },
      icon('🎫'), String(sv.francos), h('span.chip__label', sv.francos === 1 ? 'franco' : 'francos')),
    h('a.chip.chip--yen', { href: '#/tienda', dataset: { act: 'tienda' }, 'aria-label': `${st.meta.yen || 0} yenes, ir a la tienda` }, h('span.coin-dot', { 'aria-hidden': 'true' }), '¥' + fmt(st.meta.yen || 0)),
    h('a.status-bar__gear', { href: '#/ajustes', dataset: { act: 'ajustes' }, 'aria-label': 'Ajustes' }, h('span.gear', { 'aria-hidden': 'true' })));
}

/** The storefront at this hour (decoration; the shop cosmetics are drawn over it). */
function hero(now) {
  return h('div.hero', { 'aria-hidden': 'true' },
    h('div.hero__frame',
      h('img.hero__img', { src: facadeFor(now), alt: '', width: '1200', height: '675', decoding: 'async', draggable: 'false' }),
      h('span.hero__neon'), h('span.hero__neon-glow'), h('span.hero__garland'), h('span.hero__mat'), h('span.hero__cat')),
    h('div.hero__fade'));
}

export const homeScreen = {
  id: 'home',
  path: '',
  nav: { label: 'El local', icon: '🏪', order: 10 },
  mount(view, app) {
    const now = app.now();
    const st = app.state;
    const c = app.content;
    const sv = streakView(st, now);
    const turn = st.turn && (st.turn.current || (st.turn.queue && st.turn.queue.length)) ? st.turn : null;
    const main = h('main.screen.home');
    view.root.append(statusBar(st, sv, now), hero(now), main);

    // today's episode, on paper
    const ep = nextEpisode(st, c);
    if (ep) {
      const u = c.unitById[ep.unit];
      const hookText = ep.hook || ep.recap || (u && u.intro) || '';
      main.append(h('article.episode', { class: 'home-ep' },
        h('div.episode__top', avatar(ep.character, 'lg'), h('div.home-ep__head',
          h('p.episode__eyebrow', `Episodio ${ep.n} · ${ep.ready ? 'esta noche' : 'se viene'}`),
          h('h2.episode__title', ep.title),
          h('p.episode__who', h('span', { lang: 'ja' }, charName(ep.character, { short: true }))),
          hookText ? h('p.episode__hook', ep.hook ? `«${hookText}»` : hookText) : null,
          h('p.episode__state', ep.ready ? 'El episodio cierra tu próximo turno.' : ep.left > 0 ? `Te faltan ${ep.left} ${ep.left === 1 ? 'cosa' : 'cosas'} por aprender para verlo.` : 'Casi listo.')))));
    }

    // 半額 shelf (capped visual: never a scary number)
    const dc = dueCount(st, now, 12);
    const countText = dc.count ? (dc.more ? 'muchos' : `${dc.shown} ${dc.shown === 1 ? 'producto' : 'productos'}`) : 'al día';
    main.append(h('section.bargain',
      h('div.bargain__head',
        h('span.bargain__tag', { lang: 'ja', 'aria-hidden': 'true' }, '半額'),
        h('div.bargain__titles', h('h2.bargain__title', 'Productos al ', h('span', { lang: 'ja' }, '半額')),
          h('p.bargain__sub', dc.count ? (dc.more ? 'La góndola está llena: van entrando de a poco en cada turno.' : 'Repasalos en el turno antes de que se pongan feos.') : 'Góndola al día. Nada vencido.')),
        h('span.bargain__count', { class: dc.count ? '' : 'is-empty' }, countText)),
      h('div.bargain__shelf', { 'aria-label': dc.count ? (dc.more ? 'Muchos productos al 半額' : `${dc.shown} productos al 半額`) : 'Sin productos al 半額' },
        dc.shown ? Array.from({ length: Math.min(dc.shown, 6) }, (_, i) => h('span.bargain__item', { 'aria-hidden': 'true' }, PRODUCTS[i % PRODUCTS.length])) : h('span.bargain__empty', 'todo en orden ✓'),
        dc.more ? h('span.bargain__more', '+ depósito') : dc.shown > 6 ? h('span.bargain__more', `+${dc.shown - 6}`) : null)));

    // encargos: a memo pinned to the wall
    const q = st.meta.quests;
    const list = q && q.dayKey === dayKey(now) ? q.list || [] : [];
    if (list.length) {
      main.append(h('section.quests.memo', h('span.memo__pin', { 'aria-hidden': 'true' }), h('h2.memo__title', 'Encargos de hoy'),
        h('ul.quest-list', list.map((x) => {
          const tgt = Math.max(1, x.target || 1);
          const prog = Math.min(tgt, x.progress || 0);
          const pct = x.type === 'accuracy' ? (x.done ? 100 : 0) : Math.round((prog / tgt) * 100);
          return h('li.quest', { class: x.done ? 'is-done' : '' },
            h('span.quest__box', { role: 'img', 'aria-label': x.done ? 'Listo' : 'Pendiente' }),
            h('div.quest__main', h('p.quest__text', x.text),
              x.done ? null : h('div.quest__prog', h('div.quest__bar', { role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(pct) }, h('i', { style: { width: pct + '%' } })),
                h('span.quest__meta', x.type === 'accuracy' ? `meta ${tgt}%` : `${prog}/${tgt}`))),
            h('span.quest__reward', x.done ? 'Listo' : `+¥${fmt(x.reward)}`));
        }))));
    }

    // 店長 + the break-room row
    main.append(sayLine('c:tencho', h('p.say-text', greeting(app, sv, turn)), { size: 'sm', cls: 'home-say' }), descansoEntry(app));

    // a finished night's long reading still unread: one compact card next to the break room
    const pr = pendingReading(st, c);
    if (pr) {
      const title = pr.title.jp || pr.title.es;
      main.append(h('a.dg-entry.rd-pending', { href: `#/lectura?noche=${pr.n}`, dataset: { act: 'reading' }, 'aria-label': `Lectura pendiente, noche ${pr.n}: ${pr.title.es || title}` },
        h('span.dg-entry__icon', { 'aria-hidden': 'true' }, '📰'),
        h('span.dg-entry__main', h('span.dg-entry__title', `Lectura pendiente · noche ${pr.n}`),
          title ? h('span.dg-entry__sub', { lang: pr.title.jp ? 'ja' : null }, `«${title}»`) : null)));
    }

    // rank (secondary) + the other doors of the local
    const rk = rankFor(st, c);
    const stat = unitStatus(st, c);
    const done = stat.filter((x) => x.status === 'done').length;
    main.append(h('p.rank-line', h('span.rank-line__badge', '🎖️ ', rk.name),
      rk.next ? ` · ${rk.next.nightsLeft === 1 ? 'te falta 1 noche' : `te faltan ${rk.next.nightsLeft} noches`} para pasar a ${rk.next.name}` : ' · lo más alto del local',
      h('span.rank-line__n', ` · ${done} / ${stat.length} noches`)),
    h('nav.home-links', { 'aria-label': 'Más del local' },
      h('a.home-link', { href: '#/tienda' }, h('span', { 'aria-hidden': 'true' }, '🛍️ '), 'Tienda'),
      h('a.home-link', { href: '#/anki' }, 'Anki'),
      h('a.home-link', { href: '#/ajustes' }, h('span', { 'aria-hidden': 'true' }, '⚙️ '), 'Ajustes')));

    // the door: one primary action on the wooden counter (stays in reach above the bottom bar)
    const tn = turn && turn.current ? turn.current : null;
    const mins = Math.max(3, Math.round((st.settings.turnSize || 14) * 0.35));
    main.append(h('section.door',
      h('button.btn.btn--primary.btn--lg.btn--block.door__btn', { dataset: { act: 'open-turn' }, on: { click: () => { try { app.audio.unlockAudio(); } catch { /* ignore */ } app.go('#/turno'); } } },
        h('span.door__label', turn ? 'Seguir el turno' : 'Abrir el turno'),
        h('span.door__sub', tn ? `Ibas por el cliente ${tn.n} de ${tn.of}` : `22:00 → 05:00 · unos ${mins} min · ${st.settings.turnSize || 14} clientes`))));
  },
};

export default homeScreen;
