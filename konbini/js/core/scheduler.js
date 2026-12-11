// Turn composition (SPEC §6). Pure and deterministic for a given seed. No DOM.
// composeTurn decides WHICH cards and new items enter a turn and in WHAT order; the engine decides
// the exercise kind of each slot when it is reached (see engine.js).
import { retrievability, intervalDays } from './srs.js';
import { hashStr } from './rng.js';
import { DAY_MS, dayKey, startOfGameDay } from './dates.js';

export const DUE_SHARE = 0.5;          // due cards take at most 50 % of a turn when new items exist
export const BACKLOG_FACTOR = 2;       // kept for compatibility: the binary gate is gone (see pacing())
// Pacing ("dosificación sin pared"): new items per turn follow the review load forecast over the
// next `horizonDays` against what the player's own rhythm (turns per day) can absorb. Sealed object:
// values may be tuned (tests, experiments), keys may not change.
export const PACING = Object.seal({
  horizonDays: 7,      // forecast window
  windowDays: 14,      // recent rhythm: turns per day over the last two weeks
  backlogWeight: 0.3,  // extra weight of what is already due, per day of play it would take
  low: 0.5,            // load at or under which a turn takes the ceiling of new items
  high: 1.35,          // load at or over which a turn takes the floor `minNew`
  maxNewShare: 0.36,   // ceiling: round(size x 0.36) new items (14 -> 5, 8 -> 3, 20 -> 7)
  minNew: 1,           // something new every turn while the night has items left
  finishBonus: 2,      // a night with at most pace + 2 items left is finished in this turn (episode!)
  flexMax: 6,          // a turn takes up to 6 extra review slots (never new items) when much is due
  flexStep: 3,         // one extra slot per 3 due exercises beyond half a turn
  reliefOn: 2,         // floor relief: due pile above 2 days of the player's own play...
  reliefOff: 1.5,      // ...until it is back under 1.5 days: one new item every other turn
                       // (entering at 3 days let the mixed 1/day pile peak at 46 > 42 slots)
});
// Pilot night: while no night is finished, night 1 is presented in at most two turns (about half
// now, the rest + its episode next time), past the daily cap and the pace; a pilot turn is topped up
// to PILOT_MIN_TASKS scored exercises with same-turn rechecks of its new items (never FSRS).
export const PILOT_SECOND_MAX = 9;    // a pilot night with at most this many items left is finished now
export const PILOT_MIN_TASKS = 14;
// Graceful overflow: mature cards that do not fit a turn and can safely wait are moved a few days
// out (spread, so they do not come back together) while their recall stays >= POSTPONE_MIN_R.
export const POSTPONE_MIN_S = 21;
export const POSTPONE_MIN_R = 0.8;
export const POSTPONE_MAX_DAYS = 5;
export const NEW_PER_TURN_SHARE = 0.43; // hard cap, also for a night's last items: 14 -> 6, 8 -> 3, 20 -> 9
export const SEEDED_PER_TURN = 4;       // placement-seeded ("assumed known") cards verified per turn
export const FRESH_PER_TURN = 3;       // unlocked production cards taken for their first review per turn
export const RECHECK_GAP = 3;          // kept for compatibility: rechecks are no longer scheduled
export const DEFAULT_NEW_PER_DAY = 12;
export const REVIEW_PAIRS_MAX = 5;      // due recognition cards reviewed together in one `pairs` slot
export const REVIEW_PAIRS_MIN = 3;
export const REVIEW_PAIRS_MAX_S = 21;  // only young cards; mature ones get individual exercises
// The turn size counts scored exercises: intros are free; a mini-batch of new items costs one
// shared `pairs` slot (when it has >= 2 pairable items) plus one individual check per item.

const seenHas = (seen, id) => !!(seen && seen[id]);
export const facetOf = (cardId) => cardId.slice(-1);
export const itemOfCard = (cardId) => cardId.slice(0, -2);

/**
 * Status of every unit, in order. A unit is done when completed (all presented + episode read) or
 * tested out. The first unit and any unit after a done one are unlocked.
 * -> [{ unit, n, status: 'locked'|'available'|'progress'|'done', introduced, total, episodeReady }]
 */
