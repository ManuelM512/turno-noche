// Records the game's Japanese voice: one audio file per thing the game can say (kana, words, kanji
// readings, sentences, street signs), spoken by a neural voice and checked by machine before it ships.
//
//   node tools/build-voice.mjs plan                      what there is to record
//   node tools/build-voice.mjs run [--limit N] [--kind sent|vocab|kana|kanji|sign] [--pool 5] [--more N]
//                                                        record + check what is still pending (resumable);
//                                                        --more N: N extra takes for what was given up
//   node tools/build-voice.mjs rejudge                   apply the current rules to the takes already heard
//   node tools/build-voice.mjs upgrade [--tries 3]       words that only the plain listener confirmed: record
//                                                        again, looking for a take the kana listener confirms too
//   node tools/build-voice.mjs pack                      accepted takes -> audio/voz/*.mp3 + data/voice.json
//   node tools/build-voice.mjs report [--doubt]          counts, and what was rejected; --doubt lists the words
//                                                        that only one of the two listeners confirmed
//   node tools/build-voice.mjs spot [--n 150]            a third opinion on a random sample of accepted takes:
//                                                        local Whisper (python + faster_whisper), no OpenAI
//   node tools/build-voice.mjs spot --plain-only --apply the same for every word only the plain listener confirmed;
//                                                        --apply leaves out the ones Whisper does not confirm either
//
// Each take is spoken (OpenAI speech) and then transcribed back by two listeners that are not told what
// it should say: one steered to write kana (so the reading shows), one writing normal Japanese (turned
// into its reading with the analyzer that ships with Windows, tools/yomi.ps1). A take is kept only when
// one of them heard exactly what the course expects; a take read from kanji needs the kana listener
// (kanji in a transcript would hide a wrong reading), except in sentences, where the kana listener gives
// up: there, every word the analyzer would read differently from the course is handed to the voice in
// kana. A take that fails is recorded again (5 times; 8 for a lone kana); what never passes is left out
// of the pack and the game uses the device's own voice for it.
// A machine check is not a native ear: it catches wrong words and wrong readings, not a wrong accent.
//
// Needs Node 22+, ffmpeg, Windows (for the reading analyzer) and OPENAI_API_KEY in the environment or
// in the .env at the repository root (never printed). Work files go to ../.voice-build (ignored by git).
import { readFileSync, writeFileSync, existsSync, mkdirSync, rmSync, readdirSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadContent, stripDeco } from '../js/core/content.js';
import { toHiragana } from '../js/core/kana.js';
import { voiceKey, voiceId } from '../js/core/voice.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const WORK = join(ROOT, '..', '.voice-build');
const OUT_DIR = join(ROOT, 'audio', 'voz');
const MANIFEST = join(ROOT, 'data', 'voice.json');
const STATE = join(WORK, 'state.json');
const MODEL = 'gpt-4o-mini-tts', VOICE = 'cedar';
const ASR_KANA = 'gpt-4o-transcribe', ASR_PLAIN = 'gpt-transcribe';
// Steers the transcript to kana, so a wrong reading (今日 said こんにち) shows up instead of hiding behind the kanji.
const ASR_PROMPT = 'すべてひらがなでかきます。かんじはつかいません。きょうはいいてんきですね。あしたもがんばりましょう。';
const INSTRUCTIONS = 'Speak natural standard Japanese (Tokyo accent) like a native speaker: clear, friendly, at a calm pace for language learners. Read the text exactly as written and add nothing.';
const MAX_TAKES = { kana: 8 };
const maxTakes = (e) => (MAX_TAKES[e.kind] || 5) + Number(opt('more', 0));

const args = process.argv.slice(2);
const cmd = args[0] || 'plan';
const opt = (name, def) => { const i = args.indexOf('--' + name); return i >= 0 ? args[i + 1] : def; };

// ------------------------------------------------------------------ what the game can say
const hasKanji = (s) => /[一-鿿々]/.test(s);
const spaced = (parts, gap = ' ') => parts.reduce((s, [text, x]) => s + (x || !s || /[、。？！]$/.test(s) ? '' : gap) + text, '');

