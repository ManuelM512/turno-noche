// Scripted learner for the simulation test. Plays turns over N days and checks invariants on
// every task. Returns a report; throws (assert) on the first broken invariant.
import assert from 'node:assert/strict';
import * as E from '../../js/core/engine.js';
import { defaultState } from '../../js/core/store.js';
import { rngFrom, hashStr } from '../../js/core/rng.js';
import { dayKey } from '../../js/core/dates.js';
import { W } from '../../js/core/srs.js';
import { dueCards, backlogSlots, pacing } from '../../js/core/scheduler.js';
import { sentenceUsable, isConceptKana, particleConflict } from '../../js/core/content.js';

const MC_KINDS = new Set(['mc-meaning', 'mc-form', 'listen-pick', 'trucha', 'translate-pick']);
const DAY = 86400000;

/** Per-item probability of a correct answer: deterministic in [lo, hi]. */
export function itemSkill(itemId, lo = 0.7, hi = 0.97) {
  return lo + ((hashStr('skill|' + itemId) % 1000) / 1000) * (hi - lo);
}

// ---- optional learner with a hidden memory (opts.memory) --------------------------------------
// Each facet of an item (`id|r`, `id|p`) has a true stability that follows the FSRS-6 curve and
// grows or drops with what the learner actually saw, independently of the engine's cards (intros
// count, retries and same-day repeats do not). P(correct) = skill × R_true / 0.9 (capped): a card
// reviewed exactly at the 0.9 target is answered with the item's skill, a late one less often.
// A production success also exercises recognition (you cannot write a word you cannot read).
const F = Math.pow(0.9, -1 / W[20]) - 1;
const trueR = (m, now) => Math.pow(1 + (F * Math.max(0, (now - m.last) / DAY)) / m.s, -W[20]);
function makeMemory(skill) {
  const mem = new Map();
  const diff = (id) => 1 + 9 * Math.min(1, Math.max(0, (0.97 - skill(id)) / 0.4));
  return {
    p(key, now) {
      const m = mem.get(key);
      const id = key.slice(0, -2);
      if (!m) return skill(id) * 0.5;
      return Math.min(0.99, (skill(id) * trueR(m, now)) / 0.9);
    },
    intro(id, now) {
      if (!mem.has(id + '|r')) mem.set(id + '|r', { s: W[2], last: now });
      if (!mem.has(id + '|p')) mem.set(id + '|p', { s: W[1], last: now });
    },
    expose(key, ok, now) {
      const m = mem.get(key);
      const id = key.slice(0, -2);
      if (!m) { mem.set(key, { s: ok ? W[2] : W[0], last: now }); return; }
      const t = (now - m.last) / DAY;
      if (t < 0.5) return; // same sitting: no lasting effect
      const r = trueR(m, now);
      const d = diff(id);
      if (ok) m.s = m.s * (1 + Math.exp(W[8]) * (11 - d) * Math.pow(m.s, -W[9]) * (Math.exp(W[10] * (1 - r)) - 1));
      else m.s = Math.max(0.1, Math.min(m.s, W[11] * Math.pow(d, -W[12]) * (Math.pow(m.s + 1, W[13]) - 1) * Math.exp(W[14] * (1 - r))));
      m.last = now;
      if (ok && key.endsWith('|p')) this.expose(id + '|r', true, now);
    },
  };
}

function sentenceIdsOf(task) {
  const d = task.data;
  const out = [];
  if (task.sentenceId) out.push(task.sentenceId);
  if (d.sentence && d.sentence.id) out.push(d.sentence.id);
  if (task.kind === 'dialogue') for (const l of d.lines) if (l.sentence) out.push(l.sentence.id);
  return out;
}