export function unitStates(state, content) {
  const out = [];
  let prevDone = true;
  for (const u of content.units) {
    const rec = (state.units && state.units[u.id]) || {};
    const total = u.order.length;
    let introduced = 0;
    for (const id of u.order) if (seenHas(state.seen, id)) introduced++;
    const all = introduced >= total;
    const hasEpisode = !!(u.dialogue && Array.isArray(u.dialogue.lines) && u.dialogue.lines.length);
    const done = !!rec.testedOut || !!rec.completedAt || !!rec.episodeDone || (all && !hasEpisode && prevDone);
    let status;
    if (done) status = 'done';
    else if (!prevDone) status = 'locked';
    else status = introduced > 0 ? 'progress' : 'available';
    const episodeReady = status !== 'locked' && all && hasEpisode && !rec.episodeDone && !rec.testedOut;
    out.push({ unit: u.id, n: u.n, status, introduced, total, episodeReady });
    prevDone = done;
  }
  return out;
}

/** The unit that currently feeds new items (first unlocked, not done), or null. */
export function frontierUnit(state, content, statuses = unitStates(state, content)) {
  const st = statuses.find((x) => x.status === 'available' || x.status === 'progress');
  return st ? content.unitById[st.unit] : null;
}

/** Items of a unit not yet presented, in presentation order. */
export function pendingItems(state, content, unitId) {
  const u = content.unitById[unitId];
  return u ? u.order.filter((id) => !seenHas(state.seen, id)) : [];
}

/** How many new items may still be introduced today. */
export function newAllowance(state, now) {
  const cap = Math.max(0, (state.settings && state.settings.newPerDay) ?? DEFAULT_NEW_PER_DAY);
  const nt = state.meta && state.meta.newToday;
  const used = nt && nt.dayKey === dayKey(now) ? nt.count || 0 : 0;
  return Math.max(0, cap - used);
}

const isPaused = (card, now) => card.pausedUntil && card.pausedUntil > now;

/** Recent turns per game day (last PACING.windowDays, from the first day played): 1 with no history. */
export function turnsPerDay(state, now) {
  const days = (state.meta && state.meta.days) || {};
  let turns = 0;
  let span = 0;
  for (let i = PACING.windowDays; i >= 1; i--) {
    const rec = days[dayKey(now - i * DAY_MS)];
    const n = rec && rec.turns > 0 ? rec.turns : 0;
    if (!span && !n) continue; // before the first day played
    span++;
    turns += n;
  }
  const today = days[dayKey(now)];
  if (!span) return Math.max(1, today && today.turns > 0 ? today.turns : 1);
  return Math.min(4, Math.max(0.5, turns / span));
}

/**
 * Graceful overflow (pure): for due items that did not fit this turn, the mature cards (S >= 21 d,
 * not leeches) whose recall stays >= POSTPONE_MIN_R for at least another day get a later due,
 * 1..POSTPONE_MAX_DAYS game days out (spread deterministically per card and day). Everything else
 * stays due and is taken most forgettable first. -> [{ cardId, due }]
 */
export function postponeOverflow(state, content, now, itemIds) {
  const out = [];
  for (const itemId of itemIds) {
    for (const f of ['r', 'p']) {
      const cardId = `${itemId}|${f}`;
      const card = state.cards && state.cards[cardId];
      if (!card || card.state !== 'review' || card.seeded || card.leech || isPaused(card, now)) continue;
      if (!(card.s >= POSTPONE_MIN_S) || !(card.due <= now)) continue;
      const safe = Math.floor((card.last + intervalDays(card.s, POSTPONE_MIN_R) * DAY_MS - now) / DAY_MS);
      if (safe < 1) continue;
      const span = Math.min(POSTPONE_MAX_DAYS, safe);
      const d = 1 + (hashStr(`${cardId}|${dayKey(now)}`) % span);
      out.push({ cardId, due: startOfGameDay(now + d * DAY_MS) });
    }
  }
  return out;
}

