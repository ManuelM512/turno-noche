// Record a crisp 9:16 vertical demo clip of the new Anki module (import + FSRS flashcards)
// and verify zero console errors on mobile viewport (390x844).
// Usage: node promo/tools/record-anki-clip.mjs <outMp4> <profileDir> <tmpDir>
import { launch, sleep } from './cdp.mjs';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..', '..');
const KONBINI = join(ROOT, 'konbini');
const [outMp4, profile, tmp] = process.argv.slice(2);
if (!outMp4 || !profile || !tmp) {
  console.error('Usage: node record-anki-clip.mjs <outMp4> <profileDir> <tmpDir>');
  process.exit(1);
}

// Start local static server for konbini inside this process
const server = spawn('python', [join(KONBINI, 'tools', 'serve.py'), '8145'], {
  cwd: KONBINI,
  stdio: 'ignore',
});

async function waitServer(url, tries = 40) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch {}
    await sleep(150);
  }
  throw new Error('Local server did not start on ' + url);
}

const errors = [];
let page = null;
try {
  await waitServer('http://127.0.0.1:8145/index.html');
  mkdirSync(dirname(outMp4), { recursive: true });
  rmSync(tmp, { recursive: true, force: true });
  mkdirSync(tmp, { recursive: true });

  page = await launch({ port: 9345, profile, width: 390, height: 844, scale: 2, mobile: true, args: ['--force-device-scale-factor=2'] });
  page.on('Runtime.exceptionThrown', (p) => errors.push(p.exceptionDetails?.text || 'exception'));

  const rec = { on: false, frames: [], last: null };
  page.on('Page.screencastFrame', (p) => {
    page.send('Page.screencastFrameAck', { sessionId: p.sessionId }).catch(() => {});
    rec.last = p.data;
    if (rec.on) rec.frames.push({ t: p.metadata.timestamp, data: p.data });
  });
  await page.send('Page.startScreencast', { format: 'jpeg', quality: 92, everyNthFrame: 1, maxWidth: 1560, maxHeight: 3376 });

  // Open game with fresh test store and go straight to #/anki after seeding onboarded state
  await page.goto('http://127.0.0.1:8145/index.html?store=reelanki', 1000);
  await page.until('window.__app && window.__app.content', 10000);
  await page.eval(`(() => {
    const app = window.__app;
    const st = structuredClone(app.state);
    st.meta.flags.onboarded = true;
    const now = app.now();
    // Seed a couple of seen items so course tab & matching look great
    for (const id of ['v:水', 'v:コーヒー', 'v:食べる']) {
      if (app.content.items[id]) {
        st.seen[id] = now - 86400000 * 5;
        st.cards[id + '|r'] = { s: 4, d: 5, last: now - 86400000 * 5, due: now - 3600000, reps: 2, lapses: 0, state: 'review' };
      }
    }
    app.commit(st);
    app.go('#/anki');
  })()`);
  await page.until('document.querySelector(".anki-tabs")', 6000);
  await sleep(450);

  // Start recording
  rec.frames = rec.last ? [{ t: Date.now() / 1000, data: rec.last }] : [];
  rec.on = true;

  // Step 1: Switch to "Importar" tab
  await page.eval(`document.querySelectorAll('.anki-tabs button')[1].click()`);
  await sleep(750);

  // Step 2: Paste sample Anki TSV with Japanese words
  const sampleTsv = [
    '水\\tみず\\tagua',
    '食べる\\tたべる\\tcomer',
    '電車\\tでんしゃ\\ttren',
    'コーヒー\\tこーひー\\tcafé',
    '夜勤\\tやきん\\tturno noche',
  ].join('\\n');
  await page.eval(`(() => {
    const ta = document.querySelector('.anki textarea');
    ta.value = "${sampleTsv}";
    ta.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await sleep(900);

  // Step 3: Click "Vista previa"
  await page.eval(`[...document.querySelectorAll('.anki button')].find(b => b.textContent.includes('Vista previa')).click()`);
  await sleep(1400);

  // Step 4: Click "Confirmar importación"
  await page.eval(`[...document.querySelectorAll('.anki button')].find(b => b.textContent.includes('Confirmar')).click()`);
  await sleep(1100);

  // Step 5: Switch to "Repasar" tab
  await page.eval(`document.querySelectorAll('.anki-tabs button')[0].click()`);
  await sleep(950);

  // Step 6: Flip the card to reveal reading + Spanish + 4 FSRS buttons!
  await page.eval(`document.querySelector('.anki-face')?.click()`);
  await sleep(1700);

  // Step 7: Grade "Bien"
  await page.eval(`[...document.querySelectorAll('.anki-grades button')].find(b => b.textContent.includes('Bien'))?.click()`);
  await sleep(1000);

  rec.on = false;
  const end = Date.now() / 1000;

  // Also quick smoke check of Sala de Descanso improvements (zero console errors)
  await page.eval(`window.__app.go('#/descanso')`);
  await sleep(400);

  // Render frames into 1080x1920 vertical clip matching promo/demos format
  const lines = [];
  rec.frames.forEach((f, i) => {
    const file = join(tmp, `f${String(i).padStart(5, '0')}.jpg`).replace(/\\/g, '/');
    writeFileSync(file, Buffer.from(f.data, 'base64'));
    const next = i + 1 < rec.frames.length ? rec.frames[i + 1].t : end;
    lines.push(`file '${file}'`, `duration ${Math.max(0.02, next - f.t).toFixed(4)}`);
    if (i === rec.frames.length - 1) lines.push(`file '${file}'`);
  });
  const listFile = join(tmp, 'list.txt');
  writeFileSync(listFile, lines.join('\n'));
  const card = join(tmp, 'card.png');
  let r = spawnSync('python', [join(HERE, 'demo-card.py'), card, 'ANKI + FSRS-6', 'Importá tu Anki', 'Traé tus mazos y progreso'], {
    encoding: 'utf8',
    env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
  });
  if (r.status !== 0) throw new Error('card: ' + r.stderr);
  r = spawnSync('ffmpeg', [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-f', 'concat', '-safe', '0', '-i', listFile,
    '-i', card,
    '-filter_complex', '[0:v]fps=30,scale=740:1600:flags=lanczos,pad=1080:1920:170:262:color=0x0a1024[a];[a][1:v]overlay=0:0,format=yuv420p[o]',
    '-map', '[o]', '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-movflags', '+faststart',
    outMp4,
  ], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error('ffmpeg: ' + r.stderr);
  console.log('Recorded', outMp4, 'frames:', rec.frames.length, 'consoleErrors:', errors.length);
  if (errors.length) {
    console.error('Console errors:', errors);
    process.exitCode = 1;
  }
} finally {
  if (page) await page.close();
  try { server.kill(); } catch {}
}
process.exit(process.exitCode || 0);
