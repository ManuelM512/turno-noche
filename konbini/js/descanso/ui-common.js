// Sala de descanso: shared UI pieces (kana keyboard, typed entry with live romaji, result card).
import { h, clear, jpWord, reducedMotion } from '../ui/dom.js';
import { romajiToKana } from '../core/kana.js';

// ---------------------------------------------------------------------------- kana keyboard
const PAGES = [
  { label: 'あ〜な', rows: ['あかさたな', 'いきしちに', 'うくすつぬ', 'えけせてね', 'おこそとの'] },
  { label: 'は〜ん', rows: ['はまやらわん', 'ひみ・り・を', 'ふむゆる・・', 'へめ・れ・・', 'ほもよろ・・'] },
  { label: '゛゜小', rows: ['がざだばぱゃ', 'ぎじぢびぴゅ', 'ぐずづぶぷょ', 'げぜでべぺっ', 'ごぞどぼぽー'] },
];

/**
 * On-screen kana keyboard. opts: { onKey(kana), onDelete(), onEnter(), enterLabel, enterId }.
 * -> { el, setStates({ か:'hit'|'near'|'miss' }), setEnabled(bool), setEnterLabel(text) }
 */
export function kanaKeyboard(opts) {
  let page = 0;
  let states = {};
  const grid = h('div.kbd__grid', { dataset: { page: '0' } });
  const tabs = PAGES.map((p, i) => h('button.kbd__tab', { 'aria-pressed': String(i === 0), on: { click: () => setPage(i) } }, h('span', { lang: 'ja' }, p.label)));
  const del = h('button.kbd__del', { 'aria-label': 'Borrar', dataset: { act: 'del' }, on: { click: () => opts.onDelete && opts.onDelete() } }, '⌫');
  const enter = h('button.btn.btn--primary.kbd__enter', { dataset: { act: opts.enterId || 'enter' }, on: { click: () => opts.onEnter && opts.onEnter() } }, opts.enterLabel || 'Probar');
  const el = h('div.kbd', { on: { mousedown: (e) => { if (e.target.closest('button')) e.preventDefault(); } } }, h('div.kbd__bar', del, enter), h('div.kbd__tabs', { role: 'group', 'aria-label': 'Páginas del teclado' }, tabs), grid);

  function paint() {
    clear(grid);
    grid.dataset.page = String(page);
    for (const row of PAGES[page].rows) {
      for (const c of Array.from(row)) {
        if (c === '・') { grid.append(h('span.kkey.kkey--blank', { 'aria-hidden': 'true' })); continue; }
        const st = states[c];
        grid.append(h('button.kkey', { lang: 'ja', class: st ? 'is-' + st : '', dataset: { k: c }, 'aria-label': c + (st === 'hit' ? ', en su lugar' : st === 'near' ? ', está en otro lugar' : st === 'miss' ? ', no está' : ''),
          on: { click: () => opts.onKey && opts.onKey(c) } }, c));
      }
    }
    tabs.forEach((t, i) => t.setAttribute('aria-pressed', String(i === page)));
  }
  function setPage(i) { page = i; paint(); }
  paint();
  return {
    el,
    setStates(s) { states = s || {}; paint(); },
    setEnabled(v) { enter.disabled = !v; },
    setEnterLabel(t) { enter.textContent = t; },
    enterButton: enter,
  };
}

// ---------------------------------------------------------------------------- typed entry
const isLatin = (c) => /[a-zA-Z]/.test(c);
const splitBuf = (s) => {
  const chars = Array.from(s);
  let i = chars.length;
  while (i > 0 && isLatin(chars[i - 1])) i--;
  return { kana: chars.slice(0, i), pending: chars.slice(i).join('') };
};

/**
 * Typed entry: letters become kana live (romaji), the kana keyboard appends kana.
 * opts: { max?, onChange(), onEnter(), onEscape(), active?() }  -> { value(), final(), count(), push(kana), key(e), back(), clear(), set(str), destroy() }
 * Pending latin letters (a "k" waiting for its vowel) stay at the end of value() and do not count.
 */
