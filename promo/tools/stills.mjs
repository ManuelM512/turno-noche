// Preview stills of the trailer at given times. page.eval is CDP Runtime.evaluate in our own headless browser on our own page.
import { launch, sleep } from './cdp.mjs';
const [out, profile, times] = process.argv.slice(2);
const page = await launch({ profile, width: 1920, height: 1080, scale: 0.5, mobile: false, port: 9334 });
try {
  await page.goto('http://127.0.0.1:8141/trailer.html?capture=1', 800);
  await page.until('window.ready && window.ready.then(() => true)', 30000);
  for (const t of times.split(',')) {
    await page.eval(`(async () => { window.seek(${t}); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); })()`);
    await page.shot(`${out}/t${String(Math.round(t * 100)).padStart(5, '0')}.jpg`, { format: 'jpeg', quality: 80 });
  }
  console.log('errors:', await page.eval(`document.getAnimations().length + ' animations'`));
} finally { await page.close(); }
