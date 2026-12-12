import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { parsePath, samplePath, judgeStroke, loadStrokes, strokesFor, strokeLength, resetStrokesCache } from '../js/core/strokes.js';
import { realFetch } from './helpers/realdata.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const data = await realFetch('data/strokes.json');
const kana = await realFetch('data/kana.json');

// deterministic jitter in [-amp, amp]
function rng(seed) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }
const jitter = (pts, amp, seed) => { const r = rng(seed); return pts.map(([x, y]) => [x + (r() * 2 - 1) * amp, y + (r() * 2 - 1) * amp]); };

test('strokes: every kana character taught has strokes', () => {
  const missing = [];
  for (const k of kana) for (const c of Array.from(k.ch)) if (!strokesFor(data, c)) missing.push(c);
  assert.deepEqual([...new Set(missing)], []);
});

test('strokes: every kanji in the units has strokes', () => {
  const dir = join(root, 'data', 'units');
  const missing = [];
  let n = 0;
  for (const f of readdirSync(dir).filter((x) => /^u\d+\.json$/.test(x))) {
    const u = JSON.parse(readFileSync(join(dir, f), 'utf8'));
    for (const k of u.kanji || []) { n++; for (const c of Array.from(k.ch)) if (!strokesFor(data, c)) missing.push(c); }
  }
  assert.ok(n > 200, 'kanji found: ' + n);
  assert.deepEqual([...new Set(missing)], []);
});

test('strokes: parsePath handles absolute, relative, S reflection and implicit repeats', () => {
  const segs = parsePath('M10,10 L20,10 H30 V20 l5,5 5,0 Z');
  assert.deepEqual(segs.map((s) => [s.type, s.x, s.y]), [['M', 10, 10], ['L', 20, 10], ['L', 30, 10], ['L', 30, 20], ['L', 35, 25], ['L', 40, 25], ['L', 10, 10]]);
  const c = parsePath('M0,0c10,0,10,10,20,10s10,10,20,10');
  assert.equal(c.length, 3);
  assert.deepEqual([c[2].x1, c[2].y1], [30, 10]); // reflection of (10,10) about (20,10)
  assert.deepEqual([c[2].x, c[2].y], [40, 20]);
});

test('strokes: samplePath returns n points from the start to the end, evenly spaced', () => {
  let checked = 0;
  for (const [ch, list] of Object.entries(data.chars)) {
    for (const d of list) {
      const segs = parsePath(d);
      const start = segs[0];
      const end = segs[segs.length - 1];
      const pts = samplePath(d, 24);
      assert.equal(pts.length, 24, ch);
      assert.ok(Math.hypot(pts[0][0] - start.x, pts[0][1] - start.y) < 0.5, ch + ' start');
      assert.ok(Math.hypot(pts[23][0] - end.x, pts[23][1] - end.y) < 0.5, ch + ' end');
      checked++;
    }
  }
  assert.ok(checked > 2000);
  // even spacing on a straight line
  const line = samplePath('M0,0L90,0', 10);
  for (let i = 0; i < 10; i++) assert.ok(Math.abs(line[i][0] - i * 10) < 1e-6);
});

const SAMPLE = ['日', '月', '火', '水', '木', '金', '土', '山', '川', '人', '大', '小', '中', '口', '田', '白', '百', '本', '店', '食', '飲', '行', '来', '見', '時', '間', '円', '半', '額', '入', '出',
  'あ', 'い', 'う', 'え', 'お', 'か', 'さ', 'す', 'そ', 'ほ', 'ん', 'ア', 'カ', 'シ', 'ツ', 'ヨ', 'ル', 'マ', 'ト'].filter((c) => data.chars[c]);

test('strokes: 40+ real characters are accepted when drawn with jitter, reversed ones are refused', () => {
  assert.ok(SAMPLE.length >= 40, 'sample ' + SAMPLE.length);
  let strokes = 0; let longStrokes = 0;
  SAMPLE.forEach((ch, ci) => {
    data.chars[ch].forEach((d, si) => {
      const pts = samplePath(d, 24);
      const drawn = jitter(pts, 4, ci * 97 + si * 7 + 1);
      const r = judgeStroke(drawn, d);
      assert.equal(r.ok, true, `${ch} #${si + 1} should be accepted: ${JSON.stringify(r)}`);
      strokes++;
      if (strokeLength(d) > 30) {
        const back = judgeStroke(jitter(pts.slice().reverse(), 4, ci * 31 + si), d);
        assert.deepEqual(back, { ok: false, reason: 'direction' }, `${ch} #${si + 1} reversed`);
        longStrokes++;
      }
    });
  });
  assert.ok(strokes > 150 && longStrokes > 100, `${strokes} / ${longStrokes}`);
});

test('strokes: a different stroke of the same character, far away, is refused', () => {
  let pairs = 0;
  for (const ch of SAMPLE) {
    const list = data.chars[ch];
    list.forEach((d, i) => list.forEach((e, j) => {
      if (i === j) return;
      const a = samplePath(d, 24); const b = samplePath(e, 24);
      const far = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) > 45;
      if (!(far(a[0], b[0]) && far(a[23], b[23]) && far(a[0], b[23]))) return;
      const r = judgeStroke(jitter(b, 3, i * 13 + j), d);
      assert.equal(r.ok, false, `${ch} stroke ${j + 1} drawn instead of ${i + 1}`);
      pairs++;
    }));
  }
  assert.ok(pairs > 40, 'pairs ' + pairs);
});

test('strokes: reasons for clear mistakes', () => {
  const d = 'M20,50 C40,50 70,50 90,50'; // a left-to-right line
  assert.deepEqual(judgeStroke([[22, 52], [55, 50], [88, 49]], d), { ok: true });
  assert.equal(judgeStroke([[88, 49], [55, 50], [22, 52]], d).reason, 'direction');
  assert.equal(judgeStroke([[22, 52], [35, 50]], d).reason, 'short');
  assert.equal(judgeStroke([[20, 95], [55, 95], [90, 95]], d).reason, 'place');
  assert.equal(judgeStroke([[20, 50], [30, 8], [45, 90], [60, 8], [75, 90], [90, 50]], d).reason, 'shape');
  assert.equal(judgeStroke([], d).ok, false);
});

test('strokes: a dot only needs the right place', () => {
  const dot = 'M60,30c1,1,3,3,4,5'; // about 5 units long
  assert.deepEqual(judgeStroke([[62, 33]], dot), { ok: true });
  assert.deepEqual(judgeStroke([[70, 40], [75, 45]], dot), { ok: true });
  assert.equal(judgeStroke([[10, 90]], dot).reason, 'place');
});

test('strokes: loadStrokes fetches once and keeps the data', async () => {
  resetStrokesCache();
  let calls = 0;
  const f = async (p) => { calls++; assert.equal(p, 'data/strokes.json'); return realFetch(p); };
  const a = await loadStrokes(f);
  const b = await loadStrokes(f);
  assert.equal(calls, 1);
  assert.equal(a, b);
  assert.equal(strokesFor(a, '日').length, 4);
  assert.equal(strokesFor(a, 'Z'), null);
  resetStrokesCache();
  await assert.rejects(loadStrokes(async () => { throw new Error('offline'); }));
  assert.equal((await loadStrokes(f)).source.length > 0, true); // a failed load is not cached
});
