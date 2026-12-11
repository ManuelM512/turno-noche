// Tienda: spend yen on francos, win back a broken streak, and dress the storefront.
// Prices, refusals and messages come from js/core/economy.js and progress.js.
import { SHOP, buy, equip, unequip, shopItem, FRANCO_PRICE } from '../core/economy.js';
import { repairStreak, streakView } from '../core/progress.js';
import { MAX_FRANCOS } from '../core/metabase.js';
import { h, clear, storefront, sayLine, fmt } from './dom.js';
import { applyDecor } from './decor.js';
import { plural } from './meta-util.js';

const SLOTS = [
  { id: 'neon', title: 'Letrero', sub: 'El neón de la entrada' },
  { id: 'mat', title: 'Felpudo', sub: 'Lo primero que pisa el cliente' },
  { id: 'cat', title: 'Gato', sub: 'Saluda desde el letrero' },
  { id: 'garland', title: 'Guirnalda', sub: 'Cuelga del toldo' },
];
const SEASON_NAME = { haru: 'primavera', tsuyu: 'lluvias', natsu: 'verano', aki: 'otoño', fuyu: 'invierno' };

/** A little storefront wearing one item (plus whatever else is equipped in the other slots). */
function preview(app, item) {
  const eq = app.state.meta.shop.equipped || {};
  const classes = new Set();
  for (const [slot, id] of Object.entries(eq)) { const it = shopItem(id); if (it && it.cssClass && slot !== item.slot) classes.add(it.cssClass); }
  classes.add(item.cssClass);
  return h('div.shop-prev', { class: [...classes].join(' '), 'aria-hidden': 'true' },
    h('div.shop-prev__scene',
      h('div.sign', h('span.sign__moon.moon-mark'), h('span.sign__name', { lang: 'ja' }, 'ヨルマート'), h('span.sign__sub', '24H')),
      h('div.awning')));
}

