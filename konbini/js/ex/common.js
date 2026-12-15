// Shared pieces for exercise modules (js/ex/*). Each module exports
//   { id, canRun(ctx), render(el, task, api) -> Promise<Outcome> }
// and only draws Task.data; the engine already decided everything pedagogical.
// `api` comes from the turn runner (js/ui/session.js):
//   api.bar({ label, submit, hint?, hintLabel?, enabled? }) -> { setEnabled, setLabel, hideHint }
//   api.keys(fn(digit)) · api.speak(text) · api.canSay(text) · api.sfx(name) · api.elapsed() · api.caps · api.app · api.who
import { h, clear, renderSentence, rubyNodes, sayLine, looksJa, stripWave, charName } from '../ui/dom.js';
import { hasKanji, romajiToKana } from '../core/kana.js';
import { checkAnswer, diffKana } from '../core/answer.js';

export { h, clear, renderSentence, rubyNodes, sayLine, looksJa, stripWave };
export const charNameShort = (id) => charName(id, { short: true });

export function answerDiff(value, target) {
  const expected = (hasKanji(value) ? target.jp : target.kana) || target.jp || target.kana || target.alts?.[0] || '';
  const diff = diffKana(value, expected);
  const line = (label, chars, cls) => h('p', label, h('span', { lang: 'ja' },
    chars.map(({ ch, ok }) => ok ? ch : h('mark.' + cls, ch))));
  return h('div.diff-hint', { role: 'status' },
    line('Pusiste: ', diff.given, 'diff-bad'),
    line('Era: ', diff.expected, 'diff-want'));
}

/** Japanese option text with optional furigana (opt: { text, reading?, furigana? }). */
export function jpText(opt, { cls = '' } = {}) {
  const off = opt.reading && opt.furigana === false;
  return h('span', { lang: 'ja', class: cls + (off ? ' furi-off' : '') },
    opt.reading ? rubyNodes(opt.text, opt.reading) : stripWaveText(opt.text));
}
function stripWaveText(t) {
  const s = String(t ?? '');
  return /^[〜～]/.test(s) ? [h('span.deco', { 'aria-hidden': 'true' }, s[0]), s.slice(1)] : s;
}

/** Small romaji crib for kana not yet mastered (kana nights only): { か:'ka' } */
export function romajiCrib(map) {
  if (!map || !Object.keys(map).length) return null;
  return h('p.crib', { 'aria-label': 'Ayuda de lectura' }, Object.entries(map).map(([k, v]) =>
    h('span.crib__item', h('span', { lang: 'ja' }, k), h('span.crib__ro', v))));
}

/**
 * Generic single-answer choice flow (mc-meaning, mc-form, listen-pick, trucha, translate-pick, cloze
 * choice, conjugate choice). opts:
 *   container: element that receives the option buttons; options; answer (index);
 *   renderOpt(opt, i) -> children; itemTag ('button.choice'); label (primary); hint (bool: remove a wrong one);
 *   onReveal(correct, given) optional extra marking (e.g. fill the cloze blank).
 */
export function choiceFlow(api, task, opts) {
  return new Promise((resolve) => {
    const { container, options, answer } = opts;
    let sel = -1;
    let hintUsed = false;
    let done = false;
    const btns = options.map((o, i) => {
      const b = h(opts.itemTag || 'button.choice', { dataset: { idx: i }, 'aria-pressed': 'false',
        on: { click: () => { if (sel === i && !done) submit(); else pick(i); } } },
      options.length <= 9 ? h('span.key-hint', { 'aria-hidden': 'true' }, String(i + 1)) : null,
      opts.renderOpt(o, i));
      container.append(b);
      return b;
    });
    const pick = (i) => {
      if (done || i < 0 || i >= btns.length || btns[i].classList.contains('is-dimmed')) return;
      sel = i;
      btns.forEach((b, j) => { b.classList.toggle('is-selected', j === i); b.setAttribute('aria-pressed', String(j === i)); });
      api.sfx('tap');
      bar.setEnabled(true);
    };
    const submit = () => {
      if (done || sel < 0) return;
      done = true;
      const correct = sel === answer;
      btns.forEach((b, j) => {
        b.classList.remove('is-selected');
        b.disabled = true;
        if (j === answer) b.classList.add('is-correct');
        else if (j === sel) b.classList.add('is-wrong');
        else b.classList.add('is-dimmed');
      });
      if (opts.onReveal) opts.onReveal(correct, options[sel]);
      resolve({ correct, ms: api.elapsed(), hintUsed, firstTry: true, given: options[sel] && options[sel].text, sfx: opts.sfx });
    };
    const hint = typeof opts.hint === 'function' ? () => { if (opts.hint()) { hintUsed = true; bar.hideHint(); } } : opts.hint && options.length >= 3 ? () => {
      const wrong = btns.map((b, j) => j).filter((j) => j !== answer && j !== sel && !btns[j].classList.contains('is-dimmed'));
      if (wrong.length <= 1) return;
      const j = wrong[Math.floor(Math.random() * wrong.length)];
      btns[j].classList.add('is-dimmed'); btns[j].disabled = true;
      hintUsed = true;
      bar.hideHint();
    } : null;
    const bar = api.bar({ label: opts.label || 'Comprobar', submit, hint, hintLabel: opts.hintLabel || 'Descartar una', enabled: false });
    api.keys((d) => { pick(d - 1); });
  });
}

