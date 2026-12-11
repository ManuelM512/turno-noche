import test from 'node:test';
import assert from 'node:assert/strict';
import { TICKETS, checkTickets } from '../js/core/tickets.js';
import { at, freshState, makeContent, summary, deepFreeze } from './_fixtures.mjs';

const NOW = at(2026, 3, 5, 21);
const content = makeContent();
const ids = (r) => r.events.map((e) => e.id);

test('catalogue: at least 30, unique ids, required fields, some secret', () => {
  assert.ok(TICKETS.length >= 30, String(TICKETS.length));
  assert.equal(new Set(TICKETS.map((t) => t.id)).size, TICKETS.length);
  for (const t of TICKETS) {
    assert.ok(t.id && t.title && t.desc && t.emoji && typeof t.secret === 'boolean', t.id);
    assert.doesNotMatch(t.desc + t.title, /perdiste|fallaste/i);
  }
  assert.ok(TICKETS.filter((t) => t.secret).length >= 3);
});

test('first turn unlocks primer-turno once; no re-unlock', () => {
  const st = freshState();
  st.meta.days['2026-03-05'] = { turns: 1, correct: 10, total: 14, newItems: 0, reviews: 0, yen: 0 };
  const a = checkTickets(st, content, summary(), NOW);
  assert.ok(ids(a).includes('primer-turno'));
  assert.equal(a.state.meta.tickets['primer-turno'], NOW);
  const b = checkTickets(a.state, content, summary(), NOW + 1000);
  assert.deepEqual(b.events, []);
  assert.equal(b.state.meta.tickets['primer-turno'], NOW, 'timestamp kept');
});

test('streak tickets follow best streak', () => {
  const st = freshState(); st.meta.streak.best = 14;
  const got = ids(checkTickets(st, content, summary(), NOW));
  for (const id of ['racha-3', 'racha-7', 'racha-14']) assert.ok(got.includes(id), id);
  assert.ok(!got.includes('racha-30'));
});

test('first kana row, all hiragana, first kanji, stability', () => {
  const st = freshState();
  const rows = ['あいうえお'];
  for (const ch of rows[0]) st.cards[`k:${ch}|r`] = { state: 'review', s: 4, reps: 3 };
  assert.ok(ids(checkTickets(st, content, null, NOW)).includes('fila-kana'));
  assert.ok(!ids(checkTickets(st, content, null, NOW)).includes('hiragana-completo'));
  const all = freshState();
  for (const ch of 'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん') all.cards[`k:${ch}|r`] = { state: 'review', s: 4, reps: 3 };
  const g = ids(checkTickets(all, content, null, NOW));
  assert.ok(g.includes('hiragana-completo')); assert.ok(!g.includes('katakana-completo'));
  const k = freshState();
  k.cards['j:水|r'] = { state: 'review', s: 2, reps: 2 };
  assert.ok(ids(checkTickets(k, content, null, NOW)).includes('primer-kanji'));
  const s30 = freshState();
  for (let i = 0; i < 10; i++) s30.cards[`v:w${i}|r`] = { state: 'review', s: 40, reps: 5 };
  assert.ok(ids(checkTickets(s30, content, null, NOW)).includes('afianzados-10'));
});

test('read without furigana: from flags or from the turn summary', () => {
  const a = checkTickets(freshState(), content, summary({ furiganaDropped: ['v:水'] }), NOW);
  assert.ok(ids(a).includes('sin-furigana'));
  const st = freshState(); st.meta.flags.furiganaSeen = ['v:水'];
  assert.ok(ids(checkTickets(st, content, null, NOW)).includes('sin-furigana'));
});

test('story tickets per character', () => {
  const st = freshState();
  st.units = { u01: { episodeDone: true }, u03: { episodeDone: true }, u05: { episodeDone: true } }; // all tanaka
  let g = ids(checkTickets(st, content, null, NOW));
  assert.ok(g.includes('episodio-1') && g.includes('fan-de-uno'));
  assert.ok(!g.includes('tres-habituales') && !g.includes('episodio-5'));
  st.units.u02 = { episodeDone: true };
  g = ids(checkTickets(st, content, null, NOW));
  assert.ok(!g.includes('tres-habituales'), 'only two characters in fixture');
});

test('craft: perfect turn, combo, production, with a clear threshold', () => {
  const perfect = summary({ total: 14, correct: 14, firstTryCorrect: 14, accuracy: 1, bestCombo: 14, production: 9 });
  const g = ids(checkTickets(freshState(), content, perfect, NOW));
  for (const id of ['turno-perfecto', 'combo-10', 'mano-firme']) assert.ok(g.includes(id), id);
  assert.ok(!g.includes('combo-20'));
  const g2 = ids(checkTickets(freshState(), content, summary(), NOW));
  assert.ok(!g2.includes('turno-perfecto') && !g2.includes('mano-firme'));
});

test('secret: turn finished between 03:00 and 04:00', () => {
  const late = at(2026, 3, 5, 3, 30);
  const g = ids(checkTickets(freshState(), content, summary({ endedAt: late }), late));
  assert.ok(g.includes('trasnoche'));
  const noon = at(2026, 3, 5, 12);
  assert.ok(!ids(checkTickets(freshState(), content, summary({ endedAt: noon }), noon)).includes('trasnoche'));
  const four = at(2026, 3, 5, 4, 0);
  assert.ok(!ids(checkTickets(freshState(), content, summary({ endedAt: four }), four)).includes('trasnoche'));
});

test('secret: coming back after a week is framed warmly', () => {
  const st = freshState(); st.meta.stats.returnGap = 9;
  const r = checkTickets(st, content, summary(), NOW);
  const ev = r.events.find((e) => e.id === 'delantal-guardado');
  assert.ok(ev);
  assert.equal(ev.title, 'Te guardamos el delantal');
  const st2 = freshState(); st2.meta.stats.returnGap = 3;
  assert.ok(!ids(checkTickets(st2, content, summary(), NOW)).includes('delantal-guardado'));
});

test('shop and quest tickets use counters', () => {
  const st = freshState();
  st.meta.stats.purchases = 1; st.meta.stats.questsDone = 2; st.meta.stats.repairs = 1;
  const g = ids(checkTickets(st, content, null, NOW));
  for (const id of ['primera-compra', 'primer-encargo', 'con-las-unas']) assert.ok(g.includes(id), id);
});

test('purity', () => {
  const st = deepFreeze(freshState());
  checkTickets(st, deepFreeze(makeContent()), deepFreeze(summary()), NOW);
  checkTickets(st, undefined, undefined, NOW);
});
