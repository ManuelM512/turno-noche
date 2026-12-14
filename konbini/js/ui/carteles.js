// "Carteles reales": how much of the signage of a real konbini (and its street) the player can read
// already. A card in the Cuaderno, the full list at #/carteles, and the one-time "new sign" toast.
import { unitStatus } from '../core/engine.js';
import { signProgress } from '../core/realworld.js';
import { missingChars, missingText } from '../core/signmiss.js';
import { playMoraRhythm } from '../core/audio.js';
import { h, storefront } from './dom.js';
import { backLink, put } from './meta-util.js';

export const signsOf = (app) => (app.content && app.content.realSigns) || (app.memo && app.memo.realSigns) || [];

/** Number of the furthest unit the player has started. */
export function currentNight(app) {
  let night = 0;
  for (const s of unitStatus(app.state, app.content)) {
    if (s.status !== 'progress' && s.status !== 'done') continue;
    const u = app.content.units.find((x) => x.id === s.unit);
    if (u && !u.stub && u.n > night) night = u.n;
  }
  return night;
}

export function signsSummary(app) {
  const flags = (app.state.meta && app.state.meta.flags) || {};
  return signProgress(signsOf(app), app.state, { night: currentNight(app), before: Array.isArray(flags.signsRead) ? flags.signsRead : [] });
}

const bar = (n, total, label) => h('div.cartel-bar', { role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(total), 'aria-valuenow': String(n), 'aria-label': label },
  h('i', { style: { width: (total ? Math.round((n / total) * 100) : 0) + '%' } }));

/** Card for the Cuaderno main screen (null when the list could not be loaded). */
export function cartelCard(app) {
  const p = signsSummary(app);
  if (!p.total) return null;
  return h('section.cartel-card', { dataset: { card: 'carteles' } },
    h('p.eyebrow', 'Carteles reales'),
    h('p.cartel-card__line', p.readable
      ? `Ya podés leer ${p.readable} de ${p.total} carteles de un konbini de verdad.`
      : `Hay ${p.total} carteles de un konbini de verdad esperándote. Con las primeras letras empezás a leerlos.`),
    bar(p.readable, p.total, 'Carteles que ya podés leer'),
    h('a.cartel-card__link', { href: '#/carteles', dataset: { act: 'carteles' } }, 'Ver todos los carteles ', h('span', { 'aria-hidden': 'true' }, '›')));
}

/** Reading of a sign out loud: the voice when there is one, the mora rhythm otherwise. */
function say(app, sign) {
  const kana = sign.kana || sign.jp;
  try { app.audio.unlockAudio(); } catch { /* ignore */ }
  if (app.caps.voice && app.audio.canSay(sign.jp)) { app.audio.speak(sign.jp); return; }
  try { playMoraRhythm(kana, { tempo: 150 }); } catch { /* ignore */ }
}

function signEl(app, s, night) {
  if (s.readable) {
    return h('button.cartel.is-readable', { type: 'button', on: { click: () => say(app, s) }, 'aria-label': `${s.jp}, ${s.kana}: ${s.es}. Tocá para escucharlo.` },
      h('span.cartel__jp', { lang: 'ja' }, s.jp),
      h('span.cartel__rd', { lang: 'ja' }, s.kana),
      h('span.cartel__es', s.es));
  }
  const miss = missingText(missingChars(s, app.state, night));
  return h('div.cartel.is-locked', { 'aria-label': `Cartel todavía sin leer${miss ? ', ' + miss : ''}.` },
    h('span.cartel__jp', { lang: 'ja', 'aria-hidden': 'true' }, s.jp),
    h('span.cartel__rd', 'todavía no'),
    h('span.cartel__es', miss));
}

export const cartelesScreen = {
  id: 'carteles',
  path: 'carteles',
  navbar: true,
  mount(view, app) {
    const p = signsSummary(app);
    const night = currentNight(app);
    const header = storefront({ time: '22:00', label: 'Carteles' });
    const main = h('main.screen.carteles');
    view.root.append(header, main);
    main.append(backLink('#/cuaderno', 'Cuaderno'),
      h('div.nb-head', h('h1', 'Carteles reales'),
        h('p.nb-head__line', p.total ? `Podés leer ${p.readable} de ${p.total}` : 'Todavía no hay carteles cargados.'),
        p.total ? bar(p.readable, p.total, 'Carteles que ya podés leer') : null,
        h('p.small.soft', 'Etiquetas, góndolas y letreros de un konbini y su calle, tal cual se ven en Japón. Tocá uno que ya leés para escucharlo.')));
    const groups = new Map();
    for (const s of p.list) { if (!groups.has(s.where)) groups.set(s.where, []); groups.get(s.where).push(s); }
    for (const [where, items] of groups) {
      const n = items.filter((s) => s.readable).length;
      put(main, h('section.cartel-group',
        h('div.cartel-group__head', h('h2.cartel-group__title', where), h('span.cartel-group__n', `${n} / ${items.length}`)),
        h('div.cartel-grid', items.map((s) => signEl(app, s, night)))));
    }
    return null;
  },
};

/**
 * On landing at the local: one toast for signs that just became readable, then remember them
 * (state.meta.flags.signsRead) so each one is announced once. Returns true when a toast was shown.
 */
export function celebrateSigns(app) {
  const p = signsSummary(app);
  if (!p.fresh.length) return false;
  const first = p.fresh[0];
  const more = p.fresh.length - 1;
  const flags = app.state.meta.flags || {};
  const known = Array.isArray(flags.signsRead) ? flags.signsRead : [];
  app.commit({ ...app.state, meta: { ...app.state.meta, flags: { ...flags, signsRead: [...new Set([...known, ...p.fresh.map((s) => s.jp)])] } } });
  app.toast(`Ya podés leer un cartel nuevo: ${first.jp} (${first.es})${more > 0 ? ` · +${more} más` : ''}`, { icon: '🏮', celebrate: true, ms: 4200 });
  return true;
}

export default cartelesScreen;
