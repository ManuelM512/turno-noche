// Soundtrack for the trailer, synthesised from scratch (no samples, no dependencies): 96 BPM, 25 bars = 62.5 s.
// Every cut of the video lands on a bar line; the sound effects below sit on the same timeline as trailer.html.
// usage: node tools/music.mjs out/music.wav
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const SR = 44100, BPM = 96, BEAT = 60 / BPM, BAR = BEAT * 4, DUR = 62.5, TAIL = 1.5;
const N = Math.ceil((DUR + TAIL) * SR);
const bus = () => ({ L: new Float32Array(N), R: new Float32Array(N) });
const dry = bus(), duck = bus(), rev = new Float32Array(N), dly = new Float32Array(N), kickEnv = new Float32Array(N);
let seed = 20240427;
const rnd = () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 * 2 - 1; };
const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
const TAU = Math.PI * 2;
/** Add a mono voice: fn(i, t) -> sample, for `len` seconds from t0, into a bus with pan and sends. */
function voice(t0, len, fn, { to = dry, pan = 0, gain = 1, r = 0, d = 0 } = {}) {
  const a = Math.max(0, Math.floor(t0 * SR)), b = Math.min(N, a + Math.ceil(len * SR));
  const gl = gain * Math.cos((pan + 1) * Math.PI / 4), gr = gain * Math.sin((pan + 1) * Math.PI / 4);
  for (let i = a; i < b; i++) { const s = fn(i - a, (i - a) / SR); to.L[i] += s * gl; to.R[i] += s * gr; if (r) rev[i] += s * gain * r; if (d) dly[i] += s * gain * d; }
}
const ad = (t, a, len, rel) => Math.min(1, t / a) * Math.min(1, Math.max(0, (len - t) / rel));

