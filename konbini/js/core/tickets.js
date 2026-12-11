// "Tickets raros": collectible achievements (SPEC §8). Pure, no DOM.
import { prep, num, values } from './metabase.js';

// ---- kana rows ---------------------------------------------------------
const ROWS_H = ['あいうえお', 'かきくけこ', 'さしすせそ', 'たちつてと', 'なにぬねの', 'はひふへほ', 'まみむめも', 'やゆよ', 'らりるれろ', 'わをん'];
const toKata = (str) => [...str].map((c) => String.fromCharCode(c.charCodeAt(0) + 0x60)).join('');
const ROWS_K = ROWS_H.map(toKata);

const itemOf = (cardId) => String(cardId).split('|')[0];

function makeCtx(state, content, summary, now) {
  const cards = state.cards || {};
  const m = state.meta;
  const sm = summary || {};
  const stable = (id) => { const c = cards[`${id}|r`]; return !!c && c.state === 'review' && num(c.s) >= 3; };
  const rowDone = (rows) => rows.some((r) => [...r].every((ch) => stable(`k:${ch}`)));
  const allDone = (rows) => rows.every((r) => [...r].every((ch) => stable(`k:${ch}`)));
  const kanji = new Set();
  const stable30 = new Set();
  for (const [id, c] of Object.entries(cards)) {
    if (!c) continue;
    const it = itemOf(id);
    if (it.startsWith('j:') && num(c.reps) >= 2) kanji.add(it);
    if (num(c.s) >= 30 && c.state === 'review') stable30.add(it);
  }
  const wordsSeen = Object.keys(state.seen || {}).filter((k) => k.startsWith('v:')).length;
  let turns = 0;
  for (const d of Object.values(m.days)) turns += num(d && d.turns);

  const unitChar = {};
  for (const u of values(content && content.units)) if (u) unitChar[u.id] = u.character;
  const epsByChar = {};
  let eps = 0;
  for (const [uid, u] of Object.entries(state.units || {})) {
    if (u && u.episodeDone) { eps++; const ch = unitChar[uid]; if (ch) epsByChar[ch] = (epsByChar[ch] || 0) + 1; }
  }
  const notes = Object.values(m.affinity || {}).reduce((a, x) => a + ((x && x.notes) || []).length, 0);
  const maxAffinity = Math.max(1, ...Object.values(m.affinity || {}).map((x) => num(x && x.level, 1)));
  const ts = num(sm.endedAt, num(now));
  const hour = new Date(ts).getHours();
  return {
    state, m, sm, now, turns, kanji: kanji.size, stable30: stable30.size, wordsSeen, eps, epsByChar, notes, maxAffinity, hour,
    rowDone: rowDone(ROWS_H), hira: allDone(ROWS_H), kata: allDone(ROWS_K),
    hasSummary: !!summary,
  };
}

const T = (id, emoji, title, desc, test, secret = false) => ({ meta: { id, title, desc, emoji, secret }, test });

