// Re-read a finished night's episode with the same player the shift uses (js/ex/dialogue.js),
// without questions: nothing is scored and nothing is saved.
import { h, storefront, sayLine } from './dom.js';
import { createCounter } from './session.js';
import { hashQuery } from './meta-util.js';
import { unitStatus } from '../core/engine.js';
import { hasKanji } from '../core/kana.js';

/** Build the dialogue task data from the course content (same shape as the engine's). */
export function episodeData(content, unit) {
  const dlg = unit.dialogue || {};
  const lines = [];
  for (const ln of dlg.lines || []) {
    if (ln && typeof ln.narr === 'string') { lines.push({ narr: ln.narr }); continue; }
    const s = ln && content.sentences[ln.s];
    if (!s) continue;
    const who = ln.who || s.who || unit.character;
    const ch = content.characters[who];
    const tokens = s.tokens.map((tk) => {
      const out = { ...tk };
      if (tk.v && content.items[tk.v]) out.gloss = content.items[tk.v].meaning;
      out.furigana = !!(tk.r && hasKanji(tk.t));
      return out;
    });
    lines.push({ who, name: ch ? ch.name : null, sentence: { id: s.id, jp: s.jp, es: s.es, who, tokens }, speak: s.tokens.map((t) => t.r || t.t).join('') });
  }
  const ch = content.characters[unit.character];
  return { unit: unit.id, n: unit.n, title: dlg.title || unit.title, character: unit.character, name: ch ? ch.name : null,
    recap: dlg.recap || null, hook: dlg.hook || null, lines, questions: [], romaji: null };
}

export const episodioScreen = {
  id: 'episodio',
  path: 'episodio',
  navbar: false,
  mount(view, app) {
    const n = Number(hashQuery().get('noche'));
    const c = app.content;
    const u = c.units.find((x) => x.n === n);
    const st = u && unitStatus(app.state, c).find((x) => x.unit === u.id);
    const back = `#/cuaderno?noche=${n}`;
    if (!u || !st || st.status !== 'done' || !u.dialogue) { setTimeout(() => app.go(u ? back : '#/cuaderno'), 0); return null; }
    const header = storefront({ time: '00:30', label: 'Episodio' });
    const main = h('main.screen.turn-screen.ep-reader');
    view.root.append(header, main);
    const counter = createCounter(app, view, { header, main, onPause: () => app.go(back) });
    const data = episodeData(c, u);
    let alive = true;
    if (!data.lines.some((l) => l.sentence)) {
      main.append(sayLine('c:tencho', h('p.say-text', 'Este episodio todavía no tiene líneas escritas.')),);
      counter.setBottom(h('div.action-bar', h('a.btn.btn--primary', { href: back }, 'Volver al cuaderno')));
    } else {
      const task = { n: 1, of: 1, hour: '00:30', kind: 'dialogue', phase: 'dialogue', who: u.character, unit: u.id, cardId: null, itemId: null, isNew: false, isRetry: false, leech: null, production: false, data };
      counter.runTask(task).then(() => { if (alive) app.go(back); }).catch((e) => console.error(e));
    }
    return () => { alive = false; counter.destroy(); };
  },
};

export default episodioScreen;
