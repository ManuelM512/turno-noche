// Affinity with each regular + "nota en el vuelto" (SPEC §8). Pure, no DOM.
//
// affinity[char] = { points, level, notes: [sentenceId], pending }
//   pending = notes owed (level-ups whose note could not be written yet because no
//   sentence by that character used only words the learner has seen).
import { rngFrom } from './rng.js';
import { prep, num, values, getFrom } from './metabase.js';

/** Points needed to reach level 1, 2, 3...; level = how many of these are <= points. */
export const LEVEL_AT = [0, 20, 60, 120, 200, 300, 430, 600, 800, 1050];
export const EPISODE_POINTS = 12;

export function levelFor(points) {
  let lv = 0;
  for (const t of LEVEL_AT) if (points >= t) lv++;
  return Math.max(1, lv);
}

/** -> { level, points, into, needed, progress } toward the next level (needed 0 at max). */
export function affinityProgress(entry) {
  const points = num(entry && entry.points);
  const level = levelFor(points);
  const base = LEVEL_AT[level - 1];
  const nextAt = LEVEL_AT[level];
  return nextAt == null
    ? { level, points, into: points - base, needed: 0, progress: 1 }
    : { level, points, into: points - base, needed: nextAt - points, progress: (points - base) / (nextAt - base) };
}

function eligible(state, content, char, taken) {
  const seen = state.seen || {};
  const out = [];
  for (const sen of values(content && content.sentences)) {
    if (!sen || sen.who !== char || taken.has(sen.id)) continue;
    const toks = Array.isArray(sen.tokens) ? sen.tokens : [];
    if (toks.every((t) => !t.v || seen[t.v])) out.push(sen);
  }
  return out;
}

function entryOf(m, char) {
  return (m.affinity[char] ||= { points: 0, level: 1, notes: [], pending: 0 });
}

function deliver(s, content, now, events) {
  for (const [char, e] of Object.entries(s.meta.affinity)) {
    if (!(e.pending > 0)) continue;
    if (!Array.isArray(e.notes)) e.notes = [];
    while (e.pending > 0) {
      const taken = new Set(e.notes);
      const pool = eligible(s, content, char, taken);
      if (!pool.length) break; // defer: try again next turn
      const sen = rngFrom('nota', char, e.notes.length, e.level).pick(pool);
      e.notes.push(sen.id);
      e.pending -= 1;
      events.push({ type: 'note', char, sentence: sen.id, jp: sen.jp, es: sen.es, level: e.level, text: 'Te dejaron una nota en el vuelto.' });
    }
  }
}

/** Adds points from a TurnSummary and hands out owed notes. -> { state, events } */
export function applyAffinity(state, content, summary, now) {
  const s = prep(state, now);
  const m = s.meta;
  const sm = summary || {};
  const events = [];
  const gains = {};
  for (const [char, n] of Object.entries(sm.byCharacter || {})) gains[char] = (gains[char] || 0) + Math.max(0, num(n));
  if (sm.episode && sm.episode.character) gains[sm.episode.character] = (gains[sm.episode.character] || 0) + EPISODE_POINTS;

  for (const [char, g] of Object.entries(gains)) {
    if (!(g > 0)) continue;
    const e = entryOf(m, char);
    const before = levelFor(e.points);
    e.points += g;
    const after = levelFor(e.points);
    if (after > before) {
      e.pending = num(e.pending) + (after - before);
      e.level = after;
      events.push({ type: 'affinity-up', char, level: after, from: before, text: 'Un habitual te tiene más confianza.' });
    } else e.level = after;
  }
  deliver(s, content, now, events);
  return { state: s, events };
}
