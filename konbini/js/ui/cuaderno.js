// Cuaderno de turnos: the course as the store's shift notebook. A list of nights in three sections,
// and one page per night (what it teaches, the grammar reference, progress, the episode to re-read).
import { unitStatus } from '../core/engine.js';
import { rankFor } from '../core/progress.js';
import { readingStatus } from '../core/reading.js';
import { h, storefront, avatar, charName, fmt, rubyNodes, renderSentence, stripWave, closeGloss } from './dom.js';
import { cartelCard } from './carteles.js';
import { agendaLink } from './install.js';
import { hashQuery, SECTIONS, sectionOf, plural, backLink } from './meta-util.js';

const STATE_TEXT = { locked: 'Cerrada', available: 'Empezar', progress: 'En curso', done: 'Hecha', stub: 'Próximamente' };

function nightKey(status, unit) {
  return unit.stub ? 'stub' : status;
}

function statusMap(app) {
  const m = new Map();
  for (const s of unitStatus(app.state, app.content)) m.set(s.unit, s);
  return m;
}

// ------------------------------------------------------------------ list
function nightRow(app, u, st) {
  const key = nightKey(st.status, u);
  const frontier = !u.stub && (st.status === 'available' || st.status === 'progress');
  const rec = app.state.units[u.id] || {};
  const pct = st.total ? st.introduced / st.total : 0;
  let end;
  if (u.stub) end = h('span.night__state', h('span', 'próximamente'));
  else if (st.status === 'done') {
    const readDone = !!(u.reading && app.state.readings && app.state.readings[u.id]);
    end = h('span.night__state', h('span.night__done', { 'aria-label': 'Hecha' }, '済'), rec.testedOut && !rec.completedAt ? h('span', 'rendida') : null,
      readDone ? h('span.night__rd', { title: 'Lectura larga leída' }, 'lectura ✓') : null);
  }
  else if (st.status === 'progress') end = h('span.night__state', h('span.night__go', 'Seguir'), h('span', `${st.introduced} / ${st.total}`));
  else if (st.status === 'available') end = h('span.night__state', h('span.night__go', 'Empezar'));
  else end = h('span.night__state', h('span', { 'aria-hidden': 'true' }, '🔒'));
  const bar = st.status === 'progress'
    ? h('div.segbar.segbar--slim', { role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(st.total), 'aria-valuenow': String(st.introduced), 'aria-label': 'Avance de la noche' },
      Array.from({ length: 10 }, (_, i) => h('i', { class: i < Math.round(pct * 10) ? 'is-done' : '' })))
    : null;
  const label = `Noche ${u.n}: ${u.title}. ${STATE_TEXT[key]}.${st.status === 'done' && u.reading && app.state.readings && app.state.readings[u.id] ? ' Lectura larga leída.' : ''}`;
  return h('a.night', {
    href: `#/cuaderno?noche=${u.n}`, class: `night--${st.status === 'done' ? 'done' : st.status}${u.stub ? ' night--stub' : ''}${frontier ? ' is-frontier' : ''}`,
    'aria-label': label, dataset: { n: u.n },
  }, h('span.night__num', String(u.n)), avatar(u.character, 'sm'),
  h('span.night__main', h('span.night__title', u.title),
    h('span.night__sub', h('span', { lang: 'ja' }, charName(u.character, { short: true })), u.stub ? ' · en preparación' : ''), bar),
  end);
}

function mountList(view, app) {
  const c = app.content;
  const map = statusMap(app);
  const done = [...map.values()].filter((s) => s.status === 'done').length;
  const playable = c.units.filter((u) => !u.stub).length;
  const rk = rankFor(app.state, c);
  const header = storefront({ time: '22:00', label: 'Cuaderno' });
  const main = h('main.screen.nb');
  view.root.append(header, main);
  main.append(h('div.nb-head',
    h('h1', 'Cuaderno de turnos'),
    h('p.nb-head__line', `${done} ${plural(done, 'noche hecha', 'noches hechas')} de ${playable} escritas`,
      c.units.length > playable ? h('span.soft', ` · ${c.units.length - playable} en camino`) : null),
    h('p.small.soft', `Rango: ${rk.name}. Tocá una noche para ver qué enseña y repasar la gramática.`)));
  const card = cartelCard(app);
  if (card) main.append(card);
  let frontierEl = null;
  for (const sec of SECTIONS) {
    const units = c.units.filter((u) => sectionOf(u, c) === sec.id);
    if (!units.length) continue;
    const doneHere = units.filter((u) => map.get(u.id).status === 'done').length;
    const book = h('div.notebook', { 'aria-label': sec.title });
    for (const u of units) {
      const row = nightRow(app, u, map.get(u.id));
      if (!frontierEl && row.classList.contains('is-frontier')) frontierEl = row;
      book.append(row);
    }
    main.append(h('section.nb-sec',
      h('div.nb-sec__head', h('h2.nb-sec__title', sec.title), h('span.nb-sec__count', `${doneHere} / ${units.length}`)),
      h('p.nb-sec__sub', sec.sub), book));
  }
  main.append(h('footer.nb-foot', agendaLink(app)));
  if (frontierEl && location.hash.indexOf('top') < 0) {
    requestAnimationFrame(() => { try { frontierEl.scrollIntoView({ block: 'center' }); } catch { /* ignore */ } });
  }
}

