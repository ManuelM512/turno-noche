// Screens outside the exercises: home, episode, long reading, break-room games, notebook, signs, ticket.
// page.eval is CDP Runtime.evaluate in our own headless browser on the local game.
import { launch, sleep } from './cdp.mjs';
import { writeFileSync, existsSync, readFileSync } from 'node:fs';
const out = process.argv[2];
const only = process.argv[4] ? process.argv[4].split(',') : null;
const page = await launch({ profile: process.argv[3] });
const B = 'http://localhost:8140/';
const tapsFile = out + '/taps.json';
const taps = existsSync(tapsFile) ? JSON.parse(readFileSync(tapsFile, 'utf8')) : {};
const shot = (name) => page.shot(`${out}/${name}.png`);
const txt = (n = 300) => page.eval(`document.body.innerText.replace(/\\n+/g,' | ').slice(0,${n})`);
const go = async (hash, wait = 1400) => { await page.eval(`location.hash='${hash}'`); await sleep(wait); };
const FIND = `(q, exact) => [...document.querySelectorAll('button, a, [role=button], .w, [data-idx], [data-key]')].filter(e => e.offsetParent !== null).find(e => { const t = e.textContent.replace(/\\s+/g,' ').trim(); return exact ? t === q : t.includes(q); })`;
const tapText = async (name, q, exact = false, wait = 450) => {
  const r = await page.eval(`(() => { const e = (${FIND})(${JSON.stringify(q)}, ${exact}); if (!e) return null; const r = e.getBoundingClientRect(); e.click(); return { x: Math.round(r.x + r.width/2), y: Math.round(r.y + r.height/2) }; })()`);
  if (!r) throw new Error('no element with text ' + q);
  if (name) taps[name] = r; await sleep(wait); return r;
};
const tapSel = async (name, sel, i = 0, wait = 450) => {
  const r = await page.eval(`(() => { const e = document.querySelectorAll(${JSON.stringify(sel)})[${i}]; if (!e) return null; const r = e.getBoundingClientRect(); e.click(); return { x: Math.round(r.x + r.width/2), y: Math.round(r.y + r.height/2) }; })()`);
  if (!r) throw new Error('no element ' + sel);
  if (name) taps[name] = r; await sleep(wait); return r;
};
const typeKeys = async (s, delay = 90) => { for (const ch of s) { await page.key(ch); await sleep(delay); } };
const boot = async (store, extra = '') => { await page.goto(`${B}?store=${store}${extra}#/`, 500); await page.until(`!!window.__app && !/Abriendo/.test(document.body.innerText)`, 20000); await sleep(800); };
const place70 = async () => {
  await boot('promo70');
  if (await page.eval(`Object.keys(window.__app.state.units).length`) > 60) return;
  await page.eval(`(async () => { const E = await import('/js/core/engine.js'); const { rngFrom } = await import('/js/core/rng.js'); const app = window.__app; const now = app.now();
    let s = E.applyPlacement(app.state, app.content, 70, now, rngFrom('promo', 70)).state;
    s = { ...s, meta: { ...s.meta, flags: { ...s.meta.flags, onboarded: true, firstRunAt: now - 86400000 * 40 } } }; app.commit(s); })()`);
  await boot('promo70');
};
const jobs = {
  async home() {
    await boot('promorich', '&loadsave=dev/rich.json');
    await sleep(1500);
    try { await tapText(null, 'Entendido', true, 600); } catch (e) { /* no install sheet */ }
    await sleep(7000); // toasts leave
    await page.eval(`window.scrollTo(0,0)`); await sleep(300);
    await shot('home-1'); console.log('home:', await txt(160));
    await page.eval(`window.scrollTo(0, 520)`); await sleep(500); await shot('home-2');
    await page.eval(`window.scrollTo(0,0)`);
  },
  async cuaderno() {
    await place70(); await go('#/cuaderno'); await page.eval(`window.scrollTo(0,0)`); await sleep(400); await shot('cuaderno-1');
    await page.eval(`window.scrollTo(0, 900)`); await sleep(500); await shot('cuaderno-2');
    await go('#/carteles'); await shot('carteles-1');
  },
  async episodio() {
    await place70(); await go('#/episodio?noche=32', 2000); await shot('ep-1');
    for (let i = 2; i <= 9; i++) {
      try { await tapSel(i === 2 ? 'ep-next' : null, '[data-act="primary"]', 0, 1300); } catch (e) { break; }
      await shot('ep-' + i); console.log('ep-' + i, '::', (await txt(2000)).slice(-170));
      if (i === 4) { try { const r = await tapSel('ep-word', '.ep-line .w', 2, 700); await shot('ep-gloss'); await page.click(5, 300); await sleep(300); } catch (e) { console.log('gloss failed', e.message); } }
    }
  },
  async lectura() {
    await place70(); await go('#/lectura?noche=66', 1800); await shot('lect-1');
    await tapText('lect-exam', 'Modo examen', true, 800); await shot('lect-2');
    try { await tapSel('lect-word', 'main .w', 6, 800); await shot('lect-3'); await page.click(5, 200); await sleep(300); } catch (e) { console.log('word tap failed', e.message); }
    await tapText(null, 'Modo examen', true, 600);
    await tapText('lect-go', 'Ya leí', false, 1200); await shot('lect-4'); console.log('lect q:', (await txt(3000)).slice(-260));
    const ans = await page.eval(`window.__app.content.unitById.u66.reading.questions[0].answer`);
    await page.key(String(ans + 1)); await sleep(500); await shot('lect-5');
    await page.key('Enter'); await sleep(1000); await shot('lect-6'); console.log('lect fb:', (await txt(4000)).slice(-200));
  },
  async kanji() {
    await place70(); await go('#/descanso/kanji/practica', 1800); await shot('g-kanji-1');
    for (const [i, w] of ['tomodachi', 'hiragana', 'sensei'].entries()) {
      await typeKeys(w); await sleep(400); if (i === 0) await shot('g-kanji-2');
      await page.key('Enter'); await sleep(1500); await shot('g-kanji-' + (i + 3)); console.log('kanji try', w, '::', (await txt(260)).slice(60, 260));
    }
  },
  async conexiones() {
    await place70(); await go('#/descanso/conexiones/practica', 1800); await shot('g-con-1');
    const groups = [['外国', '帰国', '出入国', '国'], ['店長', '社長', '長所', '長い']];
    let n = 2;
    for (const g of groups) {
      for (const w of g) await tapText(null, w, false, 250);
      await shot('g-con-' + n++);
      await tapText(null, 'Probar', false, 1600); await shot('g-con-' + n++); console.log('con ::', (await txt(300)).slice(100, 300));
    }
  },
  async pico() {
    await place70(); await go('#/descanso/pico/practica', 1500);
    await tapText('pico-open', '¡Abrir la caja!', false, 1800); await shot('g-pico-1'); console.log('pico ::', await txt(300));
    console.log('pico buttons:', await page.eval(`[...document.querySelectorAll('button')].map(b=>b.className+':'+b.textContent.trim().slice(0,14)).join(' ¦ ').slice(0,400)`));
  },
  async shiritori() {
    await place70(); await go('#/descanso/shiritori/practica', 1800); await shot('g-shi-1');
    const last = await page.eval(`(document.body.innerText.match(/Te toca con\\s*(.)/)||[])[1]`); console.log('shiritori last kana:', last);
  },
  async ticket() {
    await page.goto(`${B}index.html?selftest=1&unit=u24&stay=1&gallery=0`, 500);
    await page.until(`document.title === 'SELFTEST DONE'`, 120000);
    await page.eval(`(() => { const p = document.getElementById('selftest'); if (p) p.hidden = true; window.scrollTo(0,0); })()`);
    await sleep(1500); await shot('ticket-1'); console.log('ticket ::', await txt(400));
    await page.eval(`window.scrollTo(0, 700)`); await sleep(400); await shot('ticket-2');
  },
};
try {
  for (const [name, fn] of Object.entries(jobs)) { if (only && !only.includes(name)) continue; try { await fn(); } catch (e) { console.log(name, 'FAILED:', e.message); } }
} finally { writeFileSync(tapsFile, JSON.stringify(taps, null, 1)); await page.close(); }