// ------------------------------------------------------------------ instruments
function epiano(t0, m, len, vel = 1, pan = 0) {
  const f = hz(m);
  voice(t0, len + 0.5, (i, t) => {
    const e = Math.min(1, t / 0.004) * (t < len ? Math.exp(-t / 1.1) : Math.exp(-len / 1.1) * Math.exp(-(t - len) / 0.12));
    const tine = Math.sin(TAU * f * t + 0.9 * Math.exp(-t / 0.18) * Math.sin(TAU * f * 3 * t));
    return e * (tine + 0.25 * Math.sin(TAU * 2 * f * t) * Math.exp(-t / 0.3)) * (1 + 0.12 * Math.sin(TAU * 4.6 * t + pan * 3));
  }, { to: duck, pan, gain: 0.105 * vel, r: 0.35 });
}
function pad(t0, len, notes, vel = 1) {
  for (const [k, m] of notes.entries()) for (const det of [-5, 6]) {
    const f = hz(m) * Math.pow(2, det / 1200), ph = Math.abs(rnd()) * TAU;
    voice(t0, len + 0.9, (i, t) => {
      const e = Math.min(1, t / 0.9) * Math.min(1, Math.max(0, (len + 0.9 - t) / 0.9));
      let s = 0; for (let h = 1; h <= 5; h++) s += Math.sin(TAU * f * h * t + ph * h) / (h * h * 0.8 + 0.2);
      return e * s * (1 + 0.2 * Math.sin(TAU * 0.23 * t + k));
    }, { to: duck, pan: det < 0 ? -0.6 : 0.6, gain: 0.03 * vel, r: 0.6 });
  }
}
function bass(t0, m, len, vel = 1) {
  const f = hz(m);
  voice(t0, len + 0.08, (i, t) => { const e = Math.min(1, t / 0.006) * Math.min(1, Math.max(0, (len + 0.08 - t) / 0.08)) * (0.55 + 0.45 * Math.exp(-t / 0.25)); return Math.tanh(1.6 * e * (Math.sin(TAU * f * t) + 0.38 * Math.sin(TAU * 2 * f * t) + 0.14 * Math.sin(TAU * 3 * f * t))); }, { gain: 0.3 * vel });
}
function kick(t0, vel = 1) {
  let ph = 0;
  voice(t0, 0.4, (i, t) => { const f = 46 + 110 * Math.exp(-t / 0.035); ph += TAU * f / SR; return Math.sin(ph) * Math.exp(-t / 0.16) + 0.25 * rnd() * Math.exp(-t / 0.004); }, { gain: 0.62 * vel });
  const a = Math.floor(t0 * SR); for (let i = 0; i < 0.3 * SR && a + i < N; i++) kickEnv[a + i] = Math.max(kickEnv[a + i], vel * Math.exp(-(i / SR) / 0.11));
}
function noiseHP(len, decay, color = 0.5) { let lp = 0; return (i, t) => { const n = rnd(); lp += color * (n - lp); return (n - lp) * Math.exp(-t / decay); }; }
function snare(t0, vel = 1) {
  voice(t0, 0.3, noiseHP(0.3, 0.085, 0.25), { gain: 0.26 * vel, r: 0.5 });
  voice(t0, 0.2, (i, t) => Math.sin(TAU * (190 - 40 * t) * t) * Math.exp(-t / 0.06), { gain: 0.2 * vel });
}
function clap(t0, vel = 1) { for (const [o, g] of [[0, .7], [0.011, .8], [0.024, 1]]) voice(t0 + o, 0.22, noiseHP(0.22, o === 0.024 ? 0.09 : 0.012, 0.18), { gain: 0.2 * vel * g, r: 0.6, pan: 0.1 }); }
function hat(t0, vel = 1, open = false, pan = 0.25) { voice(t0, open ? 0.3 : 0.06, noiseHP(0.3, open ? 0.09 : 0.018, 0.75), { gain: 0.085 * vel, pan }); }
function lead(t0, m, len, vel = 1) {
  const f = hz(m);
  voice(t0, len + 0.25, (i, t) => { const v = 1 + 0.004 * Math.sin(TAU * 5.4 * t) * Math.min(1, t / 0.3); const p = TAU * f * v * t; const e = Math.min(1, t / 0.008) * (0.45 + 0.55 * Math.exp(-t / 0.22)) * Math.min(1, Math.max(0, (len + 0.25 - t) / 0.25)); return e * (Math.sin(p) + 0.28 * Math.sin(2 * p) + 0.11 * Math.sin(3 * p)); }, { gain: 0.13 * vel, pan: -0.15, r: 0.45, d: 0.55 });
}
function bell(t0, m, vel = 1, pan = 0, decay = 1.2) {
  const f = hz(m);
  voice(t0, decay * 3.2, (i, t) => Math.sin(TAU * f * t) * Math.exp(-t / decay) + 0.45 * Math.sin(TAU * f * 2.76 * t) * Math.exp(-t / (decay * 0.45)) + 0.22 * Math.sin(TAU * f * 5.4 * t) * Math.exp(-t / (decay * 0.2)), { gain: 0.12 * vel, pan, r: 0.7 });
}
function whoosh(tEnd, len = 0.7, vel = 1) { let lp = 0, lp2 = 0; voice(tEnd - len, len + 0.12, (i, t) => { const p = Math.min(1, t / len); const c = 0.02 + 0.5 * p * p; lp += c * (rnd() - lp); lp2 += c * (lp - lp2); return lp2 * (p * p) * (t > len ? Math.max(0, 1 - (t - len) / 0.12) : 1) * 3; }, { gain: 0.16 * vel, r: 0.4 }); }
function impact(t0, vel = 1) {
  let ph = 0; voice(t0, 1.6, (i, t) => { ph += TAU * (38 + 60 * Math.exp(-t / 0.08)) / SR; return Math.sin(ph) * Math.exp(-t / 0.5); }, { gain: 0.55 * vel });
  let lp = 0; voice(t0, 2.6, (i, t) => { lp += 0.45 * (rnd() - lp); return (rnd() - lp) * Math.exp(-t / 0.75); }, { gain: 0.1 * vel, r: 0.8 });
}
const tick = (t0, vel = 1, f = 1700) => voice(t0, 0.05, (i, t) => Math.sin(TAU * f * t) * Math.exp(-t / 0.008), { gain: 0.14 * vel, pan: 0.2 });
const popSfx = (t0, vel = 1) => voice(t0, 0.12, (i, t) => Math.sin(TAU * (300 + 900 * Math.exp(-t / 0.03)) * t) * Math.exp(-t / 0.035), { gain: 0.13 * vel, r: 0.2 });
const ding = (t0, vel = 1) => { bell(t0, 88, 0.55 * vel, 0.2, 0.5); bell(t0 + 0.09, 93, 0.6 * vel, -0.2, 0.7); };
const kaching = (t0, vel = 1) => { bell(t0, 96, 0.5 * vel, 0.3, 0.35); bell(t0 + 0.07, 100, 0.55 * vel, -0.3, 0.6); voice(t0, 0.3, noiseHP(0.3, 0.07, 0.9), { gain: 0.05 * vel }); };