async function inventory() {
  const content = await loadContent(async (p) => JSON.parse(readFileSync(join(ROOT, p), 'utf8')));
  const entries = new Map(); // id -> { id, key, kind, expect, say: [], written: [] }
  const add = (kind, spoken, expect, say, written = []) => {
    const key = voiceKey(spoken);
    if (!key) return;
    const id = voiceId(spoken);
    const prev = entries.get(id);
    if (prev) {
      if (prev.key !== key) throw new Error(`hash collision: ${prev.key} / ${key}`);
      for (const w of written) if (!prev.written.includes(w)) prev.written.push(w);
      if (prev.kind !== 'sent') for (const s of say) if (!prev.say.includes(s)) prev.say.push(s);
      return;
    }
    entries.set(id, { id, key, kind, expect: voiceKey(expect), say: [...new Set(say)], written: [...new Set(written)] });
  };
  // sentences first: a one-word sentence and the word share a recording, and the sentence's is the natural one
  const sentences = Object.values(content.sentences);
  // a word the analyzer reads differently from the course (明日, 何, 一日…) goes to the voice in kana
  const words = [...new Set(sentences.flatMap((s) => s.tokens.filter((t) => !t.x && t.r && hasKanji(t.t)).map((t) => t.t)))];
  let wordYomi = null;
  try { const ys = yomiOf(words); wordYomi = new Map(words.map((w, i) => [w, ys[i]])); } catch (e) { console.log('! no reading analyzer here: sentences go to the voice as written (' + String(e.message).slice(0, 60) + ')'); }
  let inKana = 0;
  for (const s of sentences) {
    const reading = s.tokens.filter((t) => !t.x).map((t) => t.r || t.t).join('');
    const parts = s.tokens.map((t) => {
      const doubt = !t.x && t.r && hasKanji(t.t) && wordYomi && heard(wordYomi.get(t.t)) !== heard(t.r);
      if (doubt) inKana++;
      return [doubt ? t.r : t.t, !!t.x];
    });
    add('sent', reading, reading, [spaced(parts), spaced(parts, '')], [s.jp]);
  }
  // the analyzer's own reading of each written sentence: a transcript that the analyzer reads the same way is the same text
  if (wordYomi) {
    const sent = [...entries.values()].filter((e) => e.kind === 'sent');
    const ys = yomiOf(sent.map((e) => e.written[0]));
    sent.forEach((e, i) => { e.writtenYomi = ys[i] || ''; });
  }
  inventory.inKana = inKana;
  const jpByReading = new Map();
  const vocab = Object.values(content.items).filter((it) => it.type === 'vocab');
  for (const it of vocab) { const k = voiceKey(it.kana || it.jp); (jpByReading.get(k) || jpByReading.set(k, new Set()).get(k)).add(stripDeco(it.jp)); }
  for (const it of vocab) {
    const reading = it.kana || it.jp, forms = jpByReading.get(voiceKey(reading));
    const written = stripDeco(it.jp);
    // the written form tells the voice which word it is (and so its accent); with two words for one reading, kana only
    const say = forms.size === 1 && written && hasKanji(written) && !/[〜～（(]/.test(it.jp) ? [written, reading] : [stripDeco(reading) || reading];
    add('vocab', reading, reading, say, [written]);
  }
  for (const it of Object.values(content.items)) {
    if (it.type === 'kana') add('kana', it.ch, it.ch, [toHiragana(it.ch), it.ch, toHiragana(it.ch) + '。']);
    if (it.type === 'kanji') { const r = it.reading || it.ch; if (!hasKanji(r)) add('kanji', r, r, [r]); }
  }
  let signs = [];
  try { signs = JSON.parse(readFileSync(join(ROOT, 'data', 'real-signs.json'), 'utf8')).signs || []; } catch { /* none */ }
  for (const s of signs) if (s && s.jp) add('sign', s.jp, s.kana || s.jp, [s.jp, ...(s.kana ? [s.kana] : [])], [s.jp]);
  add('vocab', 'いらっしゃいませ', 'いらっしゃいませ', ['いらっしゃいませ']); // the test button in Ajustes
  return [...entries.values()];
}

// ------------------------------------------------------------------ state
const loadState = () => (existsSync(STATE) ? JSON.parse(readFileSync(STATE, 'utf8')) : {});
const saveState = (st) => { mkdirSync(WORK, { recursive: true }); writeFileSync(STATE, JSON.stringify(st)); };
function syncState(st, inv) {
  const ids = new Set(inv.map((e) => e.id));
  for (const e of inv) {
    const cur = st[e.id];
    if (!cur) st[e.id] = { ...e, takes: [], ok: null };
    else Object.assign(cur, { key: e.key, kind: e.kind, expect: e.expect, say: e.say, written: e.written, writtenYomi: e.writtenYomi });
  }
  for (const id of Object.keys(st)) if (!ids.has(id)) st[id].gone = true; else delete st[id].gone;
  return st;
}

// ------------------------------------------------------------------ OpenAI
function apiKey() {
  if (process.env.OPENAI_API_KEY) return process.env.OPENAI_API_KEY.trim();
  const env = join(ROOT, '..', '.env');
  if (existsSync(env)) for (const line of readFileSync(env, 'utf8').split(/\r?\n/)) { const m = line.match(/^\s*OPENAI_API_KEY\s*=\s*["']?([^"'\s]+)/); if (m) return m[1]; }
  throw new Error('no OPENAI_API_KEY in the environment or in .env');
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function api(path, init, tries = 6) {
  let last = '';
  for (let i = 0; i < tries; i++) {
    try {
      const req = init();
      const res = await fetch('https://api.openai.com/v1/' + path, { ...req, headers: { Authorization: `Bearer ${KEY}`, ...(req.headers || {}) } });
      if (res.ok) return res;
      last = `${res.status} ${(await res.text()).slice(0, 300)}`;
      if (res.status === 401 || res.status === 403 || /insufficient_quota|billing/.test(last)) throw Object.assign(new Error(last), { fatal: true });
      if (res.status !== 429 && res.status < 500) throw Object.assign(new Error(last), { refused: true });
    } catch (e) { if (e.fatal || e.refused) throw e; last = String(e.message || e); }
    await sleep(1200 * 2 ** i);
  }
  throw new Error('OpenAI: ' + last);
}
let KEY = '';
async function speak(text, file) {
  const res = await api('audio/speech', () => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model: MODEL, voice: VOICE, input: text, response_format: 'wav', instructions: INSTRUCTIONS }) }));
  writeFileSync(file, Buffer.from(await res.arrayBuffer()));
}
async function transcribe(file, kana) {
  const bytes = readFileSync(file);
  const res = await api('audio/transcriptions', () => { const f = new FormData(); f.append('file', new Blob([bytes], { type: 'audio/wav' }), 'take.wav'); f.append('model', kana ? ASR_KANA : ASR_PLAIN); f.append('language', 'ja'); f.append('response_format', 'json'); if (kana) f.append('prompt', ASR_PROMPT); return { method: 'POST', body: f }; });
  return String((await res.json()).text || '').trim();
}
async function pool(items, n, fn) {
  let i = 0, done = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) { const it = items[i++]; await fn(it); if (++done % 100 === 0) console.log(`   … ${done}/${items.length}`); }
  }));
}

