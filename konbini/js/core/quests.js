// "Encargos del día" (SPEC §8): three quests per game day, seeded by date. Pure, no DOM.
//
// `from` is a character id ('c:tanaka') or 'tencho' (店長, who has no character record).
// Quest = { id, type, target, progress, done, reward, from, text }.
import { dayKey, gameDay } from './dates.js';
import { rngFrom } from './rng.js';
import { prep, num, clamp, values, addYen, keyOfDay, plural } from './metabase.js';
import { QUEST_BONUS } from './economy.js';

export const QUEST_TYPES = ['turns', 'reviews', 'combo', 'accuracy', 'newItems', 'episode', 'descanso'];
const TURN_TYPES = ['turns', 'reviews', 'combo', 'accuracy'];

// Lines are written to work for any regular; 店長 has his own voice.
const LINES = {
  turns: [
    (n) => `Hoy hay laburo parejo: cerrá ${n} ${plural(n, 'turno', 'turnos')} y yo me quedo tranquilo.`,
    (n) => `¿Me hacés ${n} ${plural(n, 'turno', 'turnos')} esta noche? Te lo agradezco con un onigiri.`,
  ],
  reviews: [
    (n) => `Mañana madrugo: repasá ${n} productos al 半額 por mí.`,
    (n) => `Se me acumularon etiquetas amarillas. ¿Repasás ${n} productos al 半額?`,
    (n) => `Si repasás ${n} productos al 半額, la góndola queda hermosa.`,
  ],
  combo: [
    (n) => `Apuesto a que no llegás a ${n} respuestas seguidas sin trabarte. ¿Probamos?`,
    (n) => `Desafío de la noche: ${n} aciertos en fila dentro de un mismo turno.`,
  ],
  accuracy: [
    (n) => `Hoy apuntemos a un turno con ${n}% de aciertos. Sin apuro, con ganas.`,
    (n) => `Un turno redondo, ${n}% de aciertos o más. Después me contás cómo te fue.`,
  ],
  newItems: [
    (n) => `Llegaron cosas nuevas al local: aprendé ${n} ${plural(n, 'producto nuevo', 'productos nuevos')} hoy.`,
    (n) => `Quiero enseñarte ${n} ${plural(n, 'palabra nueva', 'palabras nuevas')} antes de que cierre la noche.`,
  ],
  episode: [
    () => 'Tengo una historia para contarte. Pasá a leer el episodio de hoy.',
    () => 'Hay novedades en mi vida y quiero que seas el primero en saberlas. Leé el episodio.',
  ],
  descanso: [
    () => 'En la sala de descanso hay algo esperándote. Jugá una partida y volvé con energía.',
    () => 'Tomate cinco minutos en la sala de descanso. El turno puede esperar un ratito.',
  ],
};
const TENCHO = {
  turns: [(n) => `Hay que abrir y cerrar bien la caja: ${n} ${plural(n, 'turno', 'turnos')} hoy, por favor.`],
  reviews: [(n) => `Esos 半額 no se venden solos. Repasá ${n} y los dejamos en la góndola.`],
  combo: [(n) => `Quiero ver ${n} respuestas seguidas sin dudar. Con calma, pero sin parar.`],
  accuracy: [(n) => `Hoy la vara está en ${n}% de aciertos. Vos podés.`],
  newItems: [(n) => `Pegué ${n} ${plural(n, 'sticker nuevo', 'stickers nuevos')} en la heladera. Aprendelos hoy.`],
  episode: [() => 'Hoy hay episodio en el local. Tomate el rato de leerlo, que vale la pena.'],
  descanso: [() => 'Si te cansás, la sala de descanso está abierta. Un juego corto y seguimos.'],
};

const REWARD = {
  turns: (n) => 12 * n,
  reviews: (n) => Math.round((8 + n * 1.5) / 5) * 5,
  combo: (n) => Math.round((8 + n * 1.5) / 5) * 5,
  accuracy: () => 20,
  newItems: (n) => Math.round((8 + n * 2) / 5) * 5,
  episode: () => 25,
  descanso: () => 15,
};

function recentActivity(m, now) {
  const today = gameDay(now);
  let played = 0, turns = 0, reviews = 0, correct = 0, total = 0;
  for (let i = 1; i <= 7; i++) {
    const d = m.days[keyOfDay(today - i)];
    if (d && d.turns > 0) { played++; turns += d.turns; reviews += num(d.reviews); correct += num(d.correct); total += num(d.total); }
  }
  return {
    played,
    avgTurns: played ? turns / played : 0,
    avgReviews: played ? reviews / played : 0,
    acc: total ? correct / total : null,
  };
}

function itemIds(u) {
  const out = [];
  for (const k of ['kana', 'vocab', 'kanji', 'grammar']) {
    for (const it of u[k] || []) out.push(typeof it === 'string' ? it : it && it.id);
  }
  return out.filter(Boolean);
}

/** Exported: an episode is "ready" when every item of an unread night has been presented. */
export function readyEpisodeUnit(state, content) {
  const seen = state.seen || {};
  for (const u of values(content && content.units)) {
    if (!u || (state.units && state.units[u.id] && state.units[u.id].episodeDone)) continue;
    if (state.units && state.units[u.id] && state.units[u.id].testedOut) continue;
    const ids = itemIds(u);
    if (ids.length && ids.every((id) => seen[id])) return u;
  }
  return null;
}

function courseFinished(state, content) {
  const us = values(content && content.units);
  if (!us.length) return false;
  return us.every((u) => state.units && state.units[u.id] && (state.units[u.id].completedAt || state.units[u.id].testedOut));
}

