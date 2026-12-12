// Libreta: the player's collection. Tabs: Palabras · Kanji · Gramática · Tickets raros · Notas · Números.
// Lists render in chunks (up to ~1,500 words), strength comes from FSRS retrievability, nothing is invented.
import { retrievability } from '../core/srs.js';
import { sentenceUsable } from '../core/content.js';
import { streakView, weekStats, calendar } from '../core/progress.js';
import { TICKETS } from '../core/tickets.js';
import { levelFor, affinityProgress, LEVEL_AT } from '../core/affinity.js';
import { toHiragana, kanaToRomaji } from '../core/kana.js';
import { dayKey, gameDay, DAY_MS } from '../core/dates.js';
import { h, clear, storefront, avatar, charName, fmt, rubyNodes, renderSentence, stripWave, closeGloss } from './dom.js';
import { posLabel } from '../ex/common.js';
import { strokeButton } from './trazos.js';
import { hashQuery, setHashQuery, fmtDate, plural, put } from './meta-util.js';

const TABS = [
  { id: 'palabras', label: 'Palabras', type: 'vocab' },
  { id: 'kanji', label: 'Kanji', type: 'kanji' },
  { id: 'gramatica', label: 'Gramática', type: 'grammar' },
  { id: 'tickets', label: 'Tickets raros' },
  { id: 'notas', label: 'Notas' },
  { id: 'numeros', label: 'Números' },
];
const CHUNK = 60;
const WEAK_BELOW = 0.7;
const FIRM_DAYS = 30; // the game's own bar for "afianzado" (tickets.js)

// ------------------------------------------------------------------ strength
/** { level 0..4, label, weak, seeded, card } from the item's recognition card. */
export function strengthOf(app, id, now) {
  const card = app.state.cards[id + '|r'];
  if (!card || card.state === 'new') return { level: 0, label: 'Recién vista', weak: false, seeded: false, card: card || null, r: null };
  const r = retrievability(card, now);
  const level = r >= 0.95 ? 4 : r >= 0.85 ? 3 : r >= WEAK_BELOW ? 2 : 1;
  const label = ['', 'Floja: toca repasarla', 'Se está afirmando', 'Firme', 'Muy firme'][level];
  return { level, label, weak: !!card.leech || r < WEAK_BELOW, seeded: !!card.seeded, card, r };
}

function meter(s) {
  return h('span.lb-str', { dataset: { lv: String(s.level) }, role: 'img', 'aria-label': `Fuerza: ${s.label}` },
    h('i'), h('i'), h('i'), h('i'));
}

// ------------------------------------------------------------------ search
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
const blobCache = new Map();
function blobOf(it) {
  let b = blobCache.get(it.id);
  if (b) return b;
  const reading = stripWave(it.reading || '');
  const parts = [stripWave(it.form), reading, toHiragana(reading), kanaToRomaji(toHiragana(reading)), ...(it.es || []), it.title || '', it.meaning || '',
    ...(it.on || []), ...(it.kun || [])];
  b = norm(parts.join(' ')) + ' ' + toHiragana(parts.join(' '));
  blobCache.set(it.id, b);
  return b;
}
function matches(it, q) {
  if (!q) return true;
  const b = blobOf(it);
  return q.split(/\s+/).every((w) => b.includes(norm(w)) || b.includes(toHiragana(w)));
}

// ------------------------------------------------------------------ item detail (sheet)
function exampleBlock(app, ids) {
  const c = app.content;
  const usable = (ids || []).map((id) => c.sentences[id]).filter((s) => s && sentenceUsable(s, app.state.seen)).slice(0, 2);
  if (!usable.length) return null;
  return h('div.lb-det__ex', h('p.lb-det__label', usable.length > 1 ? 'Ejemplos que ya podés leer' : 'Un ejemplo que ya podés leer'),
    usable.map((s) => h('div.nb-ex', renderSentence(s, { cls: 'nb-ex__jp' }), h('p.nb-ex__es', s.es))));
}

