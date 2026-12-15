import { parseApkg } from './anki-apkg.js';
import { stripDeco } from './content.js';
import { hasKanji, toHiragana } from './kana.js';
import { DAY_MS } from './dates.js';
import { newCard, review, retentionFor } from './srs.js';

const scalar = value => typeof value === 'string' || typeof value === 'number';
const plain = value => Array.isArray(value) ? value.filter(scalar).join(', ') : scalar(value) ? String(value).trim() : '';
export function stripAnkiHtml(value) {
  const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
  return plain(value).replace(/\[sound:[^\]]*\]/gi, '').replace(/<br\s*\/?>|<\/(?:div|p)>/gi, '\n')
    .replace(/<[^>]*>/g, '').replace(/&(amp|lt|gt|quot|apos|nbsp|#x[\da-f]+|#\d+);/gi, (all, key) => {
      if (key[0] !== '#') return entities[key.toLowerCase()];
      const n = Number(key.slice(1).replace(/^x/i, '0x'));
      return n <= 0x10ffff ? String.fromCodePoint(n) : all;
    }).trim();
}

function entry(obj, clean = stripAnkiHtml) {
  return {
    front: clean(obj.front ?? obj.jp ?? obj.expression ?? obj.ch),
    reading: clean(obj.reading ?? obj.kana),
    back: clean(obj.back ?? obj.es ?? obj.meaning),
    notes: clean(obj.notes ?? obj.note),
    tags: clean([obj.globalTags, obj.tags].flat().filter(scalar).join(' ')).split(/\s+/).filter(Boolean),
    deck: clean(obj.deck),
    sched: obj.sched ?? (obj.type != null ? obj : null),
    colCrt: obj.colCrt,
  };
}

const fields = {
  front: /^(front|frente|anverso|expression|word|japanese|jp|kanji|palabra|単語|表面)$/,
  reading: /^(reading|lectura|kana|読み方|よみ)$/,
  back: /^(back|reverso|meaning|definition|significado|traducción|es|意味|裏面)$/,
  notes: /^(notes?|notas?|extra)$/,
  tags: /^(tags|etiquetas)$/,
  deck: /^(deck|mazo)$/,
};

function columns(row, names, headers = {}) {
  const obj = {};
  const rest = [];
  row.forEach((value, i) => {
    const name = plain(names[i]).toLowerCase();
    const key = i + 1 === +headers['tags column'] ? 'tags' :
      i + 1 === +headers['deck column'] ? 'deck' :
      Object.keys(fields).find(k => fields[k].test(name));
    if (key) {
      if (!plain(obj[key])) obj[key] = value;
    }
    else if (!['guid column','notetype column'].some(k => +headers[k] === i + 1)) rest.push(value);
  });
  obj.front ??= rest.shift();
  if (!obj.back && !obj.reading && rest.length >= 2 && /^[ぁ-ヿー ]+$/.test(rest[0])) obj.reading = rest.shift();
  obj.back ??= rest.shift();
  obj.notes ??= rest.join('\n');
  return obj;
}

function delimited(text, sep) {
  const rows = [];
  let row = [], field = '', quoted = false;
  for (let i = 0; i <= text.length; i++) {
    const c = text[i] ?? '\n';
    if (c === '"' && (quoted || !field)) {
      if (quoted && text[i+1] === '"') { field += '"'; i++; }
      else quoted = !quoted;
    } else if (!quoted && (c === sep || c === '\n')) {
      row.push(field);
      field = '';
      if (c === '\n') {
        if (row.some(v => v.trim())) rows.push(row);
        row = [];
      }
    } else field += c;
  }
  if (quoted) throw new Error('Hay comillas sin cerrar en el archivo.');
  return rows;
}

