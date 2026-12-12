// DOM helpers shared by every screen and exercise (see docs/UI-ARCH.md).
// h() element builder · Japanese text (ruby with aligned furigana, tappable words + gloss)
// · character line (avatar + bubble) · storefront header · small utilities.
import { hasKanji, isKana, isKanji, toHiragana } from '../core/kana.js';
import { avatarFor, sealFor } from './art.js';

let CONTENT = null;
/** The content used for glosses and character lookups (set once by main.js). */
export function setDomContent(content) { CONTENT = content; }
export function domContent() { return CONTENT; }

// ------------------------------------------------------------------ element builder
/**
 * h('button.btn.btn--primary', { on: { click }, dataset: { k: 1 }, lang: 'ja' }, 'texto', child, [more])
 * attrs: class/className, text, style (string|object), dataset, on, any attribute.
 * Boolean true sets an empty attribute, false/null/undefined skips it.
 */
export function h(sel, attrs, ...children) {
  if (attrs == null || typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs)) {
    if (attrs != null) children.unshift(attrs);
    attrs = {};
  }
  const m = String(sel).match(/^([a-z0-9-]*)((?:[.#][^.#]+)*)$/i);
  const el = document.createElement((m && m[1]) || 'div');
  if (m && m[2]) {
    for (const part of m[2].match(/[.#][^.#]+/g)) {
      if (part[0] === '.') el.classList.add(part.slice(1)); else el.id = part.slice(1);
    }
  }
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class' || k === 'className') { for (const c of String(v).split(/\s+/)) if (c) el.classList.add(c); }
    else if (k === 'text') el.textContent = v;
    else if (k === 'style') { if (typeof v === 'string') el.style.cssText += v; else for (const [p, val] of Object.entries(v)) el.style.setProperty(p, val); }
    else if (k === 'dataset') { for (const [d, val] of Object.entries(v)) if (val != null) el.dataset[d] = val; }
    else if (k === 'on') { for (const [ev, fn] of Object.entries(v)) if (fn) el.addEventListener(ev, fn); }
    else if (k === 'value' && 'value' in el) el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  if (el.tagName === 'BUTTON' && !el.hasAttribute('type')) el.type = 'button';
  append(el, children);
  return el;
}

export function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false || c === true) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export function clear(el) { while (el.firstChild) el.firstChild.remove(); return el; }
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export const reducedMotion = () => document.documentElement.classList.contains('rm')
  || (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
/** Japanese-looking text? (kana or kanji present) */
export const looksJa = (s) => /[぀-ヿ㐀-鿿ｦ-ﾟ]/.test(String(s || ''));
/** Spanish thousands with a dot: 1480 -> "1.480". */
export const fmt = (n) => String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
/** Counters/suffixes are stored as 〜円: the dash is decoration only. */
export const stripWave = (s) => String(s ?? '').replace(/^[〜～]/, '');

// ------------------------------------------------------------------ furigana alignment
const isDeco = (c) => c === '〜' || c === '～';
const hira = (s) => toHiragana(String(s));
// characters that are written as read (kana, brackets, punctuation); kanji, 々 and digits need a reading
const isLit = (c) => isKana(c) || (!isKanji(c) && !/[0-9０-９々〆ヶ]/.test(c));

/**
 * Split a token into ruby parts so the reading sits only over its kanji:
 *   ('食べます','たべます') -> [{t:'食',r:'た'},{t:'べます'}]
 *   ('買い物','かいもの')   -> [{t:'買',r:'か'},{t:'い'},{t:'物',r:'もの'}]
 * Kana shared at both ends is stripped (katakana compared as hiragana). Inner kana splits the
 * kanji runs when the match is unambiguous; otherwise the reading covers the whole kanji span.
 */
export function rubyParts(surface, reading) {
  const s = Array.from(String(surface ?? ''));
  const r = Array.from(hira(reading ?? '')).filter((c) => !isDeco(c));
  if (!reading || !s.some((c) => !isLit(c))) return [{ t: s.join('') }];
  const out = [];
  let a = 0;
  // leading decoration (〜) and shared kana
  while (a < s.length && isDeco(s[a])) a++;
  if (a) out.push({ t: s.slice(0, a).join(''), deco: true });
  let ri = 0;
  const lead = [];
  while (a < s.length && isLit(s[a]) && ri < r.length && hira(s[a]) === r[ri]) { lead.push(s[a]); a++; ri++; }
  if (lead.length) out.push({ t: lead.join('') });
  let b = s.length;
  let rj = r.length;
  const tail = [];
  while (b > a && isLit(s[b - 1]) && rj > ri && hira(s[b - 1]) === r[rj - 1]) { tail.unshift(s[b - 1]); b--; rj--; }
  const core = s.slice(a, b);
  const coreR = r.slice(ri, rj).join('');
  if (core.length) out.push(...alignCore(core, coreR));
  if (tail.length) out.push({ t: tail.join('') });
  return out.filter((p) => p.t);
}

function alignCore(chars, reading) {
  // runs of kana / non-kana
  const runs = [];
  for (const c of chars) {
    const k = isLit(c) ? 'k' : 'j';
    if (runs.length && runs[runs.length - 1].k === k) runs[runs.length - 1].t += c; else runs.push({ k, t: c });
  }
  const whole = [{ t: chars.join(''), r: reading || undefined }];
  if (!reading) return whole;
  if (runs.length === 1) return runs[0].k === 'j' ? whole : [{ t: runs[0].t }];
  const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const src = runs.map((x) => (x.k === 'k' ? esc(hira(x.t)) : '(.+?)')).join('');
  const lazy = reading.match(new RegExp('^' + src + '$'));
  const greedy = reading.match(new RegExp('^' + src.replace(/\(\.\+\?\)/g, '(.+)') + '$'));
  if (!lazy || !greedy || lazy.slice(1).join('|') !== greedy.slice(1).join('|')) return whole;
  let g = 1;
  return runs.map((x) => (x.k === 'k' ? { t: x.t } : { t: x.t, r: lazy[g++] }));
}

/** Inline sanity cases (run by the self-test). -> [{ in, got, want, ok }] */
export function rubySelfCheck() {
  const show = (ps) => ps.map((p) => (p.r ? `${p.t}(${p.r})` : p.t)).join('');
  const cases = [
    ['食べます', 'たべます', '食(た)べます'], ['買い物', 'かいもの', '買(か)い物(もの)'],
    ['スペイン語', 'すぺいんご', 'スペイン語(ご)'], ['お金', 'おかね', 'お金(かね)'],
    ['水', 'みず', '水(みず)'], ['〜円', 'えん', '〜円(えん)'], ['立ち上がる', 'たちあがる', '立(た)ち上(あ)がる'],
    ['食べ物', 'たべもの', '食(た)べ物(もの)'], ['勉強（する）', 'べんきょう（する）', '勉強(べんきょう)（する）'], ['3つ', 'みっつ', '3(みっ)つ'], ['ありがとう', 'ありがとう', 'ありがとう'], ['今日', 'きょう', '今日(きょう)'],
  ];
  return cases.map(([s, r, want]) => { const got = show(rubyParts(s, r)); return { in: `${s}/${r}`, got, want, ok: got === want }; });
}

/** <ruby> nodes for one word. furigana:false hides the rt (layout kept). */
export function rubyNodes(surface, reading) {
  return rubyParts(surface, reading).map((p) => {
    if (p.deco) return h('span.deco', { 'aria-hidden': 'true' }, p.t);
    if (!p.r) return document.createTextNode(p.t);
    return h('ruby', p.t, h('rt', p.r));
  });
}

/** A word (jp + reading) as inline nodes, with or without visible furigana. */
export function jpWord(text, reading, { furigana = true, cls = '' } = {}) {
  const el = h('span', { lang: 'ja', class: cls + (furigana ? '' : ' furi-off') }, rubyNodes(text, reading));
  return el;
}

// ------------------------------------------------------------------ sentence renderer + gloss
/** Should tokens be visually separated? (kana nights or few kanji) */
export function wantsGaps(tokens, { kanaNight = false } = {}) {
  if (kanaNight) return true;
  const txt = tokens.map((t) => t.t || '').join('');
  const kanji = Array.from(txt).filter((c) => hasKanji(c)).length;
  return kanji / Math.max(1, Array.from(txt).length) < 0.34;
}

/**
 * Render SentenceView tokens into a <p class="jp">. opts:
 *  tappable (true): words with v/g become button.w and open the gloss popover;
 *  gaps (auto): thin gaps between words; blank: (tk) => Node for the cloze gap;
 *  cls: extra classes for the <p>; tag: element tag ('p').
 */
export function renderSentence(sentence, opts = {}) {
  const tokens = (sentence && sentence.tokens) || [];
  const gaps = opts.gaps ?? wantsGaps(tokens, opts);
  const tappable = opts.tappable !== false;
  const p = h(opts.tag || 'p', { class: 'jp tks ' + (gaps ? 'tks--gaps ' : '') + (opts.cls || ''), lang: 'ja' });
  tokens.forEach((tk, i) => {
    let node;
    if (tk.blank) {
      node = opts.blank ? opts.blank(tk) : h('span.blank.is-active', { 'aria-label': 'hueco' }, ' ');
    } else if (tk.x) {
      node = h('span.tk.tk--x', tk.t);
    } else {
      const inner = tk.r ? rubyNodes(tk.t, tk.r) : [stripWaveDeco(tk.t)];
      const note = tk.n != null; // lectura larga: a （注） word, glossed with its note
      const canTap = tappable && (tk.v || tk.g || note || (tk.r && (tk.furigana === false || opts.tapReadings)));
      const furiOff = tk.r && tk.furigana === false;
      const extra = (note ? 'tk--note ' : '') + (tk.u ? 'tk--u ' : '');
      if (canTap) {
        node = h('button.w.tk', { class: extra + (furiOff ? 'furi-off ' : '') + (tk.p ? 'tk--p ' : '') + (!tk.v && !tk.g && !note ? 'w--plain' : ''),
          dataset: { v: tk.v, g: tk.g, i }, 'aria-label': tk.t }, inner);
        node.addEventListener('click', (e) => { e.stopPropagation(); toggleGloss(node, tk); });
      } else {
        node = h('span.tk', { class: extra + (furiOff ? 'furi-off ' : '') + (tk.p ? 'tk--p' : '') }, inner);
      }
    }
    if (i === 0) node.classList.add('tk--first');
    p.append(node);
  });
  return p;
}

function stripWaveDeco(t) {
  const s = String(t ?? '');
  if (/^[〜～]/.test(s)) return h('span', h('span.deco', { 'aria-hidden': 'true' }, s[0]), s.slice(1));
  return s;
}

let openWord = null;
let openGloss = null;
export function closeGloss() {
  if (openWord) openWord.classList.remove('is-open', 'is-peek');
  if (openGloss) openGloss.remove();
  openWord = null; openGloss = null;
}
document.addEventListener('click', (e) => { if (openGloss && !openGloss.contains(e.target)) closeGloss(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && openGloss) { closeGloss(); e.stopImmediatePropagation(); } }, true);

/** Gloss content for a token: vocab -> form, reading, meanings; grammar/particle -> title. */
export function glossFor(tk) {
  const items = (CONTENT && CONTENT.items) || {};
  if (tk.v && items[tk.v]) {
    const it = items[tk.v];
    return { jp: stripWave(it.jp || it.form), rd: it.kana && it.kana !== it.jp ? stripWave(it.kana) : (tk.r || null), es: (it.es || [it.meaning]).slice(0, 3).join(', ') };
  }
  if (tk.n != null) return { jp: tk.t, rd: tk.r || null, es: String(tk.n) };
  if (tk.g && items[tk.g]) return { jp: tk.t, rd: null, es: items[tk.g].title };
  if (tk.v) return { jp: tk.t, rd: tk.r || null, es: tk.gloss || '' };
  if (tk.r) return { jp: tk.t, rd: tk.r, es: '' };
  return null;
}

function toggleGloss(word, tk) {
  if (openWord === word) { closeGloss(); return; }
  closeGloss();
  const g = glossFor(tk);
  word.classList.add('is-open', 'is-peek');
  openWord = word;
  if (!g) return;
  const host = word.closest('.bubble, [data-gloss-host]') || word.parentElement;
  const box = h('span.gloss', { role: 'status' },
    h('span.gloss__jp', { lang: 'ja' }, g.jp), g.rd ? h('span.gloss__rd', { lang: 'ja' }, g.rd) : null, g.es ? h('span.gloss__es', g.es) : null);
  host.append(box);
  const hr = host.getBoundingClientRect();
  const wr = word.getBoundingClientRect();
  box.style.setProperty('--gloss-x', Math.max(10, Math.min(hr.width - 40, wr.left - hr.left + wr.width / 2 - 18)) + 'px');
  // place the popover just under the word inside the host
  box.style.top = (wr.bottom - hr.top + 10) + 'px';
  openGloss = box;
}

// ------------------------------------------------------------------ characters
export function character(id) {
  const c = CONTENT && CONTENT.characters && CONTENT.characters[id];
  return c || { id, name: id === 'c:tencho' ? '店長' : '', emoji: '🙂', color: '#8fb8e8' };
}
/** Display name: 店長（森さん） -> 店長 for compactness when short=true. */
export function charName(id, { short = false } = {}) {
  const n = character(id).name || '';
  return short ? n.replace(/（.*?）|\(.*?\)/g, '') : n;
}

/**
 * A character's face: the illustrated portrait when there is one (js/ui/art.js), otherwise a round
 * vermilion hanko seal with one character. A portrait that fails to load turns into the seal.
 */
export function avatar(id, size = '') {
  const c = character(id);
  const src = avatarFor(id);
  const seal = sealFor(id, c.name);
  const el = h('span.avatar', { class: (size ? 'avatar--' + size + ' ' : '') + (src ? 'avatar--img' : 'avatar--seal'), 'aria-hidden': 'true', dataset: { who: id } });
  const toSeal = () => {
    clear(el);
    el.classList.remove('avatar--img');
    el.classList.add('avatar--seal');
    el.append(h('span.avatar__seal', { lang: 'ja' }, seal));
  };
  if (src) {
    const img = h('img.avatar__img', { src, alt: '', width: '192', height: '192', decoding: 'async', draggable: 'false' });
    img.addEventListener('error', toSeal, { once: true });
    el.append(img);
  } else toSeal();
  return el;
}

const ROLE = { 'c:tencho': 'el encargado', 'c:you': 'vos' };
/**
 * Character line. body: Node|string|array (already rendered); opts: { es, role, narr, you, size, cls }.
 */
export function sayLine(who, body, opts = {}) {
  const you = opts.you || who === 'c:you';
  const bubble = h('div.bubble', { class: (opts.narr ? 'bubble--narr ' : '') + (you ? 'bubble--you ' : '') + (opts.bubbleCls || '') }, body,
    opts.es ? h('span.bubble__es', opts.es) : null);
  const name = opts.noName ? null : h('span.say__name', { lang: 'ja' }, charName(who, { short: true }),
    (opts.role ?? ROLE[who]) ? h('span.say__role', opts.role ?? ROLE[who]) : null);
  return h('div.say', { class: (you ? 'say--you ' : '') + (opts.cls || ''), dataset: { who } },
    avatar(who, opts.size || ''), h('div.say__body', name, bubble));
}

// ------------------------------------------------------------------ storefront header
/**
 * The shop front with neon sign and clock. opts: { time:'23:40', label, seg:{ n, of }, onPause, extra }
 * Returns the header; update with setClock(header, time) / setSeg(header, n, of).
 */
export function storefront(opts = {}) {
  const clock = h('div.clock', { role: 'timer', 'aria-label': 'Hora' },
    h('span.clock__label', opts.label || 'Turno noche'), h('span.clock__time'));
  const pause = opts.onPause ? h('button.btn.btn--ghost.btn--icon.btn--sm.pause-btn', { 'aria-label': 'Pausa', on: { click: opts.onPause } }, h('span.pause-btn__icon', { 'aria-hidden': 'true' })) : null;
  let header;
  if (opts.seg) {
    // the turn: one slim bar — pause · amber clock · shift progress 22:00 → 05:00 · yen
    const foot = h('div.storefront__foot',
      h('div.shiftline', { 'aria-hidden': 'true' }, h('span', '22:00'), h('span', '05:00')),
      h('div.segbar', { role: 'progressbar', 'aria-label': 'Avance del turno', 'aria-valuemin': '0' }));
    const yen = opts.yen != null ? h('span.bar-yen', { 'aria-label': `${opts.yen} yenes` }, h('span.coin-dot', { 'aria-hidden': 'true' }), fmt(opts.yen)) : null;
    header = h('header.storefront.storefront--bar', h('div.storefront__top', pause, clock, foot, yen), h('div.awning', { 'aria-hidden': 'true' }));
  } else {
    const top = h('div.storefront__top',
      h('div.sign', { 'aria-label': 'ヨルマート' }, h('span.sign__moon.moon-mark', { 'aria-hidden': 'true' }),
        h('span.sign__name', { lang: 'ja' }, 'ヨルマート'), h('span.sign__sub', { 'aria-hidden': 'true' }, '24H')),
      h('div.storefront__right', clock, pause));
    const foot = opts.extra ? h('div.storefront__foot', opts.extra) : h('div.storefront__pad');
    header = h('header.storefront', top, foot, h('div.awning', { 'aria-hidden': 'true' }));
  }
  setClock(header, opts.time || '22:00');
  if (opts.seg) setSeg(header, opts.seg.n, opts.seg.of);
  return header;
}

export function setClock(header, time) {
  const el = header.querySelector('.clock__time');
  if (!el) return;
  const [hh, mm] = String(time).split(':');
  clear(el).append(h('span', hh), h('span.clock__colon', ':'), h('span', mm));
}

export function setSeg(header, n, of) {
  const bar = header.querySelector('.segbar');
  if (!bar) return;
  const total = Math.max(1, of || 1);
  clear(bar);
  for (let i = 1; i <= total; i++) bar.append(h('i', { class: i < n ? 'is-done' : i === n ? 'is-now' : '' }));
  bar.setAttribute('aria-valuemax', String(total));
  bar.setAttribute('aria-valuenow', String(Math.max(0, n - 1)));
}

/** '23:40' -> data-hour value for the sky (23 0 1 2 3 4 5; 22:xx shares the 23 sky). */
export function skyHour(time) {
  const hh = parseInt(String(time).split(':')[0], 10);
  if (hh === 23 || (hh >= 0 && hh <= 5)) return String(hh);
  return hh >= 6 && hh < 12 ? '5' : '23';
}

/** Confetti burst inside a positioned parent; removes itself. */
export function confetti(parent) {
  if (reducedMotion()) return;
  const c = h('div.confetti', { 'aria-hidden': 'true' }, Array.from({ length: 12 }, () => h('i')));
  parent.append(c);
  setTimeout(() => c.remove(), 1900);
}