export function createEntry(opts = {}) {
  let buf = '';
  const change = () => { if (opts.onChange) opts.onChange(); };
  const count = () => splitBuf(buf).kana.length;
  const api = {
    value: () => buf,
    count,
    pending: () => splitBuf(buf).pending,
    /** Kana only, with a lone trailing n turned into ん. */
    final() { return romajiToKana(buf, { final: true }); },
    kanaOnly() { const f = romajiToKana(buf, { final: true }); return splitBuf(f).pending ? null : f; },
    push(kana) {
      const { kana: ks } = splitBuf(buf);
      if (opts.max && ks.length >= opts.max) return false;
      buf = ks.join('') + kana;
      change();
      return true;
    },
    letter(ch) {
      const next = romajiToKana(buf + ch.toLowerCase());
      if (opts.max && splitBuf(next).kana.length > opts.max) return false;
      buf = next;
      change();
      return true;
    },
    back() { const a = Array.from(buf); a.pop(); buf = a.join(''); change(); },
    clear() { buf = ''; change(); },
    set(s) { buf = s; change(); },
  };
  const onKey = (e) => {
    if (opts.active && !opts.active()) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (document.querySelector('.sheet-backdrop')) return;
    if (e.key === 'Escape') { if (opts.onEscape) { e.preventDefault(); opts.onEscape(); } return; }
    if (e.key === 'Enter') {
      if (e.target?.closest?.('button, a')) return;
      e.preventDefault(); if (opts.onEnter) opts.onEnter(); return;
    }
    if (e.key === 'Backspace') { e.preventDefault(); api.back(); return; }
    if (e.key.length === 1 && (isLatin(e.key) || e.key === '-') && !(e.key === ' ')) { e.preventDefault(); api.letter(e.key === '-' ? 'ー' : e.key); return; }
    if (e.key.length === 1 && /[぀-ヿ]/.test(e.key)) { e.preventDefault(); api.push(e.key); }
  };
  document.addEventListener('keydown', onKey);
  api.destroy = () => document.removeEventListener('keydown', onKey);
  return api;
}

// ---------------------------------------------------------------------------- small pieces
/** Japanese word with furigana per the shared rule. */
export function wordNode(item, furigana, cls = '') {
  return jpWord(item.jp, item.kana, { furigana, cls });
}

export function listenButton(audio, readings, { compact = false } = {}) {
  const text = readings.find((reading) => reading && audio?.canSay?.(reading));
  if (!text) return null;
  return h('button.btn.btn--secondary.dg-listen', {
    class: compact ? 'sh-word__speak' : '',
    on: { click: () => audio.speak(text) },
  }, compact ? [
    h('span', { 'aria-hidden': 'true' }, '🔊'),
    h('span.visually-hidden', 'Escuchar ', h('span', { lang: 'ja' }, readings.find(Boolean))),
  ] : '🔊 Escuchar');
}

/** Result card: { icon, title, lines: [Node|string], actions: [Node] , stamp? } */
export function resultCard({ icon, title, lines = [], extra = [], actions = [], tone = '' }) {
  return h('section.dg-result', { class: tone ? 'dg-result--' + tone : '', 'aria-live': 'polite' },
    h('div.dg-result__head', h('span.dg-result__icon', { 'aria-hidden': 'true' }, icon || '✓'), h('h2.dg-result__title', title)),
    ...lines.map((l) => (l instanceof Node ? l : h('p.dg-result__line', l))),
    ...extra,
    h('div.dg-result__actions', actions));
}

export function tone(app) { return { reduced: reducedMotion() }; }
export const delay = (ms) => new Promise((r) => setTimeout(r, ms));
export const sfx = (app, name) => { try { app.audio.sfx(name); } catch { /* ignore */ } };
