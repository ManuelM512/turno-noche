// Shared helpers for the motivation modules (Core B). Pure, no DOM.
// Leaf module: imports only dates.js, so progress/economy/quests/... can all use it.
import { DAY_MS } from './dates.js';

export const MAX_FRANCOS = 2;
export const REPAIR_WINDOW_MS = 48 * 3600000;

export function defaultMeta(now = 0) {
  return {
    streak: { count: 0, best: 0, lastDay: null, francos: 1, brokenAt: null, brokenCount: 0, lastPlayDay: null },
    yen: 0,
    yenTotal: 0,
    days: {},
    newToday: { dayKey: null, count: 0 },
    quests: { dayKey: null, list: [], bonusPaid: false },
    tickets: {},
    affinity: {},
    shop: { owned: [], equipped: {} },
    flags: { onboarded: false, placed: false, furiganaSeen: [], firstRunAt: now },
    // extra counters used by tickets (not in SPEC §10; additive)
    stats: { questsDone: 0, questBonuses: 0, repairs: 0, returnGap: 0, purchases: 0 },
  };
}

export function blankDay() {
  return { turns: 0, correct: 0, total: 0, newItems: 0, reviews: 0, yen: 0, unitTurns: {}, goalMet: false, franco: false };
}

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function fill(target, defaults) {
  for (const k of Object.keys(defaults)) {
    if (target[k] === undefined) {
      target[k] = structuredClone(defaults[k]);
    } else if (isObj(defaults[k]) && isObj(target[k])) {
      fill(target[k], defaults[k]);
    }
  }
}

/** Returns a new state whose `meta` is a normalised deep copy (safe to mutate). Never touches the input. */
export function prep(state, now = 0) {
  const meta = structuredClone(state && state.meta ? state.meta : {});
  fill(meta, defaultMeta(now));
  return { ...state, meta };
}

export const num = (x, d = 0) => (typeof x === 'number' && Number.isFinite(x) ? x : d);
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

const p2 = (n) => String(n).padStart(2, '0');

/** 'YYYY-MM-DD' of a game-day number (days since 1970). */
export function keyOfDay(n) {
  const d = new Date(n * DAY_MS);
  return `${String(d.getUTCFullYear()).padStart(4, '0')}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}`;
}

/** Game-day number of a 'YYYY-MM-DD' key. */
export function dayNumOfKey(k) {
  const [y, m, d] = String(k).split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / DAY_MS);
}

/** A timestamp at local noon of a game-day number (safely inside the day). */
export function noonOf(n) {
  const d = new Date(n * DAY_MS);
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 12).getTime();
}

export function plural(n, one, many) { return n === 1 ? one : many; }

/** Add yen to a prepared (owned) state. Mutates `s`. */
export function addYen(s, amount, key) {
  const a = Math.max(0, Math.round(num(amount)));
  s.meta.yen += a;
  s.meta.yenTotal += a;
  if (key) {
    const day = (s.meta.days[key] ||= blankDay());
    day.yen += a;
  }
  return a;
}

/** Iterable over a Map or plain object of values. */
export function values(coll) {
  if (!coll) return [];
  if (coll instanceof Map) return [...coll.values()];
  if (Array.isArray(coll)) return coll;
  return Object.values(coll);
}

export function getFrom(coll, id) {
  if (!coll) return undefined;
  if (coll instanceof Map) return coll.get(id);
  return coll[id];
}