/** Slot weight of a due recognition card that can join a shared board (1/REVIEW_PAIRS_MAX). */
function cardWeight(state, content, cardId) {
  return pairPool(state, content, { cardId, itemId: itemOfCard(cardId) }) ? 1 / REVIEW_PAIRS_MAX : 1;
}

/**
 * Load-aware allowance of new items (replaces the old "backlog > 2x size => nothing new" gate).
 *   forecast = exercises due within PACING.horizonDays, overdue included (one per item: a production
 *              success also counts for recognition; young recognition cards cost a fifth, they share
 *              boards); backlog = exercises due now (`known.backlog` when the caller has it)
 *   load     = (forecast + backlog) / (horizonDays x turnsPerDay x size) + backlogWeight x backlog / (turnsPerDay x size)
 *   perTurn  = ceiling round(size x maxNewShare) at load <= low, linear down to minNew (1) at load >= high
 *   flex     = extra review slots for this turn: round((backlog - size/2) / flexStep), 0..flexMax
 *   relief   = floor relief: pile > reliefOn days of play (stays on until < reliefOff); then
 *              perTurn = 1 on even turns played, 0 on odd ones
 * -> { perTurn, load, forecast, backlog, capacity, turnsPerDay, flex, relief, pileDays }
 */
export function pacing(state, content, now, size = (state.settings && state.settings.turnSize) || 14, known = {}) {
  const tpd = turnsPerDay(state, now);
  const P = PACING;
  const horizon = now + P.horizonDays * DAY_MS;
  const perItem = new Map();
  const cards = state.cards || {};
  for (const cardId in cards) {
    const card = cards[cardId];
    if (!(card.due <= horizon) || card.seeded || isPaused(card, now)) continue;
    const itemId = itemOfCard(cardId);
    const prev = perItem.get(itemId) || 0;
    if (prev === 1 || !seenHas(state.seen, itemId)) continue;
    const item = content.items[itemId];
    if (!item || item.unit == null) continue;
    const w = cardId.endsWith('|p') ? 1 : cardWeight(state, content, cardId);
    if (w > prev) perItem.set(itemId, w);
  }
  let forecast = 0;
  for (const w of perItem.values()) forecast += w;
  const backlog = known.backlog ?? backlogSlots(state, content, dueCards(state, content, now).filter((x) => !x.seeded && !x.fresh));
  const perDay = tpd * size;
  const capacity = P.horizonDays * perDay;
  const load = (forecast + backlog) / capacity + (P.backlogWeight * backlog) / perDay;
  const f = Math.min(1, Math.max(0, (P.high - load) / (P.high - P.low)));
  const maxNew = Math.max(P.minNew, Math.round(size * P.maxNewShare));
  const perTurn = Math.max(P.minNew, Math.round(P.minNew + f * (maxNew - P.minNew)));
  const flex = Math.min(P.flexMax, Math.max(0, Math.round((backlog - size / 2) / P.flexStep)));
  // floor relief (hysteresis kept in state.meta.paceRelief by the engine): when the pile is more
  // than the player can clear in a few days, the floor becomes one new item every other turn
  const pileDays = backlog / perDay;
  const relief = state.meta && state.meta.paceRelief ? pileDays > P.reliefOff : pileDays > P.reliefOn;
  const skip = relief && turnsPlayed(state) % 2 === 1;
  return { perTurn: skip ? 0 : relief ? P.minNew : perTurn, load, forecast, backlog, capacity, turnsPerDay: tpd, flex, relief, pileDays };
}

/** Turns played so far (meta.days), for the deterministic alternation of floor relief. */
function turnsPlayed(state) {
  let n = 0;
  for (const d of Object.values((state.meta && state.meta.days) || {})) n += (d && d.turns) || 0;
  return n;
}

/**
 * Due cards (one per item: the weaker facet), most overdue (lowest retrievability) first.
 * Includes unlocked production cards that were never reviewed. Ignores cards of unknown items.
 * opts: { unit } restricts to a unit.
 */