/**
 * Live romaji -> kana input that also works with a real IME (composition) and kana typed directly.
 * opts: { script:'h'|'k', cls, placeholder, label, onInput(text), onEnter() }
 * -> { input, value() (final kana), raw(), set(v), focus(), lock(), echo(el) }
 */
export function kanaInput(opts = {}) {
  let composing = false;
  const input = h('input.kana-input', {
    class: opts.cls || '', type: 'text', autocomplete: 'off', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false',
    enterkeyhint: 'done', placeholder: opts.placeholder || '', 'aria-label': opts.label || 'Tu respuesta', lang: 'ja',
  });
  const script = opts.script === 'k' ? 'k' : 'h';
  const conv = (v, final = false) => romajiToKana(String(v).toLowerCase(), { script, final });
  const preview = () => (composing ? conv(input.value) : input.value);
  const update = () => {
    if (!composing && /[a-z\-]/i.test(input.value)) {
      const atEnd = input.selectionStart === input.value.length;
      const v = conv(input.value);
      if (v !== input.value) { input.value = v; if (atEnd) input.setSelectionRange(v.length, v.length); }
    }
    if (opts.onInput) opts.onInput(preview());
  };
  input.addEventListener('compositionstart', () => { composing = true; });
  input.addEventListener('compositionend', () => { composing = false; update(); });
  input.addEventListener('input', (e) => { if (e.isComposing) { composing = true; if (opts.onInput) opts.onInput(preview()); return; } update(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.isComposing && !composing) { e.preventDefault(); e.stopPropagation(); if (opts.onEnter) opts.onEnter(); }
  });
  return {
    input,
    raw: () => input.value,
    value: () => conv(input.value, true).trim(),
    preview,
    set(v) { input.value = v; update(); },
    focus() { setTimeout(() => { try { input.focus({ preventScroll: true }); } catch { /* ignore */ } }, 30); },
    lock() { input.readOnly = true; input.blur(); },
    unlock() { input.readOnly = false; },
  };
}

/** Split live input into converted kana + trailing pending latin for the LCD echo. */
export function echoParts(text) {
  const m = String(text).match(/^(.*?)([a-z'\-]*)$/i);
  return { kana: m ? m[1] : text, pending: m ? m[2] : '' };
}

/**
 * Typed-answer flow with checkAnswer and one free retry on a near miss.
 *   ki: kanaInput; target; onCheck(state: 'near'|'ok'|'wrong', res, value) for visuals;
 *   hint(): optional, returns true if a hint was shown; label.
 */
/** Spanish prompt text to show: the engine's disambiguated cue when there is one. */
export const cueOf = (p) => (p && p.lang !== 'ja' && p.kind !== 'romaji' && p.cue) || (p && p.text) || '';

export function typedFlow(api, ki, target, opts = {}) {
  return new Promise((resolve) => {
    let near = null;
    let realNear = false;
    let synTries = 0;
    let hintUsed = false;
    let done = false;
    const submit = () => {
      if (done) return;
      const v = ki.value();
      if (!v) { ki.focus(); return; }
      const res = checkAnswer(v, target);
      if (res.ok) {
        done = true; ki.lock();
        if (opts.onCheck) opts.onCheck('ok', res, v);
        resolve({ correct: true, ms: api.elapsed(), hintUsed, firstTry: true, nearMiss: near || undefined, given: v, note: res.note, sfx: opts.sfx });
        return;
      }
      const syn = opts.synonym ? opts.synonym(v) : null;
      if (syn && synTries < 2) {
        synTries++;
        if (!near) near = 'synonym';
        if (opts.onCheck) opts.onCheck('near', { ...res, near: 'synonym', message: syn.message || 'Esa también significa eso, pero acá busco otra palabra.' }, v);
        ki.focus();
        return;
      }
      if (res.near && (!near || near === 'synonym') && !realNear) {
        realNear = true;
        near = res.near;
        api.sfx('almost');
        if (opts.onCheck) opts.onCheck('near', res, v);
        ki.focus();
        return;
      }
      done = true; ki.lock();
      if (opts.onCheck) opts.onCheck('wrong', res, v);
      resolve({ correct: false, ms: api.elapsed(), hintUsed, firstTry: !near, nearMiss: near || undefined, given: v, nearMessage: near ? res.message : undefined });
    };
    ki.input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); submit(); } });
    const bar = api.bar({
      label: opts.label || 'Comprobar', submit,
      hint: opts.hint ? () => { if (opts.hint()) { hintUsed = true; bar.hideHint(); ki.focus(); } } : null,
      hintLabel: opts.hintLabel || 'Pista', enabled: true,
    });
    ki.focus();
  });
}

/** Prompt line said by the current customer: who + Spanish/Japanese content. */
export function customerSays(api, body, opts = {}) {
  return sayLine(api.who, body, opts);
}

export const posLabel = (pos) => ({
  n: 'sustantivo', v1: 'verbo', v5: 'verbo', vs: 'verbo con する', vk: 'verbo', 'adj-i': 'adjetivo', 'adj-na': 'adjetivo', adv: 'adverbio',
  prt: 'partícula', exp: 'expresión', ctr: 'contador', num: 'número', pn: 'pronombre', conj: 'conjunción', int: 'interjección',
}[pos] || '');
