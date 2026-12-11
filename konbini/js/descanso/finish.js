// Finishing a break-room game, pure (no DOM): save the result and pay the "descanso" encargo.
import { progressQuests } from '../core/quests.js';
import { recordPlay } from './common.js';

/**
 * Store a finished game. Record games also write today's result and advance the encargos.
 * Break-room games grant no yen by themselves (core has no API for it): only the "descanso" encargo pays.
 * -> { state, isBest, recorded, events }
 */
export function applyFinish(state0, game, result, record, now) {
  const r = recordPlay(state0, game, result, now, { record });
  let state = r.state;
  let events = [];
  if (record && r.recorded) {
    const before = state.meta.quests && state.meta.quests.list ? state.meta.quests.list : [];
    const q = progressQuests(state, { type: 'descanso', game }, now);
    state = q.state;
    events = q.events || [];
    // progressQuests sets the progress of every non-"descanso" encargo to 0 when given a break-room
    // event (core bug, js/core/quests.js advance()): put back what those encargos had before.
    if (state.meta.quests && state.meta.quests.list) {
      const old = new Map(before.map((x) => [x.id, x]));
      const list = state.meta.quests.list.map((x) => {
        const o = old.get(x.id);
        return o && x.type !== 'descanso' && !o.done && !x.done && x.progress < o.progress ? { ...x, progress: o.progress } : x;
      });
      state = { ...state, meta: { ...state.meta, quests: { ...state.meta.quests, list } } };
    }
  }
  return { state, isBest: r.isBest, recorded: r.recorded, events };
}
