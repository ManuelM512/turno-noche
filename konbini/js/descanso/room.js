// Sala de descanso: the room (hub) and the game wrapper screens. Registered in js/ui/routes.js.
import { h, storefront, sayLine, clear } from '../ui/dom.js';
import { ART } from '../ui/art.js';
import { GAMES, GAME_INFO, availability, descansoOf, todayResult, playedToday, dailyRng, freeRng } from './common.js';
import { strokeSheet, brushIcon } from '../ui/trazos.js';
import { applyFinish } from './finish.js';
import { mountKanji } from './kanji-ui.js';
import { mountPico } from './pico-ui.js';
import { mountConexiones } from './conexiones-ui.js';
import { mountShiritori } from './shiritori-ui.js';

const MOUNT = { kanji: mountKanji, pico: mountPico, conexiones: mountConexiones, shiritori: mountShiritori };

function clockNow(now) {
  const d = new Date(now);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

// --------------------------------------------------------------------------- finishing a game
/** Store a finished game and, for the daily record, tell the encargos. -> { isBest, recorded, events } */
export function finishGame(app, game, result, record) {
  const r = applyFinish(app.state, game, result, record, app.now());
  app.commit(r.state);
  for (const e of r.events) {
    if (e.type === 'quest-done') app.toast(`Encargo cumplido: +¥${e.reward}`, { icon: '🎯', celebrate: true, ms: 3600 });
    else if (e.type === 'quests-all-done') app.toast(e.text || 'Encargos del día completos.', { icon: '🌟', celebrate: true, ms: 4200 });
  }
  return { isBest: r.isBest, recorded: r.recorded, events: r.events };
}

// --------------------------------------------------------------------------- the room
function resultLine(game, r, content) {
  if (!r) return '';
  if (game === 'kanji') {
    const w = r.word && content.items[r.word];
    const name = r.variant === 'kana' ? (w ? w.ch : '') : w ? w.jp : '';
    return r.won ? `Resuelto en ${r.tries}${r.variant === 'kana' ? ' de 3' : ' de 6'} · ${name}` : `No salió · era ${name}`;
  }
  if (game === 'pico') return `${r.score} ${r.score === 1 ? 'cliente' : 'clientes'} · racha ×${r.bestCombo || 0}`;
  if (game === 'conexiones') return r.won ? (r.mistakes ? `Resuelto con ${r.mistakes} ${r.mistakes === 1 ? 'error' : 'errores'}` : 'Resuelto sin errores') : `Armaste ${r.groups || 0} de ${r.size || 4} grupos`;
  if (game === 'shiritori') return `Cadena de ${r.chain}${r.outcome === 'win' ? ' · ganaste' : ''}`;
  return '';
}
function bestLine(game, b) {
  if (!b) return '';
  if (game === 'kanji') return `Tu mejor: ${b.tries} ${b.tries === 1 ? 'intento' : 'intentos'}`;
  if (game === 'pico') return `Tu mejor: ${b.score} clientes`;
  if (game === 'conexiones') return b.mistakes ? `Tu mejor: ${b.mistakes} ${b.mistakes === 1 ? 'error' : 'errores'}` : 'Tu mejor: sin errores';
  if (game === 'shiritori') return `Tu mejor: cadena de ${b.chain}`;
  return '';
}

function lockedText(game, a) {
  if (game === 'kanji') return a.mode === 'closed'
    ? 'Se abre con tus primeros kana: hacé el primer turno y volvé.'
    : `El juego completo se abre cuando conozcas unas ${a.need} palabras de 3 a 5 kana: tenés ${a.have}. Mientras tanto, hay una versión sencilla.`;
  if (game === 'pico') return 'Se abre apenas conozcas 3 kana: hacé el primer turno y volvé.';
  if (game === 'conexiones') return a.mode === 'closed'
    ? `Se abre cuando conozcas unas ${a.needMini} palabras (tenés ${a.have}).`
    : `Hoy hay un tablero chico de 3×3. El de 4×4 se abre con unas ${a.need} palabras: tenés ${a.have}.`;
  if (game === 'shiritori') return `Se abre cuando conozcas ${a.need} palabras (tenés ${a.have}).`;
  return '';
}

function gameCard(app, game, av, now) {
  const content = app.content;
  const rec = todayResult(app.state, game, now);
  const best = descansoOf(app.state).best[game];
  const info = GAME_INFO[game];
  const closed = av.mode === 'closed';
  const name = game === 'kanji' && av.mode === 'kana' ? info.kanaName : info.name;
  const partial = (game === 'kanji' && av.mode === 'kana') || (game === 'conexiones' && av.mode === 'mini');
  const pct = Math.min(100, Math.round(((av.have || 0) / (game === 'conexiones' ? av.need : av.need)) * 100));
  const go = (mode) => app.go(`descanso/${game}/${mode}`);
  return h('article.dg-card', { class: (closed ? 'is-locked ' : '') + (rec ? 'is-done' : ''), dataset: { game } },
    h('div.dg-card__head',
      h('span.dg-card__icon', { 'aria-hidden': 'true' }, closed ? '🔒' : info.icon),
      h('div.dg-card__titles', h('h2.dg-card__title', name), h('p.dg-card__blurb', info.blurb)),
      rec ? h('span.dg-stamp', { 'aria-label': 'Hecho hoy' }, h('b', { lang: 'ja' }, '済'), h('small', 'hoy')) : null),
    rec ? h('p.dg-card__result', resultLine(game, rec, content)) : null,
    best ? h('p.dg-card__best', bestLine(game, best)) : null,
    closed || partial ? h('div.dg-card__lock', h('p', lockedText(game, av)),
      av.need ? h('div.dg-meter', { role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(av.need), 'aria-valuenow': String(Math.min(av.have || 0, av.need)) }, h('i', { style: { width: pct + '%' } })) : null) : null,
    closed ? null : h('div.dg-card__actions',
      rec
        ? h('button.btn.btn--secondary', { dataset: { act: 'practice' }, on: { click: () => go('practica') } }, 'Practicar')
        : [h('button.btn.btn--primary', { dataset: { act: 'play' }, on: { click: () => go('hoy') } }, 'Jugar hoy'),
          h('button.btn.btn--ghost', { dataset: { act: 'practice' }, on: { click: () => go('practica') } }, 'Practicar')]));
}

// "Cartel a mano": write by hand the letters already met (practice only: nothing is scored or saved)
function handCard(app) {
  const seen = app.state.seen || {};
  const items = Object.keys(seen).map((id) => app.content.items[id])
    .filter((it) => it && (it.type === 'kana' || it.type === 'kanji') && it.ch)
    .sort((x, y) => (x.order ?? 0) - (y.order ?? 0));
  if (!items.length) return null;
  const open = (it) => strokeSheet(it.ch, { app, mode: 'trazar', label: it.type === 'kana' ? it.ro : (it.meaning || (it.es || [])[0] || '') });
  const chip = (it) => h('button.tz-chip', { type: 'button', lang: 'ja', 'aria-label': `Trazar ${it.ch}`, on: { click: () => open(it) } }, it.ch);
  const recent = items.slice(-6).reverse();
  return h('section.dg-card.tz-card', { dataset: { game: 'trazos' } },
    h('div.dg-card__head', h('span.tz-card__icon', { 'aria-hidden': 'true' }, brushIcon()),
      h('div.dg-card__titles', h('h2.dg-card__title', 'Cartel a mano'), h('p.dg-card__blurb', 'Los carteles del local se escriben a mano. Practicá el trazo de las letras que ya viste: sin puntaje, sin apuro.'))),
    h('p.tz-card__label', 'Las últimas que aprendiste'),
    h('div.tz-chips', recent.map(chip)),
    items.length > recent.length ? h('details.tz-all', h('summary', `Todas las que ya viste (${items.length})`), h('div.tz-chips', items.map(chip))) : null);
}

export const descansoScreen = {
  id: 'descanso',
  path: 'descanso',
  nav: { label: 'Descanso', icon: '☕', order: 30 },
  mount(view, app) {
    const now = app.now();
    const av = availability(app.content, app.state);
    const done = GAMES.filter((g) => playedToday(app.state, g, now)).length;
    const open = GAMES.filter((g) => av[g].mode !== 'closed').length;
    const q = app.state.meta.quests;
    const pending = q && q.list ? q.list.find((x) => x.type === 'descanso' && !x.done) : null;
    const header = storefront({ time: clockNow(now), label: 'Sala de descanso' });
    app.setHour('2');
    const line = !open ? 'Pasá, sentate. Todavía no hay mucho para jugar: hacé tu primer turno y esto se llena de juegos hechos con lo que aprendiste.'
      : done === open ? 'Hoy ya jugaste todo. Mañana hay palabras y tableros nuevos; si querés seguir, practicá sin anotar nada.'
        : done ? 'Bien, ya anotaste algo. Quedan más sobre la mesa.'
          : 'Pasá, sentate. Cuatro juegos al día, todos con palabras que ya viste. Se anota una vez por día; después, a practicar sin presión.';
    const main = h('main.screen.dg-room',
      h('h1.dg-room__title', h('span', { 'aria-hidden': 'true' }, '☕ '), 'Sala de descanso'),
      sayLine('c:tencho', h('p.say-text', line), { size: 'sm' }),
      pending ? h('p.dg-quest', h('span', { 'aria-hidden': 'true' }, '🎯'), ' Uno de los encargos de hoy se cumple jugando acá (¥' + pending.reward + ').') : null,
      h('div.dg-cards', GAMES.map((g) => gameCard(app, g, av[g], now)), handCard(app)),
      h('a.btn.btn--secondary', { href: '#/' }, 'Volver al local'));
    view.root.append(header, h('div.dg-hero', { 'aria-hidden': 'true' }, h('img.dg-hero__img', { src: ART.breakRoom, alt: '', width: '1200', height: '675', decoding: 'async', draggable: 'false' })), main);
    const onKey = (e) => { if (e.key === 'Escape' && !document.querySelector('.sheet-backdrop')) app.go('#/'); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  },
};

// --------------------------------------------------------------------------- a game
export const descansoGameScreen = {
  id: 'descanso-juego',
  path: 'descanso/:game/:mode',
  navbar: false,
  mount(view, app, params) {
    const game = params.game;
    if (!GAMES.includes(game)) { app.go('descanso'); return; }
    const now = app.now();
    const av = availability(app.content, app.state)[game];
    if (av.mode === 'closed') { app.go('descanso'); return; }
    const wantRecord = params.mode === 'hoy';
    const already = playedToday(app.state, game, now);
    const record = wantRecord && !already;
    const info = GAME_INFO[game];
    const title = game === 'kanji' && av.mode === 'kana' ? info.kanaName : info.name;
    app.setHour(game === 'pico' ? '0' : game === 'shiritori' ? '1' : '2');
    const badge = record ? h('span.dg-badge.is-record', 'Para el récord') : h('span.dg-badge', already && wantRecord ? 'Práctica (hoy ya anotaste)' : 'Práctica');
    const top = h('header.dg-top',
      h('button.btn.btn--ghost.btn--icon.btn--sm.dg-top__back', { 'aria-label': 'Volver a la sala de descanso', dataset: { act: 'leave' }, on: { click: () => app.go('descanso') } }, '←'),
      h('h1.dg-top__title', h('span', { 'aria-hidden': 'true' }, info.icon + ' '), title),
      badge);
    const body = h('main.screen.dg-game', { dataset: { game } });
    view.root.append(top, body);
    const ctx = {
      app, game, mode: record ? 'hoy' : 'practica', record,
      rng: record ? dailyRng(game, now, app.state) : freeRng(game),
      leave: () => app.go('descanso'),
      again: () => app.go(`descanso/${game}/practica`),
      finish: async (result) => finishGame(app, game, result, record),
    };
    const cleanup = MOUNT[game](body, ctx);
    return () => { if (typeof cleanup === 'function') cleanup(); };
  },
};

export default descansoScreen;
void clear;