function strengthBlock(app, it, now) {
  const s = strengthOf(app, it.id, now);
  const card = s.card;
  const lines = [h('span', s.label)];
  if (card && card.state !== 'new') {
    if (s.seeded) lines.push(h('span.soft', 'La diste por sabida: la vamos a verificar de a poco.'));
    else if (card.s >= 1) lines.push(h('span.soft', `Te dura unos ${Math.round(card.s)} ${plural(Math.round(card.s), 'día', 'días')} sin repasarla.`));
    if (card.due) lines.push(h('span.soft', card.due <= now ? 'Está al 半額: la vas a repasar en el próximo turno.' : `Próximo repaso: ${fmtDate(card.due)}.`));
  } else lines.push(h('span.soft', 'Todavía no la repasaste: aparece en tus próximos turnos.'));
  return h('div.lb-det__str', meter(s), h('div.lb-det__strtxt', lines));
}

function openItem(app, it, now) {
  const c = app.content;
  const body = h('div.lb-det', { dataset: { id: it.id } });
  let title;
  if (it.type === 'vocab') {
    title = h('span', { lang: 'ja' }, rubyNodes(stripWave(it.jp), stripWave(it.kana)));
    put(body, h('p.lb-det__es', (it.es || []).join(' · ')), h('p.lb-det__meta', posLabel(it.pos) || '', ` · noche ${it.n}`),
      it.note ? h('p.lb-det__note', it.note) : null, strengthBlock(app, it, now), exampleBlock(app, c.sentencesByVocab[it.id]));
    const ks = [...it.jp].map((ch) => c.items['j:' + ch]).filter((k) => k && app.state.seen[k.id]);
    if (ks.length) put(body, h('p.lb-det__label', 'Kanji que lo forman'), h('div.lb-det__chips', ks.map((k) => h('span.lb-chip', h('span', { lang: 'ja' }, k.ch), ' ', (k.es || [])[0]))));
  } else if (it.type === 'kanji') {
    title = h('span.lb-det__glyph', { lang: 'ja' }, it.ch);
    const words = (c.kanjiWords[it.id] || []).filter((w) => app.state.seen[w.id]);
    put(body, h('p.lb-det__es', (it.es || []).join(' · ')),
      h('p.lb-det__readings', { lang: 'ja' }, it.on && it.on.length ? h('span', h('small', 'on '), it.on.join('・'), '  ') : null, it.kun && it.kun.length ? h('span', h('small', 'kun '), it.kun.join('・')) : null),
      it.mn ? h('aside.postit', h('p.postit__from', { lang: 'ja' }, '店長より'), h('p.postit__body', it.mn)) : null,
      (it.parts || []).length > 1 ? h('p.lb-det__meta', 'Partes: ', it.parts.map((p, i) => h('span', i ? ' + ' : '', h('span', { lang: 'ja' }, p.p), ` (${p.es})`))) : null,
      h('div.lb-det__trazos', strokeButton(app, it.ch, { label: (it.es || []).join(', ') })),
      strengthBlock(app, it, now),
      words.length ? h('div', h('p.lb-det__label', 'También aparece en'),
        h('ul.nb-words', words.slice(0, 12).map((w) => h('li.nb-word', h('span.nb-word__jp', { lang: 'ja' }, rubyNodes(stripWave(w.jp), stripWave(w.kana))), h('span.nb-word__es', w.es))))) : null);
  } else {
    title = h('span', { lang: 'ja' }, it.title);
    put(body, it.pattern ? h('p.gram__pattern', { lang: 'ja' }, it.pattern) : null, h('p.gram__explain', it.explain || ''),
      it.contrast ? h('p.gram__contrast', h('b', 'Ojo: '), it.contrast) : null, strengthBlock(app, it, now), exampleBlock(app, (c.sentencesByGrammar[it.id] || []).slice(0, 6)));
  }
  const card = app.state.cards[it.id + '|r'];
  if (card && card.leech) body.prepend(h('aside.postit', h('p.postit__from', { lang: 'ja' }, '店長より'), h('p.postit__body', 'Esta te cuesta. Vale la pena mirarla con calma antes del próximo turno.')));
  closeGloss();
  app.sheet({ title, body, actions: [{ id: 'close', label: 'Cerrar', kind: 'secondary' }] });
}

