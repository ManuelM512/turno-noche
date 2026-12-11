// Game-day helpers. The game day rolls over at 04:00 local time.
// A "game day number" is the number of days since 1970-01-01 of the local
// calendar date that the game day belongs to (computed via UTC, so
// consecutive calendar days always differ by exactly 1, DST or not).

export const DAY_MS = 86400000;
export const ROLLOVER_HOUR = 4;

/** Integer game-day number for a timestamp (ms epoch). */
export function gameDay(ts) {
  const d = new Date(ts);
  let n = Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY_MS);
  if (d.getHours() < ROLLOVER_HOUR) n -= 1;
  return n;
}

function utcDate(ts) { return new Date(gameDay(ts) * DAY_MS); }
const p2 = (n) => String(n).padStart(2, '0');

/** 'YYYY-MM-DD' of the game day. */
export function dayKey(ts) {
  const d = utcDate(ts);
  return `${String(d.getUTCFullYear()).padStart(4, '0')}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}`;
}

/** 'YYYY-Www' ISO week (Monday start) of the game day. */
export function weekKey(ts) {
  const n = gameDay(ts);
  const dow = (new Date(n * DAY_MS).getUTCDay() + 6) % 7; // Mon=0
  const thu = n - dow + 3;
  const y = new Date(thu * DAY_MS).getUTCFullYear();
  const jan1 = Math.round(Date.UTC(y, 0, 1) / DAY_MS);
  const w = Math.floor((thu - jan1) / 7) + 1;
  return `${String(y).padStart(4, '0')}-W${p2(w)}`;
}

/** Day of week of the game day: 0 = Sunday ... 6 = Saturday (JS convention). */
export function dayOfWeek(ts) {
  return utcDate(ts).getUTCDay();
}

/** Timestamp of 04:00 local at the start of the game day containing ts. */
export function startOfGameDay(ts) {
  const d = utcDate(ts);
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), ROLLOVER_HOUR, 0, 0, 0).getTime();
}

/** 'haru' (Mar-May), 'tsuyu' (Jun 1-Jul 15), 'natsu' (Jul 16-Aug), 'aki' (Sep-Nov), 'fuyu' (Dec-Feb). */
export function japaneseSeason(ts) {
  const d = utcDate(ts);
  const m = d.getUTCMonth() + 1;
  const day = d.getUTCDate();
  if (m === 6 || (m === 7 && day <= 15)) return 'tsuyu';
  if (m >= 3 && m <= 5) return 'haru';
  if (m === 7 || m === 8) return 'natsu';
  if (m >= 9 && m <= 11) return 'aki';
  return 'fuyu';
}