export function checkTask(task, st, content, caps, rep) {
  const d = task.data;
  assert.ok(d && typeof d === 'object', 'task has data');
  assert.match(task.hour, /^(22|23|0[0-5]):[0-5]\d$/, 'hour in shift');
  // tested item already presented (intro is the presentation itself)
  if (task.itemId && task.kind !== 'intro') assert.ok(st.seen[task.itemId], `unseen item tested: ${task.itemId}`);
  // sentences only with seen material
  // grammar of the same night as a tested grammar point may appear in passing (not tested)
  const it = task.itemId && content.items[task.itemId];
  const night = it && it.type === 'grammar' ? it.unit : null;
  for (const sid of sentenceIdsOf(task)) {
    const s = content.sentences[sid];
    assert.ok(s, 'sentence exists ' + sid);
    assert.ok(sentenceUsable(s, st.seen, null, night), `sentence ${sid} uses unseen material in ${task.kind} for ${task.itemId}`);
  }
  if (task.kind === 'intro' && d.example) {
    assert.ok(sentenceUsable(content.sentences[d.example.id], st.seen, task.itemId, night || (it.type === 'grammar' ? it.unit : null)), 'intro example uses unseen material');
  }
  // exactly one correct option
  if (MC_KINDS.has(task.kind) || (task.kind === 'cloze' && d.input === 'choice') || (task.kind === 'conjugate' && d.input === 'choice')) {
    assert.ok(Array.isArray(d.options) && d.options.length >= 3, `${task.kind} has >= 3 options`);
    assert.ok(Number.isInteger(d.answer) && d.options[d.answer], `${task.kind} answer index valid`);
    const texts = d.options.map((o) => o.text);
    assert.equal(new Set(texts).size, texts.length, `${task.kind} options distinct: ${texts}`);
    assert.equal(texts.filter((t) => t === d.answerText).length, 1, `${task.kind} exactly one correct`);
    assert.equal(d.options[d.answer].text, d.answerText);
  }
  if (task.kind === 'listen-pick') assert.ok(caps.voice, 'listen without voice');
  if (task.kind === 'type-kana') {
    assert.ok(caps.keyboard, 'typing without keyboard');
    assert.ok(d.target && d.target.kana, 'type-kana target');
    if (d.mode === 'audio') assert.ok(caps.voice);
  }
  if ((task.kind === 'cloze' || task.kind === 'conjugate') && d.input === 'type') {
    assert.ok(caps.keyboard);
    assert.ok(d.target && typeof d.target.kana === 'string' && typeof d.target.jp === 'string' && Array.isArray(d.target.alts));
  }
  if (task.kind === 'cloze' && d.input === 'choice' && d.sentence.tokens[d.blank].p) {
    for (const o of d.options) if (o.text !== d.answerText) assert.ok(!particleConflict(d.answerText, o.text), `particle ${o.text} also fits`);
  }
  if (task.kind === 'cloze') {
    assert.ok(d.sentence.tokens[d.blank].blank, 'cloze blank marked');
    assert.ok(!d.sentence.tokens.some((t, i) => i !== d.blank && t.blank));
  }
  if (task.kind === 'build') {
    const s = content.sentences[task.sentenceId];
    assert.ok(s.build, 'build without build data');
    assert.ok(d.acceptedText.includes(d.answer.map((k) => d.chunks.find((c) => c.key === k).text).join('')));
  }
  if (task.kind === 'conjugate') assert.ok(d.answerText && d.form.id, 'conjugate has result');
  if (task.kind === 'kanji-parts') {
    const k = content.items[task.itemId];
    assert.ok(k.layout !== 'single' && k.parts.length >= 2);
    assert.equal(d.answer.length, d.slots.length);
  }
  if (task.kind === 'trucha') assert.ok(d.lookalikes.length >= 1, 'trucha without lookalikes');
  if (task.kind === 'pairs') {
    if (task.phase === 'batch') assert.ok(d.left.length >= 3 && d.left.length <= 5 && d.targets.length >= 2);
    else assert.equal(d.left.length, 5);
    assert.equal(new Set(d.right.map((r) => r.text)).size, d.left.length, 'pairs right side distinct');
    assert.equal(new Set(d.left.map((r) => r.text)).size, d.left.length, 'pairs left side distinct');
    for (const l of d.left) assert.ok(st.seen[l.key], 'pairs uses unseen item');
  }
  if (task.kind === 'dialogue') assert.ok(d.lines.some((l) => l.sentence));
  if (task.itemId && isConceptKana(content.items[task.itemId])) {
    assert.ok(task.cardId.endsWith('|r'), 'concept kana only have a recognition card');
    assert.ok(['intro', 'mc-meaning', 'trucha'].includes(task.kind), `concept kana as ${task.kind}`);
  }
  rep.kinds[task.kind] = (rep.kinds[task.kind] || 0) + 1;
}