// ------------------------------------------------------------------ collection tabs
function itemRow(app, it, now, onOpen) {
  const s = strengthOf(app, it.id, now);
  let main;
  if (it.type === 'vocab') main = [h('span.lb-row__jp', { lang: 'ja' }, rubyNodes(stripWave(it.jp), stripWave(it.kana))), h('span.lb-row__es', (it.es || []).join(', '))];
  else if (it.type === 'kanji') main = [h('span.lb-row__jp.lb-row__jp--kanji', { lang: 'ja' }, it.ch), h('span.lb-row__es', (it.es || []).join(', '), h('small.lb-row__rd', { lang: 'ja' }, ' · ', [...(it.on || []).slice(0, 1), ...(it.kun || []).slice(0, 1)].join('・')))];
  else main = [h('span.lb-row__jp.lb-row__jp--gram', { lang: 'ja' }, it.title), h('span.lb-row__es', it.pattern ? h('span', { lang: 'ja' }, it.pattern) : '')];
  return h('button.lb-row', { class: s.weak ? 'is-weak' : '', 'aria-label': `${it.form}: ${(it.es || [it.meaning]).join(', ')}. ${s.label}.`, on: { click: () => onOpen(it) } },
    h('span.lb-row__main', main), meter(s));
}

function collectionTab(app, tab, panel, state) {
  const c = app.content;
  const now = app.now();
  const all = (c.itemsByType[tab.type] || []).filter((it) => app.state.seen[it.id]);
  const total = (c.itemsByType[tab.type] || []).length;
  const noun = { vocab: ['palabra', 'palabras'], kanji: ['kanji', 'kanji'], grammar: ['punto de gramática', 'puntos de gramática'] }[tab.type];
  if (!all.length) {
    panel.append(h('div.lb-empty', h('p.lb-empty__icon', { 'aria-hidden': 'true' }, tab.type === 'kanji' ? '字' : tab.type === 'grammar' ? '文' : '語'),
      h('h2', tab.type === 'vocab' ? 'Tu libreta está en blanco' : tab.type === 'kanji' ? 'Todavía no anotaste ningún kanji' : 'Acá va tu manual de gramática'),
      h('p', tab.type === 'vocab' ? 'Cada palabra que 店長 te muestre en un turno se anota acá, con su lectura, su significado y un ejemplo.'
        : tab.type === 'kanji' ? 'Los kanji llegan después de las primeras noches, siempre dentro de palabras que ya conocés.'
          : 'Cada vez que aparezca un punto de gramática nuevo queda guardado con su explicación completa y ejemplos.'),
      h('p.small.soft', `Hay ${fmt(total)} ${total === 1 ? noun[0] : noun[1]} esperándote en el curso.`),
      h('a.btn.btn--primary', { href: '#/turno' }, 'Abrir el turno')));
    return;
  }
  const weakCount = all.filter((it) => strengthOf(app, it.id, now).weak).length;
  const input = h('input.lb-search', { type: 'search', placeholder: 'Buscar en japonés, lectura o español', 'aria-label': 'Buscar', value: state.q || '', autocomplete: 'off', spellcheck: 'false', lang: 'es' });
  const weakBtn = h('button.chip.lb-weak', { 'aria-pressed': String(!!state.weak), class: state.weak ? 'is-on' : '', on: { click: () => { state.weak = !state.weak; weakBtn.setAttribute('aria-pressed', String(state.weak)); weakBtn.classList.toggle('is-on', state.weak); refresh(); } } },
    '⚠️ Flojas', h('span.chip__label', String(weakCount)));
  const count = h('p.lb-count', { 'aria-live': 'polite' });
  const list = h('div.lb-list');
  const more = h('button.btn.btn--secondary.btn--block.lb-more', { on: { click: () => draw() } }, 'Mostrar más');
  panel.append(h('div.lb-tools', input, weakBtn), count, list, more);
  let filtered = [];
  let shown = 0;
  let io = null;
  function refresh() {
    state.q = input.value;
    const q = state.q.trim();
    filtered = all.filter((it) => matches(it, q) && (!state.weak || strengthOf(app, it.id, now).weak));
    clear(list); shown = 0;
    count.textContent = `${fmt(filtered.length)} ${filtered.length === 1 ? noun[0] : noun[1]}${filtered.length !== all.length ? ` de ${fmt(all.length)}` : ''} · ${fmt(total)} en el curso`;
    if (!filtered.length) {
      list.append(h('p.lb-none', state.weak && !q ? '¡Ninguna floja por ahora! Todo lo que anotaste está firme.' : 'No encontré nada con eso. Probá con la lectura en kana o con una palabra en español.'));
    }
    draw();
  }
  function draw() {
    const next = filtered.slice(shown, shown + CHUNK);
    const frag = document.createDocumentFragment();
    for (const it of next) frag.append(itemRow(app, it, now, (x) => openItem(app, x, now)));
    list.append(frag);
    shown += next.length;
    more.classList.toggle('is-hidden', shown >= filtered.length);
    more.textContent = `Mostrar más (${fmt(filtered.length - shown)})`;
  }
  let timer = null;
  input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(refresh, 120); });
  if ('IntersectionObserver' in window) {
    io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting) && shown < filtered.length) draw(); }, { rootMargin: '300px' });
    io.observe(more);
  }
  refresh();
  return () => { if (io) io.disconnect(); clearTimeout(timer); };
}

