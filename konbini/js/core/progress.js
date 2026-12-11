// Streak, francos, daily goal, rank, weekly self-comparison (SPEC §8). Pure, no DOM.
//
// streak.lastDay = last game day that is "accounted for": a day with a turn, or
// a missed day covered by a franco (or silently absorbed after a break).
// streak.lastPlayDay = last game day with a real turn (used for "welcome back").
import { gameDay, dayKey, weekKey, dayOfWeek, startOfGameDay } from './dates.js';
import { prep, blankDay, num, keyOfDay, dayNumOfKey, noonOf, plural, REPAIR_WINDOW_MS } from './metabase.js';
import { repairCost } from './economy.js';

export const MILESTONES = [3, 7, 14, 30, 50, 100];
export function isMilestone(n) {
  return MILESTONES.includes(n) || (n > 100 && n % 50 === 0);
}

const noches = (n) => `${n} ${plural(n, 'noche', 'noches')}`;

// ---- day start --------------------------------------------------------

function dayStart(s, now, events) {
  const st = s.meta.streak;
  const today = gameDay(now);
  if (st.lastDay == null || today <= st.lastDay + 1) return; // same day, next day, or clock went backwards
  const gap = today - st.lastDay - 1; // game days fully missed
  if (st.count > 0) {
    if (st.francos >= gap) {
      const covered = [];
      for (let d = st.lastDay + 1; d < today; d++) {
        const k = keyOfDay(d);
        (s.meta.days[k] ||= blankDay()).franco = true;
        covered.push(k);
      }
      st.francos -= gap;
      events.push({
        type: 'streak-franco', used: gap, left: st.francos, count: st.count, days: covered,
        text: `Usamos ${gap === 1 ? 'un franco' : `${gap} francos`}: tu racha de ${noches(st.count)} sigue en pie.`,
      });
    } else {
      st.best = Math.max(st.best, st.count);
      st.brokenCount = st.count;
      st.brokenAt = now;
      events.push({
        type: 'streak-broken', lost: st.count, best: st.best, repairUntil: now + REPAIR_WINDOW_MS, cost: repairCost(st.count),
        text: `Se cortó la racha de ${noches(st.count)}. Tu récord queda guardado.`,
      });
      st.count = 0;
    }
  }
  st.lastDay = today - 1;
}

/** Called when the app opens or a turn finishes. Idempotent within a game day. -> { state, events } */
export function applyDayStart(state, now) {
  const s = prep(state, now);
  const events = [];
  dayStart(s, now, events);
  return { state: s, events };
}

// ---- recording a turn -------------------------------------------------

/** First turn of the game day bumps the streak. Does not touch yen (economy.js). -> { state, events } */
export function recordTurn(state, summary, now) {
  const s = prep(state, now);
  const sm = summary || {};
  const events = [];
  dayStart(s, now, events);
  const m = s.meta;
  const st = m.streak;
  const today = gameDay(now);
  const key = dayKey(now);

  const day = (m.days[key] ||= blankDay());
  const prevUnits = day.unitTurns || (day.unitTurns = {});
  day.turns += 1;
  day.correct += Math.max(0, num(sm.correct));
  day.total += Math.max(0, num(sm.total));
  day.newItems += Array.isArray(sm.newItems) ? sm.newItems.length : 0;
  day.reviews += Math.max(0, num(sm.reviews));
  const unitKeys = Array.isArray(sm.units) && sm.units.length ? sm.units : [`mode:${sm.mode || 'normal'}`];
  for (const u of unitKeys) prevUnits[u] = (prevUnits[u] || 0) + 1;

  if (st.lastDay == null || today > st.lastDay) {
    const away = st.lastPlayDay == null ? 0 : Math.max(0, today - st.lastPlayDay - 1);
    st.count += 1;
    st.best = Math.max(st.best, st.count);
    st.lastDay = today;
    st.lastPlayDay = today;
    m.stats.returnGap = away;
    const milestone = isMilestone(st.count);
    events.push({
      type: 'streak-kept', count: st.count, best: st.best, milestone, awayDays: away,
      text: milestone ? `¡${noches(st.count)} seguidas en el local!` : `Racha de ${noches(st.count)}.`,
    });
  }

  const goal = Math.max(1, num(s.settings && s.settings.dailyGoal, 1));
  if (day.turns >= goal && !day.goalMet) {
    day.goalMet = true;
    events.push({ type: 'goal-met', turns: day.turns, goal, text: goal === 1 ? 'Meta de hoy cumplida.' : `Meta de hoy cumplida: ${goal} turnos.` });
  }
  return { state: s, events };
}

