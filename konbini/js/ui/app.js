// App context, screen registry and hash router (see docs/UI-ARCH.md).
import * as store from '../core/store.js';
import * as audio from '../core/audio.js';
import { japaneseSeason } from '../core/dates.js';
import { h, clear, $, $$ } from './dom.js';
import { applyDecor } from './decor.js';
import { facadeFor } from './art.js';

const SCREENS = new Map();   // id -> screen definition
const GUARDS = [];
const NAV = [];              // [{ id, label, icon, href, order }]

/**
 * Register a screen. def = {
 *   id: 'home', path: '' (hash after '#/'; may be 'turno' or 'noche/:id'),
 *   nav?: { label, icon, order }  -> appears in the bottom bar (the navbar is shown on screens with nav: true or a nav entry),
 *   navbar?: boolean (default: true if nav, else false),
 *   mount(view, app, params) -> cleanup fn | void   (view = { stage, root (.app), main? })
 * }
 */
export function registerScreen(def) {
  if (!def || !def.id || typeof def.mount !== 'function') throw new Error('registerScreen: id y mount son obligatorios');
  SCREENS.set(def.id, { path: def.id, ...def });
  if (def.nav) {
    const i = NAV.findIndex((n) => n.id === def.id);
    const entry = { id: def.id, href: '#/' + (def.path ?? def.id), order: 50, ...def.nav };
    if (i >= 0) NAV[i] = entry; else NAV.push(entry);
    NAV.sort((a, b) => a.order - b.order);
  }
}
/** guard(route, app) -> null | '#/otra-ruta' (redirect). Run in order before mounting. */
export function addGuard(fn) { GUARDS.push(fn); }

// Line icons for the bottom bar (drawn, not emoji). Screens without one keep their nav.icon.
const NAV_ICONS = {
  home: ['M4 10.5 6 5h12l2 5.5', 'M4 10.5c0 1.4 1.1 2.5 2.7 2.5S9.3 11.9 9.3 10.5c0 1.4 1.2 2.5 2.7 2.5s2.7-1.1 2.7-2.5c0 1.4 1.1 2.5 2.6 2.5s2.7-1.1 2.7-2.5', 'M5.5 13v6.5h13V13', 'M10 19.5v-4h4v4'],
  cuaderno: ['M6 3.5h11.5a1 1 0 0 1 1 1v15a1 1 0 0 1-1 1H6z', 'M6 3.5v17', 'M4 7h3.5M4 12h3.5M4 17h3.5', 'M10.5 8h5M10.5 11.5h5'],
  descanso: ['M5 10h11v4.5a4.5 4.5 0 0 1-4.5 4.5h-2A4.5 4.5 0 0 1 5 14.5z', 'M16 11.5h1.5a2.2 2.2 0 0 1 0 4.4H16', 'M8.5 3.5c-.8 1 .8 2 0 3.2M12 3.5c-.8 1 .8 2 0 3.2', 'M4 21h14'],
  libreta: ['M7 3.5h10a1 1 0 0 1 1 1v16l-6-3.6-6 3.6v-16a1 1 0 0 1 1-1z', 'M10 8.5h4'],
};
function navIcon(id) {
  const d = NAV_ICONS[id];
  if (!d) return null;
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'navbar__svg');
  for (const p of d) {
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('d', p);
    svg.append(path);
  }
  return svg;
}
export function screens() { return [...SCREENS.values()]; }