// ------------------------------------------------------------------ rare tickets
function ticketsTab(app, panel) {
  const got = app.state.meta.tickets || {};
  const earned = TICKETS.filter((t) => got[t.id]).sort((a, b) => got[b.id] - got[a.id]);
  const rest = TICKETS.filter((t) => !got[t.id]);
  panel.append(h('p.lb-count', `${earned.length} de ${TICKETS.length} tickets raros`));
  if (!earned.length) panel.append(h('p.lb-lead', 'Todavía no tenés ninguno. Los tickets raros se imprimen solos cuando hacés algo especial en el local: acá abajo ves qué hay por conseguir.'));
  const card = (t, has) => h('div.rare-ticket', { class: has ? 'is-earned' : 'is-locked', dataset: { ticket: t.id } },
    h('span.rare-ticket__icon', { 'aria-hidden': 'true' }, has || !t.secret ? t.emoji : '❓'),
    h('div', h('p.rare-ticket__eyebrow', has ? 'Ticket raro' : t.secret ? 'Ticket secreto' : 'Por conseguir'),
      h('p.rare-ticket__title', has || !t.secret ? t.title : '¿Qué será?'),
      h('p.rare-ticket__desc', has || !t.secret ? t.desc : 'Se descubre solo, jugando.'),
      has ? h('p.rare-ticket__no', `Conseguido el ${fmtDate(got[t.id])}`) : null));
  panel.append(h('div.lb-tickets', earned.map((t) => card(t, true)), rest.map((t) => card(t, false))));
}

