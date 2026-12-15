// Save store for Turno Noche (Core B). Pure except for the `storage` object passed in
// (anything with getItem/setItem, e.g. localStorage). Never throws on bad data.
import { cleanAnkiState } from './anki.js';
import { defaultMeta } from './metabase.js';

export const SAVE_KEY = 'konbini.save.v1';
export const BACKUP_KEY = 'konbini.save.v1.bak';
export const VERSION = 1;
const APP = 'turno-noche';

const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const num = (x, d = 0) => (typeof x === 'number' && Number.isFinite(x) ? x : d);

export const DEFAULT_SETTINGS = Object.freeze({
  turnSize: 14, newPerDay: 12, dailyGoal: 1, sfx: true, voice: true, voicePack: true,
  furigana: 'auto', romajiHelp: true, reducedMotion: false,
});
const TURN_SIZES = [8, 14, 20];
export const NEW_PER_DAY_OPTIONS = [6, 12, 18, 24];
const NEW_PER_DAY = [5, 6, 10, 12, 15, 18, 20, 24]; // 5/10/15/20 from older saves stay valid

export function defaultState(now = Date.now()) {
  return {
    v: VERSION,
    createdAt: now,
    settings: { ...DEFAULT_SETTINGS },
    anki: { decks: {}, cards: {} },
    cards: {},
    seen: {},
    units: {},
    medians: {},
    readings: {},
    turn: null,
    meta: defaultMeta(now),
  };
}

/** Lectura larga records: { [unitId]: { right, of, best, tries, ms, at } }; anything else is dropped. */
function cleanReadings(raw) {
  const out = {};
  if (!isObj(raw)) return out;
  for (const [id, r] of Object.entries(raw)) {
    if (!isObj(r) || !/^u\d+$/.test(id)) continue;
    const of = Math.max(0, Math.floor(num(r.of)));
    const right = Math.max(0, Math.min(of, Math.floor(num(r.right))));
    out[id] = {
      right, of,
      best: Math.max(right, Math.min(of, Math.floor(num(r.best)))),
      tries: Math.max(1, Math.floor(num(r.tries, 1))),
      ms: Math.max(0, num(r.ms)),
      at: num(r.at, null),
    };
  }
  return out;
}

function fillMeta(meta, now) {
  const d = defaultMeta(now);
  const out = isObj(meta) ? structuredClone(meta) : {};
  const fill = (t, def) => {
    for (const k of Object.keys(def)) {
      if (t[k] === undefined || (isObj(def[k]) && !isObj(t[k])) || (Array.isArray(def[k]) && !Array.isArray(t[k]))) {
        t[k] = structuredClone(def[k]);
      } else if (isObj(def[k])) fill(t[k], def[k]);
    }
  };
  fill(out, d);
  return out;
}

const CARD_STATES = ['new', 'learning', 'review'];

/** A sanitised card or null when it cannot be trusted. */
function cleanCard(c) {
  if (!isObj(c)) return null;
  const s = num(c.s, NaN);
  const d = num(c.d, NaN);
  if (!(s >= 0) || !(d >= 0) || !CARD_STATES.includes(c.state)) return null;
  const out = {
    s, d, last: num(c.last), due: num(c.due), reps: Math.max(0, Math.floor(num(c.reps))),
    lapses: Math.max(0, Math.floor(num(c.lapses))), state: c.state,
  };
  if (c.leech) { out.leech = true; out.leechAt = num(c.leechAt, out.last); }
  if (num(c.pausedUntil, 0) > 0) out.pausedUntil = num(c.pausedUntil);
  if (typeof c.lk === 'string') out.lk = c.lk;
  if (typeof c.ls === 'string') out.ls = c.ls;
  if (typeof c.lw === 'string') out.lw = c.lw;
  if (c.seeded) out.seeded = true;
  return out;
}

function cleanTurn(t) {
  if (!isObj(t) || !Array.isArray(t.queue) || !isObj(t.stats) || typeof t.seed !== 'string') return null;
  if (t.current !== null && !isObj(t.current)) return null;
  return t;
}

/**
 * Bring any older or partial save up to the current shape. Throws (Spanish message) only when
 * the input is not a save at all or comes from a newer version.
 */