// ------------------------------------------------------------------ night page
function sentenceFor(app, sent) {
  return h('div.nb-ex', renderSentence(sent, { cls: 'nb-ex__jp' }), h('p.nb-ex__es', sent.es));
}

function grammarCard(app, g, unit) {
  const sids = (app.content.sentencesByGrammar[g.id] || []).filter((id) => app.content.sentences[id] && app.content.sentences[id].unit === unit.id).slice(0, 2);
  return h('article.gram', { dataset: { g: g.id } },
    h('h4.gram__title', { lang: 'ja' }, g.title),
    g.pattern ? h('p.gram__pattern', { lang: 'ja' }, g.pattern) : null,
    h('p.gram__explain', g.explain || ''),
    g.contrast ? h('p.gram__contrast', h('b', 'Ojo: '), g.contrast) : null,
    sids.length ? h('div.gram__ex', h('p.gram__ex-label', 'Así suena en el local'), sids.map((id) => sentenceFor(app, app.content.sentences[id]))) : null);
}

/** The night's long reading: locked until the night is done / nueva / leída X de Y (best result). */
function readingEntry(u, rd) {
  const kind = u.reading && u.reading.kind ? ` · ${u.reading.kind}` : '';
  if (!rd.open) {
    return h('p.btn.btn--secondary.btn--block.rd-entry.is-locked', { 'aria-disabled': 'true', dataset: { act: 'reading' } },
      h('span', { 'aria-hidden': 'true' }, '🔒 '), 'Lectura larga', h('span.rd-entry__state', ' · se abre al terminar la noche'));
  }
  const state = rd.done ? `leída ${rd.best} de ${rd.of}` : 'nueva';
  return h('a.btn.btn--moon.btn--block.rd-entry', { href: `#/lectura?noche=${u.n}`, dataset: { act: 'reading' }, 'aria-label': `Lectura larga${kind}: ${state}` },
    h('span', { 'aria-hidden': 'true' }, '📰 '), 'Lectura larga', h('span.rd-entry__state', { class: rd.done ? '' : 'is-new' }, ` · ${state}`));
}