// ------------------------------------------------------------------ checking a take
// Readings are remembered between runs (the analyzer takes ~0.1 s per sentence).
let yomiCache = null;
function yomiOf(texts) {
  if (!texts.length) return [];
  mkdirSync(WORK, { recursive: true });
  const store = join(WORK, 'yomi-cache.json');
  if (!yomiCache) { try { yomiCache = new Map(Object.entries(JSON.parse(readFileSync(store, 'utf8')))); } catch { yomiCache = new Map(); } }
  const need = [...new Set(texts.filter((t) => !yomiCache.has(t)))];
  if (need.length) {
    const a = join(WORK, `yomi-in-${process.pid}.json`), b = join(WORK, `yomi-out-${process.pid}.json`);
    writeFileSync(a, JSON.stringify(need));
    const r = spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(HERE, 'yomi.ps1'), a, b], { encoding: 'utf8' });
    if (r.status !== 0) throw new Error('yomi: ' + (r.stderr || '').slice(0, 300));
    const out = JSON.parse(readFileSync(b, 'utf8').replace(/^\uFEFF/, ''));
    (Array.isArray(out) ? out : [out]).forEach((y, i) => yomiCache.set(need[i], y));
    rmSync(a); rmSync(b);
    if (need.length > 50) writeFileSync(store, JSON.stringify(Object.fromEntries(yomiCache)));
  }
  return texts.map((t) => yomiCache.get(t) || '');
}
const KNUM = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
function kanjiNumber(n) {
  if (n === 0) return '〇';
  let out = '';
  const man = Math.floor(n / 10000);
  if (man) out += kanjiNumber(man) + '万';
  for (const [unit, name] of [[1000, '千'], [100, '百'], [10, '十']]) { const d = Math.floor(n / unit) % 10; if (d) out += (d === 1 ? '' : KNUM[d]) + name; }
  return out + KNUM[n % 10];
}
/** A transcript as the analyzer reads it best: 6月20日 written 六月二十日 (so it comes out ろくがつはつか). */
const forYomi = (text) => String(text || '').replace(/[０-９]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 0xFEE0)).replace(/\d+/g, (d) => (d.length <= 8 && !/^0\d/.test(d) ? kanjiNumber(Number(d)) : d));
const needsYomi = (text) => hasKanji(text || '') || /[0-9０-９]/.test(text || '');
const DIG = ['', 'いち', 'に', 'さん', 'よん', 'ご', 'ろく', 'なな', 'はち', 'きゅう'];
function numberReading(n) {
  if (n === 0) return 'ぜろ';
  let out = '';
  const man = Math.floor(n / 10000), sen = Math.floor(n / 1000) % 10, hyaku = Math.floor(n / 100) % 10, ju = Math.floor(n / 10) % 10, ichi = n % 10;
  if (man) out += numberReading(man) + 'まん';
  if (sen) out += sen === 1 ? 'せん' : sen === 3 ? 'さんぜん' : sen === 8 ? 'はっせん' : DIG[sen] + 'せん';
  if (hyaku) out += hyaku === 1 ? 'ひゃく' : hyaku === 3 ? 'さんびゃく' : hyaku === 6 ? 'ろっぴゃく' : hyaku === 8 ? 'はっぴゃく' : DIG[hyaku] + 'ひゃく';
  if (ju) out += ju === 1 ? 'じゅう' : DIG[ju] + 'じゅう';
  return out + DIG[ichi];
}
const VOWEL = { あ: 'あかがさざただなはばぱまやらわゃぁ', い: 'いきぎしじちぢにひびぴみりぃ', う: 'うくぐすずつづぬふぶぷむゆるゅぅ', え: 'えけげせぜてでねへべぺめれぇ', お: 'おこごそぞとどのほぼぽもよろをょぉ' };
const vowelOf = (ch) => Object.keys(VOWEL).find((v) => VOWEL[v].includes(ch)) || '';
/** A reading reduced to what is heard: hiragana, digits read out, long vowels spelled, は/へ/を as they sound in doubt-free spots. */
export function heard(text) {
  let s = String(text || '').replace(/[０-９]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 0xFEE0)).replace(/\d+/g, (d) => (d.length <= 8 ? numberReading(Number(d)) : d));
  s = voiceKey(s);
  let out = '';
  for (const ch of s) out += ch === 'ー' ? vowelOf(out.at(-1)) : ch;
  // spellings that sound the same: おう/おお, えい/ええ, づ/ず, ぢ/じ, を/お
  return out.replace(/([おこごそぞとどのほぼぽもよろょ])う/g, '$1お').replace(/([えけげせぜてでねへべぺめれ])い/g, '$1え').replace(/づ/g, 'ず').replace(/ぢ/g, 'じ').replace(/を/g, 'お');
}
function distance(a, b) {
  const A = [...a], B = [...b];
  let prev = Array.from({ length: B.length + 1 }, (_, j) => j);
  for (let i = 1; i <= A.length; i++) {
    const cur = [i];
    for (let j = 1; j <= B.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (A[i - 1] === B[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[B.length];
}
/** Does this take say what it should? `take.a`: the kana listener, `take.b`: the plain one, `take.yomi`: the reading of b. */
function judge(entry, take) {
  const big = (k) => (entry.kind === 'kana' && [...k].length === 1 ? k.replace(/[ぁぃぅぇぉゃゅょっゎ]/, (c) => 'あいうえおやゆよつわ'['ぁぃぅぇぉゃゅょっゎ'.indexOf(c)]) : k); // a small kana alone sounds like the big one
  const want = big(heard(entry.expect)), n = [...want].length, maxSec = 1.0 + n * 0.3;
  if (take.sec < 0.15) return { ok: false, why: 'vacío' };
  if (take.sec > maxSec) return { ok: false, why: `dura ${take.sec.toFixed(1)} s` };
  const lone = (got) => entry.kind === 'kana' && (got === want + vowelOf(want.at(-1)) || got === want + want); // あー, ああ
  if (take.a != null && !needsYomi(take.a)) { const got = heard(take.a); if (got === want || lone(got)) return { ok: true, how: 'kana' }; }
  // in a sentence the kana listener often goes back to kanji half way: then its transcript counts like the plain one
  if (take.a != null && needsYomi(take.a) && entry.kind === 'sent' && take.yomiA && heard(take.yomiA) === want) return { ok: true, how: 'reading' };
  if (take.b != null && (entry.kind === 'sent' || !hasKanji(take.say))) {
    const got = heard(needsYomi(take.b) ? take.yomi : take.b);
    if (got === want || lone(got)) return { ok: true, how: 'reading' };
    if ((entry.written || []).some((w) => voiceKey(w) === voiceKey(take.b))) return { ok: true, how: 'text' };
    if (entry.kind === 'sent' && entry.writtenYomi && got && got === heard(entry.writtenYomi)) return { ok: true, how: 'text' };
  }
  return { ok: false, why: `oyeron «${take.a ?? '—'}» / «${take.b ?? '—'}»` };
}

/** Fill in the reading of each transcript that needs one (kanji, digits). */
function readings(takes) {
  const jobs = [];
  for (const t of takes) for (const [src, dst] of [['a', 'yomiA'], ['b', 'yomi']]) if (t[src] != null && needsYomi(t[src])) jobs.push([t, dst, forYomi(t[src])]);
  const ys = yomiOf(jobs.map((j) => j[2]));
  jobs.forEach(([t, dst], i) => { t[dst] = ys[i] || ''; });
}

// ------------------------------------------------------------------ wav in, mp3 out
function readWav(file) {
  const b = readFileSync(file);
  let p = 12, rate = 24000, ch = 1, data = null;
  while (p + 8 <= b.length) {
    const id = b.toString('ascii', p, p + 4); let len = b.readUInt32LE(p + 4);
    if (id === 'fmt ') { ch = b.readUInt16LE(p + 10); rate = b.readUInt32LE(p + 12); }
    if (id === 'data') { if (len > b.length - p - 8) len = b.length - p - 8; data = b.subarray(p + 8, p + 8 + len); break; }
    p += 8 + len + (len & 1);
  }
  if (!data) throw new Error('no audio in ' + file);
  const n = Math.floor(data.length / 2 / ch), x = new Float32Array(n);
  for (let i = 0; i < n; i++) x[i] = data.readInt16LE(i * 2 * ch) / 32768;
  return { rate, x };
}
/** Cut the silence around the speech, even out the level, soften the edges. */
function master({ rate, x }) {
  let peak = 0; for (const v of x) peak = Math.max(peak, Math.abs(v));
  if (peak < 0.003) return null;
  const thr = peak * 0.015; // soft onsets (は, ふ, し) sit well below the vowels
  let a = 0, z = x.length - 1;
  while (a < x.length && Math.abs(x[a]) < thr) a++;
  while (z > a && Math.abs(x[z]) < thr) z--;
  a = Math.max(0, a - Math.round(rate * 0.05)); z = Math.min(x.length - 1, z + Math.round(rate * 0.14));
  const y = x.slice(a, z + 1);
  let sum = 0; for (const v of y) sum += v * v;
  const rms = Math.sqrt(sum / y.length), gain = Math.min(0.9 / peak, 0.11 / Math.max(rms, 1e-6));
  const fin = Math.round(rate * 0.004), fout = Math.round(rate * 0.04);
  for (let i = 0; i < y.length; i++) y[i] *= gain * Math.min(1, i / fin, (y.length - 1 - i) / fout);
  return { rate, x: y };
}
function wavBytes({ rate, x }) {
  const b = Buffer.alloc(44 + x.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + x.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(x.length * 2, 40);
  for (let i = 0; i < x.length; i++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, x[i])) * 32767), 44 + i * 2);
  return b;
}
const ffmpeg = (argv) => new Promise((res, rej) => { const p = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...argv]); let err = ''; p.stderr.on('data', (d) => { err += d; }); p.on('close', (c) => (c === 0 ? res() : rej(new Error(err.slice(-300))))); });

