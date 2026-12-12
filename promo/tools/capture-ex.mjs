// Real exercise screens, step by step: question -> answering -> feedback. Writes PNGs + taps.json (where each tap landed).
// page.eval is CDP Runtime.evaluate in our own headless browser on the local game.
import { launch, sleep } from './cdp.mjs';
import { writeFileSync, existsSync, readFileSync } from 'node:fs';
const out = process.argv[2];
const only = process.argv[4] ? process.argv[4].split(',') : null;
const page = await launch({ profile: process.argv[3] });
const tapsFile = out + '/taps.json';
const taps = existsSync(tapsFile) ? JSON.parse(readFileSync(tapsFile, 'utf8')) : {};
const rect = (sel, i = 0) => page.eval(`(() => { const e = document.querySelectorAll(${JSON.stringify(sel)})[${i}]; if (!e) return null; const r = e.getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }; })()`);
const tap = async (name, sel, i = 0) => { const r = await rect(sel, i); if (!r) throw new Error('no element ' + sel); taps[name] = r; await page.eval(`document.querySelectorAll(${JSON.stringify(sel)})[${i}].click()`); await sleep(350); };
const shot = (name) => page.shot(`${out}/${name}.png`);
const open = async (unit, kind) => {
  await page.goto(`http://localhost:8140/index.html?selftest=1&unit=${unit}&show=${kind}&answer=manual`, 300);
  await page.until(`window.__selftest && window.__selftest._task && document.querySelector('.turn-screen') && document.querySelector('.turn-screen').innerText.length > 10`, 20000);
  await sleep(1300);
  return page.eval(`JSON.parse(JSON.stringify(window.__selftest._task.data))`);
};
const feedback = async (name) => { await page.until(`!!document.querySelector('[data-act="continue"]')`, 6000); await sleep(900); await shot(name); console.log(name, '::', await page.eval(`(document.querySelector('[data-act="continue"]').closest('section,div[class*=feed],.fb,.sheet')||document.body).innerText.replace(/\\n+/g,' | ').slice(0,140)`)); };
const jobs = {
  async mc() {
    const d = await open('u36', 'mc-meaning'); await shot('mc-1');
    await tap('mc-pick', `.choice[data-idx="${d.answer}"]`); await shot('mc-2');
    await tap('mc-ok', '[data-act="primary"]'); await feedback('mc-3');
  },
  async type() {
    const d = await open('u36', 'type-kana'); await shot('type-1');
    await page.eval(`document.querySelector('.kana-input').focus()`);
    let i = 2;
    for (const part of ['su', 'i', 'yo', 'u', 'bi']) { await page.type(part, 60); await sleep(250); await shot('type-' + i++); }
    console.log('typed value:', await page.eval(`document.querySelector('.kana-input').value`), 'target', d.target.kana);
    await page.key('Enter'); await feedback('type-' + i);
  },
  async pairs() {
    const d = await open('u47', 'pairs'); await shot('pairs-1');
    let i = 2;
    for (const [n, x] of d.left.entries()) {
      await tap(`pairs-box${n}`, `.box[data-key="${x.key}"]`); await tap(`pairs-tag${n}`, `.tag[data-key="${x.key}"]`);
      if (n < 4) await shot('pairs-' + i++);
    }
    await feedback('pairs-' + i);
  },
  async kanji() {
    const d = await open('u26', 'kanji-parts'); await shot('kanji-1');
    let i = 2;
    for (let s = 0; s < d.answer.length; s++) {
      if (await page.eval(`document.querySelector('.zone[data-slot="${s}"]').classList.contains('is-locked')`)) continue;
      await tap(`kanji-m${s}`, `.magnet[data-key="${d.answer[s]}"]`); await shot('kanji-' + i++);
      await tap(`kanji-z${s}`, `.zone[data-slot="${s}"]`); await shot('kanji-' + i++);
    }
    await tap('kanji-ok', '[data-act="primary"]'); await feedback('kanji-' + i);
  },
  async trucha() {
    const d = await open('u26', 'trucha'); await shot('trucha-1');
    await tap('trucha-pick', `.plabel[data-idx="${d.answer}"]`); await shot('trucha-2');
    await tap('trucha-ok', '[data-act="primary"]'); await feedback('trucha-3');
  },
  async build() {
    const d = await open('u36', 'build'); await shot('build-1');
    let i = 2;
    for (const [n, key] of d.answer.entries()) { await tap(`build-t${n}`, `.tray__pool .tile[data-key="${key}"]:not(.is-ghost)`); await shot('build-' + i++); }
    await tap('build-ok', '[data-act="primary"]'); await feedback('build-' + i);
  },
};
try {
  for (const [name, fn] of Object.entries(jobs)) { if (only && !only.includes(name)) continue; try { await fn(); } catch (e) { console.log(name, 'FAILED:', e.message); } }
} finally { writeFileSync(tapsFile, JSON.stringify(taps, null, 1)); await page.close(); }