function matchRoute(hash) {
  const path = String(hash || '').replace(/^#\/?/, '').split('?')[0];
  const parts = path.split('/').filter(Boolean);
  for (const s of SCREENS.values()) {
    const pp = String(s.path ?? s.id).split('/').filter(Boolean);
    if (pp.length !== parts.length) continue;
    const params = {};
    let ok = true;
    pp.forEach((p, i) => { if (p[0] === ':') params[p.slice(1)] = decodeURIComponent(parts[i]); else if (p !== parts[i]) ok = false; });
    if (ok) return { screen: s, params, path };
  }
  return null;
}

/**
 * Create the app context. opts: { content, storage, now?: () => ms, caps, rootEl, selftest? }
 */
export function createApp(opts) {
  const storage = opts.storage;
  const nowFn = opts.now || (() => Date.now());
  let state = store.load(storage, nowFn());
  let cleanup = null;
  const toastRegion = h('div.toast-region', { 'aria-live': 'polite' });
  document.body.append(toastRegion);

  const stage = h('div.stage', { dataset: { hour: '23', season: japaneseSeason(nowFn()) } });
  const root = h('div.app');
  stage.append(root);
  clear(opts.rootEl).append(stage);
  /** The storefront illustration behind the column (desktop), absolute URL so CSS resolves it anywhere. */
  const setFacade = (t) => {
    try { stage.style.setProperty('--facade', `url("${new URL(facadeFor(t), document.baseURI).href}")`); } catch { /* decoration only */ }
  };

  const app = {
    get state() { return state; },
    content: opts.content,
    caps: opts.caps || { voice: false, keyboard: true },
    selftest: !!opts.selftest,
    /** milliseconds multiplier for UI pacing (self-test runs fast). */
    pace: opts.selftest ? 0.05 : 1,
    memo: {},          // in-memory hand-offs between screens (e.g. the last ticket)
    audio,
    now: nowFn,
    stage, root,
    /** Replace the state and save it. Returns the save result. */
    commit(next) {
      if (!next || next === state) return { ok: true };
      state = next;
      const r = store.save(storage, state);
      if (!r.ok) app.toast(r.error || 'No se pudo guardar la partida.', { icon: '⚠️', soft: true });
      return r;
    },
    go(route) {
      const target = route.startsWith('#') ? route : '#/' + route.replace(/^\/+/, '');
      if (location.hash === target) render(); else location.hash = target;
    },
    route: () => matchRoute(location.hash),
    /** Toast: app.toast('texto', { icon, celebrate, soft, ms }) */
    toast(text, o = {}) {
      const t = h('div.toast', { class: o.celebrate ? 'toast--celebrate' : o.soft ? 'toast--soft' : '' },
        h('span.toast__icon', { 'aria-hidden': 'true' }, o.icon || '🔔'), h('span.toast__text', text));
      toastRegion.append(t);
      while (toastRegion.children.length > 3) toastRegion.firstChild.remove();
      setTimeout(() => t.remove(), (o.ms || 2600) * (app.selftest ? 0.2 : 1));
      return t;
    },
    /**
     * Bottom sheet: app.sheet({ title, body: Node|[], actions: [{ label, kind:'primary'|'ghost'|..., onClick, close=true }] })
     * -> { close(), el }. Escape or tapping the backdrop closes it (onClose called).
     */
    sheet(o = {}) {
      const close = () => {
        if (!back.isConnected) return;
        opened = true;
        back.classList.remove('is-open');
        document.removeEventListener('keydown', onKey, true);
        setTimeout(() => back.remove(), 250);
        if (o.onClose) o.onClose();
      };
      const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close(); } };
      const titleId = 'sheet-' + Math.random().toString(36).slice(2, 8);
      const sheet = h('div.sheet', { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId },
        h('div.sheet__grip', { 'aria-hidden': 'true' }), h('h3.sheet__title', { id: titleId }, o.title || ''),
        o.body || null,
        o.actions ? h('div.stack.stack--3.mt-4', o.actions.map((a) => h('button.btn.btn--block', {
          class: 'btn--' + (a.kind || 'secondary'), dataset: { act: a.id || '' },
          on: { click: () => { if (a.close !== false) close(); a.onClick && a.onClick(); } },
        }, a.label))) : null);
      const back = h('div.sheet-backdrop', { on: { click: (e) => { if (e.target === back) close(); } } }, sheet);
      document.body.append(back);
      document.addEventListener('keydown', onKey, true);
      // open on the next frame (so the transition runs); timer fallback when frames are throttled
      let opened = false;
      const open = () => { if (opened || !back.isConnected) return; opened = true; back.classList.add('is-open'); const b = sheet.querySelector('button'); if (b) b.focus(); };
      requestAnimationFrame(open);
      setTimeout(open, 60);
      return { close, el: back };
    },
    navbar(activeId) {
      return h('nav.navbar', { 'aria-label': 'Principal' }, NAV.map((n) => h('a.navbar__item', {
        href: n.href, 'aria-current': n.id === activeId ? 'page' : null, dataset: { nav: n.id },
      }, h('span.navbar__icon', { 'aria-hidden': 'true' }, navIcon(n.id) || n.icon), n.label, n.badge ? h('span.navbar__badge', String(n.badge(app) || '')) : null)));
    },
    /** Set the sky: hour '23'..'5' (and the storefront behind the column; pass 'HH:MM' for precision). */
    setHour(hour, time) {
      stage.dataset.hour = String(hour);
      setFacade(time || (String(hour) === '23' ? '23:00' : String(hour) === '5' ? '05:00' : String(hour).padStart(2, '0') + ':00'));
    },
    render,
  };

  function render() {
    let m = matchRoute(location.hash) || matchRoute('#/');
    for (const g of GUARDS) {
      const redirect = g(m, app);
      if (redirect && redirect !== '#/' + m.path) { history.replaceState(null, '', redirect); m = matchRoute(redirect) || m; break; }
    }
    if (cleanup) { try { cleanup(); } catch (e) { console.error(e); } cleanup = null; }
    for (const el of $$('.sheet-backdrop')) el.remove();
    clear(root);
    stage.dataset.hour = '23';
    setFacade(nowFn());
    root.dataset.screen = m.screen.id;
    applyDecor(stage, state);
    const showNav = m.screen.navbar ?? !!m.screen.nav;
    try {
      cleanup = m.screen.mount({ stage, root }, app, m.params) || null;
    } catch (e) {
      console.error(e);
      root.append(h('main.screen', h('h2', 'Algo se trabó en el mostrador'), h('p.small', String(e && e.message || e)),
        h('button.btn.btn--primary', { on: { click: () => app.go('#/') } }, 'Volver al local')));
    }
    if (showNav) root.append(app.navbar(m.screen.id));
    window.scrollTo(0, 0);
    const focusable = $('main h1, main h2', root);
    if (focusable) { focusable.setAttribute('tabindex', '-1'); }
  }

  window.addEventListener('hashchange', render);
  return app;
}
