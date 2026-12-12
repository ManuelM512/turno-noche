// Quick checks outside a shift (no DOM here, so Node can test it): "rendir la noche" (test out of one
// night) and the placement ladder of the first run. Everything is built with engine.buildExerciseTask
// over a throwaway "probe" copy of the state in which the tested material counts as already seen.
import { buildExerciseTask } from '../core/engine.js';
import { rngFrom } from '../core/rng.js';

export const PASS_RATE = 0.85;

// Exercise kinds that suit a quick check, in order of preference: [kind, facet]
const KINDS = {
  kana: [['mc-meaning', 'r'], ['mc-form', 'r'], ['trucha', 'r']],
  vocab: [['mc-meaning', 'r'], ['mc-form', 'r'], ['cloze', 'r']],
  kanji: [['mc-meaning', 'r'], ['mc-form', 'r']],
  grammar: [['cloze', 'r'], ['translate-pick', 'r']],
};
const TYPED = { vocab: [['type-kana', 'p']], kana: [['type-kana', 'p']] };
const CAPS = { voice: false, keyboard: true };

/** A copy of the state where every item of nights 1..n counts as seen (never saved). */
export function probeState(state, content, upToN) {
  const seen = { ...(state.seen || {}) };
  for (const u of content.units) {
    if (u.n > upToN) break;
    for (const id of u.order || []) if (!seen[id]) seen[id] = 1;
  }
  return { ...state, seen };
}

export const isPlayable = (u) => !!u && !u.stub;
export const lastPlayable = (content) => content.units.filter(isPlayable).reduce((m, u) => Math.max(m, u.n), 1);

/** One exercise for an item, trying the preferred kinds; null when none can be built. */
export function taskFor(probe, content, itemId, { typed = false, seed = 'check', skip = [] } = {}) {
  const it = content.items[itemId];
  if (!it) return null;
  const list = [...(typed ? TYPED[it.type] || [] : []), ...(KINDS[it.type] || [])].filter(([k]) => !skip.includes(k));
  const rng = rngFrom(seed, itemId);
  // rotate the start so a night does not feel like the same question ten times
  const start = list.length ? rng.int(Math.min(2, list.length)) : 0;
  for (let i = 0; i < list.length; i++) {
    const [kind, facet] = list[(start + i) % list.length];
    let t = null;
    try { t = buildExerciseTask(probe, content, `${itemId}|${facet}`, kind, { caps: CAPS, seed: `${seed}|${i}` }); } catch { t = null; }
    if (t && t.data) {
      const u = it.unit && content.unitById[it.unit];
      return { ...t, phase: 'check', isNew: false, isRetry: false, leech: null, unit: it.unit || null, who: (u && u.character) || 'c:tencho', itemId };
    }
  }
  return null;
}

const hourFor = (n, of) => {
  const min = Math.floor(((n - 1) / Math.max(1, of)) * 360);
  const t = (23 * 60 + min) % (24 * 60);
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};
/** Give each task its place in the run: n, of and a clock that walks through the night. */
export function number(tasks) {
  return tasks.map((t, i) => ({ ...t, n: i + 1, of: tasks.length, hour: hourFor(i + 1, tasks.length) }));
}

// ------------------------------------------------------------------ test out one night
/** About 10 exercises over the night's own items (typed answers for two words when possible). */
export function planTestOut(state, content, unitId, seed = 'testout') {
  const u = content.unitById[unitId];
  if (!u || u.stub) return [];
  const probe = probeState(state, content, u.n);
  const rng = rngFrom(seed, unitId);
  const pool = (type) => rng.shuffle(u.order.filter((id) => content.items[id] && content.items[id].type === type && !content.items[id].concept));
  const picks = [];
  const take = (arr, k) => { for (const id of arr.slice(0, k)) picks.push(id); };
  const g = pool('grammar'); const j = pool('kanji'); const k = pool('kana'); const v = pool('vocab');
  take(g, 2); take(j, 2);
  if (u.level === 'kana') take(k, 6);
  take(v, Math.max(0, 10 - picks.length));
  if (picks.length < 10) take(k, 10 - picks.length);
  if (picks.length < 8) take(g.slice(2).concat(j.slice(2)), 8 - picks.length);
  let typedLeft = 2;
  const tasks = [];
  for (const id of rng.shuffle(picks).slice(0, 10)) {
    const it = content.items[id];
    const typed = typedLeft > 0 && (it.type === 'vocab' || (it.type === 'kana' && u.level === 'kana'));
    let t = taskFor(probe, content, id, { typed, seed: `${seed}|${unitId}` });
    if (t && t.kind === 'type-kana') typedLeft--;
    if (!t && typed) t = taskFor(probe, content, id, { seed: `${seed}|${unitId}` });
    if (t) tasks.push(t);
  }
  return number(tasks);
}