export function dueCards(state, content, now, opts = {}) {
  const best = new Map();
  for (const [cardId, card] of Object.entries(state.cards || {})) {
    const itemId = itemOfCard(cardId);
    const item = content.items[itemId];
    if (!item || item.unit == null || !seenHas(state.seen, itemId)) continue;
    if (opts.unit && item.unit !== opts.unit) continue;
    if (isPaused(card, now)) continue;
    if (!(card.due <= now)) continue; // unlocked production cards wait for their first due date too
    const r = retrievability(card, now);
    const prev = best.get(itemId);
    if (!prev || r < prev.r || (r === prev.r && cardId < prev.cardId)) best.set(itemId, { cardId, itemId, r, due: card.due, item, seeded: !!card.seeded, fresh: card.state === 'new' });
  }
  return [...best.values()].sort((a, b) => a.r - b.r || a.due - b.due || (a.cardId < b.cardId ? -1 : 1));
}

/** Not-due cards for extra practice, soonest due first; avoids items reviewed this game day. */
export function practiceCards(state, content, now, exclude, opts = {}) {
  const dayStart = startOfGameDay(now);
  const fresh = [];
  const today = [];
  const best = new Map();
  for (const [cardId, card] of Object.entries(state.cards || {})) {
    const itemId = itemOfCard(cardId);
    const item = content.items[itemId];
    if (!item || item.unit == null || exclude.has(itemId) || !seenHas(state.seen, itemId)) continue;
    if (opts.unit && item.unit !== opts.unit) continue;
    if (isPaused(card, now) || card.state === 'new' || card.seeded) continue; // seeded: a few per turn only
    const prev = best.get(itemId);
    if (!prev || card.due < prev.due) best.set(itemId, { cardId, itemId, due: card.due, last: card.last, item });
  }
  for (const x of best.values()) (x.last >= dayStart ? today : fresh).push(x);
  const sort = (a, b) => a.due - b.due || (a.cardId < b.cardId ? -1 : 1);
  return [...fresh.sort(sort), ...today.sort(sort)];
}

// Pull confusable kana next to each other (SPEC §6: pairs like し/つ are scheduled close).
function groupConfusables(list, content) {
  const units = [];
  const used = new Set();
  const byItem = new Map(list.map((x) => [x.itemId, x]));
  for (const x of list) {
    if (used.has(x.itemId)) continue;
    used.add(x.itemId);
    const grp = [x];
    const conf = (content.items[x.itemId] && content.items[x.itemId].confuse) || [];
    for (const c of conf) {
      const y = byItem.get(c);
      if (y && !used.has(c)) { used.add(c); grp.push(y); break; }
    }
    units.push(grp);
  }
  return units;
}

function batchSizes(k) {
  if (k <= 4) return k ? [k] : [];
  const out = [];
  let left = k;
  while (left > 0) {
    if (left === 5) { out.push(3, 2); break; }
    const b = left % 4 === 0 || left > 6 ? 4 : 3;
    out.push(Math.min(b, left));
    left -= Math.min(b, left);
  }
  return out;
}

const reviewSlot = (x) => (x.phase ? x : { cardId: x.cardId, itemId: x.itemId, phase: 'review' });

/** Which shared-review pool a due card can join (null = individual exercise). */
function pairPool(state, content, x) {
  if (!x.cardId.endsWith('|r')) return null;
  const it = content.items[x.itemId];
  if (!it || it.concept || !['kana', 'vocab', 'kanji'].includes(it.type)) return null;
  const card = state.cards[x.cardId];
  // young recognition cards only (production |p always gets its own exercise, so the item is still
  // tested individually); mature cards (s >= 21) leave the boards
  if (!card || card.state !== 'review' || card.leech || !(card.s < REVIEW_PAIRS_MAX_S)) return null;
  return it.type === 'kana' ? 'kana' : 'meaning';
}


/**
 * Pick due cards in priority order while their slot cost fits the budget: young recognition cards
 * of kana / words / kanji share `pairs` slots (up to 5 per slot), everything else costs one slot.
 * -> { chosen: [entry], units: [[slot]] } units ready for arrange()
 */