// ---- repair -----------------------------------------------------------

/** Recover a broken streak with yen, only within 48 h of the break. -> { state, ok, reason, cost, events } */
export function repairStreak(state, now) {
  const s = prep(state, now);
  const m = s.meta;
  const st = m.streak;
  if (!(st.brokenCount > 0) || st.brokenAt == null) {
    return { state, ok: false, reason: 'nada-que-reparar', cost: 0, events: [], message: 'Tu racha está en pie: no hay nada que recuperar.' };
  }
  const cost = repairCost(st.brokenCount);
  if (now - st.brokenAt > REPAIR_WINDOW_MS) {
    return { state, ok: false, reason: 'ventana-vencida', cost, events: [], message: 'Pasaron más de 48 horas: esa racha ya no se puede recuperar, pero tu récord sigue guardado.' };
  }
  if (m.yen < cost) {
    return { state, ok: false, reason: 'faltan-yenes', cost, need: cost - m.yen, events: [], message: `Te faltan ¥${cost - m.yen} para recuperarla.` };
  }
  m.yen -= cost;
  st.count = st.brokenCount + st.count; // st.count = nights played since the break
  st.best = Math.max(st.best, st.count);
  st.brokenCount = 0;
  st.brokenAt = null;
  m.stats.repairs += 1;
  return {
    state: s, ok: true, reason: null, cost,
    events: [{ type: 'streak-repaired', count: st.count, cost, text: `Racha recuperada: ${noches(st.count)}.` }],
  };
}

// ---- rank -------------------------------------------------------------

export const RANKS = [
  { id: 'aprendiz', name: 'Aprendiz', frac: 0 },
  { id: 'repositor', name: 'Reposición', frac: 0.10 },
  { id: 'cajero', name: 'Caja', frac: 0.35 },
  { id: 'encargado', name: 'A cargo del turno', frac: 0.70 },
];

/** Nights needed for each rank for a course of `total` units (strictly increasing, >= 1 after the first). */
export function rankThresholds(total) {
  const t = Math.max(4, total);
  const out = [0];
  for (let i = 1; i < RANKS.length; i++) {
    out.push(Math.max(out[i - 1] + 1, Math.ceil(RANKS[i].frac * t)));
  }
  return out;
}

export function nightsDone(state) {
  return Object.values((state && state.units) || {}).filter((u) => u && (u.completedAt || u.testedOut)).length;
}

/** -> { id, name, next: null | { id, name, nightsLeft }, progress 0..1 within the tier, nights, total } */
export function rankFor(state, content) {
  const total = content && Array.isArray(content.units) && content.units.length ? content.units.length : 40;
  const nights = nightsDone(state);
  const th = rankThresholds(total);
  let i = 0;
  for (let k = 0; k < th.length; k++) if (nights >= th[k]) i = k;
  if (nights >= total) i = RANKS.length - 1; // finishing the whole course always tops the ladder
  const cur = RANKS[i];
  const nxt = RANKS[i + 1];
  return {
    id: cur.id, name: cur.name, nights, total,
    next: nxt ? { id: nxt.id, name: nxt.name, nightsLeft: th[i + 1] - nights } : null,
    progress: nxt ? (nights - th[i]) / (th[i + 1] - th[i]) : 1,
  };
}

// ---- week / streak views / calendar -----------------------------------

const zeroWeek = () => ({ key: null, daysPlayed: 0, turns: 0, correct: 0, newItems: 0, yen: 0 });
const weekScore = (w) => w.daysPlayed * 1000 + w.correct;

