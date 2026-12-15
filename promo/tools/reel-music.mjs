// Punchy 120 BPM Tokyo Konbini City-Pop / Lo-Fi Synthwave soundtrack for the 32s viral Reel/TikTok.
// Zero dependencies. Output: 44.1 kHz 16-bit stereo WAV.
// Usage: node promo/tools/reel-music.mjs promo/out/reel-music.wav
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const outPath = process.argv[2] || 'promo/out/reel-music.wav';
const SR = 44100;
const BPM = 120;
const BEAT = 60 / BPM; // 0.5 s
const BAR = BEAT * 4;  // 2.0 s
const DUR = 32.0;
const N = Math.ceil((DUR + 0.5) * SR);
const TAU = Math.PI * 2;

const dry = { L: new Float32Array(N), R: new Float32Array(N) };
const duck = { L: new Float32Array(N), R: new Float32Array(N) };
const rev = new Float32Array(N);
const kickEnv = new Float32Array(N);

let seed = 20261215;
const rnd = () => {
  seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296 * 2 - 1;
};
const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);

function voice(t0, len, fn, { to = dry, pan = 0, gain = 1, r = 0 } = {}) {
  const a = Math.max(0, Math.floor(t0 * SR));
  const b = Math.min(N, a + Math.ceil(len * SR));
  const gl = gain * Math.cos((pan + 1) * Math.PI / 4);
  const gr = gain * Math.sin((pan + 1) * Math.PI / 4);
  for (let i = a; i < b; i++) {
    const s = fn(i - a, (i - a) / SR);
    to.L[i] += s * gl;
    to.R[i] += s * gr;
    if (r) rev[i] += s * gain * r;
  }
}

function epiano(t0, m, len, vel = 1, pan = 0) {
  const f = hz(m);
  voice(t0, len + 0.35, (i, t) => {
    const e = Math.min(1, t / 0.004) * (t < len ? Math.exp(-t / 0.9) : Math.exp(-len / 0.9) * Math.exp(-(t - len) / 0.1));
    const tine = Math.sin(TAU * f * t + 0.85 * Math.exp(-t / 0.14) * Math.sin(TAU * f * 3 * t));
    return e * (tine + 0.28 * Math.sin(TAU * 2 * f * t) * Math.exp(-t / 0.25));
  }, { to: duck, pan, gain: 0.11 * vel, r: 0.35 });
}

function synthPluck(t0, m, len, vel = 1, pan = 0) {
  const f = hz(m);
  voice(t0, len + 0.2, (i, t) => {
    const e = Math.min(1, t / 0.003) * Math.exp(-t / 0.22);
    const bright = 1.6 * Math.exp(-t / 0.08);
    return e * Math.tanh(Math.sin(TAU * f * t) + bright * 0.4 * Math.sin(TAU * 2 * f * t) + bright * 0.2 * Math.sin(TAU * 3 * f * t));
  }, { to: duck, pan, gain: 0.12 * vel, r: 0.4 });
}

function bass(t0, m, len, vel = 1) {
  const f = hz(m);
  voice(t0, len + 0.05, (i, t) => {
    const e = Math.min(1, t / 0.005) * Math.min(1, Math.max(0, (len + 0.05 - t) / 0.05)) * (0.55 + 0.45 * Math.exp(-t / 0.18));
    return Math.tanh(1.8 * e * (Math.sin(TAU * f * t) + 0.42 * Math.sin(TAU * 2 * f * t) + 0.16 * Math.sin(TAU * 3 * f * t)));
  }, { gain: 0.34 * vel });
}

function kick(t0, vel = 1) {
  let ph = 0;
  voice(t0, 0.32, (i, t) => {
    const f = 48 + 130 * Math.exp(-t / 0.028);
    ph += TAU * f / SR;
    return Math.sin(ph) * Math.exp(-t / 0.14) + 0.3 * rnd() * Math.exp(-t / 0.0035);
  }, { gain: 0.68 * vel });
  const a = Math.floor(t0 * SR);
  for (let i = 0; i < 0.22 * SR && a + i < N; i++) {
    kickEnv[a + i] = Math.max(kickEnv[a + i], vel * Math.exp(-(i / SR) / 0.085));
  }
}

function noiseHP(decay, color = 0.5) {
  let lp = 0;
  return (i, t) => { const n = rnd(); lp += color * (n - lp); return (n - lp) * Math.exp(-t / decay); };
}