// ------------------------------------------------------------------ the tune
const PROG = [
  { bass: [[46, 0, 4]], chord: [62, 65, 69, 72] },                      // B♭maj9
  { bass: [[45, 0, 4]], chord: [60, 64, 67, 71] },                      // Am9
  { bass: [[38, 0, 4]], chord: [60, 64, 65, 69] },                      // Dm9
  { bass: [[43, 0, 2], [48, 2, 2]], chord: [58, 62, 65, 69], chord2: [58, 62, 64, 67] }, // Gm7 → C9
];
const MEL = [ // [beat (0-based), midi, beats]
  [[0, 81, .5], [0.5, 79, .5], [1, 77, 1], [2, 74, 1.75]],
  [[0, 72, .5], [0.5, 74, 1], [1.5, 76, 2.2]],
  [[0, 77, .5], [0.5, 79, .5], [1, 81, 1], [2, 84, 1.2], [3.5, 81, .5]],
  [[0, 79, 1.4], [1.5, 77, .5], [2, 76, .5], [2.5, 74, .5], [3, 76, 1]],
];
const bars = Math.round(DUR / BAR);
// sections: 0 ambience · 1 light · 2 title hit · 3 full · 4 breakdown · 5 warm · 6 outro
const SECTION = (b) => b < 2 ? 0 : b < 4 ? 1 : b < 5 ? 2 : b < 11 ? 3 : b < 13 ? 4 : b < 16 ? 5 : b < 22 ? 3 : 6;
for (let b = 0; b < bars; b++) {
  const t = b * BAR, P = PROG[b % 4], sec = SECTION(b), at = (beat) => t + beat * BEAT;
  // harmony bed
  if (sec === 0) pad(t, BAR, PROG[2].chord, b === 0 ? 0.8 : 1.1);
  else pad(t, BAR, P.chord, sec === 6 ? 1.3 : sec === 5 ? 1.1 : 0.8);
  // electric piano comping
  if (sec >= 1) {
    const stab = (beat, len, vel, ch = P.chord) => ch.forEach((m, k) => epiano(at(beat) + k * 0.012, m, len * BEAT, vel * (k === 3 ? 1.1 : 0.9), (k - 1.5) * 0.3));
    if (sec === 2) stab(0, 4, 1.5);
    else if (sec === 6) { stab(0, 3.6, 1.2); if (P.chord2) stab(2, 1.8, 1, P.chord2); }
    else { stab(0, 1.3, 1.1); stab(1.5, 0.6, 0.8); if (P.chord2) { stab(2, 1.2, 1, P.chord2); stab(3.5, 0.4, 0.8, P.chord2); } else { stab(2.5, 0.5, 0.7); stab(3.5, 0.4, 0.85); } }
  }
  // bass
  if (sec >= 1 && sec !== 2) for (const [m, beat, len] of P.bass) {
    if (sec === 3) { bass(at(beat), m, 0.9 * BEAT); bass(at(beat + 1.5), m + 12, 0.4 * BEAT, 0.75); if (len > 2) { bass(at(beat + 2), m, 0.9 * BEAT); bass(at(beat + 3.5), m + 7, 0.4 * BEAT, 0.7); } }
    else bass(at(beat), m, len * BEAT * 0.95, sec === 6 ? 0.9 : 0.8);
  }
  if (sec === 2) bass(t, 34, BAR * 0.95, 1.1);
  // drums
  if (sec === 1) { kick(at(0), 0.75); kick(at(2), 0.7); for (let e = 0; e < 8; e++) hat(at(e / 2), e % 2 ? 0.5 : 0.75); if (b === 3) { snare(at(3), 0.6); snare(at(3.5), 0.75); snare(at(3.75), 0.9); } else clap(at(3), 0.5); }
  if (sec === 3) {
    kick(at(0)); kick(at(1.5), 0.8); kick(at(2)); if (b % 2) kick(at(3.5), 0.7);
    clap(at(1)); snare(at(1), 0.7); clap(at(3)); snare(at(3), 0.7);
    for (let e = 0; e < 8; e++) hat(at(e / 2 + (e % 2 ? 0.03 : 0)), e % 2 ? 0.55 : 0.9, false, e % 2 ? 0.4 : 0.15);
    hat(at(0.75), 0.35); hat(at(2.75), 0.35); if (b % 4 === 3) hat(at(3.5), 0.9, true);
    if (b === 10 || b === 21) { snare(at(3.25), 0.6); snare(at(3.5), 0.8); snare(at(3.75), 1); }
  }
  if (sec === 4) { kick(at(0)); clap(at(2)); for (let e = 0; e < 16; e++) { const m = P.chord[e % 4] + 12 * Math.floor(e / 8); epiano(at(e / 4), m + 12, 0.2 * BEAT, 0.5 + e / 40, (e % 2 ? 0.5 : -0.5)); } if (b === 12) for (let e = 0; e < 8; e++) snare(at(2 + e / 4), 0.35 + e * 0.09); }
  if (sec === 5) { kick(at(0), 0.7); kick(at(2.5), 0.55); voice(at(1), 0.08, (i, tt) => Math.sin(TAU * 820 * tt) * Math.exp(-tt / 0.012), { gain: 0.16, pan: -0.2, r: 0.5 }); voice(at(3), 0.08, (i, tt) => Math.sin(TAU * 820 * tt) * Math.exp(-tt / 0.012), { gain: 0.16, pan: -0.2, r: 0.5 }); for (let e = 0; e < 8; e++) hat(at(e / 2), e % 2 ? 0.3 : 0.5); }
  if (sec === 6 && b === 22) { for (let e = 0; e < 4; e++) hat(at(e), 0.5); kick(at(2), 0.6); }
  // melody: from the first full section on (not on the title hit or the breakdown)
  if (sec === 3 || sec === 5 || (sec === 6 && b < 24) || (sec === 1 && b === 3)) for (const [beat, m, len] of MEL[b % 4]) lead(at(beat), m - (sec === 5 ? 12 : 0), len * BEAT, sec === 5 ? 1.15 : sec === 6 ? 0.9 : 1);
}
// rain under the cold open
{ let lp = 0, lp2 = 0; voice(0, 6.2, (i, t) => { lp += 0.12 * (rnd() - lp); lp2 += 0.3 * (rnd() - lp2); return (lp * 2.2 + (rnd() - lp2) * 0.25) * Math.min(1, t / 1.2) * Math.min(1, Math.max(0, (6.2 - t) / 1.4)); }, { gain: 0.05 }); }
// final chord
[50, 57, 62, 65, 69, 72].forEach((m, k) => epiano(60.0 + k * 0.03, m, 2.3, 1.1, (k - 2.5) * 0.25));
bass(60.0, 38, 2.2, 0.9);