// ------------------------------------------------------------------ notes in the change
function notesTab(app, panel) {
  const c = app.content;
  const aff = app.state.meta.affinity || {};
  const ids = Object.keys(aff).filter((id) => aff[id] && (aff[id].points > 0 || (aff[id].notes || []).length) && c.characters[id]);
  const total = ids.reduce((n, id) => n + (aff[id].notes || []).length, 0);
  if (!ids.length) {
    panel.append(h('div.lb-empty', h('p.lb-empty__icon', { 'aria-hidden': 'true' }, '✉️'), h('h2', 'Todavía nadie te dejó una nota'),
      h('p', 'Cuando un habitual te tome confianza, te deja una nota junto al vuelto, escrita con palabras que ya sabés. Se ganan atendiéndolos bien y leyendo sus episodios.'),
      h('a.btn.btn--primary', { href: '#/turno' }, 'Abrir el turno')));
    return;
  }
  panel.append(h('p.lb-count', `${total} ${plural(total, 'nota guardada', 'notas guardadas')}`));
  for (const id of ids.sort((a, b) => (aff[b].points || 0) - (aff[a].points || 0))) {
    const e = aff[id];
    const ap = affinityProgress(e);
    const lvl = levelFor(e.points || 0);
    const notes = (e.notes || []).slice().reverse();
    panel.append(h('section.lb-char', { dataset: { char: id } },
      h('div.lb-char__head', avatar(id), h('div.lb-char__who',
        h('h3', { lang: 'ja' }, charName(id, { short: true })),
        h('p.small.soft', `Confianza: nivel ${lvl} de ${LEVEL_AT.length}`, ap.needed ? ` · te faltan ${ap.needed} ${plural(ap.needed, 'punto', 'puntos')} para el siguiente` : ' · lo más alto'),
        h('div.segbar.segbar--slim', { role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(Math.round(ap.progress * 100)) },
          Array.from({ length: 10 }, (_, i) => h('i', { class: i < Math.round(ap.progress * 10) ? 'is-done' : '' }))))),
      notes.length ? h('div.lb-notes', notes.map((sid) => {
        const s = c.sentences[sid];
        if (!s) return null;
        const ch = c.characters[id];
        return h('div.change-note', h('p.change-note__from', 'Nota en el vuelto'), h('p.change-note__es', s.es),
          h('p.change-note__jp', renderSentence(s, { tag: 'span', tappable: false })),
          h('p.change-note__sign', { lang: 'ja' }, '― ' + ((ch && ch.name) || '').replace(/さん|くん|（.*?）/g, '')), h('span.coin', { 'aria-hidden': 'true' }, '¥'));
      })) : h('p.lb-none', e.pending ? 'Tiene una nota para vos, pero necesita que sepas unas palabras más para escribirla.' : 'Todavía no te dejó ninguna nota.')));
  }
}