// ------------------------------------------------------------------ commands
const inv = await inventory();
const byKind = (list) => list.reduce((m, e) => { m[e.kind] = (m[e.kind] || 0) + 1; return m; }, {});
if (cmd === 'plan') {
  console.log(`${inv.length} recordings to make:`, JSON.stringify(byKind(inv)));
  console.log('characters to speak:', inv.reduce((n, e) => n + e.say[0].length, 0), '· words handed over in kana inside sentences:', inventory.inKana);
  for (const k of ['sent', 'vocab', 'kana', 'kanji', 'sign']) { const e = inv.filter((x) => x.kind === k).slice(0, 3); for (const x of e) console.log(`  ${k}  ${x.key.slice(0, 30)}  ->  ${x.say.join('  |  ').slice(0, 90)}`); }
}

if (cmd === 'run') {
  KEY = apiKey();
  mkdirSync(join(WORK, 'wav'), { recursive: true });
  const st = syncState(loadState(), inv);
  const kind = opt('kind', null), limit = Number(opt('limit', 0)), size = Number(opt('pool', 5)), step = Number(opt('step', 1));
  // takes of a run that was cut before they were heard: recorded again
  for (const e of Object.values(st)) e.takes = e.takes.filter((t) => typeof t.ok === 'boolean');
  let chosen = null;
  for (let pass = 1; ; pass++) {
    let todo = Object.values(st).filter((e) => !e.gone && e.ok === null && e.takes.length < maxTakes(e) && (!kind || e.kind === kind));
    // --limit N: a sample of N entries (every --step-th pending one), taken through all their takes
    if (limit) { if (!chosen) chosen = new Set(todo.filter((_, i) => i % step === 0).slice(0, limit).map((e) => e.id)); todo = todo.filter((e) => chosen.has(e.id)); }
    const left = todo.length;
    todo = todo.slice(0, 300); // state is saved after every batch, so a stop loses little
    if (!todo.length) break;
    const fresh = [];
    await pool(todo, size, async (e) => {
      const n = e.takes.length, say = e.say[n % e.say.length], file = join(WORK, 'wav', `${e.id}-${n}.wav`);
      try {
        await speak(say, file);
        const m = master(readWav(file));
        const take = { say, file: `${e.id}-${n}.wav`, sec: m ? m.x.length / m.rate : 0 };
        e.takes.push(take); fresh.push([e, take]);
      } catch (err) {
        if (err.fatal) throw err;
        e.takes.push({ say, file: null, sec: 0, ok: false, why: 'no se pudo grabar' }); // counts as a take, so a text the voice refuses cannot loop for ever
        console.log('  speech failed:', e.key.slice(0, 20), String(err.message).replace(/\s+/g, ' ').slice(0, 120));
      }
    });
    saveState(st);
    // two listeners: sentences go to the plain one first, the rest to the kana one; the other only hears what failed
    const listen = async (list, which) => {
      await pool(list, size, async ([e, take]) => { try { take[which] = await transcribe(join(WORK, 'wav', take.file), which === 'a'); } catch (err) { if (err.fatal) throw err; take[which] = ''; } });
      readings(list.map(([, t]) => t));
      for (const [e, take] of list) { const j = judge(e, take); take.ok = j.ok; take.how = j.how; take.why = j.why; }
    };
    for (const first of ['a', 'b']) {
      const mine = fresh.filter(([e]) => (e.kind === 'sent' ? 'b' : 'a') === first);
      await listen(mine, first);
      await listen(mine.filter(([, t]) => !t.ok), first === 'a' ? 'b' : 'a');
    }
    let ok = 0;
    for (const [e, take] of fresh) if (take.ok) { e.ok = e.takes.indexOf(take); ok++; }
    saveState(st);
    console.log(`batch ${pass}: ${ok}/${fresh.length} accepted · ${left - fresh.length} more waiting`);
  }
  const live = Object.values(st).filter((e) => !e.gone && (!kind || e.kind === kind));
  console.log(`accepted ${live.filter((e) => e.ok !== null).length} of ${live.length}; given up: ${live.filter((e) => e.ok === null && e.takes.length >= maxTakes(e)).length}; untouched: ${live.filter((e) => !e.takes.length).length}`);
}

