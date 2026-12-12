// Lectura larga (SPEC §11): the long reading of a finished night, played with the same counter the
// episode re-read uses (js/ex/reading.js). Practice outside the turn: the only thing saved is the
// reading's record (core/reading.js recordReading) and, the first time, its yen.
import { h, storefront } from './dom.js';
import { createCounter } from './session.js';
import { hashQuery } from './meta-util.js';
import { readingData, readingStatus, recordReading } from '../core/reading.js';

export const lecturaScreen = {
  id: 'lectura',
  path: 'lectura',
  navbar: false,
  mount(view, app) {
    const n = Number(hashQuery().get('noche'));
    const c = app.content;
    const u = c.units.find((x) => x.n === n);
    const back = u ? `#/cuaderno?noche=${n}` : '#/cuaderno';
    const st = u ? readingStatus(app.state, c, u.id) : null;
    const data = st && st.has && st.open ? readingData(c, u, app.state) : null;
    if (!data) { setTimeout(() => app.go(back), 0); return null; }
    const header = storefront({ time: '04:30', label: 'Lectura' });
    const main = h('main.screen.turn-screen.ep-reader.rd-reader');
    view.root.append(header, main);
    const counter = createCounter(app, view, { header, main, onPause: () => app.go(back) });
    let alive = true;
    const task = {
      n: 1, of: 1, hour: '04:30', kind: 'reading', phase: 'reading', who: 'c:tencho', unit: u.id, cardId: null, itemId: null,
      isNew: false, isRetry: false, leech: null, production: false, data,
      // "Modo examen" lasts for the session (app.memo): the saved settings keep their fixed shape
      examMode: !!app.memo.readingExam,
      onExamMode: (on) => { app.memo.readingExam = !!on; },
      onResult: (res) => {
        const r = recordReading(app.state, u.id, res, app.now());
        app.commit(r.state);
        return { firstTime: r.firstTime, reward: r.reward };
      },
    };
    counter.runTask(task).then((out) => {
      if (!alive) return;
      if (out && out.action === 'again') app.go(`#/lectura?noche=${n}`); // same hash: the app re-renders the screen
      else app.go(back);
    }).catch((e) => console.error(e));
    return () => { alive = false; counter.destroy(); };
  },
};

export default lecturaScreen;
