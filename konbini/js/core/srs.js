// FSRS-6 as specified in docs/SPEC.md section 5. Pure; times in ms epoch.
import { DAY_MS, startOfGameDay } from './dates.js';

export const W = [0.212, 1.2931, 2.3065, 8.2956, 6.4133, 0.8334, 3.0194, 0.001, 1.8722, 0.1666, 0.796,
  1.4835, 0.0614, 0.2629, 1.6483, 0.6014, 1.8729, 0.5425, 0.0912, 0.0658, 0.1542];
export const DESIRED_RETENTION = 0.9;
// Mature cards (stability >= MATURE_S days before the review) aim a little lower: their next
// interval is about 1.5x longer, which keeps the long-run review load sustainable at one turn a
// day. Young cards keep 0.9. See docs/API.md "Dosificación sin pared".
export const MATURE_S = 21;
export const MATURE_RETENTION = 0.87;
/** Desired retention for the next interval of `card` (before the review). */
export function retentionFor(card) {
  return card && card.state === 'review' && card.s >= MATURE_S ? MATURE_RETENTION : DESIRED_RETENTION;
}

const MIN_S = 0.001;
const MAX_S = 36500;
const LEARN_STEP_MS = 10 * 60 * 1000;
const F = Math.pow(0.9, -1 / W[20]) - 1;
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const clampS = (s) => clamp(s, MIN_S, MAX_S);
const clampD = (d) => clamp(d, 1, 10);
const d0 = (g) => clampD(W[4] - Math.exp(W[5] * (g - 1)) + 1);

export function newCard() {
  return { s: 0, d: 0, last: 0, due: 0, reps: 0, lapses: 0, state: 'new' };
}

/** Probability of recall at time `now` (1 for a new card). */
export function retrievability(card, now) {
  if (!card || card.state === 'new' || !(card.s > 0)) return 1;
  const t = Math.max(0, (now - card.last) / DAY_MS);
  return Math.pow(1 + (F * t) / card.s, -W[20]);
}

/** Days until recall probability drops to `retention` (not rounded, no minimum). */
export function intervalDays(s, retention = DESIRED_RETENTION) {
  return (s / F) * (Math.pow(retention, -1 / W[20]) - 1);
}

function nextGameDayStart(now) {
  return startOfGameDay(startOfGameDay(now) + 1.5 * DAY_MS);
}

/** Pure review: returns a new card. grade 1 Again, 2 Hard, 3 Good, 4 Easy. */
export function review(card, grade, now, { retention = DESIRED_RETENTION } = {}) {
  const g = clamp(Math.round(grade), 1, 4);
  const isNew = card.state === 'new' || !(card.s > 0);
  let s;
  let d;
  let sameDay = false;
  if (isNew) {
    s = W[g - 1];
    d = d0(g);
  } else {
    const t = Math.max(0, (now - card.last) / DAY_MS);
    const r = retrievability(card, now);
    sameDay = t < 1;
    if (sameDay) {
      s = card.s * Math.exp(W[17] * (g - 3 + W[18])) * Math.pow(card.s, -W[19]);
      if (g >= 3) s = Math.max(s, card.s);
    } else if (g === 1) {
      const sForget = W[11] * Math.pow(card.d, -W[12]) * (Math.pow(card.s + 1, W[13]) - 1) * Math.exp(W[14] * (1 - r));
      s = Math.min(card.s / Math.exp(W[17] * W[18]), sForget);
    } else {
      const hard = g === 2 ? W[15] : 1;
      const easy = g === 4 ? W[16] : 1;
      s = card.s * (1 + Math.exp(W[8]) * (11 - card.d) * Math.pow(card.s, -W[9]) *
        (Math.exp(W[10] * (1 - r)) - 1) * hard * easy);
    }
    const dd = -W[6] * (g - 3);
    const dPrime = card.d + (dd * (10 - card.d)) / 9;
    d = clampD(W[7] * d0(4) + (1 - W[7]) * dPrime);
  }
  s = clampS(s);

  let due;
  let state;
  if (g === 1) {
    due = now + LEARN_STEP_MS;
    state = 'learning';
  } else {
    const days = Math.max(1, intervalDays(s, retention));
    due = now + days * DAY_MS;
    if (sameDay) due = Math.max(due, nextGameDayStart(now));
    state = 'review'; // a success always schedules >= 1 day
  }
  return {
    s, d, last: now, due,
    reps: card.reps + (g >= 2 ? 1 : 0),
    lapses: card.lapses + (g === 1 && !isNew ? 1 : 0),
    state,
  };
}

export function isDue(card, now) { return card.due <= now; }

/**
 * Whole days around an interval where its due may land to spread the load (FSRS-style fuzz, a
 * little more room for long intervals, never more than half the fuzz later): [lo, hi] or null
 * for intervals under 3 days.
 */
export function balanceRange(days) {
  if (!(days >= 3)) return null;
  const f = days < 7 ? 0.15 : days < 20 ? 0.1 : 0.08;
  const lo = Math.max(2, Math.floor(days * (1 - f)));
  const hi = Math.max(lo, Math.ceil(days * (1 + f / 2)));
  return [lo, hi];
}

/** Card for content the learner claimed to know: S=10, D=5, due spread over 1-14 days. */
export function seedKnown(now, rng) {
  const days = 1 + rng.next() * 13;
  return { s: 10, d: 5, last: now, due: now + days * DAY_MS, reps: 0, lapses: 0, state: 'review' };
}