if (cmd === 'report') {
  const st = syncState(loadState(), inv), live = Object.values(st).filter((e) => !e.gone);
  const ok = live.filter((e) => e.ok !== null);
  console.log(`accepted ${ok.length} of ${live.length}`, JSON.stringify(byKind(ok)), '· first take:', ok.filter((e) => e.ok === 0).length, '· by', JSON.stringify(ok.reduce((m, e) => { const h = e.takes[e.ok].how; m[h] = (m[h] || 0) + 1; return m; }, {})));
  console.log('seconds of audio:', Math.round(ok.reduce((n, e) => n + e.takes[e.ok].sec, 0)));
  const doubt = ok.filter((e) => e.kind !== 'sent' && e.takes[e.ok].how !== 'kana');
  console.log(`words confirmed by the plain listener only (worth a human ear): ${doubt.length}`);
  if (args.includes('--doubt')) console.log('  ' + doubt.map((e) => `${(e.written && e.written[0]) || e.key}（${e.key}）`).join('  '));
  const bad = live.filter((e) => e.ok === null && e.takes.length);
  console.log(`not accepted: ${bad.length}`, JSON.stringify(byKind(bad)));
  for (const e of bad.slice(0, Number(opt('show', 40)))) console.log(`  ${e.kind} «${e.key.slice(0, 34)}» ${e.takes.map((t) => `[${t.say.slice(0, 16)} → ${String(t.a ?? '—').slice(0, 24)} / ${String(t.b ?? '—').slice(0, 24)}${t.why && !/oyeron/.test(t.why) ? ' ' + t.why : ''}]`).join(' ')}`);
}