function snare(t0, vel = 1) {
  voice(t0, 0.22, noiseHP(0.075, 0.25), { gain: 0.28 * vel, r: 0.45 });
  voice(t0, 0.14, (i, t) => Math.sin(TAU * (205 - 55 * t) * t) * Math.exp(-t / 0.05), { gain: 0.24 * vel });
}

function clap(t0, vel = 1) {
  for (const [o, g] of [[0, 0.7], [0.01, 0.85], [0.022, 1]]) {
    voice(t0 + o, 0.18, noiseHP(o === 0.022 ? 0.08 : 0.012, 0.2), { gain: 0.2 * vel * g, r: 0.5, pan: 0.12 });
  }
}

function hat(t0, vel = 1, open = false, pan = 0.22) {
  voice(t0, open ? 0.24 : 0.05, noiseHP(open ? 0.075 : 0.015, 0.78), { gain: 0.095 * vel, pan });
}

function bell(t0, m, vel = 1, pan = 0, decay = 0.7) {
  const f = hz(m);
  voice(t0, decay * 2.5, (i, t) =>
    Math.sin(TAU * f * t) * Math.exp(-t / decay)
    + 0.4 * Math.sin(TAU * f * 2.76 * t) * Math.exp(-t / (decay * 0.45)),
    { gain: 0.16 * vel, pan, r: 0.55 });
}

// Konbini FamilyMart-inspired bright 2-tone pin-pon chime!
function konbiniChime(t0, vel = 1) {
  bell(t0, 78, 0.9 * vel, -0.15, 0.55);         // F#5
  bell(t0 + 0.22, 74, 0.85 * vel, 0.15, 0.55);  // D5
  bell(t0 + 0.44, 69, 0.8 * vel, -0.1, 0.6);    // A4
  bell(t0 + 0.66, 74, 0.9 * vel, 0.1, 0.65);    // D5
  bell(t0 + 0.88, 76, 0.95 * vel, 0.0, 0.9);    // E5
}

function riser(tEnd, len = 0.6, vel = 1) {
  let lp = 0;
  voice(tEnd - len, len + 0.08, (i, t) => {
    const p = Math.min(1, t / len);
    const c = 0.03 + 0.6 * p * p;
    lp += c * (rnd() - lp);
    return lp * (p * p) * 2.4;
  }, { gain: 0.18 * vel, r: 0.45 });
}

function kaching(t0, vel = 1) {
  bell(t0, 96, 0.55 * vel, 0.25, 0.3);
  bell(t0 + 0.06, 100, 0.65 * vel, -0.25, 0.55);
}

// Japanese City-Pop royal road progression (IVmaj7 - V7 - IIIm7 - VIm7) in D major!
const PROG = [
  { bass: 43, chord: [62, 66, 67, 71] }, // Gmaj7
  { bass: 45, chord: [64, 67, 69, 73] }, // A7sus/A7
  { bass: 42, chord: [61, 64, 66, 69] }, // F#m7
  { bass: 47, chord: [62, 66, 69, 71] }, // Bm7
];
const HOOK_MEL = [
  [[0, 81, 0.5], [0.5, 83, 0.5], [1, 86, 1.0], [2.5, 83, 0.5], [3, 81, 1.0]],
  [[0, 79, 0.5], [0.5, 81, 0.5], [1, 83, 1.25], [2.5, 81, 0.5], [3, 79, 0.75]],
  [[0, 78, 0.5], [0.5, 81, 0.5], [1, 85, 1.0], [2.5, 81, 0.5], [3, 78, 0.75]],
  [[0, 74, 0.75], [1, 76, 0.5], [1.5, 78, 0.5], [2, 81, 1.25], [3.5, 78, 0.5]],
];

// Iconic door chime right at hook start (0.12s)!
konbiniChime(0.12, 1.05);

// Risers & hits on key scene transitions
riser(2.0, 0.55, 0.9);
riser(12.0, 0.5, 0.8);  // Before minigame montage
riser(16.0, 0.55, 0.95); // Before Anki drop
kaching(16.0, 1.0);
riser(24.0, 0.5, 0.9);  // Before stats slam
kaching(28.0, 0.95);    // CTA drop

