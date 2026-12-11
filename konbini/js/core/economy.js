// Yen economy (SPEC §8). Pure, no DOM.
//
// BALANCE REASONING
// A "decent turn" is ~14 exercises: ~13 correct (11 on the first try), ~6 of them
// reviews, ~93 % accuracy.
//   base      = 2 yen per correct answer (+0 extra for retries)        -> ~24
//   reviews   = +2 yen per review answered, scaled by accuracy         -> ~11
//   accuracy  = +5 yen at >= 85 %, +10 at >= 95 % (needs >= 8 answers) -> ~5
//   => ~40 yen for one decent turn, ~25 for a lazy one, ~60 for a long great one.
// Quests (quests.js) add roughly 25-35 yen on a day with a single turn
// (one or two of the three encargos are usually reachable), up to ~120 with the
// full-board bonus on a busy day. So a one-turn-a-day player earns ~65-70 yen/day.
//   franco  280 yen  -> ~4.2 days of play   (target: every 4-5 days)
//   cosmetics 450-700 yen -> 7-10 days      (target: every 1-2 weeks)
//   golden items 1200+ are long-term goals.
// Repair of a broken streak: 150 + 15/night, capped at 800 (a 12-night streak
// costs 330 - slightly more than a franco, so prevention is always the cheaper path,
// but a long streak is never lost for good).
// Anti-farming: replaying the same unit within one game day pays 100 %, 80 %, 55 %,
// 35 %, 20 %, then 10 % - and the turn payout is capped at 120 yen.

import { dayKey } from './dates.js';
import { prep, num, addYen, MAX_FRANCOS } from './metabase.js';

export const FRANCO_PRICE = 280;
export const QUEST_BONUS = 40;
export const DIMINISH = [1, 0.8, 0.55, 0.35, 0.2, 0.1];
export const TURN_CAP = 120;

/** Price curve for recovering a broken streak of `count` nights. */
export function repairCost(count) {
  const n = Math.max(0, Math.floor(num(count)));
  return Math.min(800, 150 + 15 * n);
}

const neon = (id, name, price, color) => ({ id, slot: 'neon', name: `Letrero neón ${name}`, desc: `El cartel del local se enciende en ${name}.`, price, cssClass: `deco-neon-${color}` });
const mat = (id, name, desc, price, cls) => ({ id, slot: 'mat', name, desc, price, cssClass: cls });
const garland = (id, name, season, desc) => ({ id, slot: 'garland', name, desc, price: 600, cssClass: `deco-guirnalda-${season}`, season });

export const SHOP = [
  { id: 'franco', slot: null, kind: 'franco', name: 'Franco (día libre)', desc: `Cubre un día sin turno y la racha sigue en pie. Guardás hasta ${MAX_FRANCOS}.`, price: FRANCO_PRICE, cssClass: '' },
  { id: 'reparar-racha', slot: null, kind: 'repair', name: 'Recuperar la racha', desc: 'Si se cortó la racha, tenés 48 horas para recuperarla. El precio depende de cuántas noches tenía.', price: null, cssClass: '' },
  neon('neon-rosa', 'rosa', 450, 'rosa'),
  neon('neon-celeste', 'celeste', 450, 'celeste'),
  neon('neon-verde', 'verde', 450, 'verde'),
  neon('neon-ambar', 'ámbar', 450, 'ambar'),
  mat('felpudo-sakura', 'Felpudo de sakura', 'Pétalos rosados frente al mostrador.', 500, 'deco-mat-sakura'),
  mat('felpudo-tatami', 'Felpudo de tatami', 'Un toque de campo japonés bajo tus pies.', 500, 'deco-mat-tatami'),
  mat('felpudo-olas', 'Felpudo de olas', 'Olas azules al estilo Hokusai.', 550, 'deco-mat-olas'),
  { id: 'gato-suerte', slot: 'cat', name: 'Gato de la suerte', desc: 'Un maneki-neko saluda a los clientes desde el mostrador.', price: 700, cssClass: 'deco-cat-suerte' },
  { id: 'gato-dorado', slot: 'cat', name: 'Gato dorado', desc: 'La versión de oro del gato de la suerte. Para los que vienen de lejos.', price: 1400, cssClass: 'deco-cat-dorado' },
  garland('guirnalda-sakura', 'Guirnalda de sakura', 'haru', 'Flores de cerezo colgando de la vidriera (primavera).'),
  garland('guirnalda-ajisai', 'Guirnalda de ajisai', 'tsuyu', 'Hortensias para la temporada de lluvias.'),
  garland('guirnalda-furin', 'Guirnalda de furin', 'natsu', 'Campanitas de viento para el verano.'),
  garland('guirnalda-momiji', 'Guirnalda de momiji', 'aki', 'Hojas de arce rojas para el otoño.'),
  garland('guirnalda-nieve', 'Guirnalda de nieve', 'fuyu', 'Copos y lucecitas para el invierno.'),
];