export function weekStats(state, now) {
  const days = (state && state.meta && state.meta.days) || {};
  const byWeek = {};
  for (const [k, d] of Object.entries(days)) {
    if (!d || !(d.turns > 0)) continue;
    const wk = weekKey(noonOf(dayNumOfKey(k)));
    const w = (byWeek[wk] ||= { ...zeroWeek(), key: wk });
    w.daysPlayed += 1;
    w.turns += d.turns;
    w.correct += num(d.correct);
    w.newItems += num(d.newItems);
    w.yen += num(d.yen);
  }
  const thisKey = weekKey(now);
  const thisWeek = byWeek[thisKey] || { ...zeroWeek(), key: thisKey };
  let bestWeek = zeroWeek();
  for (const w of Object.values(byWeek)) if (weekScore(w) > weekScore(bestWeek)) bestWeek = w;
  const today = gameDay(now);
  const mon = today - ((dayOfWeek(now) + 6) % 7);
  const arr = [];
  for (let i = 0; i < 7; i++) arr.push(num(days[keyOfDay(mon + i)] && days[keyOfDay(mon + i)].turns));
  return { thisWeek, bestWeek, days: arr, todayIndex: today - mon, isBest: thisWeek.daysPlayed > 0 && weekScore(thisWeek) >= weekScore(bestWeek) };
}

export function streakView(state, now) {
  const m = (state && state.meta) || {};
  const st = m.streak || {};
  const days = m.days || {};
  const today = gameDay(now);
  const count = num(st.count);
  const lastDay = st.lastDay == null ? null : st.lastDay;
  const playedToday = lastDay != null && lastDay >= today;
  const endTs = startOfGameDay(startOfGameDay(now) + 30 * 3600000);
  const hoursLeft = Math.max(0, Math.ceil((endTs - now) / 3600000));
  const last7 = [];
  for (let i = 6; i >= 0; i--) {
    const k = keyOfDay(today - i);
    const d = days[k];
    last7.push({ key: k, turns: num(d && d.turns), played: !!(d && d.turns > 0), franco: !!(d && d.franco) });
  }
  const goal = Math.max(1, num(state && state.settings && state.settings.dailyGoal, 1));
  const todayTurns = num(days[keyOfDay(today)] && days[keyOfDay(today)].turns);
  const repairable = num(st.brokenCount) > 0 && st.brokenAt != null && now - st.brokenAt <= REPAIR_WINDOW_MS;
  return {
    count, best: Math.max(num(st.best), count), francos: num(st.francos),
    atRisk: count > 0 && !playedToday,
    covered: num(st.francos) > 0,
    hoursLeft: count > 0 && !playedToday ? hoursLeft : 0,
    playedToday, last7,
    goal: { turns: todayTurns, goal, met: todayTurns >= goal },
    repair: repairable
      ? { available: true, count: st.brokenCount, cost: repairCost(st.brokenCount), hoursLeft: Math.max(0, Math.ceil((st.brokenAt + REPAIR_WINDOW_MS - now) / 3600000)) }
      : { available: false, count: 0, cost: 0, hoursLeft: 0 },
  };
}

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const levelOf = (t) => (t <= 0 ? 0 : t === 1 ? 1 : t === 2 ? 2 : t <= 4 ? 3 : 4);

/** Heat-map: the current month plus `monthsBack` earlier ones, oldest first.
 *  -> [{ month:'YYYY-MM', name, offset /* Mon=0 of the 1st *\/, days:[{key, turns, level 0-4, franco, future}] }] */
export function calendar(state, monthsBack = 2, now = Date.now()) {
  const days = (state && state.meta && state.meta.days) || {};
  const today = gameDay(now);
  const t = new Date(today * 86400000);
  const out = [];
  for (let b = Math.max(0, monthsBack); b >= 0; b--) {
    const first = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() - b, 1));
    const y = first.getUTCFullYear();
    const mo = first.getUTCMonth();
    const len = new Date(Date.UTC(y, mo + 1, 0)).getUTCDate();
    const firstNum = Math.round(first.getTime() / 86400000);
    const cells = [];
    for (let d = 0; d < len; d++) {
      const n = firstNum + d;
      const k = keyOfDay(n);
      const rec = days[k];
      const turns = num(rec && rec.turns);
      cells.push({ key: k, turns, level: levelOf(turns), franco: !!(rec && rec.franco), future: n > today });
    }
    out.push({ month: `${y}-${String(mo + 1).padStart(2, '0')}`, name: `${MONTHS[mo]} ${y}`, offset: (first.getUTCDay() + 6) % 7, days: cells });
  }
  return out;
}