export function packReviews(state, content, list, budget, maxBoards = 2) {
  const pools = { kana: [], meaning: [] };
  const singles = [];
  const chosen = [];
  // 1) shared boards first: they are cheap (up to 5 cards per slot); at most 2 boards per pool
  const poolCand = { kana: [], meaning: [] };
  for (const x of list) { const p = pairPool(state, content, x); if (p) poolCand[p].push(x); }
  let used = 0;
  for (const key of ['meaning', 'kana']) {
    const c = poolCand[key];
    if (c.length < REVIEW_PAIRS_MIN) continue;
    const boards = Math.min(maxBoards, Math.ceil(c.length / REVIEW_PAIRS_MAX), budget - used);
    if (boards <= 0) continue;
    pools[key] = c.slice(0, boards * REVIEW_PAIRS_MAX);
    used += boards;
  }
  const inPool = new Set([...pools.kana, ...pools.meaning]);
  // 2) everything else, in priority order, one slot each
  for (const x of list) {
    if (inPool.has(x)) { chosen.push(x); continue; }
    if (used >= budget) continue;
    singles.push(x); chosen.push(x); used++;
  }
  const units = [];
  for (const key of ['kana', 'meaning']) {
    const pool = pools[key];
    if (pool.length < REVIEW_PAIRS_MIN) { singles.push(...pool); continue; }
    const k = Math.ceil(pool.length / REVIEW_PAIRS_MAX);
    for (let i = 0; i < k; i++) {
      const part = pool.filter((_, j) => j % k === i);
      units.push([{ phase: 'review-pairs', cardId: null, itemId: null, cards: part.map((x) => x.cardId), items: part.map((x) => x.itemId) }]);
    }
  }
  const order = new Map(list.map((x, i) => [x, i]));
  const singleUnits = groupConfusables(singles.sort((a, b) => order.get(a) - order.get(b)), content);
  // interleave shared boards among the individual reviews
  const out = [];
  const step = units.length ? Math.max(1, Math.floor(singleUnits.length / (units.length + 1))) : 0;
  let u = 0;
  singleUnits.forEach((g, i) => { out.push(g); if (step && (i + 1) % step === 0 && u < units.length) out.push(units[u++]); });
  while (u < units.length) out.push(units[u++]);
  return { chosen, units: out };
}
const slotCount = (units) => units.reduce((a, g) => a + g.length, 0);
/** Exercises needed to clear these due cards (shared boards counted as one). */
export function backlogSlots(state, content, list) {
  // same count as packReviews(state, content, list, Infinity, Infinity), without arranging
  const pools = { kana: 0, meaning: 0 };
  let singles = 0;
  for (const x of list) { const p = pairPool(state, content, x); if (p) pools[p]++; else singles++; }
  for (const n of Object.values(pools)) singles += n >= REVIEW_PAIRS_MIN ? Math.ceil(n / REVIEW_PAIRS_MAX) : n;
  return singles;
}
const pairableItem = (content, id) => !content || (content.items[id] && content.items[id].type !== 'grammar');

/** Mini-batches of new items with their scored cost (1 per item + 1 shared pairs slot when useful). */
export function planBatches(newIds, content = null) {
  const out = [];
  let start = 0;
  for (const size of batchSizes(newIds.length)) {
    const ids = newIds.slice(start, start + size);
    start += size;
    const pairs = ids.filter((id) => pairableItem(content, id)).length >= 2;
    out.push({ ids, pairs, cost: ids.length + (pairs ? 1 : 0) });
  }
  return out;
}

/**
 * Arrange review groups and new items into one sequence. Per mini-batch: the intros together, one
 * shared `pairs` slot (phase 'batch', slot.items) when >= 2 items are pairable, then each item's
 * individual recognition check (phase 'learn', its first FSRS review) interleaved with reviews.
 */
