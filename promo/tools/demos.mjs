// Short demo clips, one per game: the real game played at human pace in a headless browser, recorded with the
// DevTools screencast and framed on a 1080×1920 card with the game's name.
// usage: node tools/demos.mjs <outDir> <browserProfileDir> <tmpDir> [name,name…]
// The browser uses a throw-away profile and test stores, so the owner's save is never in reach.
// page.eval is CDP Runtime.evaluate in our own headless browser on the local game.
import { launch, sleep } from './cdp.mjs';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const [outDir, profile, tmp, onlyArg] = process.argv.slice(2);
const only = onlyArg ? onlyArg.split(',') : null;
const HERE = dirname(fileURLToPath(import.meta.url));
const B = 'http://localhost:8140/';
mkdirSync(outDir, { recursive: true });
const page = await launch({ profile, args: ['--force-device-scale-factor=2'] });

// ------------------------------------------------------------------ recorder
const rec = { on: false, frames: [], last: null };
page.on('Page.screencastFrame', (p) => {
  page.send('Page.screencastFrameAck', { sessionId: p.sessionId }).catch(() => {});
  rec.last = p.data;
  if (rec.on) rec.frames.push({ t: p.metadata.timestamp, data: p.data });
});
await page.send('Page.startScreencast', { format: 'jpeg', quality: 92, everyNthFrame: 1, maxWidth: 1560, maxHeight: 3376 });
await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__tapAt = (x, y) => { const d = document.createElement('div');
  d.style.cssText = 'position:fixed;left:' + (x - 24) + 'px;top:' + (y - 24) + 'px;width:48px;height:48px;border-radius:50%;background:rgba(255,255,255,.5);border:2.5px solid rgba(20,24,50,.6);pointer-events:none;z-index:2147483647';
  document.documentElement.appendChild(d);
  d.animate([{ transform: 'scale(.35)', opacity: 0 }, { transform: 'scale(1)', opacity: 1, offset: .3 }, { transform: 'scale(1)', opacity: 1, offset: .6 }, { transform: 'scale(1.3)', opacity: 0 }], { duration: 560, easing: 'ease-out' }).onfinish = () => d.remove(); };` });
const start = () => { rec.frames = rec.last ? [{ t: Date.now() / 1000, data: rec.last }] : []; rec.on = true; };
function stop(name, tag, title, sub) {
  rec.on = false;
  const end = Date.now() / 1000, dir = join(tmp, 'demo-' + name);
  rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
  const lines = [];
  rec.frames.forEach((f, i) => {
    const file = join(dir, `f${String(i).padStart(5, '0')}.jpg`).replace(/\\/g, '/');
    writeFileSync(file, Buffer.from(f.data, 'base64'));
    const next = i + 1 < rec.frames.length ? rec.frames[i + 1].t : end;
    lines.push(`file '${file}'`, `duration ${Math.max(0.004, next - f.t).toFixed(4)}`);
    if (i === rec.frames.length - 1) lines.push(`file '${file}'`);
  });
  const total = end - rec.frames[0].t;
  writeFileSync(join(dir, 'list.txt'), lines.join('\n'));
  const card = join(dir, 'card.png');
  let r = spawnSync('python', [join(HERE, 'demo-card.py'), card, tag, title, sub], { encoding: 'utf8', env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
  if (r.status !== 0) throw new Error('card: ' + r.stderr);
  const out = join(outDir, name + '.mp4');
  r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', join(dir, 'list.txt'), '-loop', '1', '-framerate', '30', '-i', card,
    '-filter_complex', '[0:v]fps=30,scale=740:1600:flags=lanczos,pad=1080:1920:170:262:color=0x0a1024[a];[a][1:v]overlay=0:0,format=yuv420p[o]', '-map', '[o]',
    '-t', total.toFixed(2), '-c:v', 'libx264', '-preset', 'slow', '-crf', '19', '-movflags', '+faststart', out], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error('ffmpeg: ' + r.stderr.slice(-400));
  rmSync(dir, { recursive: true, force: true });
  console.log(`${name}.mp4 · ${total.toFixed(1)} s · ${rec.frames.length} frames`);
}

// ------------------------------------------------------------------ hands
const FIND = `(q, exact) => [...document.querySelectorAll('button, a, [role=button], .w, [data-idx], [data-key]')].filter(e => e.offsetParent !== null).find(e => { const t = e.textContent.replace(/\\s+/g,' ').trim(); return exact ? t === q : t.includes(q); })`;
async function tapExpr(expr, what, wait = 700) {
  const ok = await page.eval(`(() => { const e = ${expr}; if (!e) return false; const b = e.getBoundingClientRect();
    if (b.top < 70 || b.bottom > innerHeight - 8) e.scrollIntoView({ block: 'center', behavior: 'instant' });
    const c = e.getBoundingClientRect(); window.__tapAt(c.x + c.width / 2, c.y + c.height / 2); window.__tapEl = e; return true; })()`);
  if (!ok) throw new Error('nothing to tap: ' + what);
  await sleep(230);
  await page.eval(`window.__tapEl.click()`);
  await sleep(wait);
}
const tap = (sel, i = 0, wait) => tapExpr(`document.querySelectorAll(${JSON.stringify(sel)})[${i}]`, sel, wait);
const tapText = (q, exact = false, wait) => tapExpr(`(${FIND})(${JSON.stringify(q)}, ${exact})`, q, wait);
const keys = async (s, delay = 135) => { for (const ch of s) { await page.key(ch); await sleep(delay); } };
const text = (n = 300) => page.eval(`document.body.innerText.replace(/\\n+/g,' | ').slice(0,${n})`);
const go = async (hash, wait = 1500) => { await page.eval(`location.hash='${hash}'`); await sleep(wait); };
const boot = async (store) => { await page.goto(`${B}?store=${store}#/`, 500); await page.until(`!!window.__app && !/Abriendo/.test(document.body.innerText)`, 20000); await sleep(700); };
/** A test save that has already worked `night` nights. */
async function placed(store, night) {
  await boot(store);
  if (await page.eval(`Object.keys(window.__app.state.units).length`) >= night - 2) return;
  await page.eval(`(async () => { const E = await import('/js/core/engine.js'); const { rngFrom } = await import('/js/core/rng.js'); const app = window.__app; const now = app.now();
    let s = E.applyPlacement(app.state, app.content, ${night}, now, rngFrom('demo', ${night})).state;
    s = { ...s, meta: { ...s.meta, flags: { ...s.meta.flags, onboarded: true, firstRunAt: now - 86400000 * 40 } } }; app.commit(s); })()`);
  await boot(store);
}
async function exercise(unit, kind) {
  await page.goto(`${B}index.html?selftest=1&unit=${unit}&show=${kind}&answer=manual`, 300);
  await page.until(`window.__selftest && window.__selftest._task && document.querySelector('.turn-screen') && document.querySelector('.turn-screen').innerText.length > 10`, 20000);
  await sleep(1500);
  return page.eval(`JSON.parse(JSON.stringify(window.__selftest._task.data))`);
}
const feedback = async (hold = 2600) => { await page.until(`!!document.querySelector('[data-act="continue"]')`, 8000); await sleep(hold); };
async function typeAnswer(romaji, hold) {
  await page.eval(`document.querySelector('.kana-input').focus()`);
  await sleep(300);
  for (const ch of romaji) { await page.type(ch, 0); await sleep(150); }
  await sleep(700);
  await page.key('Enter');
  await feedback(hold);
}
async function pick(sel, d, hold) { await tap(`${sel}[data-idx="${d.answer}"]`, 0, 750); await tap('[data-act="primary"]', 0, 200); await feedback(hold); }
const romajiOf = (kana) => page.eval(`(async () => { const K = await import('/js/core/kana.js'); return K.kanaToRomaji(${JSON.stringify(kana)}).replace(/n'/g, 'nn'); })()`);