const DEFS = [
  // --- primeros pasos
  T('primer-turno', '🧾', 'Primer ticket', 'Cerraste tu primer turno en el ヨルマート.', (c) => c.turns >= 1),
  T('primer-encargo', '📝', 'Manos a la obra', 'Completaste tu primer encargo del día.', (c) => c.m.stats.questsDone >= 1),
  T('tablero-limpio', '✅', 'Tablero limpio', 'Dejaste los tres encargos de un día listos.', (c) => c.m.stats.questBonuses >= 1),
  T('primera-compra', '🛍️', 'Primera compra', 'Compraste algo para el local.', (c) => c.m.stats.purchases >= 1),
  T('meta-cumplida', '🎯', 'Meta del día', 'Cumpliste tu meta diaria de turnos.', (c) => Object.values(c.m.days).some((d) => d && d.goalMet)),
  T('primera-nota', '💌', 'Nota en el vuelto', 'Un habitual te dejó una nota con el vuelto.', (c) => c.notes >= 1),
  T('caja-llena', '💴', 'Caja llena', 'Juntaste ¥1000 en total.', (c) => c.m.yenTotal >= 1000),
  // --- constancia
  T('racha-3', '🔥', 'Tres noches', 'Tres noches seguidas atendiendo.', (c) => c.m.streak.best >= 3),
  T('racha-7', '🏮', 'Una semana en el local', 'Siete noches seguidas.', (c) => c.m.streak.best >= 7),
  T('racha-14', '🌙', 'Dos semanas', 'Catorce noches seguidas.', (c) => c.m.streak.best >= 14),
  T('racha-30', '🌕', 'Un mes de turnos', 'Treinta noches seguidas.', (c) => c.m.streak.best >= 30),
  T('racha-100', '🏯', 'Cien noches', 'Cien noches seguidas. Ya sos parte del barrio.', (c) => c.m.streak.best >= 100),
  T('turnos-10', '🕐', 'Diez turnos', 'Diez turnos cerrados.', (c) => c.turns >= 10),
  T('turnos-50', '🕑', 'Cincuenta turnos', 'Cincuenta turnos cerrados.', (c) => c.turns >= 50),
  T('turnos-100', '🕛', 'Cien turnos', 'Cien turnos cerrados.', (c) => c.turns >= 100),
  T('semana-completa', '📅', 'Semana completa', 'Jugaste los siete días de una misma semana.', (c) => {
    const byWeek = {};
    for (const [k, d] of Object.entries(c.m.days)) {
      if (!d || !(d.turns > 0)) continue;
      const [y, mo, da] = k.split('-').map(Number);
      const dt = new Date(Date.UTC(y, mo - 1, da));
      const mon = Math.round(dt.getTime() / 86400000) - ((dt.getUTCDay() + 6) % 7);
      byWeek[mon] = (byWeek[mon] || 0) + 1;
    }
    return Object.values(byWeek).some((n) => n >= 7);
  }),
  // --- dominio
  T('fila-kana', 'あ', 'Primera fila', 'Dominaste una fila completa de kana.', (c) => c.rowDone),
  T('hiragana-completo', 'ひ', 'Todo el hiragana', 'Dominaste los 46 hiragana.', (c) => c.hira),
  T('katakana-completo', 'カ', 'Todo el katakana', 'Dominaste los 46 katakana.', (c) => c.kata),
  T('primer-kanji', '字', 'Primer kanji', 'Un kanji ya es tuyo.', (c) => c.kanji >= 1),
  T('kanji-10', '十', 'Diez kanji', 'Diez kanji afianzados.', (c) => c.kanji >= 10),
  T('kanji-50', '五', 'Cincuenta kanji', 'Cincuenta kanji afianzados.', (c) => c.kanji >= 50),
  T('sin-furigana', '👀', 'Sin ayuda', 'Leíste una palabra sin furigana por primera vez.', (c) => (c.m.flags.furiganaSeen || []).length >= 1 || (Array.isArray(c.sm.furiganaDropped) && c.sm.furiganaDropped.length >= 1)),
  T('palabras-100', '🏷️', 'Cien etiquetas', 'Viste cien palabras distintas.', (c) => c.wordsSeen >= 100),
  T('afianzados-10', '🧊', 'Memoria de hierro', 'Diez ítems con estabilidad de más de 30 días.', (c) => c.stable30 >= 10),
  T('afianzados-50', '🏔️', 'Memoria de montaña', 'Cincuenta ítems con estabilidad de más de 30 días.', (c) => c.stable30 >= 50),
  // --- historias
  T('episodio-1', '📖', 'Primer episodio', 'Leíste tu primer episodio de un habitual.', (c) => c.eps >= 1),
  T('episodio-5', '📚', 'Cinco episodios', 'Cinco episodios leídos.', (c) => c.eps >= 5),
  T('episodio-15', '🎞️', 'Maratón de episodios', 'Quince episodios leídos.', (c) => c.eps >= 15),
  T('tres-habituales', '👥', 'Conocés al barrio', 'Leíste episodios de tres habituales distintos.', (c) => Object.keys(c.epsByChar).length >= 3),
  T('fan-de-uno', '⭐', 'Cliente fiel', 'Tres episodios del mismo habitual.', (c) => Object.values(c.epsByChar).some((n) => n >= 3)),
  T('notas-5', '🗒️', 'Coleccionista de notas', 'Cinco notas en el vuelto.', (c) => c.notes >= 5),
  T('amistad-nivel-3', '🤝', 'Ya se saludan', 'Un habitual llegó al nivel 3 de confianza.', (c) => c.maxAffinity >= 3),
  // --- oficio
  T('turno-perfecto', '💯', 'Turno redondo', 'Un turno entero sin una sola respuesta errada.', (c) => c.hasSummary && num(c.sm.total) >= 10 && num(c.sm.correct) >= num(c.sm.total) && num(c.sm.firstTryCorrect, num(c.sm.correct)) >= num(c.sm.total)),
  T('combo-10', '⚡', 'Diez seguidas', 'Diez respuestas seguidas en un turno.', (c) => num(c.sm.bestCombo) >= 10),
  T('combo-20', '🌩️', 'Veinte seguidas', 'Veinte respuestas seguidas en un turno.', (c) => num(c.sm.bestCombo) >= 20),
  T('mano-firme', '✍️', 'Mano firme', 'Un turno con ocho o más ejercicios de escribir y todo bien.', (c) => num(c.sm.production) >= 8 && num(c.sm.total) > 0 && num(c.sm.accuracy, num(c.sm.correct) / num(c.sm.total)) >= 1),
  T('turno-largo', '🧳', 'Turno largo', 'Un turno de veinte ejercicios o más.', (c) => num(c.sm.total) >= 20),
  T('muchos-repasos', '🏷️', 'Reponedor', 'Repasaste quince productos al 半額 en un solo turno.', (c) => num(c.sm.reviews) >= 15),
  T('tres-turnos-hoy', '🌃', 'Noche movida', 'Tres turnos en un mismo día.', (c) => Object.values(c.m.days).some((d) => d && d.turns >= 3)),
  // --- secretos
  T('trasnoche', '🦉', 'Hora de los búhos', 'Cerraste un turno entre las 03:00 y las 04:00.', (c) => c.hasSummary && c.hour === 3, true),
  T('delantal-guardado', '🧺', 'Te guardamos el delantal', 'Volviste después de una semana o más. El local te esperaba.', (c) => c.hasSummary && num(c.m.stats.returnGap) >= 7 && num(c.sm.total) > 0, true),
  T('con-las-unas', '🩹', 'Salvado por un pelo', 'Recuperaste una racha con yenes.', (c) => c.m.stats.repairs >= 1, true),
  T('ultimo-tren', '🚃', 'El último tren', 'Cerraste un turno pasada la medianoche.', (c) => c.hasSummary && c.hour === 0, true),
  T('coleccion-completa', '🐱', 'Local de película', 'Tenés un letrero, un felpudo, un gato y una guirnalda en el local.', (c) => ['neon-', 'felpudo-', 'gato-', 'guirnalda-'].every((p) => c.m.shop.owned.some((id) => id.startsWith(p))), true),
];

export const TICKETS = DEFS.map((d) => d.meta);

/** Unlocks every ticket whose condition now holds. Each unlocks once. -> { state, events } */
export function checkTickets(state, content, summary, now) {
  const s = prep(state, now);
  const ctx = makeCtx(s, content, summary, now);
  const events = [];
  for (const d of DEFS) {
    if (s.meta.tickets[d.meta.id]) continue;
    let ok = false;
    try { ok = !!d.test(ctx); } catch { ok = false; }
    if (ok) {
      s.meta.tickets[d.meta.id] = now;
      events.push({ type: 'ticket', id: d.meta.id, title: d.meta.title, emoji: d.meta.emoji, desc: d.meta.desc, secret: d.meta.secret });
    }
  }
  return { state: s, events };
}