// ------------------------------------------------------------------ sound effects (times from trailer.html)
bell(3.75, 88, 1.5, -0.3, 0.9); bell(4.15, 84, 1.5, 0.3, 1.3);                           // the shop door: pin-pon
for (const t of [5.0, 12.5, 17.5, 22.5, 25.0, 27.5, 32.5, 35.0, 40.0, 45.0, 50.0]) whoosh(t, 0.55, 0.9);
whoosh(10.0, 1.4, 1.5); impact(10.0, 1); whoosh(55.0, 1.6, 1.5); impact(55.0, 1);
popSfx(7.5, 1.6); impact(7.5, 0.45);                                                      // "Todavía."
for (const t of [14.35, 15.65, 22.9, 23.5, 24.15, 25.85, 26.5, 36.15, 38.0, 41.5, 42.75]) tick(t);
for (const t of [15.75, 24.25, 26.6, 43.75]) ding(t);
for (const t of [18.45, 18.85, 19.25, 19.65, 20.05]) { tick(t, 1.3, 2300); popSfx(t, 0.7); }
kaching(21.05, 1.3);
for (const t of [23.15, 23.75]) popSfx(t, 1.1);
for (const t of [28.125, 28.75, 29.375, 30.0, 30.625]) { popSfx(t, 1.2); bell(t, 81 + Math.round((t - 28.125) / 0.625) * 2, 0.5, 0, 0.5); }
for (let i = 0; i < 8; i++) popSfx(32.75 + i * 0.156, 0.9);
for (const t of [45.5, 45.8, 46.1, 46.4]) popSfx(t, 1);
ding(47.7, 1.1);
for (const t of [53.125, 53.4375, 53.75]) { popSfx(t, 1.3); kick(t, 0.5); }
bell(59.8, 93, 1.2, -0.2, 1.4); bell(60.2, 86, 1.3, 0.2, 1.8);

