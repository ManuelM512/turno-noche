import test from 'node:test';
import assert from 'node:assert/strict';
import { yenForTurn, awardTurn, SHOP, buy, equip, unequip, equippedClasses, repairCost, FRANCO_PRICE } from '../js/core/economy.js';
import { recordTurn } from '../js/core/progress.js';
import { at, freshState, summary, deepFreeze, assertFinite } from './_fixtures.mjs';

const NOW = at(2026, 3, 5, 21);

test('a decent turn is worth about 40 yen; reviews beat new easy material', () => {
  const st = freshState();
  const decent = yenForTurn(summary(), st, NOW).total;
  assert.ok(decent >= 35 && decent <= 48, `decent=${decent}`);
  const allNew = yenForTurn(summary({ reviews: 0, newItems: Array(13).fill('v:x') }), st, NOW).total;
  const allReview = yenForTurn(summary({ reviews: 13 }), st, NOW).total;
  assert.ok(allReview > allNew);
  assert.ok(yenForTurn(summary({ correct: 4, firstTryCorrect: 2, accuracy: 4 / 14 }), st, NOW).total < decent);
});

test('high accuracy earns a small bonus only on real turns', () => {
  const st = freshState();
  const hi = yenForTurn(summary({ correct: 14, firstTryCorrect: 14, accuracy: 1 }), st, NOW);
  assert.equal(hi.accuracyBonus, 10);
  const tiny = yenForTurn(summary({ total: 4, correct: 4, firstTryCorrect: 4, accuracy: 1, reviews: 0 }), st, NOW);
  assert.equal(tiny.accuracyBonus, 0);
});

test('yen is never negative, NaN or above the cap, even with junk summaries', () => {
  const st = freshState();
  for (const sm of [{}, null, undefined, { total: NaN, correct: 'x' }, { total: 1000, correct: 1000, firstTryCorrect: 1000, reviews: 1000, accuracy: 1 }]) {
    const y = yenForTurn(sm, st, NOW).total;
    assert.ok(Number.isFinite(y) && y >= 0 && y <= 120, String(y));
  }
});

test('diminishing returns when the same unit is replayed in one day', () => {
  let st = freshState();
  const paid = [];
  for (let i = 0; i < 6; i++) {
    const r = awardTurn(st, summary(), NOW + i * 600000);
    paid.push(r.events[0] ? r.events[0].amount : 0);
    st = recordTurn(r.state, summary(), NOW + i * 600000).state;
  }
  for (let i = 1; i < paid.length; i++) assert.ok(paid[i] < paid[i - 1], paid.join(','));
  assert.ok(paid[5] <= paid[0] * 0.15);
  // a different unit pays in full again; the next day too
  const other = yenForTurn(summary({ units: ['u02'] }), st, NOW + 10 * 600000).total;
  assert.equal(other, paid[0]);
  const tomorrow = yenForTurn(summary(), st, NOW + 86400000).total;
  assert.equal(tomorrow, paid[0]);
});

test('awardTurn credits yen, yenTotal and the day record', () => {
  const r = awardTurn(freshState(), summary(), NOW);
  const amt = r.events[0].amount;
  assert.equal(r.state.meta.yen, amt);
  assert.equal(r.state.meta.yenTotal, amt);
  assert.equal(r.state.meta.days['2026-03-05'].yen, amt);
});

test('shop catalogue shape', () => {
  const ids = new Set();
  for (const it of SHOP) {
    assert.ok(it.id && it.name && it.desc && 'slot' in it && 'cssClass' in it && 'price' in it, it.id);
    assert.ok(!ids.has(it.id)); ids.add(it.id);
    if (it.kind !== 'repair') assert.ok(it.price > 0);
  }
  const slots = new Set(SHOP.map((x) => x.slot).filter(Boolean));
  for (const s of ['neon', 'mat', 'cat', 'garland']) assert.ok(slots.has(s), s);
  assert.equal(SHOP.find((x) => x.id === 'franco').price, FRANCO_PRICE);
});

test('balance: franco in ~4-5 days and a cosmetic in 1-2 weeks at ~65 yen/day', () => {
  const perDay = 65;
  const francoDays = FRANCO_PRICE / perDay;
  assert.ok(francoDays >= 4 && francoDays <= 5, String(francoDays));
  const cosmetics = SHOP.filter((x) => x.slot && x.price <= 700);
  for (const c of cosmetics) { const d = c.price / perDay; assert.ok(d >= 6 && d <= 11, `${c.id} ${d}`); }
});

test('buy: francos stack up to 2, then refuse; not enough yen refuses', () => {
  let st = freshState();
  st.meta.yen = 1000;
  let r = buy(st, 'franco', NOW);
  assert.equal(r.ok, true);
  assert.equal(r.state.meta.streak.francos, 2);
  assert.equal(r.state.meta.yen, 1000 - FRANCO_PRICE);
  const again = buy(r.state, 'franco', NOW);
  assert.equal(again.ok, false);
  assert.equal(again.reason, 'franco-lleno');
  const poor = buy(freshState(), 'neon-rosa', NOW);
  assert.equal(poor.ok, false);
  assert.equal(poor.reason, 'faltan-yenes');
  assert.equal(poor.need, 450);
  assert.equal(buy(st, 'nada', NOW).reason, 'no-existe');
  assert.equal(buy(st, 'reparar-racha', NOW).ok, false);
});

test('buy cosmetic: owned once, auto-equipped in empty slot; equip/unequip', () => {
  let st = freshState(); st.meta.yen = 5000;
  let r = buy(st, 'neon-rosa', NOW);
  assert.equal(r.ok, true);
  assert.deepEqual(r.state.meta.shop.owned, ['neon-rosa']);
  assert.equal(r.state.meta.shop.equipped.neon, 'neon-rosa');
  assert.equal(buy(r.state, 'neon-rosa', NOW).reason, 'ya-lo-tenes');
  r = buy(r.state, 'neon-celeste', NOW);
  assert.equal(r.state.meta.shop.equipped.neon, 'neon-rosa', 'does not replace what you wear');
  const e = equip(r.state, 'neon-celeste');
  assert.equal(e.ok, true);
  assert.equal(e.state.meta.shop.equipped.neon, 'neon-celeste');
  assert.deepEqual(equippedClasses(e.state), ['deco-neon-celeste']);
  assert.equal(equip(e.state, 'gato-suerte').reason, 'no-lo-tenes');
  assert.equal(equip(e.state, 'franco').ok, false);
  assert.deepEqual(equippedClasses(unequip(e.state, 'neon').state), []);
});

test('repairCost is exposed from economy', () => {
  assert.equal(repairCost(12), 330);
});

test('purity', () => {
  const st = deepFreeze({ ...freshState(), meta: { ...freshState().meta, yen: 2000 } });
  const sm = deepFreeze(summary());
  yenForTurn(sm, st, NOW); awardTurn(st, sm, NOW); buy(st, 'franco', NOW); buy(st, 'neon-rosa', NOW);
  equip(st, 'neon-rosa'); unequip(st, 'neon'); equippedClasses(st);
  assertFinite(buy(st, 'gato-suerte', NOW).state);
});