if (cmd === 'pack') {
  const st = syncState(loadState(), inv), ok = Object.values(st).filter((e) => !e.gone && e.ok !== null);
  mkdirSync(OUT_DIR, { recursive: true });
  const keep = new Set(ok.map((e) => e.id + '.mp3'));
  for (const f of readdirSync(OUT_DIR)) if (!keep.has(f)) rmSync(join(OUT_DIR, f));
  const tmp = join(WORK, 'master'); mkdirSync(tmp, { recursive: true });
  // Which take each file on disk was made from: a file is encoded again when its entry now has another accepted
  // take (or with --force). Replacing a file raises the pack's version, so players' devices drop the copy they kept
  // (--v N sets the version by hand).
  const force = args.includes('--force');
  const madeFile = join(WORK, 'packed.json');
  let made = {}; try { made = JSON.parse(readFileSync(madeFile, 'utf8')); } catch { /* first pack */ }
  let v = 1; try { v = Number(JSON.parse(readFileSync(MANIFEST, 'utf8')).v) || 1; } catch { /* first pack */ }
  let replaced = 0;
  const ids = [];
  await pool(ok, 6, async (e) => {
    const out = join(OUT_DIR, e.id + '.mp3'), take = e.takes[e.ok].file;
    if (!existsSync(out) || force || made[e.id] !== take) {
      const m = master(readWav(join(WORK, 'wav', take)));
      if (!m) return;
      if (existsSync(out)) replaced++;
      const w = join(tmp, e.id + '.wav'); writeFileSync(w, wavBytes(m));
      await ffmpeg(['-i', w, '-ac', '1', '-ar', '24000', '-c:a', 'libmp3lame', '-b:a', '32k', '-map_metadata', '-1', '-write_xing', '0', '-id3v2_version', '0', out]);
      rmSync(w);
      made[e.id] = take;
    }
    ids.push(e.id);
  });
  for (const id of Object.keys(made)) if (!keep.has(id + '.mp3')) delete made[id];
  writeFileSync(madeFile, JSON.stringify(made));
  if (replaced) v++;
  if (opt('v', null) !== null) v = Number(opt('v', 1)) || 1;
  ids.sort();
  const bytes = ids.reduce((n, id) => n + readFileSync(join(OUT_DIR, id + '.mp3')).length, 0);
  writeFileSync(MANIFEST, JSON.stringify({ v, voice: VOICE, model: MODEL, dir: 'audio/voz/', ext: 'mp3', bytes, ids }) + '\n');
  console.log(`${ids.length} files (${replaced} replaced), ${(bytes / 1048576).toFixed(1)} MB in audio/voz · manifest data/voice.json, version ${v}`);
}