const bars = Math.round(DUR / BAR); // 16 bars = 32s
for (let b = 0; b < bars; b++) {
  const t = b * BAR;
  const P = PROG[b % 4];
  const at = (beat) => t + beat * BEAT;
  const isIntro = b === 0;
  const isDrop = b >= 1 && b < 15;
  const isOutro = b === 15;

  // Electric piano rhythmic stabs
  const stab = (beat, len, vel) => P.chord.forEach((m, k) =>
    epiano(at(beat) + k * 0.01, m, len * BEAT, vel, (k - 1.5) * 0.35));
  if (isIntro) {
    stab(2.0, 1.8, 0.85);
  } else if (isOutro) {
    stab(0, 3.6, 1.15);
  } else {
    stab(0, 0.9, 1.05);
    stab(1.5, 0.45, 0.85);
    stab(2.5, 0.55, 0.9);
    stab(3.5, 0.4, 0.8);
  }

  // Octave city-pop bass
  if (isDrop) {
    bass(at(0), P.bass, 0.85 * BEAT, 1.0);
    bass(at(1.0), P.bass + 12, 0.4 * BEAT, 0.7);
    bass(at(1.5), P.bass, 0.45 * BEAT, 0.85);
    bass(at(2.0), P.bass, 0.85 * BEAT, 0.95);
    bass(at(3.0), P.bass + 12, 0.4 * BEAT, 0.72);
    bass(at(3.5), P.bass + 7, 0.45 * BEAT, 0.8);
  } else if (isOutro) {
    bass(at(0), P.bass, 3.2 * BEAT, 0.9);
  }

  // Tight 120 BPM drums
  if (isDrop) {
    kick(at(0), 1.0);
    kick(at(1.5), 0.72);
    kick(at(2.0), 0.95);
    if (b % 2 === 1) kick(at(3.5), 0.65);
    snare(at(1), 0.85); clap(at(1), 0.7);
    snare(at(3), 0.85); clap(at(3), 0.7);
    for (let e = 0; e < 8; e++) {
      hat(at(e / 2), e % 2 ? 0.55 : 0.88, false, e % 2 ? 0.35 : -0.2);
    }
    if (b % 2 === 1) hat(at(3.5), 0.85, true, 0.28);
    if (b === 5 || b === 7 || b === 11) {
      snare(at(3.25), 0.65); snare(at(3.5), 0.8); snare(at(3.75), 0.95);
    }
  } else if (isIntro) {
    kick(at(2), 0.6); kick(at(3), 0.7); snare(at(3.5), 0.65); snare(at(3.75), 0.85);
  }

  // Catchy synth pluck lead on high-energy bars (montage + Anki + stats + CTA)
  if ((b >= 6 && b <= 9) || (b >= 12 && b <= 14)) {
    for (const [bt, m, ln] of HOOK_MEL[b % 4]) {
      synthPluck(at(bt), m, ln * BEAT, 0.92, -0.15);
    }
  }
}

// Simple stereo reverb & sidechain ducking + soft limiter
const outL = new Float32Array(N);
const outR = new Float32Array(N);
const d1 = Math.floor(0.031 * SR), d2 = Math.floor(0.047 * SR), d3 = Math.floor(0.071 * SR);
for (let i = 0; i < N; i++) {
  const sc = 1 - 0.36 * kickEnv[i];
  const rv = (i >= d1 ? rev[i - d1] * 0.45 : 0) + (i >= d2 ? rev[i - d2] * 0.35 : 0) + (i >= d3 ? rev[i - d3] * 0.25 : 0);
  const l = dry.L[i] + duck.L[i] * sc + rv * 0.32;
  const r = dry.R[i] + duck.R[i] * sc + rv * 0.28;
  // Gentle fade-out on last 0.7s
  const t = i / SR;
  const fade = t > DUR - 0.7 ? Math.max(0, (DUR - t) / 0.7) : 1;
  outL[i] = Math.tanh(l * 0.95) * fade;
  outR[i] = Math.tanh(r * 0.95) * fade;
}

// Write 16-bit stereo WAV
mkdirSync(dirname(outPath), { recursive: true });
const dataBytes = N * 4;
const buf = Buffer.alloc(44 + dataBytes);
buf.write('RIFF', 0);
buf.writeUInt32LE(36 + dataBytes, 4);
buf.write('WAVEfmt ', 8);
buf.writeUInt32LE(16, 16);
buf.writeUInt16LE(1, 20);
buf.writeUInt16LE(2, 22);
buf.writeUInt32LE(SR, 24);
buf.writeUInt32LE(SR * 4, 28);
buf.writeUInt16LE(4, 32);
buf.writeUInt16LE(16, 34);
buf.write('data', 36);
buf.writeUInt32LE(dataBytes, 40);
let off = 44;
for (let i = 0; i < N; i++) {
  buf.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(outL[i] * 32767))), off);
  buf.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(outR[i] * 32767))), off + 2);
  off += 4;
}
writeFileSync(outPath, buf);
console.log('Generated', outPath, `(${DUR}s, ${(buf.length / 1048576).toFixed(2)} MB)`);