// ------------------------------------------------------------------ mix: duck, delay, reverb, master
for (let i = 0; i < N; i++) { const g = 1 - 0.38 * kickEnv[i]; dry.L[i] += duck.L[i] * g; dry.R[i] += duck.R[i] * g; rev[i] *= 1; }
{ // dotted-eighth ping-pong delay
  const d = Math.round(BEAT * 0.75 * SR), fb = 0.36, bl = new Float32Array(N), br = new Float32Array(N);
  for (let i = 0; i < N; i++) { const inL = dly[i] + (i >= d ? br[i - d] * fb : 0), inR = (i >= d ? bl[i - d] * fb : 0); bl[i] = inL; br[i] = inR; }
  for (let i = d; i < N; i++) { dry.L[i] += bl[i - d] * 0.42; dry.R[i] += br[i - d] * 0.42; rev[i] += (bl[i - d] + br[i - d]) * 0.12; }
}
{ // small plate: four combs and two allpasses per side
  const side = (offs) => {
    const out = new Float32Array(N);
    for (const [len, g] of [[1557, .82], [1617, .81], [1491, .83], [1422, .80], [1277, .84], [1356, .82]]) {
      const L = len + offs, buf = new Float32Array(L); let k = 0, lp = 0;
      for (let i = 0; i < N; i++) { const y = buf[k]; lp += 0.45 * (y - lp); buf[k] = rev[i] + lp * g; out[i] += y; k = (k + 1) % L; }
    }
    for (const len of [225, 556]) { const L = len + offs, buf = new Float32Array(L); let k = 0; for (let i = 0; i < N; i++) { const b = buf[k], x = out[i]; const y = -0.5 * x + b; buf[k] = x + 0.5 * y; out[i] = y; k = (k + 1) % L; } }
    return out;
  };
  const wl = side(0), wr = side(23);
  for (let i = 0; i < N; i++) { dry.L[i] += wl[i] * 0.05; dry.R[i] += wr[i] * 0.05; }
}
let peak = 0;
for (let i = 0; i < N; i++) {
  const t = i / SR, fade = t < 0.05 ? t / 0.05 : t > DUR - 1.6 ? Math.max(0, (DUR + 0.6 - t) / 2.2) : 1;
  dry.L[i] = Math.tanh(dry.L[i] * 0.85) * fade; dry.R[i] = Math.tanh(dry.R[i] * 0.85) * fade;
  peak = Math.max(peak, Math.abs(dry.L[i]), Math.abs(dry.R[i]));
}
const norm = 0.92 / peak, M = Math.ceil((DUR + 0.6) * SR);
const pcm = Buffer.alloc(44 + M * 4);
pcm.write('RIFF', 0); pcm.writeUInt32LE(36 + M * 4, 4); pcm.write('WAVEfmt ', 8); pcm.writeUInt32LE(16, 16); pcm.writeUInt16LE(1, 20); pcm.writeUInt16LE(2, 22);
pcm.writeUInt32LE(SR, 24); pcm.writeUInt32LE(SR * 4, 28); pcm.writeUInt16LE(4, 32); pcm.writeUInt16LE(16, 34); pcm.write('data', 36); pcm.writeUInt32LE(M * 4, 40);
for (let i = 0; i < M; i++) { pcm.writeInt16LE(Math.round(dry.L[i] * norm * 32767), 44 + i * 4); pcm.writeInt16LE(Math.round(dry.R[i] * norm * 32767), 46 + i * 4); }
const out = process.argv[2] || 'out/music.wav';
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, pcm);
console.log(`${out}: ${(M / SR).toFixed(2)} s, ${bars} bars at ${BPM} BPM, peak before normalising ${peak.toFixed(3)}`);