if (cmd === 'spot') {
  const st = syncState(loadState(), inv), ok = Object.values(st).filter((e) => !e.gone && e.ok !== null);
  // a fixed shuffle, so the same sample can be looked at again
  let seed = Number(opt('seed', 7)); const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const sample = args.includes('--plain-only')
    ? ok.filter((e) => e.kind !== 'sent' && e.takes[e.ok].how !== 'kana')
    : ok.map((e) => [rnd(), e]).sort((a, b) => a[0] - b[0]).slice(0, Number(opt('n', 150))).map(([, e]) => e);
  const list = join(WORK, 'spot-in.json'), res = join(WORK, 'spot-out.json');
  writeFileSync(list, JSON.stringify(sample.map((e) => join(WORK, 'wav', e.takes[e.ok].file))));
  const py = [
    'import json, sys, os', "os.environ.setdefault('HF_HUB_OFFLINE', '1')", 'from faster_whisper import WhisperModel',
    "m = WhisperModel(sys.argv[3] if len(sys.argv) > 3 else 'medium', device='cpu', compute_type='int8')", 'out = []',
    "for f in json.load(open(sys.argv[1], encoding='utf-8')):",
    "    segs, _ = m.transcribe(f, language='ja', beam_size=5, condition_on_previous_text=False)",
    "    out.append(''.join(x.text for x in segs).strip())",
    "json.dump(out, open(sys.argv[2], 'w', encoding='utf-8'), ensure_ascii=False)",
  ].join('\n');
  const r = spawnSync('python', ['-c', py, list, res, opt('model', 'medium')], { encoding: 'utf8', stdio: ['ignore', 'ignore', 'pipe'] });
  if (r.status !== 0) { console.log('local Whisper not available:', String(r.stderr).split('\n').filter(Boolean).slice(-1)[0]); process.exit(1); }
  const texts = JSON.parse(readFileSync(res, 'utf8'));
  const ys = yomiOf(texts.map((t) => (needsYomi(t) ? forYomi(t) : '')));
  let agree = 0; const differ = [];
  sample.forEach((e, i) => {
    const j = judge({ ...e, kind: e.kind === 'sent' ? 'sent' : e.kind }, { say: 'かな', sec: e.takes[e.ok].sec, b: texts[i], yomi: ys[i] });
    e.takes[e.ok].c = texts[i];
    if (j.ok) agree++; else differ.push(`  ${e.kind} «${e.key.slice(0, 30)}» accepted by ${e.takes[e.ok].how} (${String(e.takes[e.ok].a ?? e.takes[e.ok].b).slice(0, 24)}) · Whisper: «${texts[i].slice(0, 40)}»`);
  });
  console.log(`local Whisper agrees on ${agree} of ${sample.length} accepted takes`, JSON.stringify(byKind(sample)));
  console.log(differ.join('\n'));
  if (args.includes('--apply') && args.includes('--plain-only')) {
    let out = 0;
    sample.forEach((e, i) => {
      const take = e.takes[e.ok];
      if (judge(e, { say: 'かな', sec: take.sec, b: texts[i], yomi: ys[i] }).ok) return;
      take.ok = false; take.why = `solo un oyente de tres: Whisper oyó «${texts[i]}»`; e.ok = null; out++;
    });
    console.log(`left out: ${out}`);
  }
  saveState(st);
}

