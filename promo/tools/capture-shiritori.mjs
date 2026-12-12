// Shiritori with two real moves. page.eval is CDP Runtime.evaluate in our own headless browser on the local game.
import { launch, sleep } from './cdp.mjs';
const out = process.argv[2];
const page = await launch({ profile: process.argv[3] });
const shot = (name) => page.shot(`${out}/${name}.png`);
try {
  await page.goto(`http://localhost:8140/?store=promo70#/`, 500); await page.until(`!!window.__app && !/Abriendo/.test(document.body.innerText)`, 20000);
  await page.eval(`location.hash='#/descanso/shiritori/practica'`); await sleep(2000); await shot('g-shi-1');
  const used = [];
  for (let n = 2; n <= 5; n += 2) {
    const plan = await page.eval(`(async () => { const K = await import('/js/core/kana.js'); const app = window.__app, c = app.content;
      const last = (document.body.innerText.match(/Te toca con\\s*(.)/) || [])[1]; const used = ${JSON.stringify(used)};
      const cands = Object.keys(app.state.seen).map(id => c.items[id]).filter(it => it && it.type === 'vocab' && it.kana).map(it => K.toHiragana(it.kana)).filter(k => /^[ぁ-ゖ]+$/.test(k) && k[0] === last && !/[んぁぃぅぇぉゃゅょっ]$/.test(k) && k.length >= 3 && k.length <= 4 && !used.includes(k) && !document.body.innerText.includes(k));
      const k = cands[0]; return k ? { last, k, r: K.kanaToRomaji(k).replace(/n'/g, 'nn') } : { last }; })()`);
    console.log(JSON.stringify(plan)); if (!plan.k) break; used.push(plan.k);
    for (const ch of plan.r) { await page.key(ch); await sleep(110); }
    await sleep(400); await shot('g-shi-' + n);
    await page.key('Enter'); await sleep(2600); await shot('g-shi-' + (n + 1));
    console.log('::', await page.eval(`document.body.innerText.replace(/\\n+/g,' | ').slice(60, 330)`));
  }
} finally { await page.close(); }