// ------------------------------------------------------------------ numbers
function numbersTab(app, panel) {
  const st = app.state;
  const c = app.content;
  const now = app.now();
  const sv = streakView(st, now);
  const ws = weekStats(st, now);
  const days = st.meta.days || {};

  // streak
  panel.append(h('section.lb-sec', h('h2.section-title', 'Tu racha'),
    h('div.lb-big', h('div.lb-big__n', String(sv.count), h('small', sv.count === 1 ? ' día' : ' días')),
      h('p.small.soft', sv.best > sv.count ? `Tu récord: ${sv.best} días.` : sv.count ? 'Es tu mejor racha hasta ahora.' : 'La racha arranca con el primer turno.'),
      h('p.small.soft', `${sv.francos} ${plural(sv.francos, 'franco', 'francos')} guardado${sv.francos === 1 ? '' : 's'}.`))));

  // calendar: last 8 weeks, weeks start on Monday
  const cells = new Map();
  for (const m of calendar(st, 3, now)) for (const d of m.days) cells.set(d.key, d);
  const today = gameDay(now);
  const dow = (today + 3) % 7; // 1970-01-01 was a Thursday; Monday = 0
  const monday = today - dow;
  const WEEKS = 8;
  const keyOf = (n) => new Date(n * DAY_MS).toISOString().slice(0, 10);
  const grid = h('div.heat-grid');
  for (let w = WEEKS - 1; w >= 0; w--) {
    for (let d = 0; d < 7; d++) {
      const n = monday - w * 7 + d;
      const cell = cells.get(keyOf(n));
      const future = n > today;
      grid.append(h('span.heat', { dataset: { level: cell ? String(cell.level) : '0' }, class: (n === today ? 'is-today ' : '') + (future ? 'is-empty' : ''),
        title: future ? '' : `${keyOf(n)}: ${cell ? cell.turns : 0} ${plural(cell ? cell.turns : 0, 'turno', 'turnos')}${cell && cell.franco ? ' (franco)' : ''}`,
        'aria-hidden': 'true' }, !future && cell && cell.franco ? '🛋' : ''));
    }
  }
  const played = [...cells.values()].filter((x) => x.turns > 0 && x.key >= keyOf(monday - (WEEKS - 1) * 7)).length;
  panel.append(h('section.lb-sec', h('h2.section-title', 'Las últimas semanas'),
    h('div.heat-head', ['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((x) => h('span', x))), grid,
    h('p.small.soft', `${played} ${plural(played, 'día jugado', 'días jugados')} en las últimas ${WEEKS} semanas. Más oscuro, más turnos ese día.`)));

  // this week vs best week
  const tw = ws.thisWeek;
  const bw = ws.bestWeek;
  const rows = [['Días jugados', tw.daysPlayed, bw.daysPlayed, 7], ['Turnos', tw.turns, bw.turns, Math.max(tw.turns, bw.turns, 1)], ['Cosas nuevas', tw.newItems, bw.newItems, Math.max(tw.newItems, bw.newItems, 1)]];
  panel.append(h('section.lb-sec', h('h2.section-title', 'Esta semana, contra tu mejor semana'),
    bw.daysPlayed ? h('div.lb-vs', rows.map(([label, a, b, max]) => h('div.lb-vs__row',
      h('span.lb-vs__label', label),
      h('div.lb-vs__bars', h('div.lb-vs__bar.is-now', { style: { '--w': Math.round((a / max) * 100) + '%' } }, h('b', String(a)), h('small', 'esta')),
        h('div.lb-vs__bar.is-best', { style: { '--w': Math.round((b / max) * 100) + '%' } }, h('b', String(b)), h('small', 'mejor'))))))
      : h('p.small.soft', 'Todavía no hay una semana para comparar. Con tu primer turno empieza la tuya.'),
    bw.daysPlayed ? h('p.small.soft', ws.isBest ? '¡Esta es tu mejor semana hasta ahora!' : tw.daysPlayed ? 'Siempre contra vos mismo: nadie más en la tabla.' : 'Todavía no jugaste esta semana. Un turno y la tabla se mueve.') : null));

  // learned by type
  const seenBy = { kana: 0, vocab: 0, kanji: 0, grammar: 0 };
  const firm = { kana: 0, vocab: 0, kanji: 0, grammar: 0 };
  for (const id of Object.keys(st.seen)) {
    const it = c.items[id];
    if (!it || seenBy[it.type] === undefined) continue;
    seenBy[it.type]++;
    const card = st.cards[id + '|r'];
    if (card && card.state === 'review' && card.s > FIRM_DAYS) firm[it.type]++;
  }
  const label = { kana: 'Kana', vocab: 'Palabras', kanji: 'Kanji', grammar: 'Gramática' };
  panel.append(h('section.lb-sec', h('h2.section-title', 'Lo que ya anotaste'),
    h('div.lb-learn', Object.keys(label).map((k) => {
      const tot = (c.itemsByType[k] || []).length;
      return h('div.lb-learn__row', h('span.lb-learn__label', label[k]),
        h('div.lb-learn__bar', { role: 'img', 'aria-label': `${seenBy[k]} de ${tot}` }, h('i', { style: { width: (tot ? (seenBy[k] / tot) * 100 : 0) + '%' } }), h('i.is-firm', { style: { width: (tot ? (firm[k] / tot) * 100 : 0) + '%' } })),
        h('span.lb-learn__n', `${fmt(seenBy[k])} / ${fmt(tot)}`));
    })),
    h('p.small.soft', `La franja oscura son las que ya te duran más de ${FIRM_DAYS} días sin repasar.`)));

  // accuracy
  let ok = 0; let tot = 0; let ok14 = 0; let tot14 = 0;
  const cut = keyOf(today - 13);
  for (const [k, d] of Object.entries(days)) {
    ok += d.correct || 0; tot += d.total || 0;
    if (k >= cut) { ok14 += d.correct || 0; tot14 += d.total || 0; }
  }
  panel.append(h('section.lb-sec', h('h2.section-title', 'Aciertos'),
    tot ? h('div.lb-acc', h('div.lb-big__n', `${Math.round((ok / tot) * 100)}`, h('small', ' %')), h('p.small.soft', `${fmt(ok)} bien de ${fmt(tot)} respuestas en total.`),
      tot14 ? h('p.small.soft', `Últimas dos semanas: ${Math.round((ok14 / tot14) * 100)} % (${fmt(tot14)} respuestas).`) : null)
      : h('p.small.soft', 'Todavía no hay respuestas para medir.')));

  // forecast
  const buckets = new Array(7).fill(0);
  let seeded = 0;
  for (const [id, card] of Object.entries(st.cards)) {
    if (card.state === 'new' || !c.items[id.split('|')[0]]) continue;
    if (card.pausedUntil > now) continue;
    if (card.seeded) { seeded++; continue; }
    const d = Math.min(Math.max(0, gameDay(card.due) - today), 99);
    if (d < 7) buckets[d]++;
  }
  const max = Math.max(1, ...buckets);
  const names = ['Hoy', 'Mañ.', ...Array.from({ length: 5 }, (_, i) => ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'][(new Date(Date.UTC(1970, 0, 1 + today + i + 2)).getUTCDay())])];
  const sum = buckets.reduce((a, b) => a + b, 0);
  panel.append(h('section.lb-sec', h('h2.section-title', 'Repasos que vienen'),
    sum ? h('div.lb-fc', buckets.map((n, i) => h('div.lb-fc__col', h('span.lb-fc__n', String(n)), h('div.lb-fc__bar', h('i', { style: { height: Math.max(n ? 6 : 2, (n / max) * 100) + '%' } })), h('span.lb-fc__d', names[i]))))
      : h('p.small.soft', 'No tenés repasos programados para esta semana. Cuando aprendas cosas nuevas, acá se ve cuándo vuelven.'),
    h('p.small.soft', sum ? `${fmt(sum)} ${plural(sum, 'repaso', 'repasos')} en los próximos 7 días (hoy incluye los atrasados).` : ''),
    seeded ? h('p.small.soft', `Además, ${fmt(seeded)} ${plural(seeded, 'cosa que diste', 'cosas que diste')} por sabida${seeded === 1 ? '' : 's'} se verifica${seeded === 1 ? '' : 'n'} de a pocos, unos cuantos por turno.`) : null));
}

// ------------------------------------------------------------------ screen
export const libretaScreen = {
  id: 'libreta',
  path: 'libreta',
  nav: { label: 'Libreta', icon: '🔖', order: 40 },
  mount(view, app) {
    const q = hashQuery();
    let active = TABS.find((t) => t.id === q.get('tab')) || TABS[0];
    const header = storefront({ time: '22:00', label: 'Libreta' });
    const main = h('main.screen.lb');
    const panel = h('div.lb-panel', { role: 'tabpanel' });
    const tabs = h('div.tabs.lb-tabs', { role: 'tablist', 'aria-label': 'Secciones de la libreta' });
    view.root.append(header, main);
    main.append(h('h1', 'Libreta'), tabs, panel);
    const states = {};
    let cleanup = null;
    const buttons = TABS.map((t) => {
      const b = h('button.tab', { role: 'tab', id: 'tab-' + t.id, 'aria-selected': String(t === active), tabindex: t === active ? '0' : '-1', dataset: { tab: t.id },
        on: { click: () => select(t, true), keydown: (e) => {
          const i = TABS.indexOf(t);
          const j = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? TABS.length - 1 : -1;
          if (j >= 0) { e.preventDefault(); const k = (j + TABS.length) % TABS.length; select(TABS[k], true); buttons[k].focus(); }
        } } }, t.label);
      tabs.append(b);
      return b;
    });
    function select(t, push) {
      active = t;
      buttons.forEach((b, i) => { const on = TABS[i] === t; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; });
      panel.setAttribute('aria-labelledby', 'tab-' + t.id);
      if (cleanup) { cleanup(); cleanup = null; }
      clear(panel);
      closeGloss();
      if (push) { const p = new URLSearchParams(); p.set('tab', t.id); setHashQuery('libreta', p); }
      states[t.id] = states[t.id] || {};
      if (t.type) cleanup = collectionTab(app, t, panel, states[t.id]);
      else if (t.id === 'tickets') ticketsTab(app, panel);
      else if (t.id === 'notas') notesTab(app, panel);
      else numbersTab(app, panel);
      const sel = buttons[TABS.indexOf(t)];
      try { sel.scrollIntoView({ block: 'nearest', inline: 'center' }); } catch { /* ignore */ }
    }
    select(active, false);
    return () => { if (cleanup) cleanup(); };
  },
};

export default libretaScreen;