if (cmd === 'rejudge') {
  const st = syncState(loadState(), inv);
  const open = Object.values(st).filter((e) => !e.gone && e.ok === null && e.takes.some((t) => t.file));
  readings(open.flatMap((e) => e.takes.filter((t) => t.file)));
  let won = 0;
  for (const e of open) for (const take of e.takes) {
    if (!take.file || e.ok !== null) continue;
    const j = judge(e, take); take.ok = j.ok; take.how = j.how; take.why = j.why;
    if (j.ok) { e.ok = e.takes.indexOf(take); won++; console.log(`  + ${e.kind} «${e.key.slice(0, 40)}» (${j.how})`); }
  }
  saveState(st);
  console.log(`${won} of ${open.length} rejected entries pass with the current rules`);
}

if (cmd === 'upgrade') {
  KEY = apiKey();
  const st = syncState(loadState(), inv);
  const size = Number(opt('pool', 8)), tries = Number(opt('tries', 3));
  for (let pass = 1; pass <= tries; pass++) {
    const todo = Object.values(st).filter((e) => !e.gone && e.ok !== null && e.kind !== 'sent' && e.takes[e.ok].how !== 'kana' && (e.up || 0) < tries);
    if (!todo.length) break;
    const fresh = [];
    await pool(todo, size, async (e) => {
      const n = e.takes.length, say = e.say[n % e.say.length], file = join(WORK, 'wav', `${e.id}-${n}.wav`);
      e.up = (e.up || 0) + 1;
      try {
        await speak(say, file);
        const m = master(readWav(file));
        const take = { say, file: `${e.id}-${n}.wav`, sec: m ? m.x.length / m.rate : 0, ok: false };
        take.a = await transcribe(file, true);
        e.takes.push(take); fresh.push([e, take]);
      } catch (err) { if (err.fatal) throw err; }
    });
    let won = 0;
    for (const [e, take] of fresh) { const j = judge(e, take); take.ok = j.ok; take.how = j.how; take.why = j.why; if (j.ok && j.how === 'kana') { e.ok = e.takes.indexOf(take); won++; } else take.ok = false; }
    saveState(st);
    console.log(`pass ${pass}: ${won} of ${fresh.length} now confirmed by the kana listener too`);
  }
  const left = Object.values(st).filter((e) => !e.gone && e.ok !== null && e.kind !== 'sent' && e.takes[e.ok].how !== 'kana');
  console.log(`still confirmed by the plain listener only: ${left.length}`);
}