export function shopItem(id) { return SHOP.find((x) => x.id === id) || null; }

/** Yen for a finished turn. Returns { total, base, reviewBonus, accuracyBonus, factor }.
 *  Reads (never writes) state.meta.days to apply the same-unit-same-day diminishing returns. */
export function yenForTurn(summary, state, now) {
  const sm = summary || {};
  const total = Math.max(0, num(sm.total));
  const correct = Math.max(0, Math.min(num(sm.correct), total || num(sm.correct)));
  const firstTry = Math.min(correct, Math.max(0, num(sm.firstTryCorrect, correct)));
  const acc = total > 0 ? correct / total : 0;
  const reviews = Math.max(0, num(sm.reviews));

  const base = firstTry * 2 + (correct - firstTry) * 1.5;
  const reviewBonus = reviews * 2 * acc;
  const accuracyBonus = total >= 8 ? (acc >= 0.95 ? 10 : acc >= 0.85 ? 5 : 0) : 0;

  const key = now != null ? dayKey(now) : (sm.dayKey || dayKey(num(sm.endedAt, 0)));
  const day = state && state.meta && state.meta.days ? state.meta.days[key] : null;
  const prior = (day && day.unitTurns) || {};
  const unitKeys = Array.isArray(sm.units) && sm.units.length ? sm.units : [`mode:${sm.mode || 'normal'}`];
  let f = 0;
  for (const u of unitKeys) f += DIMINISH[Math.min(DIMINISH.length - 1, num(prior[u]))];
  const factor = f / unitKeys.length;

  const raw = (base + reviewBonus + accuracyBonus) * factor;
  const totalYen = Math.max(0, Math.min(TURN_CAP, Math.round(raw)));
  return { total: totalYen, base: Math.round(base), reviewBonus: Math.round(reviewBonus), accuracyBonus, factor };
}

/** Pays the turn. Must run BEFORE progress.recordTurn so the day's unit counters are still the prior ones. */
export function awardTurn(state, summary, now) {
  const s = prep(state, now);
  const r = yenForTurn(summary, s, now);
  const amount = addYen(s, r.total, dayKey(now));
  const events = amount > 0 ? [{ type: 'yen', amount, reason: 'turn', breakdown: r }] : [];
  return { state: s, events };
}

export function buy(state, id, now) {
  const item = shopItem(id);
  if (!item) return { state, ok: false, reason: 'no-existe', message: 'Ese producto no está en la tienda.', events: [] };
  if (item.kind === 'repair') return { state, ok: false, reason: 'usar-reparar', message: 'La racha se recupera desde la pantalla de racha (repairStreak).', events: [] };
  const s = prep(state, now);
  const m = s.meta;
  if (item.kind === 'franco') {
    if (m.streak.francos >= MAX_FRANCOS) return { state, ok: false, reason: 'franco-lleno', message: `Ya tenés ${MAX_FRANCOS} francos guardados.`, events: [] };
  } else if (m.shop.owned.includes(id)) {
    return { state, ok: false, reason: 'ya-lo-tenes', message: 'Ya lo tenés en el local.', events: [] };
  }
  if (m.yen < item.price) {
    return { state, ok: false, reason: 'faltan-yenes', need: item.price - m.yen, message: `Te faltan ¥${item.price - m.yen}.`, events: [] };
  }
  m.yen -= item.price;
  m.stats.purchases += 1;
  if (item.kind === 'franco') m.streak.francos += 1;
  else {
    m.shop.owned.push(id);
    if (!m.shop.equipped[item.slot]) m.shop.equipped[item.slot] = id;
  }
  return { state: s, ok: true, reason: null, events: [{ type: 'purchase', id, price: item.price }] };
}

export function equip(state, id) {
  const item = shopItem(id);
  if (!item || !item.slot) return { state, ok: false, reason: 'no-equipable' };
  const owned = state && state.meta && state.meta.shop && state.meta.shop.owned;
  if (!owned || !owned.includes(id)) return { state, ok: false, reason: 'no-lo-tenes' };
  const s = prep(state, 0);
  s.meta.shop.equipped[item.slot] = id;
  return { state: s, ok: true, reason: null };
}

/** Takes whatever is in a slot off the shelf (back to the default look). */
export function unequip(state, slot) {
  const s = prep(state, 0);
  delete s.meta.shop.equipped[slot];
  return { state: s, ok: true, reason: null };
}

/** CSS classes for the equipped decorations, ready for the store root element. */
export function equippedClasses(state) {
  const eq = (state && state.meta && state.meta.shop && state.meta.shop.equipped) || {};
  return Object.values(eq).map((id) => (shopItem(id) || {}).cssClass).filter(Boolean);
}
