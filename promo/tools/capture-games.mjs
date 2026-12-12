// Break-room games mid-play + a clean notebook. page.eval is CDP Runtime.evaluate in our own headless browser on the local game.
import { launch, sleep } from './cdp.mjs';
const out = process.argv[2];
const only = process.argv[4] ? process.argv[4].split(',') : null;
const page = await launch({ profile: process.argv[3] });
const B = 'http://localhost:8140/';
const shot = (name) => page.shot(`${out}/${name}.png`);
const txt = (n = 300) => page.eval(`document.body.innerText.replace(/\\n+/g,' | ').slice(0,${n})`);
const go = async (hash, wait = 1400) => { await page.eval(`location.hash='${hash}'`); await sleep(wait); };
const boot = async () => { await page.goto(`${B}?store=promo70#/`, 500); await page.until(`!!window.__app && !/Abriendo/.test(document.body.innerText)`, 20000); await sleep(600); };
const clickKana = async (word) => { for (const ch of word) { const ok = await page.eval(`(() => { const b = [...document.querySelectorAll('button')].find(b => b.offsetParent !== null && b.textContent.trim() === ${JSON.stringify(ch)}); if (!b) return false; b.click(); return true; })()`); if (!ok) throw new Error('no key ' + ch); await sleep(140); } };
const clickText = async (q, wait = 500) => { const ok = await page.eval(`(() => { const b = [...document.querySelectorAll('button')].find(b => b.offsetParent !== null && b.textContent.replace(/\\s+/g,' ').trim().includes(${JSON.stringify(q)})); if (!b) return false; b.click(); return true; })()`); if (!ok) throw new Error('no button ' + q); await sleep(wait); };
const jobs = {
  async cuaderno() { await boot(); await sleep(7000); await go('#/cuaderno'); await page.eval(`window.scrollTo(0,0)`); await sleep(500); await shot('cuaderno-1'); },
  async kanji() {
    await boot();
    const words = { 3: ['とけい', 'おかし', 'あした', 'つくえ'], 4: ['おいしい', 'ちかてつ', 'あたたか', 'せいかつ'], 5: ['あたたかい', 'おいしいな', 'ちかてつの'] };
    await go('#/descanso/kanji/practica', 1800);
    const L = Number(await page.eval(`(document.body.innerText.match(/palabra de (\\d) kana/)||[])[1]`));
    console.log('kanji length', L);
    let n = 1;
    for (const w of (words[L] || []).slice(0, 4)) {
      await clickKana(w); await sleep(300); if (n === 1) await shot('g-kanji-typed');
      await clickText('Probar', 1700); await shot('g-kanji-' + n++);
      console.log(w, '::', await page.eval(`(document.querySelector('.kg__status')||{}).textContent + ' ¦ ' + [...document.querySelectorAll('.kg__tile')].slice(0, ${L} * 3).map(t => t.textContent.trim()[0] + ':' + (t.className.match(/is-(hit|near|miss)/)||[])[1]).join(' ')`));
    }
  },
  async conexiones() {
    for (let attempt = 0; attempt < 6; attempt++) {
      await boot(); await go('#/descanso/conexiones/practica', 1800);
      const plan = await page.eval(`(async () => { const { CATEGORIES } = await import('/js/descanso/categories.js'); const c = window.__app.content;
        const tiles = [...document.querySelectorAll('.cx-tile')].map(t => t.dataset.id); const groups = [];
        for (const cat of CATEGORIES) { const ids = new Set((cat.ids || cat.words || []).map(x => x.startsWith('v:') ? x : 'v:' + x)); const hit = tiles.filter(t => ids.has(t)); if (hit.length === 4) groups.push({ label: cat.label, ids: hit }); }
        const byK = {}; for (const t of tiles) for (const ch of new Set((c.items[t].jp || '').match(/[\\u4e00-\\u9fff]/g) || [])) (byK[ch] ||= []).push(t);
        for (const [k, ids] of Object.entries(byK)) if (ids.length === 4) groups.push({ label: 'kanji ' + k, ids });
        return { tiles: tiles.map(t => c.items[t].jp).join(' '), groups }; })()`);
      console.log('attempt', attempt, plan.tiles, '→', plan.groups.map(g => g.label).join(' ¦ '));
      if (plan.groups.length < 2) continue;
      await shot('g-con-1'); let n = 2, solved = 0;
      for (const g of plan.groups.slice(0, 3)) {
        for (const id of g.ids) { await page.eval(`document.querySelector('.cx-tile[data-id="${id}"]') && document.querySelector('.cx-tile[data-id="${id}"]').click()`); await sleep(200); }
        await shot('g-con-' + n++);
        await clickText('Probar', 1700); await shot('g-con-' + n++);
        solved = await page.eval(`document.querySelectorAll('.cx-band').length`); console.log(' solved bands:', solved);
      }
      if (solved >= 2) break;
    }
  },
  async pico() {
    await boot(); await go('#/descanso/pico/practica', 1500); await clickText('¡Abrir la caja!', 1500);
    const num = (s) => { const D = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 }; let total = 0, cur = 0; for (const ch of s) { if (D[ch]) cur = D[ch]; else if (ch === '千') { total += (cur || 1) * 1000; cur = 0; } else if (ch === '百') { total += (cur || 1) * 100; cur = 0; } else if (ch === '十') { total += (cur || 1) * 10; cur = 0; } } return total + cur; };
    let shots = 1;
    for (let i = 0; i < 9; i++) {
      const q = await page.eval(`(() => { const p = document.querySelector('.pico__prompt, .pico__card, .pico__q'); const opts = [...document.querySelectorAll('.pico__opt')].map(b => b.textContent.trim()); return { all: document.body.innerText.replace(/\\n+/g,' | ').slice(60, 240), opts }; })()`);
      const m = q.all.match(/([一二三四五六七八九十百千]+)円/);
      if (i === 2 || i === 5) await shot('g-pico-' + shots++);
      let idx = 0;
      if (m) { const v = String(num(m[1])); idx = Math.max(0, q.opts.findIndex((o) => o.replace(/[^0-9]/g, '').slice(1) === v)); }
      else console.log(' pico other question:', q.all.slice(0, 120), q.opts.join(' / '));
      await page.eval(`document.querySelectorAll('.pico__opt')[${idx}].click()`); await sleep(650);
    }
    await shot('g-pico-' + shots); console.log('pico ::', (await txt(200)));
  },
};
try {
  for (const [name, fn] of Object.entries(jobs)) { if (only && !only.includes(name)) continue; try { await fn(); } catch (e) { console.log(name, 'FAILED:', e.message); } }
} finally { await page.close(); }