// ------------------------------------------------------------------ the clips
const TURNO = 'EN EL TURNO', SALA = 'SALA DE DESCANSO', LEER = 'PARA LEER';
const demos = [
  ['01-palabra-nueva', TURNO, 'Palabra nueva', 'El encargado te presenta lo que vas a usar esa noche', async () => {
    const store = 'demointro' + Date.now(); // a fresh save each run, so the turn opens on the same new word
    await placed(store, 48);
    await page.goto(`${B}?store=${store}#/turno`, 500); await page.until(`!!document.querySelector('[data-act="primary"]')`, 20000); await sleep(8000); // the home toasts leave
    start(); await sleep(2600);
    await tapText('Escuchar', false, 1500);
    await tap('[data-act="primary"]', 0, 2200);
  }],
  ['02-que-te-piden', TURNO, '¿Qué te piden?', 'Un cliente dice una palabra y elegís qué significa', async () => {
    const d = await exercise('u36', 'mc-meaning'); start(); await sleep(1900); await pick('.choice', d);
  }],
  ['03-buscar-el-producto', TURNO, 'Buscar el producto', 'Te lo piden en español y elegís cómo se escribe en japonés', async () => {
    const d = await exercise('u22', 'mc-form'); start(); await sleep(1900); await pick('.choice', d);
  }],
  ['04-intercomunicador', TURNO, 'Intercomunicador', 'Escuchás la palabra (acá sin sonido) y elegís qué es', async () => {
    const d = await exercise('u30', 'listen-pick'); start(); await sleep(1500);
    await tap('.intercom__btn', 0, 1500); await pick('.choice', d);
  }],
  ['05-que-te-dijo', TURNO, '¿Qué te dijo?', 'Una frase entera en japonés: elegís la traducción', async () => {
    const d = await exercise('u22', 'translate-pick'); start(); await sleep(2600); await pick('.choice', d);
  }],
  ['06-etiqueta-trucha', TURNO, 'La etiqueta trucha', 'Entre kanji que se parecen, encontrás el correcto', async () => {
    const d = await exercise('u26', 'trucha'); start(); await sleep(2200); await pick('.plabel', d);
  }],
  ['07-completar-la-nota', TURNO, 'Completar la nota', 'Falta una palabra en la frase: la escribís vos', async () => {
    const d = await exercise('u55', 'cloze'); start(); await sleep(2400); await typeAnswer(await romajiOf(d.target ? d.target.kana : d.answerText));
  }],
  ['08-etiquetadora', TURNO, 'La etiquetadora', 'Entra un verbo y lo sacás conjugado en la forma pedida', async () => {
    const d = await exercise('u41', 'conjugate'); start(); await sleep(2400); await typeAnswer(await romajiOf(d.target.kana));
  }],
  ['09-la-caja', TURNO, 'La caja', 'Escribís la palabra: tipeás en romaji y se vuelve kana', async () => {
    const d = await exercise('u36', 'type-kana'); start(); await sleep(2000); await typeAnswer(await romajiOf(d.target.kana));
  }],
  ['10-reponer-la-gondola', TURNO, 'Reponer la góndola', 'Unís cada palabra con su significado', async () => {
    const d = await exercise('u47', 'pairs'); start(); await sleep(1800);
    for (const x of d.left) { await tap(`.box[data-key="${x.key}"]`, 0, 420); await tap(`.tag[data-key="${x.key}"]`, 0, 620); }
    await feedback();
  }],
  ['11-armar-la-frase', TURNO, 'Armar la frase', 'Ordenás las fichas para decirlo en japonés', async () => {
    const d = await exercise('u36', 'build'); start(); await sleep(2400);
    for (const key of d.answer) await tap(`.tray__pool .tile[data-key="${key}"]:not(.is-ghost)`, 0, 600);
    await tap('[data-act="primary"]', 0, 200); await feedback();
  }],
  ['12-armar-el-kanji', TURNO, 'Armar el kanji', 'Juntás las piezas que forman el kanji', async () => {
    const d = await exercise('u26', 'kanji-parts'); start(); await sleep(2200);
    for (let s = 0; s < d.answer.length; s++) {
      if (await page.eval(`document.querySelector('.zone[data-slot="${s}"]').classList.contains('is-locked')`)) continue;
      await tap(`.magnet[data-key="${d.answer[s]}"]`, 0, 500); await tap(`.zone[data-slot="${s}"]`, 0, 750);
    }
    await tap('[data-act="primary"]', 0, 200); await feedback();
  }],
  ['13-episodio', TURNO, 'El episodio', 'La historia de la noche, en japonés que ya viste', async () => {
    await placed('demo70', 70); await go('#/episodio?noche=32', 2200);
    start(); await sleep(2600);
    for (let i = 0; i < 3; i++) await tap('[data-act="primary"]', 0, 2100);
    await tap('.ep-line .w', 2, 2000);
    await page.click(5, 300); await sleep(500);
    await tap('[data-act="primary"]', 0, 2400);
  }],
  ['14-lectura-larga', LEER, 'Lectura larga', 'Un texto como los del examen, con preguntas en japonés', async () => {
    await placed('demo70', 70); await go('#/lectura?noche=66', 2200);
    start(); await sleep(2200);
    await page.eval(`window.scrollTo({ top: 300, behavior: 'smooth' })`); await sleep(2200);
    await tap('main .w', 12, 2000);
    await page.click(5, 200); await sleep(500);
    await tapText('Ya leí', false, 2600);
    const q = await page.eval(`(() => { const q = window.__app.content.unitById.u66.reading.questions[0]; return q.answer; })()`);
    await page.key(String(q + 1)); await sleep(1100);
    await page.key('Enter'); await sleep(3000);
  }],
  ['15-kanji-del-dia', SALA, 'Kanji del día', 'Una palabra escondida y seis intentos: los colores te guían', async () => {
    await placed('demokanji', 40); await go('#/descanso/kanji/hoy', 2200);
    const plan = await page.eval(`(async () => { const K = await import('/js/core/kana.js'); const app = window.__app, c = app.content;
      const raw = JSON.stringify(app.state.meta); const m = raw.match(/"kanji":\\{[^}]*"id":"([^"]+)"/) || raw.match(/"id":"(v:[^"]+)"/);
      const item = c.items[m[1]]; const secret = Array.from(K.toHiragana(item.kana)); const L = secret.length;
      const cands = Object.keys(app.state.seen).map(id => c.items[id]).filter(it => it && it.type === 'vocab' && it.id !== item.id && it.kana && Array.from(K.toHiragana(it.kana)).length === L && /^[ぁ-ゖー]+$/.test(K.toHiragana(it.kana)));
      const score = (it) => { const k = Array.from(K.toHiragana(it.kana)); let hit = 0, near = 0; k.forEach((ch, i) => { if (ch === secret[i]) hit++; else if (secret.includes(ch)) near++; }); return { kana: k.join(''), hit, near }; };
      const sc = cands.map(score).filter(x => x.hit + x.near > 0).sort((a, b) => (a.hit * 2 + a.near) - (b.hit * 2 + b.near));
      const pick = [sc.find(x => x.hit === 0 && x.near >= 1) || sc[0], sc[sc.length - 1]].filter(Boolean);
      const rom = (k) => K.kanaToRomaji(k).replace(/n'/g, 'nn').replace(/n$/, 'nn');
      return [...new Set(pick.map(x => x.kana)), secret.join('')].map(k => ({ k, r: rom(k) })); })()`);
    console.log(' kanji:', plan.map((g) => g.k).join(' → '));
    start(); await sleep(1800);
    for (const g of plan) { await keys(g.r, 150); await sleep(500); await page.key('Enter'); await sleep(2500); }
    await sleep(1500);
  }],
  ['16-conexiones', SALA, 'Conexiones', 'Dieciséis palabras, cuatro grupos: encontrá qué tienen en común', async () => {
    let plan = null;
    for (let attempt = 0; attempt < 8 && !plan; attempt++) {
      await placed('demo70', 70); await go('#/descanso/conexiones/practica', 2000);
      const p = await page.eval(`(async () => { const { CATEGORIES } = await import('/js/descanso/categories.js'); const c = window.__app.content;
        const tiles = [...document.querySelectorAll('.cx-tile')].map(t => t.dataset.id); const groups = [];
        for (const cat of CATEGORIES) { const ids = new Set((cat.ids || cat.words || []).map(x => x.startsWith('v:') ? x : 'v:' + x)); const hit = tiles.filter(t => ids.has(t)); if (hit.length === 4) groups.push({ label: cat.label, ids: hit }); }
        const byK = {}; for (const t of tiles) for (const ch of new Set((c.items[t].jp || '').match(/[\\u4e00-\\u9fff]/g) || [])) (byK[ch] ||= []).push(t);
        for (const [k, ids] of Object.entries(byK)) if (ids.length === 4) groups.push({ label: 'kanji ' + k, ids });
        return groups; })()`);
      if (p.length >= 2) plan = p;
    }
    if (!plan) throw new Error('no solvable board');
    console.log(' conexiones:', plan.map((g) => g.label).join(' ¦ '));
    start(); await sleep(2200);
    for (const g of plan.slice(0, 2)) {
      for (const id of g.ids) await tap(`.cx-tile[data-id="${id}"]`, 0, 330);
      await sleep(300); await tapText('Probar', false, 2300);
    }
    await sleep(800);
  }],
  ['17-hora-pico', SALA, 'Hora pico', '60 segundos de fila en la caja: atendé a todos los que puedas', async () => {
    await placed('demo70', 70); await go('#/descanso/pico/practica', 1800);
    start(); await sleep(2000);
    await tapText('¡Abrir la caja!', false, 1300);
    for (let i = 0; i < 7; i++) {
      const idx = await page.eval(`(async () => { const K = await import('/js/core/kana.js'); const c = window.__app.content;
        const jp = document.querySelector('.pico__prompt').textContent.trim(); const opts = [...document.querySelectorAll('.pico__opt-t')].map(e => e.textContent.trim());
        const D = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
        const num = (s) => { let total = 0, cur = 0; for (const ch of s) { if (D[ch]) cur = D[ch]; else if (ch === '千') { total += (cur || 1) * 1000; cur = 0; } else if (ch === '百') { total += (cur || 1) * 100; cur = 0; } else if (ch === '十') { total += (cur || 1) * 10; cur = 0; } else if (ch === '万') { total = (total + (cur || 1)) * 10000; cur = 0; } } return total + cur; };
        const m = jp.match(/[一二三四五六七八九十百千万]+(?=円)/);
        if (m) { const v = String(num(m[0])); const i = opts.findIndex(o => o.replace(/[^0-9]/g, '') === v); if (i >= 0) return i; }
        const want = new Set();
        for (const it of Object.values(c.items)) if (it.ch === jp || it.jp === jp || (it.jp && it.kana && jp === it.jp + it.kana)) { if (it.ro) want.add(it.ro); for (const e of it.es || []) want.add(e); if (it.kana) { want.add(it.kana); want.add(K.toHiragana(it.kana)); } }
        const i = opts.findIndex(o => want.has(o)); return i; })()`);
      if (idx < 0) console.log('  pico: no match for', await page.eval(`document.querySelector('.pico__prompt').textContent.trim() + ' ¦ ' + [...document.querySelectorAll('.pico__opt-t')].map(e => e.textContent.trim()).join(' / ')`));
      await sleep(650);
      await tap('.pico__opt', Math.max(0, idx), 600);
    }
    await sleep(900);
  }],
  ['18-shiritori', SALA, 'Shiritori', 'Cadena de palabras: la tuya empieza donde terminó la anterior', async () => {
    await placed('demo70', 70); await go('#/descanso/shiritori/practica', 2200);
    start(); await sleep(2200);
    const used = [];
    for (let n = 0; n < 3; n++) {
      const plan = await page.eval(`(async () => { const K = await import('/js/core/kana.js'); const app = window.__app, c = app.content;
        const last = (document.body.innerText.match(/Te toca con\\s*(.)/) || [])[1]; if (!last) return null; const used = ${JSON.stringify(used)};
        const cands = Object.keys(app.state.seen).map(id => c.items[id]).filter(it => it && it.type === 'vocab' && it.kana).map(it => K.toHiragana(it.kana)).filter(k => /^[ぁ-ゖ]+$/.test(k) && k[0] === last && !/[んぁぃぅぇぉゃゅょっ]$/.test(k) && k.length >= 3 && k.length <= 4 && !used.includes(k) && !document.body.innerText.includes(k));
        cands.sort((a, b) => 'いかしきたとこくまな'.includes(b.slice(-1)) - 'いかしきたとこくまな'.includes(a.slice(-1)));
        const k = cands[0]; return k ? { k, r: K.kanaToRomaji(k).replace(/n'/g, 'nn') } : null; })()`);
      if (!plan) break;
      used.push(plan.k);
      await keys(plan.r, 150); await sleep(600); await page.key('Enter'); await sleep(3000);
    }
    console.log(' shiritori:', used.join(' → '));
    await sleep(800);
  }],
];

try {
  for (const [name, tag, title, sub, fn] of demos) {
    if (only && !only.some((o) => name.includes(o))) continue;
    try { await fn(); stop(name, tag, title, sub); } catch (e) { rec.on = false; console.log(name, 'FAILED:', e.message.slice(0, 300)); }
  }
} finally { await page.close(); }