export const tiendaScreen = {
  id: 'tienda',
  path: 'tienda',
  navbar: true, // reachable from the yen chip in the local's status bar (no bottom-bar slot)
  mount(view, app) {
    const header = storefront({ time: '22:00', label: 'Tienda' });
    const main = h('main.screen.shop');
    view.root.append(header, main);
    let note = null; // { ok, text }

    function say(r, okText) {
      const text = r.ok ? okText : r.message || 'No se pudo.';
      note = { ok: r.ok, text };
      app.toast(text, { icon: r.ok ? '🛍️' : '🙂', soft: !r.ok });
    }

    function act(fn) {
      const r = fn();
      if (r.state && r.state !== app.state) app.commit(r.state);
      applyDecor(app.stage, app.state);
      draw();
      return r;
    }

    function draw() {
      const st = app.state;
      const now = app.now();
      const sv = streakView(st, now);
      const owned = st.meta.shop.owned || [];
      const equipped = st.meta.shop.equipped || {};
      const yen = st.meta.yen || 0;
      const keepFocus = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.act : null;
      const keepId = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.id : null;
      clear(main);
      main.append(...[
        h('div.shop-head', h('h1', 'Tienda'),
          h('div.status-row', h('span.chip.chip--yen', { 'aria-label': `${yen} yenes` }, h('span.chip__icon', { 'aria-hidden': 'true' }, '¥'), h('span.shop-yen', fmt(yen)), h('span.chip__label', 'yenes')),
            h('span.chip.chip--franco', { class: sv.francos ? '' : 'is-empty' }, h('span.chip__icon', { 'aria-hidden': 'true' }, '🛋️'), String(sv.francos), h('span.chip__label', sv.francos === 1 ? 'franco' : 'francos')))),
        sayLine('c:tencho', h('p.say-text', yen >= 280 ? 'Los yenes se ganan en la caja. Gastalos como quieras: lo que más cuida tu racha es un franco.' : 'Los yenes salen de los turnos y de los encargos. Mientras juntás, mirá qué te gusta.'), { size: 'sm' }),
        note ? h('p.shop-note', { class: note.ok ? 'is-ok' : 'is-no', role: 'status' }, note.text) : null].filter(Boolean));

      // francos
      const franco = shopItem('franco');
      main.append(h('section.shop-card.shop-card--franco', { dataset: { item: 'franco' } },
        h('div.shop-card__top', h('span.shop-card__icon', { 'aria-hidden': 'true' }, '🛋️'),
          h('div', h('h2.shop-card__title', 'Franco'), h('p.shop-card__desc', franco.desc))),
        h('div.shop-card__row', h('span.shop-pips', { 'aria-label': `${sv.francos} de ${MAX_FRANCOS} francos` }, Array.from({ length: MAX_FRANCOS }, (_, i) => h('i', { class: i < sv.francos ? 'is-on' : '' }))),
          h('button.btn.btn--primary', { dataset: { act: 'buy', id: 'franco' }, on: { click: () => act(() => { const r = buy(app.state, 'franco', now); say(r, 'Un franco más en el cajón: la racha respira.'); return r; }) } },
            sv.francos >= MAX_FRANCOS ? 'Cajón lleno' : `Comprar · ¥${fmt(FRANCO_PRICE)}`))));

      // repair
      const rp = sv.repair || {};
      const brokenCount = (st.meta.streak && st.meta.streak.brokenCount) || 0;
      if (rp.available) {
        main.append(h('section.shop-card.shop-card--repair', { dataset: { item: 'reparar-racha' } },
          h('div.shop-card__top', h('span.shop-card__icon', { 'aria-hidden': 'true' }, '🧵'),
            h('div', h('h2.shop-card__title', 'Recuperar la racha'),
              h('p.shop-card__desc', `Se cortó una racha de ${rp.count} ${plural(rp.count, 'noche', 'noches')}. Si la recuperás, vuelve a contar como si no hubieras faltado. Te quedan unas ${rp.hoursLeft} h para decidirlo.`))),
          h('div.shop-card__row', h('span.shop-price', `¥${fmt(rp.cost)}`),
            h('button.btn.btn--moon', { dataset: { act: 'repair' }, on: { click: () => act(() => { const r = repairStreak(app.state, now); say(r, (r.events && r.events[0] && r.events[0].text) || 'Racha recuperada.'); return r; }) } }, 'Recuperarla'))));
      } else {
        main.append(h('section.shop-card.shop-card--quiet', { dataset: { item: 'reparar-racha' } },
          h('div.shop-card__top', h('span.shop-card__icon', { 'aria-hidden': 'true' }, '🧵'),
            h('div', h('h2.shop-card__title', 'Recuperar la racha'),
              h('p.shop-card__desc', brokenCount > 0 ? 'La ventana de 48 horas ya pasó. Tu récord sigue guardado, y la racha nueva arranca con el próximo turno.'
                : 'Tu racha está en pie: nada que recuperar. Si algún día se corta, tenés 48 horas para ponerla de nuevo con yenes.')))));
      }

      // decoration
      main.append(h('h2.shop-section', 'Decoración del local'));
      for (const slot of SLOTS) {
        const items = SHOP.filter((it) => it.slot === slot.id);
        main.append(h('section.shop-slot', h('h3.shop-slot__title', slot.title, h('small', ' · ' + slot.sub)),
          h('div.shop-grid', items.map((it) => {
            const has = owned.includes(it.id);
            const on = equipped[it.slot] === it.id;
            const short = !has && yen < it.price;
            let btn;
            if (on) btn = h('button.btn.btn--secondary', { dataset: { act: 'unequip', id: it.id }, 'aria-pressed': 'true', on: { click: () => act(() => { const r = unequip(app.state, it.slot); note = { ok: true, text: `Sacaste: ${it.name}.` }; return r; }) } }, 'Sacar');
            else if (has) btn = h('button.btn.btn--primary', { dataset: { act: 'equip', id: it.id }, 'aria-pressed': 'false', on: { click: () => act(() => { const r = equip(app.state, it.id); note = { ok: r.ok, text: r.ok ? `${it.name}: puesto en el local.` : 'No pude ponerlo.' }; return r; }) } }, 'Poner');
            else btn = h('button.btn', { class: short ? 'btn--secondary' : 'btn--primary', dataset: { act: 'buy', id: it.id }, on: { click: () => act(() => { const r = buy(app.state, it.id, now); say(r, `${it.name}: ya es tuyo.`); return r; }) } }, `Comprar · ¥${fmt(it.price)}`);
            return h('article.shop-item', { class: on ? 'is-on' : has ? 'is-owned' : '', dataset: { item: it.id } },
              preview(app, it),
              h('div.shop-item__body', h('h4.shop-item__name', it.name, it.season ? h('small', ` · ${SEASON_NAME[it.season]}`) : null),
                h('p.shop-item__desc', it.desc),
                h('p.shop-item__state', on ? h('span.shop-tag.is-on', '✓ En el local') : has ? h('span.shop-tag', 'Lo tenés') : h('span.shop-tag.is-price', `¥${fmt(it.price)}`), short ? h('span.shop-short', ` · te faltan ¥${fmt(it.price - yen)}`) : null)),
              btn);
          }))));
      }
      if (keepFocus) {
        const sel = `[data-act="${keepFocus}"]` + (keepId ? `[data-id="${keepId}"]` : '');
        const el = main.querySelector(sel) || main.querySelector(`[data-id="${keepId}"]`);
        if (el) try { el.focus({ preventScroll: true }); } catch { /* ignore */ }
      }
    }
    draw();
  },
};

export default tiendaScreen;