export function arrange(reviewGroups, newIds, content = null) {
  const R = reviewGroups.slice();
  const seq = [];
  const takeReview = () => { const g = R.shift(); if (g) for (const x of g) seq.push(reviewSlot(x)); return !!g; };
  if (!newIds.length) { while (takeReview()); return seq; }
  if (R.length >= 2) takeReview(); // warm-up
  for (const b of planBatches(newIds, content)) {
    for (const id of b.ids) seq.push({ cardId: id + '|r', itemId: id, phase: 'intro' });
    if (b.pairs) seq.push({ cardId: null, itemId: null, phase: 'batch', items: b.ids.filter((id) => pairableItem(content, id)) });
    takeReview();
    b.ids.forEach((id, i) => {
      if (i > 0) takeReview();
      seq.push({ cardId: id + '|r', itemId: id, phase: 'learn' });
    });
  }
  const rest = R.splice(0);
  if (rest.length) {
    // spread the remaining reviews after the first mini-batch (intros + its board) so that new
    // material comes early in the turn, before the accuracy rule can stop it
    const first = planBatches(newIds, content)[0];
    const lead = seq.findIndex((x) => x.phase === 'intro') + first.ids.length + (first.pairs ? 1 : 0);
    const span = seq.length - lead;
    const step = (span + 1) / (rest.length + 1);
    for (let i = rest.length - 1; i >= 0; i--) {
      const pos = lead + Math.min(span, Math.round(step * (i + 1)));
      seq.splice(pos, 0, ...rest[i].map(reviewSlot));
    }
  }
  return seq;
}

/**
 * Compose a turn. opts: { size, mode: 'normal'|'review'|'unit:<id>', seed }. `size` counts scored
 * exercises (intros are extra).
 * -> { slots, reserve, episode: unitId|null, newItems: [ids], dueTotal, seededDue, unit, mode, size }
 */