function activeCharacters(state, content) {
  const seen = state.seen || {};
  const ids = [];
  for (const u of values(content && content.units)) {
    if (!u || !u.character || ids.includes(u.character)) continue;
    const started = (state.units && state.units[u.id]) || itemIds(u).some((id) => seen[id]);
    if (started) ids.push(u.character);
  }
  return ids;
}

/** Creates (or keeps) today's three quests. Returns the state (same object if nothing changed). */
export function ensureDailyQuests(state, content, now) {
  const key = dayKey(now);
  const cur = state && state.meta && state.meta.quests;
  if (cur && cur.dayKey === key && Array.isArray(cur.list) && cur.list.length === 3) return state;

  const s = prep(state, now);
  const m = s.meta;
  const rng = rngFrom('encargos', key);
  const act = recentActivity(m, now);
  const reviewCards = Object.values(s.cards || {}).filter((c) => c && c.state === 'review').length;
  const newPerDay = Math.max(1, num(s.settings && s.settings.newPerDay, 10));
  const episodeUnit = readyEpisodeUnit(s, content);
  const seenCount = Object.keys(s.seen || {}).length;

  const tgt = {};
  tgt.turns = act.avgTurns >= 2.5 ? 3 : act.avgTurns >= 1.5 ? 2 : (rng.next() < 0.3 ? 2 : 1);
  tgt.reviews = clamp(Math.round(act.played ? act.avgReviews * 0.7 : 6), 4, 16);
  tgt.reviews = Math.max(2, Math.min(tgt.reviews, reviewCards));
  tgt.combo = act.acc != null && act.acc >= 0.9 ? 8 : act.acc != null && act.acc < 0.75 ? 4 : 6;
  tgt.accuracy = act.acc != null && act.acc >= 0.9 ? 90 : act.acc != null && act.acc < 0.75 ? 75 : 80;
  tgt.newItems = Math.min(newPerDay, clamp(Math.round(newPerDay * 0.6), 3, 8));
  tgt.episode = 1;
  tgt.descanso = 1;

  const feasible = {
    turns: true, combo: true, accuracy: true,
    reviews: reviewCards >= 4,
    newItems: !courseFinished(s, content),
    episode: !!episodeUnit,
    descanso: seenCount >= 8,
  };
  const pool = rng.shuffle(QUEST_TYPES.filter((t) => feasible[t]));
  let picks = pool.slice(0, 3);
  if (!picks.some((t) => TURN_TYPES.includes(t))) {
    const swap = pool.find((t) => TURN_TYPES.includes(t));
    if (swap) picks[2] = swap;
  }

  const chars = activeCharacters(s, content);
  const used = new Set();
  const list = picks.map((type, i) => {
    const target = tgt[type];
    let from;
    if (type === 'episode' && episodeUnit && episodeUnit.character) from = episodeUnit.character;
    else {
      const cands = ['tencho', ...chars, ...chars].filter((c) => !used.has(c));
      from = rng.pick(cands.length ? cands : ['tencho']);
    }
    used.add(from);
    const bank = from === 'tencho' ? TENCHO[type] : LINES[type];
    const text = rng.pick(bank)(target);
    return { id: `q:${key}:${i}`, type, target, progress: 0, done: false, reward: REWARD[type](target), from, text };
  });

  m.quests = { dayKey: key, list, bonusPaid: false };
  return s;
}

function advance(q, sm, ev) {
  if (ev && ev.type === 'descanso') return q.type === 'descanso' ? 1 : q.progress; // a break-room game never resets the other errands
  switch (q.type) {
    case 'turns': return q.progress + 1;
    case 'reviews': return q.progress + Math.max(0, num(sm.reviews));
    case 'combo': return Math.max(q.progress, num(sm.bestCombo));
    case 'accuracy': return num(sm.total) >= 8 ? Math.max(q.progress, Math.round(num(sm.accuracy, num(sm.total) ? num(sm.correct) / num(sm.total) : 0) * 100)) : q.progress;
    case 'newItems': return q.progress + (Array.isArray(sm.newItems) ? sm.newItems.length : 0);
    case 'episode': return sm.episode ? 1 : q.progress;
    default: return q.progress;
  }
}

/** Advances today's quests with a TurnSummary, or a break-room event `{ type:'descanso', game }`.
 *  Pays each quest's reward when done and a bonus for all three. -> { state, events } */
export function progressQuests(state, summaryOrEvent, now) {
  const s = prep(state, now);
  const m = s.meta;
  const key = dayKey(now);
  const events = [];
  if (!m.quests || m.quests.dayKey !== key) return { state: s, events };
  const input = summaryOrEvent || {};
  const isEvent = input.type === 'descanso';
  for (const q of m.quests.list) {
    if (q.done) continue;
    q.progress = advance(q, isEvent ? {} : input, isEvent ? input : null);
    if (q.progress >= q.target) {
      q.progress = Math.min(q.progress, q.target);
      q.done = true;
      addYen(s, q.reward, key);
      m.stats.questsDone += 1;
      events.push({ type: 'quest-done', id: q.id, questType: q.type, reward: q.reward, from: q.from, text: q.text });
      events.push({ type: 'yen', amount: q.reward, reason: 'quest', id: q.id });
    }
  }
  if (!m.quests.bonusPaid && m.quests.list.length && m.quests.list.every((q) => q.done)) {
    m.quests.bonusPaid = true;
    m.stats.questBonuses += 1;
    addYen(s, QUEST_BONUS, key);
    events.push({ type: 'quests-all-done', bonus: QUEST_BONUS, text: 'Dejaste todos los encargos listos. ¡Gracias por la mano!' });
    events.push({ type: 'yen', amount: QUEST_BONUS, reason: 'quests-bonus' });
  }
  return { state: s, events };
}
