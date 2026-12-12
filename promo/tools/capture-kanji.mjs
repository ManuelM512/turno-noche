// Daily word game, played to a win with words the player knows. page.eval is CDP Runtime.evaluate in our own headless browser.
import { launch, sleep } from './cdp.mjs';
const out = process.argv[2];
const page = await launch({ profile: process.argv[3] });
const shot = (name) => page.shot(`${out}/${name}.png`);
try {
  await page.goto(`http://localhost:8140/?store=promokanji2#/`, 500); await page.until(`!!window.__app && !/Abriendo/.test(document.body.innerText)`, 20000);
  await page.eval(`(async () => { const E = await import('/js/core/engine.js'); const { rngFrom } = await import('/js/core/rng.js'); const app = window.__app; const now = app.now();
    let s = E.applyPlacement(app.state, app.content, 40, now, rngFrom('promo', 40)).state; s = { ...s, meta: { ...s.meta, flags: { ...s.meta.flags, onboarded: true, firstRunAt: now - 86400000 * 40 } } }; app.commit(s); })()`);
  await page.eval(`location.hash='#/descanso/kanji/hoy'`); await sleep(2000);
  const plan = await page.eval(`(async () => { const K = await import('/js/core/kana.js'); const app = window.__app, c = app.content;
    const raw = JSON.stringify(app.state.meta); const m = raw.match(/"kanji":\\{[^}]*"id":"([^"]+)"/) || raw.match(/"id":"(v:[^"]+)"/);
    const item = c.items[m[1]]; const secret = Array.from(K.toHiragana(item.kana)); const L = secret.length;
    const cands = Object.keys(app.state.seen).map(id => c.items[id]).filter(it => it && it.type === 'vocab' && it.id !== item.id && it.kana && Array.from(K.toHiragana(it.kana)).length === L && /^[ぁ-ゖー]+$/.test(K.toHiragana(it.kana)));
    const score = (it) => { const k = Array.from(K.toHiragana(it.kana)); let hit = 0, near = 0; k.forEach((ch, i) => { if (ch === secret[i]) hit++; else if (secret.includes(ch)) near++; }); return { kana: k.join(''), hit, near }; };
    const sc = cands.map(score).filter(x => x.hit + x.near > 0).sort((a, b) => (a.hit * 2 + a.near) - (b.hit * 2 + b.near));
    const pick = [sc.find(x => x.hit === 0 && x.near >= 1) || sc[0], sc[sc.length - 1]].filter(Boolean);
    const rom = (k) => K.kanaToRomaji(k).replace(/n'/g, 'nn').replace(/n$/, 'nn');
    return { secret: secret.join(''), jp: item.jp, es: item.es && item.es[0], guesses: [...new Set(pick.map(x => x.kana)), secret.join('')].map(k => ({ k, r: rom(k) })) }; })()`);
  console.log(JSON.stringify(plan));
  await shot('g-kanji-0');
  let n = 1;
  for (const g of plan.guesses) {
    for (const ch of g.r) { await page.key(ch); await sleep(110); }
    await sleep(350); if (n === 1) await shot('g-kanji-typed');
    await page.key('Enter'); await sleep(2200); await shot('g-kanji-' + n++);
    console.log(g.k, '::', await page.eval(`(document.querySelector('.kg__status')||{}).textContent`));
  }
  await sleep(1200); await shot('g-kanji-end');
} finally { await page.close(); }
