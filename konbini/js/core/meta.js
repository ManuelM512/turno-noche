// Single entry point for the motivation systems (Core B). Pure, no DOM.
import { defaultMeta } from './metabase.js';
import { applyDayStart as dayStartOnly, recordTurn, rankFor, RANKS } from './progress.js';
import { awardTurn } from './economy.js';
import { ensureDailyQuests, progressQuests } from './quests.js';
import { checkTickets } from './tickets.js';
import { applyAffinity } from './affinity.js';

export { defaultMeta };
const RANK_IDS = RANKS.map((r) => r.id);

/** App open / day change. Also makes sure today's quests exist when `content` is given. -> { state, events } */
export function applyDayStart(state, now, content) {
  const r = dayStartOnly(state, now);
  const s = content ? ensureDailyQuests(r.state, content, now) : r.state;
  return { state: s, events: r.events };
}

/** A turn finished. Order: day start -> yen (needs prior-play counters) -> streak/goal -> quests -> affinity -> tickets -> rank.
 *  -> { state, events } */
export function applyTurn(state, content, summary, now) {
  const events = [];
  let r = dayStartOnly(state, now);
  events.push(...r.events);
  let s = r.state;

  r = awardTurn(s, summary, now); s = r.state; events.push(...r.events);
  r = recordTurn(s, summary, now); s = r.state; events.push(...r.events);

  s = ensureDailyQuests(s, content, now);
  r = progressQuests(s, summary, now); s = r.state; events.push(...r.events);

  r = applyAffinity(s, content, summary, now); s = r.state; events.push(...r.events);
  r = checkTickets(s, content, summary, now); s = r.state; events.push(...r.events);

  // The engine may already have marked the night complete before calling us, so compare
  // against the last rank we announced (flags.rankId) instead of the state before the turn.
  const rankAfter = rankFor(s, content);
  const prevIdx = RANK_IDS.indexOf(s.meta.flags.rankId || 'aprendiz');
  s.meta.flags.rankId = rankAfter.id;
  if (RANK_IDS.indexOf(rankAfter.id) > prevIdx) {
    events.push({ type: 'rank-up', id: rankAfter.id, name: rankAfter.name, text: `Tu nuevo puesto en ヨルマート: ${rankAfter.name}.` });
  }
  return { state: s, events };
}

