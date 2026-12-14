// intro: 店長 sticks a new sticker on the fridge and explains it; you keep it in your apron.
// Optional guess first (loanwords, kanji with parts). Audio with a Japanese voice; otherwise
// the mora rhythm (one pulse per mora) with the morae lighting up. Not scored.
import { h, clear, sayLine, renderSentence, rubyNodes, romajiCrib, posLabel, stripWave } from './common.js';
import { moraPattern, playMoraRhythm } from '../core/audio.js';
import { strokeButton } from '../ui/trazos.js';

export const id = 'intro';
export const canRun = () => true;

const TEMPO = 150;

function audioRow(task, api) {
  const d = task.data;
  const kana = d.type === 'kana' ? d.ch : d.type === 'vocab' ? stripWave(d.kana) : d.type === 'kanji' ? null : null;
  if (api.caps.voice && d.speak && (!api.canSay || api.canSay(d.speak))) {
    return { el: h('div.sound-row', h('button.btn.btn--secondary.btn--sm', { on: { click: () => api.speak(d.speak) } }, '🔊 Escuchar')), auto: () => api.speak(d.speak) };
  }
  if (!kana) return { el: null, auto: () => {} };
  const pat = moraPattern(kana);
  if (!pat.length) return { el: null, auto: () => {} };
  const pills = pat.map((m) => h('span.mora', { class: (m.silent ? 'mora--silent ' : '') + (m.beats > 1 ? 'mora--long' : ''), lang: 'ja' }, m.silent ? '・' : m.mora));
  let playing = false;
  const play = async () => {
    if (playing) return;
    playing = true;
    const beat = 60000 / TEMPO;
    let t = 0;
    pat.forEach((m, i) => {
      setTimeout(() => { pills.forEach((p) => p.classList.remove('is-on')); pills[i].classList.add('is-on'); }, t);
      t += beat * (m.beats || 1);
    });
    setTimeout(() => { pills.forEach((p) => p.classList.remove('is-on')); playing = false; }, t + 60);
    playMoraRhythm(kana, { tempo: TEMPO });
  };
  const el = h('div.sound-row',
    h('button.btn.btn--secondary.btn--sm', { on: { click: play }, 'aria-label': 'Ritmo de la palabra' }, '🥁 Ritmo'),
    h('span.morae', { 'aria-label': `${pat.length} pulsos` }, pills),
    h('span.sound-row__note', pat.length === 1 ? '1 pulso' : `${pat.length} pulsos`));
  return { el, auto: play };
}

function stickerFor(task, api) {
  const d = task.data;
  const parts = [];
  const badge = h('span.sticker__badge', 'Nuevo');
  if (d.type === 'kana') {
    parts.push(h('div.sticker__glyph', { lang: 'ja' }, d.ch),
      h('div.sticker__reading', h('span.sticker__say', 'se lee'), h('span.sticker__romaji.sticker__romaji--big', d.romaji)),
      h('div.sticker__meaning.sticker__meaning--sm', d.script === 'k' ? 'katakana' : 'hiragana'));
    if (d.mn) parts.push(h('div.sticker__mn', h('strong', 'Truco'), d.mn));
    if (d.confuse && d.confuse.length) parts.push(h('div.sticker__ojo', 'Ojo, no confundir con ', d.confuse.map((c, i) => [i ? ' · ' : '', h('b', { lang: 'ja' }, c.ch), ` (${c.ro})`])));
  } else if (d.type === 'vocab') {
    const word = stripWave(d.jp);
    const long = Array.from(word).length > 2;
    parts.push(h('div.sticker__glyph', { class: long ? 'sticker__glyph--word' : '', lang: 'ja' }, rubyNodes(d.jp, d.kana !== d.jp ? d.kana : null)));
    const showRomaji = !!d.romajiHints;
    if (d.kana !== d.jp || showRomaji) {
      parts.push(h('div.sticker__reading', d.kana !== d.jp ? h('span.jp', { lang: 'ja' }, stripWave(d.kana)) : null, showRomaji ? h('span.sticker__romaji', d.romaji) : null));
    }
    parts.push(h('div.sticker__meaning', d.es.join(', ')), d.pos && posLabel(d.pos) ? h('div.sticker__pos', posLabel(d.pos)) : null);
    if (d.note) parts.push(h('div.sticker__mn', h('strong', 'Ojo'), d.note));
  } else if (d.type === 'kanji') {
    parts.push(h('div.sticker__glyph', { lang: 'ja' }, d.ch), h('div.sticker__meaning', d.es.join(', ')));
    const rd = [];
    if (d.kun && d.kun.length) rd.push(h('span.sticker__rd', h('small', 'kun'), h('span', { lang: 'ja' }, d.kun.join('、'))));
    if (d.on && d.on.length) rd.push(h('span.sticker__rd', h('small', 'on'), h('span', { lang: 'ja' }, d.on.join('、'))));
    if (rd.length) parts.push(h('div.sticker__reading', rd));
    if (d.parts && d.parts.length > 1) parts.push(h('div.sticker__parts', d.parts.map((p, i) => [i ? h('span.plus', '+') : null, h('span.part', h('b', { lang: 'ja' }, p.p), h('small', p.es || '')) ])));
    if (d.mn) parts.push(h('div.sticker__mn', h('strong', 'Truco'), d.mn));
    if (d.words && d.words.length) parts.push(h('div.sticker__words', d.words.slice(0, 3).map((w) => h('span.sticker__word', h('span', { lang: 'ja' }, rubyNodes(w.jp, w.kana)), ' ', Array.isArray(w.es) ? w.es[0] : w.es))));
    // "también en": words already met that write this kanji (Content.kanjiWords, filtered by seen)
    const seen = (api.app && api.app.state && api.app.state.seen) || {};
    const own = new Set((d.words || []).map((w) => w.id));
    const kw = ((api.app && api.app.content.kanjiWords) || {})[task.itemId] || [];
    const also = kw.filter((w) => seen[w.id] && !own.has(w.id)).slice(0, 4);
    if (also.length) parts.push(h('div.sticker__also', h('small', 'También en: '), also.map((w, i) => [i ? '・' : null, h('span', { lang: 'ja' }, rubyNodes(w.jp, w.kana)), h('small', ` ${w.es}`)])));
  } else if (d.type === 'grammar') {
    parts.push(h('div.sticker__title', d.title), d.pattern ? h('div.sticker__pattern', { lang: 'ja' }, d.pattern) : null,
      h('div.sticker__mn', h('strong', 'Cómo va'), d.explainFull || d.explain));
    if (d.contrast) parts.push(h('div.sticker__ojo', h('b', 'No confundir: '), d.contrast));
  }
  if (d.example) {
    parts.push(h('div.sticker__ex', { dataset: { glossHost: '' } }, renderSentence(d.example, { kanaNight: !!d.romajiHints }), h('p.sticker__ex-es', d.example.es)));
  }
  const crib = d.type === 'vocab' ? romajiCrib(d.romajiHints) : null;
  return h('article.sticker', { class: 'sticker--' + d.type }, badge, parts, crib);
}