export function composeTurn(state, content, now, opts = {}) {
  const size = Math.max(1, opts.size || (state.settings && state.settings.turnSize) || 14);
  let mode = opts.mode || 'normal';
  const statuses = unitStates(state, content);
  let unitFilter = null;
  if (mode.startsWith('unit:')) {
    const id = mode.slice(5);
    const st = statuses.find((x) => x.unit === id);
    if (!st || st.status === 'locked') mode = 'normal';
    else unitFilter = id;
  }
  const dueRaw = dueCards(state, content, now, unitFilter ? { unit: unitFilter } : {});
  // "regular" = real reviews; placement-seeded and never-reviewed production cards are verified a
  // few per turn and never count toward the backlog rule
  const due = dueRaw.filter((x) => !x.seeded && !x.fresh);
  const seeded = dueRaw.filter((x) => x.seeded);
  const fresh = dueRaw.filter((x) => x.fresh);
  const dueAllRegular = (unitFilter ? dueCards(state, content, now) : dueRaw).filter((x) => !x.seeded && !x.fresh);

  const frontier = frontierUnit(state, content, statuses);
  let newSource = null;
  if (mode === 'normal') newSource = frontier;
  else if (unitFilter && frontier && frontier.id === unitFilter) newSource = frontier;
  const avail = newSource ? pendingItems(state, content, newSource.id) : [];
  // the pilot: nothing finished yet and night 1 feeds new items
  const pilot = mode === 'normal' && !!frontier && frontier.id === content.units[0].id && !statuses.some((x) => x.status === 'done') && avail.length > 0;
  const cap = mode === 'review' ? 0 : pilot ? avail.length : newAllowance(state, now);
  // backlog in exercises (a shared board of 5 reviews is one exercise, like the turn size counts);
  // it never blocks new items: the pace shrinks to one new item per turn instead
  const backlog = backlogSlots(state, content, dueAllRegular);
  const pace = pacing(state, content, now, size, { backlog });
  const hasNew = cap > 0 && avail.length > 0 && (pilot || pace.perTurn > 0);

  // reviews: real due first, plus a few placement-seeded cards to verify
  // graceful overflow: when much is due a turn takes a few extra review slots (never new items);
  // what still does not fit simply waits, most forgettable first, and is never shown as debt
  const flex = mode === 'normal' || unitFilter ? pace.flex : 0;
  const full = size + flex;
  const budget = hasNew ? Math.floor(size * DUE_SHARE) : full;
  const seededList = seeded.slice(0, SEEDED_PER_TURN);
  const freshList = hasNew ? fresh.slice(0, FRESH_PER_TURN) : fresh;
  const head = Math.ceil(budget / 2);
  const priority = [...due.slice(0, head), ...freshList, ...seededList, ...due.slice(head)];
  let pack = packReviews(state, content, priority, budget);
  let used = slotCount(pack.units);

  // new items: as many as fit (cost per batch), within the daily and per-turn caps
  let newItems = [];
  if (hasNew) {
    // the pace, except that the last few items of a night come together so its episode can follow
    const want = avail.length <= pace.perTurn + PACING.finishBonus ? avail.length : pace.perTurn;
    const maxK = Math.min(cap, avail.length, Math.max(1, Math.round(size * NEW_PER_TURN_SHARE)), want);
    if (pilot) {
      const k = avail.length <= PILOT_SECOND_MAX ? avail.length : Math.ceil(avail.length / 2);
      newItems = avail.slice(0, k);
      used += planBatches(newItems, content).reduce((a, b) => a + b.cost, 0);
    } else for (let k = maxK; k >= 1; k--) {
      const cost = planBatches(avail.slice(0, k), content).reduce((a, b) => a + b.cost, 0);
      if (used + cost <= size || k === 1) { newItems = avail.slice(0, k); used += cost; break; }
    }
    // slots left: more real due cards (never not-yet-due practice while new material exists)
    if (used < full && pack.chosen.length < priority.length) {
      pack = packReviews(state, content, priority, budget + (full - used));
    }
  }
  const exclude = new Set(pack.chosen.map((x) => x.itemId).concat(newItems));
  const restDue = due.filter((x) => !exclude.has(x.itemId));
  const practice = practiceCards(state, content, now, exclude, unitFilter ? { unit: unitFilter } : {});
  if (!hasNew) {
    const left = size - slotCount(pack.units);
    if (left > 0 && practice.length) {
      const prac = practice.slice(0, left * REVIEW_PAIRS_MAX);
      pack = packReviews(state, content, [...pack.chosen, ...prac], size);
      for (const x of pack.chosen) exclude.add(x.itemId);
    }
  }
  const slots = arrange(pack.units, newItems, content);
  if (pilot) {
    // a substantial first sitting: same-turn rechecks of the new items, earliest first (no FSRS)
    const scored = slots.filter((x) => x.phase !== 'intro').length;
    for (let i = 0; i < PILOT_MIN_TASKS - scored && newItems.length; i++) {
      const id = newItems[i % newItems.length];
      slots.push({ cardId: id + '|r', itemId: id, phase: 'recheck' });
    }
  }

  // reserve: replacements when new items get paused mid-turn (accuracy < 70 %)
  const reserve = [...restDue, ...practice].filter((x) => !exclude.has(x.itemId)).slice(0, size).map(reviewSlot);
  const reviewed = pack.chosen.length;
  const postpone = mode === 'normal' ? postponeOverflow(state, content, now, restDue.filter((x) => !exclude.has(x.itemId)).map((x) => x.itemId)) : [];

  // episode: ready now, or ready once the planned intros are done
  let episode = null;
  if (mode !== 'review') {
    const cand = unitFilter ? content.unitById[unitFilter] : frontier;
    if (cand) {
      const st = statuses.find((x) => x.unit === cand.id);
      const pend = pendingItems(state, content, cand.id);
      const willAll = pend.every((id) => newItems.includes(id));
      const hasEpisode = cand.dialogue && Array.isArray(cand.dialogue.lines) && cand.dialogue.lines.length;
      const rec = (state.units && state.units[cand.id]) || {};
      if (hasEpisode && !rec.episodeDone && !rec.testedOut && st && st.status !== 'locked' && (st.episodeReady || willAll)) episode = cand.id;
    }
  }
  return { slots, reserve, episode, newItems, dueTotal: dueAllRegular.length, backlog, seededDue: seeded.length, freshDue: fresh.length, reviewed, unit: unitFilter, mode, size, pace, postpone, pilot };
}