/**
 * Play `days` days. opts: { seed, days, turnsPerDay(day) -> n (0 = day away), skill(itemId) -> p,
 *   memory: false (true: hidden-memory learner, see makeMemory), check: true (false: skip the
 *   per-task invariants and JSON round trips, for long pacing runs), dayEnd: false (true: record
 *   rep.dayEnd [{ day, due, slots, pace }] = what is due when sitting down the next evening),
 *   snapshots: [day] (rep.snapshots[day] = { turns, seen, nights, matureReviews } after that many days) }.
 * rep.perTurn[i] = { day, tasks, scored (non-intro tasks), intros, newItems, episode, reviews, phases, ... };
 * rep.matureReviews = first-try results on real (due) reviews of items met more than 7 days earlier.
 */
export function simulate(content, opts = {}) {
  const seed = opts.seed || 'sim';
  const days = opts.days || 60;
  const start = opts.start || new Date(2026, 5, 1, 21, 0).getTime();
  const skill = opts.skill || ((id) => itemSkill(id));
  const turnsPerDay = opts.turnsPerDay || ((d) => (d % 7 === 6 ? 1 : 2));
  const check = opts.check !== false;
  const memory = opts.memory ? makeMemory(skill) : null;
  const rng = rngFrom(seed, 'learner');
  let st = defaultState(start);
  const rep = {
    turns: 0, tasks: 0, answered: 0, correct: 0, kinds: {}, sequence: [], newPerDay: {}, maxOverdueDays: 0,
    unitsDoneDay: {}, retriesChecked: 0, perTurn: [], roundTrips: 0, triples: 0, initialS: {}, events: {},
    dayEnd: [], matureReviews: { n: 0, ok: 0 }, snapshots: {},
  };
  const snapAt = new Set(opts.snapshots || []);
  const roundTrip = (s) => {
    if (!check) return s;
    const j = JSON.parse(JSON.stringify(s));
    assert.deepEqual(j, s, 'state survives JSON');
    rep.roundTrips++;
    return j;
  };
  for (let day = 0; day < days; day++) {
    const dayStart = start + day * DAY;
    const caps = { voice: day % 3 !== 2, keyboard: day % 5 !== 4 };
    for (let k = 0; k < turnsPerDay(day); k++) {
      let now = dayStart + k * 90 * 60000;
      let r = E.startTurn(st, content, now, { caps, seed: `${seed}|${day}|${k}` });
      st = roundTrip(r.state);
      let task;
      let prevMin = -1;
      const kinds = [];
      let intros = 0;
      let episode = false;
      while ((task = E.currentTask(st))) {
        if (check) checkTask(task, st, content, caps, rep);
        else rep.kinds[task.kind] = (rep.kinds[task.kind] || 0) + 1;
        if (task.kind === 'intro') intros++;
        if (task.kind === 'dialogue') episode = true;
        const [hh, mm] = task.hour.split(':').map(Number);
        const min = ((hh + 2) % 24) * 60 + mm;
        assert.ok(min >= prevMin, 'clock never goes back');
        prevMin = min;
        kinds.push(task.kind);
        rep.sequence.push(`${task.kind}:${task.itemId || task.data.unit}`);
        rep.tasks++;
        let outcome;
        if (task.kind === 'intro' || task.kind === 'dialogue') outcome = { correct: true, ms: 4000 };
        else {
          let ok;
          let missed;
          const pOf = (id, key) => (memory ? memory.p(key, now) : skill(id));
          if (task.phase === 'review-pairs') {
            missed = task.items.filter((id) => rng.next() >= pOf(id, id + '|r'));
            ok = missed.length === 0;
          } else if (task.phase === 'batch') {
            ok = rng.next() < pOf(task.items[0], task.items[0] + '|r');
          } else ok = rng.next() < pOf(task.itemId, task.cardId);
          // recall on real reviews (due cards, first attempt of the turn; not-yet-due practice
          // excluded) of items met more than 7 days ago
          const real = (id, cid) => st.seen[id] && now - st.seen[id] > 7 * DAY && st.cards[cid] && st.cards[cid].state !== 'new' && st.cards[cid].due <= now;
          if (task.phase === 'review-pairs') {
            task.items.forEach((id, i) => { if (real(id, task.cards[i])) { rep.matureReviews.n++; if (!missed.includes(id)) rep.matureReviews.ok++; } });
          } else if (task.phase === 'review' && real(task.itemId, task.cardId) && st.turn.scored[task.cardId] === undefined) {
            rep.matureReviews.n++; if (ok) rep.matureReviews.ok++;
          }
          if (memory) {
            if (task.phase === 'review-pairs') for (const id of task.items) memory.expose(id + '|r', !missed.includes(id), now);
            else if (task.cardId) memory.expose(task.cardId, ok, now);
          }
          outcome = { correct: ok, ms: 1500 + Math.floor(rng.next() * 6000), hintUsed: false, firstTry: true };
          if (missed) outcome.missed = missed;
          rep.answered++;
          if (ok) rep.correct++;
        }
        outcome.n = task.n;
        const before = task.cardId ? JSON.stringify(st.cards[task.cardId] || null) : null;
        const batchBefore = task.phase === 'batch' ? JSON.stringify(task.items.map((id) => st.cards[id + '|r'] || null)) : null;
        const scoredBefore = task.cardId && st.turn.scored[task.cardId] !== undefined;
        if (task.kind === 'intro') {
          if (memory) memory.intro(task.itemId, now);
          const key = dayKey(now);
          // the pilot night (night 1 while nothing is finished) is exempt from the daily cap
          if (content.items[task.itemId].unit !== content.units[0].id) rep.newPerDay[key] = (rep.newPerDay[key] || 0) + 1;
        }
        if (task.cardId && task.kind !== 'intro' && st.cards[task.cardId] === undefined) rep.initialS[task.cardId] = null;
        r = E.submit(st, content, outcome, (now += 15000));
        for (const e of r.events) rep.events[e.type] = (rep.events[e.type] || 0) + 1;
        if (check && (task.isRetry || task.phase === 'recheck' || scoredBefore)) {
          assert.equal(JSON.stringify(r.state.cards[task.cardId] || null), before, `retry changed card ${task.cardId}`);
          rep.retriesChecked++;
        }
        if (check && batchBefore !== null) assert.equal(JSON.stringify(task.items.map((id) => r.state.cards[id + '|r'] || null)), batchBefore, 'batch pairs never touch FSRS');
        // a double submit of the same task is ignored
        if (check) {
          const again = E.submit(r.state, content, outcome, now);
          assert.equal(again.state, r.state, 'double submit ignored');
        }
        st = roundTrip(r.state);
      }
      const ks = kinds.filter((k) => k !== 'intro');
      for (let i = 2; i < ks.length; i++) if (ks[i] === ks[i - 1] && ks[i] === ks[i - 2]) rep.triples++;
      rep.perTurn.push({ day, tasks: kinds.length, scored: ks.length, intros: kinds.length - ks.length, reviews: st.turn ? st.turn.stats.reviews : 0, total: st.turn ? st.turn.stats.total : 0, correct: st.turn ? st.turn.stats.correct : 0, newItems: intros, episode, relief: !!(st.turn && st.turn.pace && st.turn.pace.relief), paused: !!(st.turn && st.turn.newStopped),
        phases: st.turn ? st.turn.log.reduce((a, l) => { const k = l.phase + (l.cardId ? l.cardId.slice(-2) : '') + (l.phase === 'review' && st.cards[l.cardId] && st.cards[l.cardId].reps <= 1 ? '*' : ''); a[k] = (a[k] || 0) + 1; return a; }, {}) : {} });
      const f = E.finishTurn(st, content, now);
      st = roundTrip(f.state);
      rep.turns++;
    }
    // due backlog health at the end of the day: nothing overdue for long
    const end = dayStart + 3 * 3600000;
    for (const c of Object.values(st.cards)) {
      if (c.state === 'new' || c.pausedUntil > end) continue;
      if (c.due < end) rep.maxOverdueDays = Math.max(rep.maxOverdueDays, (end - c.due) / DAY);
    }
    for (const u of E.unitStatus(st, content)) if (u.status === 'done' && rep.unitsDoneDay[u.unit] === undefined) rep.unitsDoneDay[u.unit] = day;
    if (opts.dayEnd) {
      // what the player finds when sitting down the next evening, in exercises (boards count once)
      const next = dayStart + DAY;
      const due = dueCards(st, content, next).filter((x) => !x.seeded && !x.fresh);
      rep.dayEnd.push({ day, due: due.length, slots: backlogSlots(st, content, due), pace: pacing(st, content, next) });
    }
    if (snapAt.has(day + 1)) {
      rep.snapshots[day + 1] = {
        turns: rep.turns, perTurn: rep.perTurn.length, matureReviews: { ...rep.matureReviews },
        seen: Object.keys(st.seen).length, nights: Object.values(st.units).filter((u) => u.episodeDone).length,
      };
    }
  }
  const limit = st.settings.newPerDay;
  for (const [key, n] of Object.entries(rep.newPerDay)) assert.ok(n <= limit, `new per day ${key}: ${n} > ${limit}`);
  rep.state = st;
  return rep;
}