export function parseAnkiText(text, opts = {}) {
  text = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const warnings = [];
  let entries, format;
  let data;
  if (opts.json || (/^\s*[\[{]/.test(text) && !/^\s*\[sound:/i.test(text))) {
    try { data = JSON.parse(text); } catch {
      // Un frente como [水] también puede iniciar una fila de texto.
      const first = text.trimStart().split('\n',1)[0];
      const looksLikeObject = /^(?:\[\s*)?\{\s*"/.test(first);
      if (opts.json || looksLikeObject || !/[\t,;]/.test(first)) throw new Error('El JSON no es válido.');
    }
  }
  if (data !== undefined) {
    if (!data || typeof data !== 'object') throw new Error('Se esperaba una lista en el JSON.');
    const rows = Array.isArray(data) ? data : data.entries ?? data.cards ?? [data];
    if (!Array.isArray(rows)) throw new Error('Se esperaba una lista en el JSON.');
    entries = rows.map(r => entry(Array.isArray(r) ? columns(r, []) : r || {}));
    format = 'json';
  } else {
    const headers = Object.create(null);
    text = text.replace(/^(?:#[^\n]*\n)+/, block => {
      for (const line of block.trimEnd().split('\n')) {
        const at = line.indexOf(':');
        if (at > 0) headers[line.slice(1, at).trim().toLowerCase()] = line.slice(at+1).trim();
      }
      return '';
    });
    const separators = { tab: '\t', comma: ',', semicolon: ';', pipe: '|', space: ' ', colon: ':' };
    const hint = headers.separator?.toLowerCase() || opts.separator;
    const first = text.split('\n', 1)[0].replace(/"[^"]*"|&[#\w]+;/g, '');
    const detected = first.includes('\t') ? '\t' : first.match(/[,;]/)?.[0] || ',';
    const sep = separators[hint] || hint || detected;
    const names = (headers.columns || '').split(sep);
    const clean = headers.html === 'false' ? plain : stripAnkiHtml;
    entries = delimited(text, sep).map(row => entry({ ...columns(row, names, headers), globalTags: headers.tags }, clean));
    format = sep === '\t' ? 'tsv' : 'csv';
  }
  const valid = entries.filter(e => e.front);
  if (valid.length < entries.length) warnings.push('Se omitieron filas sin frente.');
  return { entries: valid, format, warnings };
}

export async function parseAnkiFile({ name = '', bytes, text }) {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (!/\.(apkg|colpkg)$/i.test(name) && !(data[0] === 80 && data[1] === 75)) {
    return { ...parseAnkiText(text ?? new TextDecoder().decode(data), { json:/\.json$/i.test(name) }), decks: {} };
  }
  const pkg = await parseApkg(data);
  const notes = new Map(pkg.notes.map(n => [n.id,n]));
  const entries = [];
  for (const sched of pkg.cards) {
    const note = notes.get(sched.nid);
    if (!note) continue;
    const names = pkg.models[note.mid]?.flds?.map(f => f.name) || [];
    const values = columns(note.flds.split('\x1f'), names);
    const item = entry({ ...values, tags: note.tags, deck: pkg.decks[sched.did]?.name || 'Anki',
      sched, colCrt: pkg.colCrt });
    if (item.front) entries.push(item);
  }
  return { entries, decks: pkg.decks, format: pkg.format, warnings: pkg.warnings };
}

const normalized = s => toHiragana(stripDeco(plain(s)).normalize('NFKC'));
export function matchAnkiToCourse(entries, content) {
  const written = new Map(), readings = new Map();
  for (const [id, it] of Object.entries(content.items)) {
    const word = normalized(it.jp || it.ch || it.form);
    if (word) {
      if (!written.has(word)) written.set(word, []);
      written.get(word).push(id);
    }
    const kana = normalized(it.kana);
    if (kana) readings.set(kana, readings.has(kana) ? null : id);
  }
  const matched = [], unmatched = [];
  for (const entry of entries) {
    const original = plain(entry.front || entry.jp || entry.ch);
    const front = normalized(original);
    // Al normalizar coinciden, por ejemplo, un kana y un contador o un kanji y una palabra.
    let candidates = written.get(front) || [];
    function prefer(test) {
      if (candidates.length < 2) return;
      const subset = candidates.filter(id => test(content.items[id]));
      if (subset.length) candidates = subset;
    }
    prefer(it => (it.form || it.jp || it.ch) === original);
    prefer(it => entry.tags?.includes(it.type));
    prefer(it => plain(it.es || it.meaning) === entry.back);
    prefer(it => !!it.jp);
    const id = candidates[0] || readings.get(front) ||
      (!hasKanji(front) && readings.get(normalized(entry.reading || entry.kana)));
    if (id) matched.push({ id, entry });
    else unmatched.push(entry);
  }
  return { matched, unmatched, stats: { total: entries.length, matched: matched.length, unmatched: unmatched.length } };
}

const number = n => scalar(n) && Number.isFinite(+n) ? +n : 0;
const count = n => Math.max(0, Math.floor(number(n)));
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

export function ankiCardToFsrs(sched, now, { colCrt } = {}) {
  if (!sched || !number(sched.type)) return newCard();
  let data = sched.data;
  if (typeof data === 'string') {
    try { data = JSON.parse(data); } catch { data = null; }
  }
  const learning = [1,3].includes(+sched.type);
  const ivl = clamp(number(sched.ivl), 0, 36500);
  const factor = clamp(number(sched.factor) || 2500, 1300, 3000);
  const difficulty = factor <= 2500 ? 5 + (2500 - factor) / 240 : 5 - (factor - 2500) / 125;
  const s = clamp(number(data?.s) || Math.max(0.5, ivl), 0.001, 36500);
  const d = clamp(number(data?.d) || difficulty, 1, 10);
  const day = number(sched.due);
  let due = learning ? now : now + ivl * DAY_MS;
  if (learning && (+sched.queue === 1 || day > 1e9)) due = day * 1000;
  else if (colCrt && sched.due != null) due = number(colCrt) * 1000 + day * DAY_MS;
  if (!Number.isSafeInteger(due) || due <= 0 || due > 8.64e15) due = now;
  return { state: learning ? 'learning' : 'review', s, d, due, last: Math.min(now, due - ivl * DAY_MS),
    reps: count(sched.reps), lapses: count(sched.lapses) };
}

function custom(id, deckId, values, card = newCard()) {
  const { front, reading, back, notes, tags } = entry(values, plain);
  if (!front) throw new Error('Escribí el frente de la ficha.');
  return { id, deckId, front, reading, back, notes, tags, card };
}

export function cleanAnkiState(raw) {
  const decks = {}, cards = {};
  const safe = id => /^[a-zA-Z0-9_-]+$/.test(id) && !(id in Object.prototype);
  for (const [id, deck] of Object.entries(raw?.decks || {})) {
    if (safe(id) && typeof deck?.name === 'string' && deck.name.trim()) decks[id] = { id, name: deck.name.trim() };
  }
  for (const [id, item] of Object.entries(raw?.cards || {})) {
    if (!safe(id) || typeof item?.deckId !== 'string' || !Object.hasOwn(decks, item.deckId) ||
      typeof item.front !== 'string' || !item.front.trim()) continue;
    const c = item.card;
    const card = c && ['learning','review'].includes(c.state) && number(c.s) > 0 && number(c.d) > 0 ?
      { state:c.state, s:clamp(number(c.s),0.001,36500), d:clamp(number(c.d),1,10),
        due:number(c.due), last:number(c.last), reps:count(c.reps), lapses:count(c.lapses) } : newCard();
    cards[id] = custom(id, item.deckId, item, card);
  }
  return { decks, cards };
}

function copyState(state) {
  return { ...state, anki: { decks: { ...state.anki?.decks }, cards: { ...state.anki?.cards } } };
}

function nextId(dict, prefix, n = Object.keys(dict).length + 1) {
  while (dict[prefix + n]) n++;
  return prefix + n;
}

function deckName(name) {
  if (!plain(name)) throw new Error('Escribí un nombre para el mazo.');
  return plain(name);
}

export function createDeck(state, name) {
  const next = copyState(state);
  const id = nextId(next.anki.decks, 'd');
  next.anki.decks[id] = { id, name: deckName(name) };
  return { state: next, id };
}

export function renameDeck(state, id, name) {
  const next = copyState(state);
  if (Object.hasOwn(next.anki.decks,id)) next.anki.decks[id] = { id, name: deckName(name) };
  return next;
}

export function deleteDeck(state, id) {
  const next = copyState(state);
  delete next.anki.decks[id];
  for (const item of Object.values(next.anki.cards)) if (item.deckId === id) delete next.anki.cards[item.id];
  return next;
}

export function addCustomCard(state, deckId, values) {
  const next = copyState(state);
  if (!Object.hasOwn(next.anki.decks,deckId)) throw new Error('Elegí un mazo.');
  const id = nextId(next.anki.cards, 'c');
  next.anki.cards[id] = custom(id, deckId, values);
  return { state: next, id };
}

export function updateCustomCard(state, id, values) {
  const next = copyState(state);
  const item = next.anki.cards[id];
  if (Object.hasOwn(next.anki.cards,id)) next.anki.cards[id] = custom(id,item.deckId,{ ...item,...values },item.card);
  return next;
}

export function deleteCustomCard(state, id) {
  const next = copyState(state);
  delete next.anki.cards[id];
  return next;
}

export function applyAnkiImport(state, content, result, opts = {}, now = Date.now()) {
  const { matched, unmatched } = matchAnkiToCourse(result.entries, content);
  const next = copyState(state);
  next.cards = { ...state.cards };
  next.seen = { ...state.seen };
  const report = { applied: 0, skipped: 0, extras: 0 };
  const convert = e => ankiCardToFsrs(e.sched, now, { colCrt: e.colCrt ?? result.colCrt });
  // Varias plantillas pueden representar un único repaso del curso.
  const strongest = new Map();
  for (const { id, entry } of matched) {
    const card = convert(entry);
    if (card.state !== 'new' && (!strongest.has(id) || card.s > strongest.get(id).s)) strongest.set(id,card);
  }
  for (const [id,card] of strongest) {
    const key = id + '|r';
    const old = state.cards[key];
    const skip = opts.mode === 'only-unseen' ? state.seen[id] != null || old?.state && old.state !== 'new'
      : opts.mode !== 'overwrite' && old && old.s >= card.s;
    if (skip) continue;
    next.cards[key] = card;
    next.seen[id] ??= now;
    report.applied++;
  }
  report.skipped = matched.length - report.applied;
  if (opts.importExtras !== false) {
    const { decks, cards } = next.anki;
    const names = new Map(Object.values(decks).map(d => [d.name,d.id]));
    const key = c => JSON.stringify([c.deckId,c.front,c.reading,c.back]);
    const existing = new Map(Object.values(cards).map(item => [key(item),item.id]));
    let serial = existing.size;
    let deckSerial = names.size;
    for (const e of unmatched) {
      const name = plain(opts.deckName || e.deck) || 'Anki';
      if (!names.has(name)) {
        const id = nextId(decks,'d',++deckSerial);
        decks[id] = { id, name };
        names.set(name,id);
      }
      const item = custom(null,names.get(name),e,convert(e));
      const fingerprint = key(item);
      const previousId = existing.get(fingerprint);
      if (previousId) {
        // Una nota puede generar varias fichas con el mismo texto y distinto historial.
        const previous = cards[previousId];
        if (!state.anki?.cards?.[previousId] && item.card.s > previous.card.s) {
          cards[previousId] = { ...previous, card:item.card };
        }
        continue;
      }
      do { item.id = 'c' + ++serial; } while (cards[item.id]);
      existing.set(fingerprint,item.id);
      cards[item.id] = item;
      report.extras++;
    }
  }
  return { state: next, report };
}

function views(state, content, source) {
  if (source === 'course') {
    return Object.entries(content.items).map(([id,it]) => ({
      id, ref: { source,id }, card: state.cards[id + '|r'] || newCard(),
      front: it.form || it.jp || it.ch, reading: it.kana || it.reading || '',
      back: plain(it.es || it.meaning || it.ro), notes: it.note || it.mn || '', tags: [it.type].filter(Boolean),
    }));
  }
  return Object.values(state.anki?.cards || {})
    .filter(c => source === 'all' || source === 'deck:' + c.deckId)
    .map(c => ({ ...c, ref: { source, id:c.id } }));
}

export function studyQueue(state, content, { source = 'course', limit = Infinity, includeNew = true } = {}, now = Date.now()) {
  const due = [], fresh = [];
  for (const item of views(state,content,source)) {
    if (item.card.pausedUntil > now) continue;
    if (item.card.state === 'new') {
      if (includeNew) fresh.push(item);
    } else if (item.card.due <= now) due.push(item);
  }
  due.sort((a,b) => a.card.due - b.card.due);
  return due.concat(fresh).slice(0, Math.max(0,limit));
}

function schedule(card, grade, now) {
  return review(card,grade,now,{ retention:retentionFor(card) });
}

export function previewIntervals(card, now) {
  const intervals = {};
  for (const grade of [1,2,3,4]) {
    const { due } = schedule(card,grade,now);
    const days = (due - now) / DAY_MS;
    const label = days < 1 ? Math.round(days * 1440) + ' min' : Math.round(days) + ' d';
    intervals[grade] = { due, days, label };
  }
  return intervals;
}

export function gradeFlashcard(state, { source, id }, grade, now) {
  if (![1,2,3,4].includes(grade)) throw new Error('Elegí una nota del 1 al 4.');
  if (source === 'course') {
    const key = id + '|r';
    const nextCard = schedule(state.cards[key] || newCard(), grade, now);
    const seen = { ...state.seen, [id]: state.seen[id] ?? now };
    return { state: { ...state, seen, cards:{ ...state.cards, [key]:nextCard } }, nextCard };
  }
  const next = copyState(state);
  if (!Object.hasOwn(next.anki.cards,id)) throw new Error('Esa ficha ya no existe.');
  const item = next.anki.cards[id];
  const nextCard = schedule(item.card, grade, now);
  next.anki.cards[id] = { ...item, card:nextCard };
  return { state:next, nextCard };
}

export function exportToAnkiTsv(state, content, { source = 'course', onlySeen = false } = {}) {
  const rows = ['#separator:tab','#html:false','#tags column:5','#columns:Front\tReading\tBack\tNotes\tTags'];
  const quote = s => /[\t\n\r"]|^#/.test(s) ? '"' + s.replace(/"/g,'""') + '"' : s;
  for (const item of views(state,content,source)) {
    if (onlySeen && (source === 'course' ? state.seen[item.id] == null : item.card.state === 'new')) continue;
    rows.push([item.front,item.reading,item.back,item.notes,item.tags.join(' ')].map(quote).join('\t'));
  }
  return rows.join('\n') + '\n';
}