function mountNight(view, app, n) {
  const c = app.content;
  const u = c.unitByN[n] || c.units.find((x) => x.n === n);
  if (!u) { app.go('#/cuaderno'); return; }
  const map = statusMap(app);
  const st = map.get(u.id);
  const rec = app.state.units[u.id] || {};
  const seen = app.state.seen || {};
  const sec = SECTIONS.find((s) => s.id === sectionOf(u, c));
  const header = storefront({ time: '22:00', label: `Noche ${u.n}` });
  const main = h('main.screen.nb.nb-page');
  view.root.append(header, main);
  const prev = c.units[c.units.indexOf(u) - 1];

  const stateText = u.stub ? 'Próximamente'
    : st.status === 'done' ? (rec.testedOut && !rec.completedAt ? 'Rendida: la diste por sabida' : 'Noche hecha')
      : st.status === 'progress' ? 'En curso' : st.status === 'available' ? 'Lista para empezar' : 'Todavía cerrada';
  const ch = c.characters[u.character];
  const hero = h('section.nb-hero',
    h('p.nb-hero__eyebrow', `Noche ${u.n} · ${sec ? sec.title : ''}`, u.level && u.level !== 'kana' ? h('span.nb-hero__lvl', u.level) : null),
    h('h1.nb-hero__title', u.title),
    h('div.nb-hero__who', avatar(u.character), h('div', h('p.nb-hero__name', { lang: 'ja' }, ch ? ch.name : ''), ch && ch.bio ? h('p.nb-hero__bio', ch.bio) : null)),
    u.intro ? h('p.nb-hero__intro', u.intro) : null,
    h('p.nb-hero__state', h('span.nb-pill', { class: `nb-pill--${nightKey(st.status, u)}` }, stateText)));
  main.append(backLink('#/cuaderno', 'Cuaderno'), hero);

  if (u.stub) {
    main.append(h('aside.postit', h('p.postit__from', { lang: 'ja' }, '店長より'),
      h('p.postit__body', 'Esta noche todavía no está escrita. Cuando la termine de acomodar, aparece sola en tu cuaderno.')));
    return;
  }
  if (st.status === 'locked') {
    main.append(h('aside.postit', h('p.postit__from', { lang: 'ja' }, '店長より'),
      h('p.postit__body', prev ? `Esta noche se abre cuando termines «${prev.title}» (noche ${prev.n}), o la rindas.` : 'Esta noche todavía está cerrada.')));
    const counts = [];
    if (u.kana && u.kana.length) counts.push(`${u.kana.length} kana`);
    if ((u.vocab || []).length) counts.push(`${u.vocab.length} palabras`);
    if ((u.kanji || []).length) counts.push(`${u.kanji.length} kanji`);
    if ((u.grammar || []).length) counts.push(`${u.grammar.length} ${plural(u.grammar.length, 'punto de gramática', 'puntos de gramática')}`);
    if (counts.length) main.append(h('p.small.soft', `Trae: ${counts.join(', ')}.`));
    return;
  }

  // progress + actions
  const total = st.total || 0;
  const intro = st.status === 'done' ? total : st.introduced;
  const actions = h('div.nb-actions');
  if (st.status === 'done') {
    if (u.dialogue && (u.dialogue.lines || []).length) actions.append(h('a.btn.btn--moon.btn--block', { href: `#/episodio?noche=${u.n}`, dataset: { act: 'episode' } }, '📖 Releer el episodio'));
  } else {
    actions.append(h('a.btn.btn--primary.btn--block', { href: '#/turno', dataset: { act: 'play' } }, st.status === 'progress' ? 'Seguir con el turno' : 'Abrir el turno'),
      h('a.btn.btn--secondary.btn--block', { href: `#/prueba?noche=${u.n}`, dataset: { act: 'testout' } }, 'Rendir la noche'),
      h('p.small.soft', 'Rendirla es una prueba de unas diez preguntas: con 85 % o más de aciertos, la noche queda hecha y lo que traía pasa a repasarse de a poco.'));
  }
  // the long reading (lectura larga): opens with the night, like the episode re-read
  const rd = readingStatus(app.state, c, u.id);
  if (rd.has) actions.append(readingEntry(u, rd));
  main.append(h('section.nb-progress',
    h('h2.section-title', 'Tu avance'),
    h('div.nb-progress__row', h('div.segbar.segbar--slim', { role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(total), 'aria-valuenow': String(intro) },
      Array.from({ length: Math.min(20, Math.max(1, total)) }, (_, i) => h('i', { class: i < Math.round(((total ? intro / total : 0)) * Math.min(20, Math.max(1, total))) ? 'is-done' : '' }))),
    h('span.nb-progress__n', `${fmt(intro)} / ${fmt(total)}`)),
    h('p.small.soft', st.status === 'done' ? 'Todo lo que trae esta noche ya pasó por tus manos.'
      : `Presentaste ${intro} de ${total} cosas. ${st.episodeReady ? 'El episodio ya está listo para el próximo turno.' : 'El episodio llega cuando hayas visto todo.'}`),
    rec.episodeDone ? h('p.small.soft', '📖 Episodio leído.') : null),
  actions);

  // what it teaches
  const kana = (u.kana || []).map((id) => c.items[id]).filter(Boolean);
  const vocab = (u.vocab || []).map((v) => c.items[v.id]).filter(Boolean);
  const kanji = (u.kanji || []).map((k) => c.items[k.id]).filter(Boolean);
  const grammar = (u.grammar || []).map((g) => c.items[g.id]).filter(Boolean);
  const dim = (id) => (seen[id] || st.status === 'done' ? '' : ' is-unseen');
  const teaches = h('section.nb-teaches', h('h2.section-title', 'Qué enseña esta noche'));
  if (kana.length) {
    teaches.append(h('h3.nb-sub', `Kana · ${kana.length}`),
      h('div.nb-kana', kana.map((k) => h('span.nb-kana__c', { class: dim(k.id), lang: 'ja' }, h('span.nb-kana__ch', k.ch), h('span.nb-kana__ro', k.ro)))));
  }
  if (vocab.length) {
    teaches.append(h('h3.nb-sub', `Palabras · ${vocab.length}`),
      h('ul.nb-words', vocab.map((v) => h('li.nb-word', { class: dim(v.id) },
        h('span.nb-word__jp', { lang: 'ja' }, rubyNodes(stripWave(v.jp), stripWave(v.kana))), h('span.nb-word__es', (v.es || []).join(', '))))));
  }
  if (kanji.length) {
    teaches.append(h('h3.nb-sub', `Kanji · ${kanji.length}`),
      h('div.nb-kanji', kanji.map((k) => h('div.nb-kj', { class: dim(k.id) }, h('span.nb-kj__ch', { lang: 'ja' }, k.ch),
        h('span.nb-kj__es', (k.es || []).join(', ')), h('span.nb-kj__rd', { lang: 'ja' }, [...(k.on || []), ...(k.kun || [])].join('・'))))));
  }
  if (grammar.length) {
    teaches.append(h('h3.nb-sub', `Gramática · ${grammar.length}`), h('div.gram-list', grammar.map((g) => grammarCard(app, g, u))));
  }
  main.append(teaches);
  return () => closeGloss();
}

export const cuadernoScreen = {
  id: 'cuaderno',
  path: 'cuaderno',
  nav: { label: 'Cuaderno', icon: '📓', order: 20 },
  mount(view, app) {
    const q = hashQuery();
    const n = Number(q.get('noche'));
    if (n) return mountNight(view, app, n);
    mountList(view, app);
    return null;
  },
};

export default cuadernoScreen;
