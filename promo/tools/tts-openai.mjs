// Speaks each { text, out, speed? } of a JSON job file into a WAV with OpenAI's speech endpoint.
// usage: node tools/tts-openai.mjs job.json [voice=marin] [model=gpt-4o-mini-tts]
// The key is read from OPENAI_API_KEY or from the .env at the repository root and is never printed.
// Every line is cached under promo/out/tts-cache, so a line is paid for once.
import { readFileSync, writeFileSync, existsSync, mkdirSync, copyFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const [jobFile, voice = process.env.TTS_VOICE || 'marin', model = process.env.TTS_MODEL || 'gpt-4o-mini-tts'] = process.argv.slice(2);
const INSTRUCTIONS = 'Speak natural standard Japanese (Tokyo accent) like a native speaker: clear, friendly, at a calm pace for language learners. Read the text exactly as written and add nothing.';

function apiKey() {
  if (process.env.OPENAI_API_KEY) return process.env.OPENAI_API_KEY.trim();
  const env = join(HERE, '..', '..', '.env');
  if (existsSync(env)) for (const line of readFileSync(env, 'utf8').split(/\r?\n/)) { const m = line.match(/^\s*OPENAI_API_KEY\s*=\s*["']?([^"'\s]+)/); if (m) return m[1]; }
  throw new Error('no OPENAI_API_KEY in the environment or in .env');
}
const key = apiKey();
const cacheDir = join(HERE, '..', 'out', 'tts-cache', `${model}-${voice}`);
mkdirSync(cacheDir, { recursive: true });

const job = JSON.parse(readFileSync(jobFile, 'utf8'));
let made = 0, chars = 0;
for (const it of job) {
  const speed = it.speed || 1;
  const cached = join(cacheDir, createHash('sha1').update(`${it.text}|${speed}`).digest('hex').slice(0, 16) + '.wav');
  if (!existsSync(cached)) {
    const body = { model, voice, input: it.text, response_format: 'wav', ...(speed !== 1 ? { speed } : {}), ...(model.startsWith('tts-1') ? {} : { instructions: INSTRUCTIONS }) };
    let res = null;
    for (let attempt = 0; attempt < 4; attempt++) {
      res = await fetch('https://api.openai.com/v1/audio/speech', { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      if (res.ok || (res.status !== 429 && res.status < 500)) break;
      await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
    }
    if (!res.ok) { console.error(`OpenAI ${res.status}: ${(await res.text()).slice(0, 400)}`); process.exit(3); }
    writeFileSync(cached, Buffer.from(await res.arrayBuffer()));
    made++; chars += it.text.length;
  }
  mkdirSync(dirname(it.out), { recursive: true });
  copyFileSync(cached, it.out);
}
console.log(`${model}/${voice}: ${job.length} lines, ${made} generated now (${chars} characters), ${job.length - made} from cache`);
