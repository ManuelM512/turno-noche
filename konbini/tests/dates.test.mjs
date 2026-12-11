import test from 'node:test';
import assert from 'node:assert/strict';
import { DAY_MS, ROLLOVER_HOUR, gameDay, dayKey, weekKey, dayOfWeek, startOfGameDay, japaneseSeason } from '../js/core/dates.js';

const L = (y, m, d, h = 12, mi = 0) => new Date(y, m - 1, d, h, mi).getTime(); // local time

test('constants', () => {
  assert.equal(DAY_MS, 86400000);
  assert.equal(ROLLOVER_HOUR, 4);
});

test('rollover at 03:59 vs 04:00', () => {
  assert.equal(dayKey(L(2026, 3, 10, 3, 59)), '2026-03-09');
  assert.equal(dayKey(L(2026, 3, 10, 4, 0)), '2026-03-10');
  assert.equal(gameDay(L(2026, 3, 10, 4, 0)) - gameDay(L(2026, 3, 10, 3, 59)), 1);
  assert.equal(dayKey(L(2026, 3, 10, 23, 59)), '2026-03-10');
  assert.equal(dayKey(L(2026, 3, 10, 0, 0)), '2026-03-09');
  // across month and year boundaries
  assert.equal(dayKey(L(2026, 1, 1, 2, 0)), '2025-12-31');
  assert.equal(dayKey(L(2026, 3, 1, 3, 0)), '2026-02-28');
  assert.equal(dayKey(L(2028, 3, 1, 3, 0)), '2028-02-29');
});

test('startOfGameDay is 04:00 local and idempotent', () => {
  const t = L(2026, 5, 20, 2, 30);
  const s = startOfGameDay(t);
  assert.equal(new Date(s).getHours(), 4);
  assert.equal(new Date(s).getDate(), 19);
  assert.equal(startOfGameDay(s), s);
  assert.equal(gameDay(s - 1), gameDay(s) - 1);
  assert.equal(startOfGameDay(L(2026, 5, 20, 4, 0)), L(2026, 5, 20, 4, 0));
});

test('consecutive days differ by exactly 1 across DST boundaries (several zones)', () => {
  const original = process.env.TZ;
  const zones = ['America/New_York', 'Europe/Madrid', 'Australia/Sydney', 'America/Santiago', 'Asia/Tokyo', 'UTC'];
  let sawDst = false;
  try {
    for (const tz of zones) {
      process.env.TZ = tz;
      let prev = null;
      const offsets = new Set();
      for (let day = 0; day < 400; day++) {
        for (const h of [0, 3, 4, 12, 23]) {
          const t = new Date(2026, 0, 1 + day, h, 30).getTime();
          offsets.add(new Date(t).getTimezoneOffset());
        }
        const n = gameDay(new Date(2026, 0, 1 + day, 12, 0).getTime());
        if (prev !== null) assert.equal(n - prev, 1, `${tz} day ${day}`);
        prev = n;
        const k = dayKey(new Date(2026, 0, 1 + day, 12).getTime());
        const exp = new Date(Date.UTC(2026, 0, 1 + day)).toISOString().slice(0, 10);
        assert.equal(k, exp, `${tz} key`);
      }
      if (offsets.size > 1) sawDst = true;
    }
    // rollover precisely around the US spring-forward (2026-03-08 02:00 -> 03:00)
    process.env.TZ = 'America/New_York';
    assert.equal(dayKey(new Date(2026, 2, 8, 3, 59).getTime()), '2026-03-07');
    assert.equal(dayKey(new Date(2026, 2, 8, 4, 0).getTime()), '2026-03-08');
    assert.equal(gameDay(new Date(2026, 2, 9, 4, 0).getTime()) - gameDay(new Date(2026, 2, 8, 4, 0).getTime()), 1);
  } finally {
    if (original === undefined) delete process.env.TZ; else process.env.TZ = original;
  }
  // If the platform ignored TZ changes we cannot claim DST was exercised.
  if (!sawDst) console.warn('NOTE: runtime ignored process.env.TZ; DST not exercised');
});

test('weekKey: ISO weeks, Monday start, across year boundaries', () => {
  assert.equal(weekKey(L(2026, 1, 1)), '2026-W01'); // Thursday
  assert.equal(weekKey(L(2025, 12, 29)), '2026-W01'); // Monday of that week
  assert.equal(weekKey(L(2025, 12, 28)), '2025-W52'); // Sunday
  assert.equal(weekKey(L(2021, 1, 1)), '2020-W53'); // Friday
  assert.equal(weekKey(L(2021, 1, 3)), '2020-W53');
  assert.equal(weekKey(L(2021, 1, 4)), '2021-W01');
  assert.equal(weekKey(L(2024, 12, 30)), '2025-W01');
  assert.equal(weekKey(L(2027, 1, 3)), '2026-W53');
  assert.equal(weekKey(L(2026, 6, 15)), '2026-W25');
  // Monday 03:59 still belongs to the previous (Sunday) game day => previous week
  assert.equal(weekKey(L(2026, 1, 5, 3, 59)), '2026-W01');
  assert.equal(weekKey(L(2026, 1, 5, 4, 0)), '2026-W02');
  assert.equal(weekKey(L(2026, 1, 12, 3, 59)), '2026-W02');
});

test('dayOfWeek uses the game day (0 = Sunday)', () => {
  assert.equal(dayOfWeek(L(2026, 1, 1)), 4); // Thursday
  assert.equal(dayOfWeek(L(2026, 1, 5, 12)), 1); // Monday
  assert.equal(dayOfWeek(L(2026, 1, 5, 3, 59)), 0); // still Sunday
});

test('japaneseSeason', () => {
  const s = (m, d) => japaneseSeason(L(2026, m, d));
  assert.equal(s(1, 15), 'fuyu');
  assert.equal(s(2, 28), 'fuyu');
  assert.equal(s(3, 1), 'haru');
  assert.equal(s(5, 31), 'haru');
  assert.equal(s(6, 1), 'tsuyu');
  assert.equal(s(7, 15), 'tsuyu');
  assert.equal(s(7, 16), 'natsu');
  assert.equal(s(8, 31), 'natsu');
  assert.equal(s(9, 1), 'aki');
  assert.equal(s(11, 30), 'aki');
  assert.equal(s(12, 1), 'fuyu');
  assert.equal(japaneseSeason(L(2026, 6, 1, 3, 0)), 'haru'); // 03:00 is still May 31
});
