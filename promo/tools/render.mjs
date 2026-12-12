// Renders trailer.html frame by frame to JPEGs (deterministic: every frame is seek(t) + screenshot), then ffmpeg muxes them.
// usage: node tools/render.mjs <framesDir> <browserProfileDir> [fps=30] [from=0] [to=DURATION]
// page.eval is CDP Runtime.evaluate in our own headless browser on our own page.
import { launch } from './cdp.mjs';
import { mkdirSync } from 'node:fs';
const [out, profile, fpsArg, fromArg, toArg] = process.argv.slice(2);
const fps = Number(fpsArg || 30);
mkdirSync(out, { recursive: true });
const page = await launch({ profile, width: 1920, height: 1080, scale: 1, mobile: false, port: 9335 });
try {
  await page.goto('http://127.0.0.1:8141/trailer.html?capture=1', 800);
  await page.until('window.ready && window.ready.then(() => true)', 60000);
  const dur = await page.eval('window.DURATION');
  const first = Math.round(Number(fromArg || 0) * fps), last = Math.round(Number(toArg || dur) * fps);
  const t0 = Date.now();
  for (let f = first; f < last; f++) {
    await page.eval(`(async () => { window.seek(${f / fps}); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); })()`);
    await page.shot(`${out}/f${String(f).padStart(5, '0')}.jpg`, { format: 'jpeg', quality: 94 });
    if (f % 150 === 0) console.log(`frame ${f}/${last} · ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  }
  console.log(`done: ${last - first} frames in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
} finally { await page.close(); }