/** Does the result reach the pass mark? */
export function passed(right, total) { return total > 0 && right / total >= PASS_RATE; }

// ------------------------------------------------------------------ placement ladder
/** Bands of nights, from the first letters to the end of what is written (about a dozen nights each from N4 on). */
export function placementBands(content) {
  const last = lastPlayable(content);
  const cuts = [[1, 3], [4, 10], [11, 20], [21, 30], [31, 40], [41, 52], [53, 64], [65, 76], [77, 88], [89, 99]];
  return cuts.filter(([a]) => a <= last).map(([a, b]) => ({ from: a, to: Math.min(b, last) }));
}

/** Up to `count` recognition questions sampled from the band's nights. */
export function bandTasks(state, content, band, count = 3, seed = 'placement') {
  const probe = probeState(state, content, band.to);
  const rng = rngFrom(seed, band.from);
  const units = content.units.filter((u) => u.n >= band.from && u.n <= band.to && !u.stub);
  const ids = (type) => units.flatMap((u) => u.order.filter((id) => content.items[id] && content.items[id].type === type && !content.items[id].concept));
  const kanaBand = units.every((u) => u.level === 'kana');
  const pools = {
    kana: rng.shuffle(ids('kana')), vocab: rng.shuffle(ids('vocab')), kanji: rng.shuffle(ids('kanji')), grammar: rng.shuffle(ids('grammar')),
  };
  const plan = kanaBand ? ['kana', 'kana', 'vocab', 'kana', 'vocab'] : ['vocab', 'grammar', 'vocab', 'kanji', 'vocab', 'grammar'];
  const out = [];
  let guard = 0;
  while (out.length < count && guard++ < 24) {
    const type = plan[(out.length + guard - 1) % plan.length];
    const id = pools[type].shift();
    if (!id) { if (!Object.values(pools).some((p) => p.length)) break; continue; }
    const t = taskFor(probe, content, id, { seed: `${seed}|${band.from}` });
    if (t) out.push(t);
  }
  return out;
}

/** What starting at night `n` takes for granted: counts of the skipped nights' material. */
export function assumedKnown(content, n) {
  const out = { nights: 0, kana: 0, vocab: 0, kanji: 0, grammar: 0 };
  for (const u of content.units) {
    if (u.n >= n) break;
    out.nights++;
    for (const id of u.order || []) { const it = content.items[id]; if (it && out[it.type] !== undefined) out[it.type]++; }
  }
  return out;
}

/**
 * Pure placement state machine so it can be tested without a screen.
 * start: 'kana' (begins at band 1) | 'basics' (begins at band 2).
 * -> { next() -> task|null, answer(correct), result() -> null | { night, passedBands, asked } }
 */
export function createLadder(state, content, start, seed = 'placement') {
  const bands = placementBands(content);
  let bi = start === 'basics' ? Math.min(1, bands.length - 1) : 0;
  const firstBand = bi;
  let queue = [];
  let right = 0;
  let wrong = 0;
  let asked = 0;
  let passedBands = 0;
  let night = null;
  let topped = false;
  const open = () => { queue = bandTasks(state, content, bands[bi], 3, seed); right = 0; wrong = 0; };
  open();
  const failAt = () => {
    // failing right where we started with a head start means "begin at the beginning"
    night = bi === firstBand && firstBand > 0 ? 1 : bands[bi].from;
  };
  return {
    bands,
    get band() { return bi; },
    next() {
      if (night !== null) return null;
      const t = queue.shift();
      return t || null;
    },
    answer(correct) {
      asked++;
      if (correct) right++; else wrong++;
      if (wrong >= 2) { failAt(); return; }
      if (right >= 2 || (right + wrong >= 3 && right >= 2)) {
        passedBands++;
        bi++;
        if (bi >= bands.length) { night = bands[bands.length - 1].from; topped = true; return; }
        open();
        return;
      }
      if (!queue.length) { // out of questions at this band without passing
        if (wrong >= 2 || right < 2) failAt();
      }
    },
    result() { return night === null ? null : { night, passedBands, asked, allPassed: topped }; },
    get asked() { return asked; },
  };
}