export function migrate(raw, now = Date.now()) {
  if (!isObj(raw)) throw new Error('No parece una partida de Turno Noche.');
  const v = raw.v === undefined ? 1 : raw.v;
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error('No parece una partida de Turno Noche.');
  if (v > VERSION) throw new Error('La partida es de una versión más nueva del juego. Actualizá la página y probá de nuevo.');
  const base = defaultState(num(raw.createdAt, now));
  const st = { ...base };
  st.createdAt = num(raw.createdAt, now);
  const settings = { ...DEFAULT_SETTINGS };
  if (isObj(raw.settings)) {
    for (const k of Object.keys(DEFAULT_SETTINGS)) {
      if (typeof raw.settings[k] === typeof DEFAULT_SETTINGS[k]) settings[k] = raw.settings[k];
    }
  }
  if (!TURN_SIZES.includes(settings.turnSize)) settings.turnSize = Math.min(30, Math.max(4, Math.round(settings.turnSize) || 14));
  if (!NEW_PER_DAY.includes(settings.newPerDay)) settings.newPerDay = Math.min(30, Math.max(0, Math.round(settings.newPerDay) || 12));
  if (!['auto', 'siempre', 'nunca'].includes(settings.furigana)) settings.furigana = 'auto';
  st.settings = settings;
  st.anki = cleanAnkiState(raw.anki);
  st.cards = {};
  if (isObj(raw.cards)) {
    for (const [id, c] of Object.entries(raw.cards)) {
      const cc = cleanCard(c);
      if (cc && /\|[rp]$/.test(id)) st.cards[id] = cc;
    }
  }
  st.seen = {};
  if (isObj(raw.seen)) for (const [id, ts] of Object.entries(raw.seen)) if (typeof ts === 'number' && Number.isFinite(ts)) st.seen[id] = ts;
  st.units = {};
  if (isObj(raw.units)) {
    for (const [id, u] of Object.entries(raw.units)) {
      if (!isObj(u)) continue;
      st.units[id] = { episodeDone: !!u.episodeDone, testedOut: !!u.testedOut, completedAt: typeof u.completedAt === 'number' ? u.completedAt : null };
    }
  }
  st.medians = {};
  if (isObj(raw.medians)) {
    for (const [k, m] of Object.entries(raw.medians)) {
      if (isObj(m) && num(m.n) > 0 && num(m.median) > 0) st.medians[k] = { n: m.n, median: m.median };
    }
  }
  st.readings = cleanReadings(raw.readings);
  st.turn = cleanTurn(raw.turn);
  st.meta = fillMeta(raw.meta, st.createdAt);
  st.v = VERSION;
  return st;
}

function parse(str) {
  if (typeof str !== 'string' || !str) return null;
  try { return JSON.parse(str); } catch { return null; }
}

/** Load from storage: primary key, then backup, then a fresh default. Never throws. */
export function load(storage, now = Date.now()) {
  for (const key of [SAVE_KEY, BACKUP_KEY]) {
    let str = null;
    try { str = storage && storage.getItem(key); } catch { str = null; }
    const raw = parse(str);
    if (!raw) continue;
    try { return migrate(raw, now); } catch { /* try the next one */ }
  }
  return defaultState(now);
}

/**
 * Save to storage. The previous good save is copied to BACKUP_KEY first, so a bad write can be
 * recovered by load(). -> { ok, error? }
 */
export function save(storage, state) {
  let str;
  try { str = JSON.stringify(state); } catch (e) { return { ok: false, error: 'No se pudo preparar la partida para guardar.' }; }
  try {
    const prev = storage.getItem(SAVE_KEY);
    if (prev && prev !== str && parse(prev)) storage.setItem(BACKUP_KEY, prev);
  } catch { /* backup is best effort */ }
  try {
    storage.setItem(SAVE_KEY, str);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: 'No hay espacio para guardar la partida en este navegador.' };
  }
}

/** JSON text for the "exportar" button. */
export function exportSave(state) {
  return JSON.stringify({ app: APP, v: VERSION, exportedAt: Date.now(), state }, null, 1);
}

/** Parse an exported save. Throws an Error with a readable Spanish message on garbage. */
export function importSave(str) {
  if (typeof str !== 'string' || !str.trim()) throw new Error('El archivo está vacío.');
  let raw;
  try { raw = JSON.parse(str); } catch { throw new Error('El archivo no es un JSON válido: ¿es la partida exportada?'); }
  if (isObj(raw) && raw.app === APP && isObj(raw.state)) raw = raw.state;
  else if (isObj(raw) && raw.app !== undefined && raw.app !== APP) throw new Error('Ese archivo es de otra aplicación, no de Turno Noche.');
  if (!isObj(raw) || !('cards' in raw || 'meta' in raw || 'seen' in raw) || !isObj(raw.settings || {})) {
    throw new Error('No parece una partida de Turno Noche.');
  }
  if ('cards' in raw && !isObj(raw.cards)) throw new Error('La partida está dañada: las tarjetas no tienen el formato esperado.');
  if ('seen' in raw && !isObj(raw.seen)) throw new Error('La partida está dañada: falta la lista de lo ya visto.');
  const st = migrate(raw);
  st.turn = null; // never import a half-played turn
  return st;
}
