import test from 'node:test';
import assert from 'node:assert/strict';
import {
  defaultState, load, save, migrate, exportSave, importSave, SAVE_KEY, BACKUP_KEY,
} from '../js/core/store.js';

const NOW = new Date(2026, 5, 10, 21, 0).getTime();

function mem(init = {}) {
  const m = new Map(Object.entries(init));
  return {
    m,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
  };
}

test('defaultState matches SPEC §10 shape', () => {
  const s = defaultState(NOW);
  assert.equal(s.v, 1);
  assert.equal(s.createdAt, NOW);
  assert.deepEqual(s.settings, { turnSize: 14, newPerDay: 12, dailyGoal: 1, sfx: true, voice: true, voicePack: true, furigana: 'auto', romajiHelp: true, reducedMotion: false });
  for (const k of ['cards', 'seen', 'units', 'medians']) assert.deepEqual(s[k], {});
  assert.equal(s.turn, null);
  for (const k of ['streak', 'yen', 'yenTotal', 'days', 'newToday', 'quests', 'tickets', 'affinity', 'shop', 'flags']) assert.ok(k in s.meta, k);
  assert.deepEqual(s.meta.flags.furiganaSeen, []);
});

test('save then load round-trips', () => {
  const st = mem();
  const s = defaultState(NOW);
  s.cards['v:水|r'] = { s: 3, d: 5, last: NOW, due: NOW + 1e8, reps: 1, lapses: 0, state: 'review', lk: 'mc-meaning' };
  s.seen['v:水'] = NOW;
  assert.deepEqual(save(st, s), { ok: true });
  assert.deepEqual(load(st, NOW), s);
});

test('missing, corrupt or throwing storage gives a fresh state, never a crash', () => {
  assert.deepEqual(load(mem(), NOW), defaultState(NOW));
  assert.deepEqual(load(mem({ [SAVE_KEY]: '{not json' }), NOW), defaultState(NOW));
  assert.deepEqual(load(mem({ [SAVE_KEY]: '42' }), NOW), defaultState(NOW));
  const bad = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
  assert.deepEqual(load(bad, NOW), defaultState(NOW));
  assert.deepEqual(load(null, NOW), defaultState(NOW));
});

test('a bad write is recovered from the one-step backup', () => {
  const st = mem();
  const a = defaultState(NOW); a.seen['k:あ'] = NOW;
  save(st, a);
  const b = defaultState(NOW); b.seen['k:あ'] = NOW; b.seen['k:い'] = NOW;
  save(st, b);
  assert.equal(JSON.parse(st.m.get(BACKUP_KEY)).seen['k:い'], undefined, 'backup holds the previous save');
  st.m.set(SAVE_KEY, '{"v":1,"cards":'); // torn write
  const back = load(st, NOW);
  assert.equal(back.seen['k:あ'], NOW);
});

test('save reports a full storage instead of throwing', () => {
  const full = { getItem: () => null, setItem() { throw new Error('QuotaExceededError'); } };
  const r = save(full, defaultState(NOW));
  assert.equal(r.ok, false);
  assert.match(r.error, /espacio/);
});

test('migrate fills missing fields and drops invalid cards', () => {
  const s = migrate({ v: 1, createdAt: NOW, cards: { 'v:水|r': { s: 'x' }, 'v:火|r': { s: 1, d: 5, last: 0, due: 0, reps: 0, lapses: 0, state: 'review' }, nonsense: {} }, settings: { turnSize: 20, furigana: 'raro' } }, NOW);
  assert.deepEqual(Object.keys(s.cards), ['v:火|r']);
  assert.equal(s.settings.turnSize, 20);
  assert.equal(s.settings.furigana, 'auto');
  assert.equal(s.settings.newPerDay, 12);
  assert.equal(migrate({ v: 1, createdAt: NOW, settings: { newPerDay: 10 } }, NOW).settings.newPerDay, 10, 'old option kept');
  assert.equal(migrate({ v: 1, createdAt: NOW, settings: { newPerDay: 'mucho' } }, NOW).settings.newPerDay, 12);
  assert.ok(s.meta.streak && s.meta.newToday);
  assert.equal(s.turn, null);
  assert.throws(() => migrate({ v: 99 }), /versión más nueva/);
  assert.throws(() => migrate('hola'), /No parece/);
});

test('export / import round trip; import strips the turn in progress', () => {
  const s = defaultState(NOW);
  s.seen['k:あ'] = NOW;
  s.turn = { seed: 'x', queue: [], current: null, stats: {} };
  const str = exportSave(s);
  const back = importSave(str);
  assert.equal(back.seen['k:あ'], NOW);
  assert.equal(back.turn, null);
  // a bare state (no wrapper) is accepted too
  assert.equal(importSave(JSON.stringify(s)).seen['k:あ'], NOW);
});

test('import rejects garbage with readable Spanish errors', () => {
  assert.throws(() => importSave(''), /vacío/);
  assert.throws(() => importSave('{{{'), /JSON válido/);
  assert.throws(() => importSave('[1,2,3]'), /No parece una partida/);
  assert.throws(() => importSave('{"hola":1}'), /No parece una partida/);
  assert.throws(() => importSave('{"app":"otra","state":{}}'), /otra aplicación/);
  assert.throws(() => importSave('{"cards":[1,2]}'), /dañada/);
  assert.throws(() => importSave('{"v":7,"cards":{}}'), /más nueva/);
});
