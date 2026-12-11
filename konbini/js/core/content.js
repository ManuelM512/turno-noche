// Content index for Turno Noche (Core B). Pure, no DOM.
// loadContent(fetchJson) reads data/index.json, data/characters.json, data/kana.json and the unit
// files, and builds every index the scheduler / engine / UI need. See docs/API.md "Core B".
import { conjugate, conjugateWritten } from './conjugate.js';
import { toHiragana } from './kana.js';

const TYPES = ['kana', 'vocab', 'kanji', 'grammar'];
const MAX_UNITS = 99;
const CONJ_POS = ['v1', 'v5', 'vs', 'vk', 'adj-i', 'adj-na'];
const FALLBACK_PARTICLES = ['は', 'が', 'を', 'に', 'で', 'へ', 'と', 'も', 'の', 'から', 'まで', 'や', 'か', 'ね', 'よ'];

const arr = (x) => (Array.isArray(x) ? x : []);
const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

/** Normalised Spanish gloss: lower case, no parenthesised notes, trimmed. Accents are kept: "té" is not "te". */
export function glossKey(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, '')
    .replace(/[¿?¡!.,;:"'«»]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const DECO = /^[〜～]+/;
/** Written form without the decorative leading wave dash of counters/suffixes (〜円 -> 円). */
export const stripDeco = (jp) => String(jp || '').replace(DECO, '');

/**
 * Dictionary form to conjugate: the item itself, or for a する-noun (pos vs whose reading does not
 * end in する, e.g. べんきょう) the noun + する. null when the item does not conjugate.
 */
export function conjBase(item) {
  if (!item || item.type !== 'vocab' || !CONJ_POS.includes(item.pos)) return null;
  const jp = stripDeco(item.jp);
  if (item.pos === 'vs' && !String(item.kana).endsWith('する')) {
    return { jp: jp + 'する', kana: item.kana + 'する', pos: 'vs', suru: true, label: `${jp}（する）`, labelKana: `${item.kana}（する）` };
  }
  return { jp, kana: item.kana, pos: item.pos, suru: false, label: item.jp, labelKana: item.kana };
}

// Particles that are commonly acceptable in the same slot: never offered against each other.
const PARTICLE_GROUPS = [['は', 'が', 'も'], ['に', 'へ'], ['から', 'ので'], ['が', 'けど'], ['と', 'や'], ['ね', 'よ']];
/** Could `b` also be a defensible answer where `a` is expected? */
export function particleConflict(a, b) {
  if (a === b) return true;
  return PARTICLE_GROUPS.some((g) => g.includes(a) && g.includes(b));
}

/** Small / special kana (っ ー ゃ ァ…) are concepts: recognition only, multiple choice only. */
export const CONCEPT_KANA_KINDS = ['small', 'special'];
export const isConceptKana = (item) => !!(item && item.type === 'kana' && CONCEPT_KANA_KINDS.includes(item.kind));

const kanaId = (x) => {
  if (typeof x !== 'string' || !x) return null;
  return x.startsWith('k:') ? x : 'k:' + x;
};

const words = (g) => ` ${g.replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
// leading words that do not change what a gloss names ("el té" = "té", "muy bueno" ~ "bueno")
const LEAD = /^ (?:(?:el|la|los|las|un|una|unos|unas|muy|mas|más|tan) )+/;
const head = (g) => { const w = words(g); return (w.replace(LEAD, ' ').trim() ? w.replace(LEAD, ' ') : w).trimStart(); };
/**
 * Do two normalised glosses mean the same for an exercise? Equal, or one contained in the other
 * as whole words ("mucho" / "mucho, muchos"; "frio" / "agua fria" is NOT, "agua" / "agua fria" is).
 */
export function glossesOverlap(a, b) {
  if (!a || !b) return false;
  if (a === b) return true;
  // containment counts only at the head of the longer gloss ("agua" / "agua fría", "té" / "té verde"):
  // a shared word further in ("verde" in "té verde", "té" in "ceremonia del té") is not synonymy.
  const wa = head(a), wb = head(b);
  return wb.startsWith(wa) || wa.startsWith(wb);
}

/** Do two vocab/kanji items share any gloss (synonyms for the purpose of an exercise)? */
export function sharesGloss(content, a, b) {
  const ga = content.glosses[a.id] || [];
  const gb = content.glosses[b.id] || [];
  for (const x of ga) for (const y of gb) if (glossesOverlap(x, y)) return true;
  return false;
}

/** Text of an item for a given option field. */
export function itemText(item, field) {
  if (!item) return '';
  switch (field) {
    case 'romaji': return item.type === 'kana' ? item.ro : (item.romaji || '');
    case 'reading': return item.reading || '';
    case 'form': return item.form || '';
    case 'meaning':
    default: return item.meaning || '';
  }
}

function posGroup(pos) {
  if (['v1', 'v5', 'vs', 'vk'].includes(pos)) return 'verb';
  if (pos === 'adj-i' || pos === 'adj-na') return 'adj';
  if (['n', 'pn', 'num', 'ctr'].includes(pos)) return 'noun';
  return pos || 'other';
}

function subgroup(item) {
  if (item.type === 'vocab') return posGroup(item.pos);
  if (item.type === 'kana') return item.script + (item.kind === 'base' ? 'b' : item.kind === 'yoon' ? 'y' : 'd');
  return item.type;
}

/**
 * Build the content object from raw JSON (useful for tests that already hold the data).
 * raw = { index, characters, kana, units: [unitJson] }
 */
export function buildContent(raw) {
  const warnings = [];
  const items = {};
  const sentences = {};
  const characters = {};
  const sentencesByGrammar = {};
  const sentencesByVocab = {};
  const conjForms = {};
  const particles = new Map(); // text -> { t, n, g:Set }

  for (const c of arr(raw.characters)) if (c && c.id) characters[c.id] = c;

  const kanaById = {};
  for (const k of arr(raw.kana)) if (k && k.id) kanaById[k.id] = k;

  const units = arr(raw.units).filter(isObj).slice().sort((a, b) => (a.n || 0) - (b.n || 0));

  // --- items
  for (const k of arr(raw.kana)) {
    if (!k || !k.id) continue;
    items[k.id] = {
      ...k, type: 'kana', unit: null, n: null,
      form: k.ch, reading: k.ch, meaning: k.ro, es: [k.ro], romaji: k.ro,
      confuse: arr(k.confuse), concept: CONCEPT_KANA_KINDS.includes(k.kind),
    };
  }
  for (const u of units) {
    u.stub = !!u._stub;
    u.kana = arr(u.kana).map(kanaId).filter(Boolean);
    for (const kid of u.kana) {
      const it = items[kid];
      if (!it) { warnings.push(`${u.id}: kana ${kid} no existe en kana.json`); continue; }
      if (it.unit) { warnings.push(`${u.id}: kana ${kid} ya se enseña en ${it.unit}`); continue; }
      it.unit = u.id; it.n = u.n;
    }
    for (const v of arr(u.vocab)) {
      if (!v || !v.id) continue;
      if (items[v.id]) { warnings.push(`${u.id}: ${v.id} duplicado`); continue; }
      items[v.id] = {
        ...v, type: 'vocab', unit: u.id, n: u.n,
        form: v.jp, reading: v.kana, meaning: arr(v.es)[0] || '', es: arr(v.es),
      };
    }
    for (const j of arr(u.kanji)) {
      if (!j || !j.id) continue;
      if (items[j.id]) { warnings.push(`${u.id}: ${j.id} duplicado`); continue; }
      items[j.id] = {
        ...j, type: 'kanji', unit: u.id, n: u.n,
        form: j.ch, reading: toHiragana(arr(j.kun)[0] || arr(j.on)[0] || ''), meaning: arr(j.es)[0] || '',
        es: arr(j.es), words: arr(j.words), parts: arr(j.parts), confuse: arr(j.confuse),
      };
    }
    for (const g of arr(u.grammar)) {
      if (!g || !g.id) continue;
      if (items[g.id]) { warnings.push(`${u.id}: ${g.id} duplicado`); continue; }
      items[g.id] = { ...g, type: 'grammar', unit: u.id, n: u.n, form: g.pattern || g.title, reading: '', meaning: g.title || '', es: [g.title || ''] };
    }
  }

  // --- sentences
  for (const u of units) {
    for (const s of arr(u.sentences)) {
      if (!s || !s.id || !Array.isArray(s.tokens)) continue;
      const vocab = [];
      const grammar = new Set(arr(s.g));
      s.tokens.forEach((t) => {
        if (t && t.v && !vocab.includes(t.v)) vocab.push(t.v);
        if (t && t.g) grammar.add(t.g);
      });
      const req = [...vocab, ...grammar];
      const missing = req.filter((id) => !items[id]);
      if (missing.length) warnings.push(`${s.id}: referencia inexistente ${missing.join(', ')}`);
      const gramUnits = {};
      for (const g of grammar) if (items[g]) gramUnits[g] = items[g].unit;
      const sent = { ...s, unit: u.id, n: u.n, vocab, grammar: [...grammar], req, gramUnits, broken: missing.length > 0 };
      sentences[s.id] = sent;
      for (const g of grammar) (sentencesByGrammar[g] ||= []).push(s.id);
      for (const v of vocab) (sentencesByVocab[v] ||= []).push(s.id);
      s.tokens.forEach((t, ti) => {
        if (!t) return;
        if (t.p && t.t) {
          const p = particles.get(t.t) || { t: t.t, n: u.n, g: new Set() };
          if (t.g) p.g.add(t.g);
          particles.set(t.t, p);
        }
        // grammar token that is a conjugated word -> conjugate exercise source
        if (t.g && t.v && items[t.v] && conjBase(items[t.v])) {
          const form = detectForm(items[t.v], t.t);
          if (form) (conjForms[t.g] ||= []).push({ sid: s.id, ti, vid: t.v, form });
        } else if (t.g && !t.v && !t.p && ti > 0) {
          // split writing: stem token with v (見) + ending token with g (て)
          const prev = s.tokens[ti - 1];
          if (prev && prev.v && items[prev.v] && conjBase(items[prev.v])) {
            const form = detectForm(items[prev.v], prev.t + t.t);
            if (form) (conjForms[t.g] ||= []).push({ sid: s.id, ti, vid: prev.v, form, stem: ti - 1 });
          }
        }
      });
    }
  }

  // --- presentation order per unit
  const seenBefore = new Set();
  let order = 0;
  for (const u of units) {
    u.order = unitOrder(u, items, sentences, sentencesByGrammar, seenBefore);
    u.itemIds = u.order.slice();
    u.sentenceIds = arr(u.sentences).map((s) => s && s.id).filter((id) => sentences[id]);
    for (const id of u.order) { seenBefore.add(id); items[id].order = order++; }
  }

  const itemsByType = { kana: [], vocab: [], kanji: [], grammar: [] };
  const sortedItems = Object.values(items).sort((a, b) => (a.order ?? 1e9) - (b.order ?? 1e9));
  for (const it of sortedItems) itemsByType[it.type].push(it);

  const glosses = {};
  const glossIndex = {};
  for (const it of sortedItems) {
    if (it.type !== 'vocab' && it.type !== 'kanji') continue;
    glosses[it.id] = [...new Set(it.es.flatMap((e) => {
      const bare = String(e).replace(/\([^)]*\)/g, ' ');
      return [glossKey(e), ...bare.split(/[,;/]/).map(glossKey)];
    }).filter(Boolean))];
    for (const g of glosses[it.id]) (glossIndex[g] ||= []).push(it.id);
  }

  const unitById = {};
  const unitByN = {};
  for (const u of units) { unitById[u.id] = u; unitByN[u.n] = u; }

  // kanji: look-alike glyphs (course kanji or not) and every course word that writes the kanji
  const kanjiWords = {};
  for (const k of itemsByType.kanji) {
    k.lookalikes = [...new Set(k.confuse.map((x) => String(x).replace(/^j:/, '')))]
      .filter((ch) => ch && ch !== k.ch)
      .map((ch) => ({ ch, id: items['j:' + ch] && items['j:' + ch].type === 'kanji' ? 'j:' + ch : null }));
    kanjiWords[k.id] = itemsByType.vocab
      .filter((v) => v.unit && unitById[v.unit] && String(v.jp).includes(k.ch))
      .sort((a, b) => unitById[a.unit].order - unitById[b.unit].order || a.n - b.n)
      .map((v) => ({ id: v.id, jp: v.jp, kana: v.kana, es: v.es[0] || '', unit: v.unit }));
  }

  // synonyms: words (and kanji) of the course that share a gloss, and the prompt cue that tells
  // them apart when a Spanish prompt stands for one of them
  const synonyms = {};
  const cues = {};
  const stub = { glosses };
  for (const type of ['vocab', 'kanji']) {
    const list = itemsByType[type].filter((it) => it.unit);
    const byWord = new Map();
    for (const it of list) for (const g of glosses[it.id] || []) for (const w of words(g).trim().split(' ')) {
      if (!w) continue;
      if (!byWord.has(w)) byWord.set(w, []);
      byWord.get(w).push(it);
    }
    for (const it of list) {
      const cand = new Set();
      for (const g of glosses[it.id] || []) for (const w of words(g).trim().split(' ')) for (const o of byWord.get(w) || []) if (o !== it) cand.add(o);
      const syn = [...cand].filter((o) => sharesGloss(stub, it, o));
      if (syn.length) synonyms[it.id] = syn.map((o) => o.id);
      cues[it.id] = promptCue(it, syn, unitById);
    }
  }

  return {
    index: raw.index || null,
    units, unitById, unitByN,
    items, itemsByType,
    sentences, sentencesByGrammar, sentencesByVocab,
    characters, characterList: Object.values(characters),
    kana: arr(raw.kana),
    particles: [...particles.values()].map((p) => ({ t: p.t, n: p.n, g: [...p.g] })),
    conjForms,
    glosses, glossIndex, synonyms, cues, kanjiWords,
    warnings,
  };
}

const POS_ES = {
  n: 'sustantivo', v1: 'verbo', v5: 'verbo', vs: 'verbo', vk: 'verbo', 'adj-i': 'adjetivo', 'adj-na': 'adjetivo',
  adv: 'adverbio', prt: 'partícula', exp: 'expresión', ctr: 'contador', num: 'número', pn: 'pronombre',
  conj: 'conjunción', int: 'interjección',
};
const SHORT_NOTE = 70;

/**
 * Ready-to-show Spanish prompt for a word or kanji: all its glosses, plus (only when another
 * course item shares a gloss) the short note, the part of speech and finally the night's title,
 * each added only while some synonym still looks the same.
 * -> { text, needed: boolean, level: 0..3 }
 */
function promptCue(it, syn, unitById) {
  const base = it.es.join(', ');
  if (!syn.length) return { text: base, needed: false, level: 0 };
  const parts = [base];
  let level = 0;
  // a synonym still "looks the same" when no visible gloss of the target distinguishes it:
  // "sí" (はい) looks like ええ / うん, but "sí (casual)" (うん) is already clear.
  // A gloss tells them apart when it carries its own qualifier ("sí (casual)") or is not a gloss
  // of the synonym at all.
  const bare = (x) => x.es.map(glossKey);
  let left = syn.filter((o) => it.es.every((e) => !/[(（]/.test(e) && bare(o).includes(glossKey(e))));
  const note = typeof it.note === 'string' && it.note.length <= SHORT_NOTE ? it.note : null;
  if (note) { parts.push(note); level = 1; left = left.filter((o) => o.note === it.note); }
  if (left.length && it.type === 'vocab') {
    const pos = POS_ES[it.pos];
    if (pos && left.some((o) => POS_ES[o.pos] !== pos)) { parts.push(pos); level = 2; left = left.filter((o) => POS_ES[o.pos] === pos); }
  }
  if (left.length && it.unit && unitById[it.unit] && unitById[it.unit].title) {
    parts.push(`lo de la noche «${unitById[it.unit].title}»`); level = 3;
  }
  return { text: level ? `${parts[0]} (${parts.slice(1).join('; ')})` : base, needed: true, level };
}

/** Which conjugation form (conjugate.js id) produced `surface` from a vocab item, or null. */
export function detectForm(item, surface) {
  const base = conjBase(item);
  if (!base || !surface || surface === base.jp || surface === base.kana || surface === item.jp || surface === item.kana) return null;
  const forms = ['te', 'ta', 'masu', 'masen', 'mashita', 'masendeshita', 'nai', 'nakatta', 'tai', 'mashou',
    'potential', 'volitional', 'ba', 'tara', 'passive', 'causative', 'imperative', 'neg', 'past', 'pastneg', 'adv'];
  for (const f of forms) {
    const k = conjugate(base.kana, base.pos, f);
    if (k === null) continue;
    if (k === surface || conjugateWritten(base.jp, base.kana, base.pos, f) === surface) return f;
  }
  return null;
}

/**
 * Kana items (ids) a reading needs: every taught kana of the course it contains, character by
 * character (dakuten, small kana and ー are kana items of their own), plus two-character kana
 * items (きゃ, ファ…) when the course teaches them. Characters the course never teaches are ignored.
 */
export function readingKana(items, reading) {
  const out = [];
  const s = String(reading || '');
  const taught = (id) => items[id] && items[id].type === 'kana' && items[id].unit;
  for (let i = 0; i < s.length; i++) {
    if (i + 1 < s.length && taught('k:' + s.slice(i, i + 2))) out.push('k:' + s.slice(i, i + 2));
    if (taught('k:' + s[i])) out.push('k:' + s[i]);
  }
  return out;
}

/** Kana of a night in groups of at most 3, as even as possible, larger first (7 -> 3 2 2). */
export function kanaGroups(n) {
  const g = Math.ceil(n / 3);
  return Array.from({ length: g }, (_, i) => Math.floor(n / g) + (i < n % g ? 1 : 0));
}

// Presentation order inside a night (SPEC §10). Kana nights: kana in file order, in small groups
// (kanaGroups); after each group, every word of the night whose reading only needs kana seen by then
// (file order); words that need later kana wait. Other nights: vocab in file order. Kanji once their
// words were presented, grammar spaced between the vocab as soon as one of its sentences is usable.
// The order is derived (saves store ids), so changing it never breaks a save.
function unitOrder(u, items, sentences, byGrammar, seenBefore) {
  const out = [];
  const seen = new Set(seenBefore);
  const push = (id) => { out.push(id); seen.add(id); };
  const kana = arr(u.kana).filter((k) => items[k] && items[k].unit === u.id);
  const vocab = arr(u.vocab).map((v) => v && v.id).filter((id) => items[id] && items[id].unit === u.id);
  let kanji = arr(u.kanji).map((j) => j && j.id).filter((id) => items[id] && items[id].unit === u.id);
  let grammar = arr(u.grammar).map((g) => g && g.id).filter((id) => items[id] && items[id].unit === u.id);
  // the sequence of kana and words, before kanji / grammar are slotted in after each word
  const seq = [];
  if (kana.length) {
    const known = new Set(seenBefore);
    let left = vocab.slice();
    let at = 0;
    for (const size of kanaGroups(kana.length)) {
      for (const k of kana.slice(at, at + size)) { seq.push(k); known.add(k); }
      at += size;
      const ready = left.filter((v) => readingKana(items, items[v].kana).every((k) => known.has(k)));
      seq.push(...ready);
      left = left.filter((v) => !ready.includes(v));
    }
    seq.push(...left);
  } else seq.push(...vocab);
  const kanjiReady = (id) => items[id].words.length > 0 && items[id].words.every((w) => seen.has(w));
  const grammarReady = (id) => arr(byGrammar[id]).some((sid) => sentenceUsable(sentences[sid], seen, id, u.id));
  let lastWasGrammar = false;
  for (const v of seq) {
    push(v);
    if (items[v].type === 'kana') continue;
    lastWasGrammar = false;
    const ks = kanji.filter(kanjiReady);
    for (const k of ks) push(k);
    kanji = kanji.filter((k) => !ks.includes(k));
    const g = grammar.find(grammarReady);
    if (g && !lastWasGrammar) { push(g); grammar = grammar.filter((x) => x !== g); lastWasGrammar = true; }
  }
  // leftovers: grammar whose sentences only open up after other grammar, then anything unplaceable
  let guard = grammar.length + kanji.length + 2;
  while ((grammar.length || kanji.length) && guard-- > 0) {
    const ks = kanji.filter(kanjiReady);
    for (const k of ks) push(k);
    kanji = kanji.filter((k) => !ks.includes(k));
    const g = grammar.find(grammarReady);
    if (g) { push(g); grammar = grammar.filter((x) => x !== g); } else if (!ks.length) break;
  }
  for (const k of kanji) push(k);
  for (const g of grammar) push(g);
  return out;
}

/** Load everything through `fetchJson(relativePath) -> Promise<json>`. */
export async function loadContent(fetchJson) {
  const [index, characters, kana] = await Promise.all([
    fetchJson('data/index.json').catch(() => null),
    fetchJson('data/characters.json').catch(() => []),
    fetchJson('data/kana.json'),
  ]);
  const entries = arr(index && index.units);
  let units;
  if (entries.length) {
    units = await Promise.all(entries.map((e) => fetchJson(e.file || `data/units/${e.id}.json`)));
  } else {
    // no index yet (it is generated by tools/validate.mjs): read u01, u02... until one is missing
    units = [];
    for (let n = 1; n <= MAX_UNITS; n++) {
      let u = null;
      try { u = await fetchJson(`data/units/u${String(n).padStart(2, '0')}.json`); } catch { u = null; }
      if (!u) break;
      units.push(u);
    }
  }
  return buildContent({ index, characters, kana, units });
}

// ------------------------------------------------------------------ helpers

export function getItem(content, id) { return (content && content.items[id]) || null; }

export function unitItems(content, unitId) {
  const u = content.unitById[unitId];
  return u ? u.order : [];
}

const seenHas = (seen, id) => (seen instanceof Set ? seen.has(id) : !!(seen && seen[id]));

/**
 * Is the sentence usable with the given seen items (`except` counts as seen)? With `sameNight`
 * (a unit id), grammar points of that night that are not introduced yet are tolerated: they are
 * visible in passing, not tested (SPEC §4 i+1 still holds for vocabulary).
 */
export function sentenceUsable(sentence, seen, except = null, sameNight = null) {
  if (!sentence || sentence.broken) return false;
  for (const r of sentence.req) {
    if (r === except || seenHas(seen, r)) continue;
    if (sameNight && sentence.gramUnits && sentence.gramUnits[r] === sameNight) continue;
    return false;
  }
  return true;
}

/**
 * Sentences usable given the seen set. opts: { grammar, vocab, except, build:true (needs build data),
 * sameNight: unitId (tolerate not-yet-introduced grammar of that night) }.
 * Restricting by grammar or vocab uses the per-item index (fast).
 */
export function usableSentences(content, seen, opts = {}) {
  let ids;
  if (opts.grammar) ids = content.sentencesByGrammar[opts.grammar] || [];
  else if (opts.vocab) ids = content.sentencesByVocab[opts.vocab] || [];
  else ids = Object.keys(content.sentences);
  const out = [];
  for (const id of ids) {
    const s = content.sentences[id];
    if (!sentenceUsable(s, seen, opts.except || null, opts.sameNight || null)) continue;
    if (opts.build && !(s.build && Array.isArray(s.build.chunks) && s.build.chunks.length >= 2)) continue;
    out.push(s);
  }
  return out;
}

/** Do two items conflict as options of the same question (same text, synonym, homophone)? */
export function optionsConflict(content, a, b, field) {
  if (!a || !b) return false;
  if (a.id === b.id) return true;
  const ta = itemText(a, field);
  const tb = itemText(b, field);
  // romaji keeps its parenthesised note: "ya" and "ya (chica)" are different answers
  const norm = field === 'romaji' ? (x) => String(x).trim().toLowerCase() : glossKey;
  if (ta && tb && norm(ta) === norm(tb)) return true;
  if (a.type === 'kana' && b.type === 'kana') {
    if (a.ro === b.ro) return true;
  }
  if ((a.type === 'vocab' || a.type === 'kanji') && (b.type === 'vocab' || b.type === 'kanji')) {
    if (sharesGloss(content, a, b)) return true;
    if (a.type === 'vocab' && b.type === 'vocab') {
      if (a.reading && toHiragana(a.reading) === toHiragana(b.reading)) return true;
      if (a.jp && a.jp === b.jp) return true;
    }
  }
  if (a.type === 'grammar' && b.type === 'grammar') {
    if (glossKey(a.title) === glossKey(b.title)) return true;
  }
  return false;
}

/**
 * Distractor items for `item`. opts: { n=3, field='meaning', seen, rng, maxN (highest unit n allowed
 * to appear unless nothing else), exclude: [ids], pool: [items] }.
 * Same type; similar part of speech / kana kind preferred; seen items strongly preferred; never a
 * synonym, homophone or option with the same visible text as the answer or another distractor.
 */
export function pickDistractors(content, item, opts = {}) {
  const n = opts.n ?? 3;
  const field = opts.field || 'meaning';
  const rng = opts.rng;
  const seen = opts.seen;
  const exclude = new Set(opts.exclude || []);
  let pool = opts.pool || content.itemsByType[item.type] || [];
  if (!opts.pool && item.type === 'kana') {
    // concept kana compete with each other and with their full-size twins; ordinary kana never
    // get a concept kana as distractor
    pool = isConceptKana(item)
      ? pool.filter((k) => isConceptKana(k) || item.confuse.includes(k.id))
      : pool.filter((k) => !isConceptKana(k));
  }
  const sg = subgroup(item);
  const scored = [];
  for (const c of pool) {
    if (c.id === item.id || exclude.has(c.id)) continue;
    if (!itemText(c, field)) continue;
    let score = 0;
    const isSeen = seen ? seenHas(seen, c.id) : true;
    if (isSeen) score += 10;
    else if (c.unit == null) score -= 5; // kana never taught in this course
    if (subgroup(c) === sg) score += 3;
    if (item.n != null && c.n != null) score += 2 / (1 + Math.abs(item.n - c.n));
    if (opts.maxN != null && c.n != null && c.n > opts.maxN) score -= 6;
    score += (rng ? rng.next() : 0) * 1.5;
    scored.push([score, c]);
  }
  scored.sort((x, y) => y[0] - x[0]);
  const picked = [];
  for (const [, c] of scored) {
    if (picked.length >= n) break;
    if (optionsConflict(content, item, c, field)) continue;
    if (picked.some((p) => optionsConflict(content, p, c, field))) continue;
    picked.push(c);
  }
  return picked;
}

/** Particle strings usable as cloze distractors up to unit `maxN` (falls back to common ones). */
export function particlePool(content, maxN) {
  const list = content.particles.filter((p) => p.n <= maxN).map((p) => p.t);
  for (const p of FALLBACK_PARTICLES) if (!list.includes(p)) list.push(p);
  return list;
}

/** Gloss (Spanish) for a vocab id, for tap-to-gloss in dialogues. */
export function glossOf(content, id) {
  const it = content.items[id];
  return it ? (it.meaning || '') : '';
}

export { TYPES, CONJ_POS };