export function render(el, task, api) {
  const d = task.data;
  return new Promise((resolve) => {
    const fridge = h('div.fridge');
    const words = { kana: 'una letra nueva', vocab: 'una palabra nueva', kanji: 'un kanji nuevo', grammar: 'una forma de decir nueva' }[d.type] || 'algo nuevo';
    const bubble = h('p.say-text');
    el.append(sayLine(api.who, bubble), fridge);

    const reveal = (pre) => {
      bubble.textContent = pre || `Te pego ${words} en la heladera. Miralo bien y guardalo en el delantal.`;
      clear(fridge).append(stickerFor(task, api));
      const a = audioRow(task, api);
      // kana and kanji: how it is written by hand (a sheet; practice only, outside the turn's flow)
      const tz = (d.type === 'kana' || d.type === 'kanji') ? strokeButton(api.app, d.ch, { label: d.type === 'kanji' ? (d.es || []).join(', ') : d.romaji }) : null;
      if (tz) { if (a.el) a.el.append(tz); else fridge.append(h('div.sound-row', tz)); }
      if (a.el) fridge.append(a.el);
      fridge.classList.add('is-in');
      api.bar({ label: 'Guardar en el delantal', submit: () => resolve({ correct: true, ms: api.elapsed(), hintUsed: false, firstTry: true, sfx: 'stamp' }), enabled: true });
      setTimeout(a.auto, 450 * api.pace);
    };

    if (d.guess && d.guess.options && d.guess.options.length) {
      bubble.textContent = d.type === 'kanji' ? 'Antes de explicarte: mirá las partes. ¿Qué te parece que significa?' : 'Antes de decírtelo: leelo en voz alta. ¿Qué te suena que es?';
      const guessCard = h('article.sticker.sticker--guess',
        h('span.sticker__badge', '¿Qué será?'),
        d.type === 'kanji' ? h('div.sticker__glyph', { lang: 'ja' }, d.ch) : h('div.sticker__glyph.sticker__glyph--word', { lang: 'ja' }, stripWave(d.guess.prompt)),
        d.type === 'kanji' ? h('p.sticker__hint', { lang: 'ja' }, d.guess.prompt) : (d.romaji ? h('p.sticker__hint.mono', d.romaji) : null));
      const choices = h('div.choices.choices--list.guess-choices');
      fridge.append(guessCard);
      el.append(choices);
      const btns = d.guess.options.map((o, i) => {
        const b = h('button.choice', { dataset: { idx: i, guess: '' }, on: { click: () => pick(i) } }, h('span.choice__es', o.text));
        choices.append(b);
        return b;
      });
      let picked = false;
      const pick = (i) => {
        if (picked) return;
        picked = true;
        const ok = i === d.guess.answer;
        btns.forEach((b, j) => { b.disabled = true; b.classList.add(j === d.guess.answer ? 'is-correct' : j === i ? 'is-wrong' : 'is-dimmed'); });
        api.sfx(ok ? 'correct' : 'almost');
        setTimeout(() => { choices.remove(); reveal(ok ? '¡Bien visto! Así se aprende: adivinando. Ahora te lo pego en la heladera.' : `Buen intento. Es «${d.guess.options[d.guess.answer].text}». Te lo pego en la heladera.`); }, 750 * api.pace);
      };
      api.bar({ label: 'Elegí una', submit: () => {}, enabled: false });
      api.keys((n) => pick(n - 1));
      return;
    }
    reveal();
  });
}

export default { id, canRun, render };
