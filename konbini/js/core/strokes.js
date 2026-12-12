// Stroke order and tracing (pure logic, no DOM). Stroke data comes from KanjiVG (CC BY-SA 3.0, see
// data/strokes.LICENSE.md): one SVG path per stroke, in writing order, in a 109 x 109 box.
// parsePath / samplePath flatten the beziers; judgeStroke is a patient teacher: it accepts a stroke that
// starts and ends about where the real one does, goes the right way and follows its shape loosely.

export const BOX = 109;

// ------------------------------------------------------------------ path parsing
const NUM = /[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g;
const ARGS = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };

/**
 * SVG path d -> absolute segments:
 *   { type: 'M'|'L', x, y }  ·  { type: 'C', x1, y1, x2, y2, x, y }
 * Handles M L H V C S Q T Z (and A as a straight line to its end), upper and lower case, implicit repeats.
 */
export function parsePath(d) {
  const segs = [];
  const re = /([a-zA-Z])([^a-zA-Z]*)/g;
  let cx = 0; let cy = 0; let sx = 0; let sy = 0;
  let last = null; // previous command letter (upper) and its second control point, for S/T reflection
  let lastC2 = null; let lastQ = null;
  let m;
  while ((m = re.exec(String(d || '')))) {
    const raw = m[1];
    const up = raw.toUpperCase();
    if (!(up in ARGS)) continue;
    const rel = raw !== up;
    const nums = (m[2].match(NUM) || []).map(Number);
    const n = ARGS[up];
    if (up === 'Z') {
      if (cx !== sx || cy !== sy) segs.push({ type: 'L', x: sx, y: sy });
      cx = sx; cy = sy; last = 'Z'; lastC2 = null; lastQ = null;
      continue;
    }
    for (let i = 0, first = true; i + n <= nums.length; i += n, first = false) {
      const a = nums.slice(i, i + n);
      const ox = rel ? cx : 0;
      const oy = rel ? cy : 0;
      let cmd = up;
      if (up === 'M' && !first) cmd = 'L';
      let nextC2 = null; let nextQ = null;
      if (cmd === 'M') { cx = a[0] + ox; cy = a[1] + oy; sx = cx; sy = cy; segs.push({ type: 'M', x: cx, y: cy }); }
      else if (cmd === 'L') { cx = a[0] + ox; cy = a[1] + oy; segs.push({ type: 'L', x: cx, y: cy }); }
      else if (cmd === 'H') { cx = a[0] + (rel ? cx : 0); segs.push({ type: 'L', x: cx, y: cy }); }
      else if (cmd === 'V') { cy = a[0] + (rel ? cy : 0); segs.push({ type: 'L', x: cx, y: cy }); }
      else if (cmd === 'C') {
        const s = { type: 'C', x1: a[0] + ox, y1: a[1] + oy, x2: a[2] + ox, y2: a[3] + oy, x: a[4] + ox, y: a[5] + oy };
        segs.push(s); nextC2 = [s.x2, s.y2]; cx = s.x; cy = s.y;
      } else if (cmd === 'S') {
        const refl = (last === 'C' || last === 'S') && lastC2 ? [2 * cx - lastC2[0], 2 * cy - lastC2[1]] : [cx, cy];
        const s = { type: 'C', x1: refl[0], y1: refl[1], x2: a[0] + ox, y2: a[1] + oy, x: a[2] + ox, y: a[3] + oy };
        segs.push(s); nextC2 = [s.x2, s.y2]; cx = s.x; cy = s.y;
      } else if (cmd === 'Q' || cmd === 'T') {
        let qx; let qy; let ex; let ey;
        if (cmd === 'Q') { qx = a[0] + ox; qy = a[1] + oy; ex = a[2] + ox; ey = a[3] + oy; }
        else { const r = (last === 'Q' || last === 'T') && lastQ ? [2 * cx - lastQ[0], 2 * cy - lastQ[1]] : [cx, cy]; qx = r[0]; qy = r[1]; ex = a[0] + ox; ey = a[1] + oy; }
        // quadratic -> cubic
        segs.push({ type: 'C', x1: cx + (2 / 3) * (qx - cx), y1: cy + (2 / 3) * (qy - cy), x2: ex + (2 / 3) * (qx - ex), y2: ey + (2 / 3) * (qy - ey), x: ex, y: ey });
        nextQ = [qx, qy]; cx = ex; cy = ey;
      } else if (cmd === 'A') { cx = a[5] + ox; cy = a[6] + oy; segs.push({ type: 'L', x: cx, y: cy }); }
      last = cmd; lastC2 = nextC2; lastQ = nextQ;
    }
  }
  return segs;
}

/** Dense polyline [[x,y], ...] following the path (beziers flattened). */
export function flatten(d, steps = 20) {
  const pts = [];
  let cx = 0; let cy = 0;
  for (const s of parsePath(d)) {
    if (s.type === 'M') { cx = s.x; cy = s.y; pts.push([cx, cy]); }
    else if (s.type === 'L') { cx = s.x; cy = s.y; pts.push([cx, cy]); }
    else {
      for (let i = 1; i <= steps; i++) {
        const t = i / steps; const u = 1 - t;
        pts.push([
          u * u * u * cx + 3 * u * u * t * s.x1 + 3 * u * t * t * s.x2 + t * t * t * s.x,
          u * u * u * cy + 3 * u * u * t * s.y1 + 3 * u * t * t * s.y2 + t * t * t * s.y,
        ]);
      }
      cx = s.x; cy = s.y;
    }
  }
  return pts;
}

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Length of a polyline. */
export function polyLength(pts) {
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += dist(pts[i - 1], pts[i]);
  return L;
}

/** n points evenly spaced by arc length along a polyline (first and last points kept). */
export function resample(pts, n = 24) {
  if (!pts.length) return [];
  if (pts.length === 1 || polyLength(pts) < 1e-9) return Array.from({ length: n }, () => [pts[0][0], pts[0][1]]);
  const total = polyLength(pts);
  const out = [[pts[0][0], pts[0][1]]];
  let seg = 1;
  let acc = 0; // length up to pts[seg-1]
  let segLen = dist(pts[0], pts[1]);
  for (let k = 1; k < n - 1; k++) {
    const target = (total * k) / (n - 1);
    while (seg < pts.length - 1 && acc + segLen < target) { acc += segLen; seg++; segLen = dist(pts[seg - 1], pts[seg]); }
    const t = segLen > 0 ? (target - acc) / segLen : 0;
    out.push([pts[seg - 1][0] + (pts[seg][0] - pts[seg - 1][0]) * t, pts[seg - 1][1] + (pts[seg][1] - pts[seg - 1][1]) * t]);
  }
  const e = pts[pts.length - 1];
  out.push([e[0], e[1]]);
  return out;
}

/** n points [x, y] evenly spaced by arc length along the stroke d. */
export function samplePath(d, n = 24) { return resample(flatten(d), n); }

/** Length of the stroke d. */
export function strokeLength(d) { return polyLength(flatten(d)); }

// ------------------------------------------------------------------ judging
/** Distance from point p to segment a-b. */
function distSeg(p, a, b) {
  const dx = b[0] - a[0]; const dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}
/** Mean distance from each point of `pts` to the polyline `line`. */
function meanToLine(pts, line) {
  if (line.length === 1) return pts.reduce((s, p) => s + dist(p, line[0]), 0) / pts.length;
  let sum = 0;
  for (const p of pts) {
    let best = Infinity;
    for (let i = 1; i < line.length; i++) best = Math.min(best, distSeg(p, line[i - 1], line[i]));
    sum += best;
  }
  return sum / pts.length;
}
const meanPair = (a, b) => a.reduce((s, p, i) => s + dist(p, b[i]), 0) / a.length;

export const JUDGE = {
  n: 32,
  dot: 12,        // strokes shorter than this (a dot, a tick) only need the right place
  tolBase: 18,    // start / end tolerance in box units (109 = whole pad)
  tolLong: 0.05,  // plus 5% of the stroke length, capped
  tolMax: 26,
  shortRatio: 0.4, // drawn less than 40% of the real length: too short
  dirGain: 4,     // the reversed drawing must fit better than the forward one by this much
  shape: 12,      // mean distance (both ways) between drawn line and stroke
  order: 20,      // mean distance point by point (catches back and forth and wrong order)
};

/**
 * Compare what the player drew (points in the 109 box) with the stroke d.
 * -> { ok: true } | { ok: false, reason: 'short' | 'direction' | 'place' | 'shape' }
 */
export function judgeStroke(userPoints, d, opts = {}) {
  const o = { ...JUDGE, ...opts };
  const target = flatten(d);
  const user = (userPoints || []).filter((p) => p && Number.isFinite(p[0]) && Number.isFinite(p[1]));
  if (!target.length || !user.length) return { ok: false, reason: 'short' };
  const Lt = polyLength(target);
  const Lu = polyLength(user);
  const T = resample(target, o.n);
  const U = resample(user, o.n);

  if (Lt < o.dot) {
    // a dot: only the place matters (and not a long scribble)
    const c = (arr) => [arr.reduce((s, p) => s + p[0], 0) / arr.length, arr.reduce((s, p) => s + p[1], 0) / arr.length];
    if (dist(c(U), c(T)) > o.tolBase + 2) return { ok: false, reason: 'place' };
    const cc = c(U);
    if (Math.max(...U.map((p) => dist(p, cc))) > o.tolBase * 1.6) return { ok: false, reason: 'shape' };
    return { ok: true };
  }

  const tol = Math.min(o.tolMax, o.tolBase + Lt * o.tolLong);
  if (Lu < Lt * o.shortRatio) {
    // a short line that is not even near the stroke is a matter of place, not length
    if (meanToLine(U, T) > tol * 1.5) return { ok: false, reason: 'place' };
    return { ok: false, reason: 'short' };
  }

  const Ur = U.slice().reverse();
  const fwd = meanPair(U, T);
  const rev = meanPair(Ur, T);
  if (rev < fwd - o.dirGain && rev < fwd * 0.7 && rev <= o.order) return { ok: false, reason: 'direction' };

  if (dist(U[0], T[0]) > tol || dist(U[U.length - 1], T[T.length - 1]) > tol) return { ok: false, reason: 'place' };
  if (meanToLine(U, T) > o.shape || meanToLine(T, U) > o.shape || fwd > o.order) return { ok: false, reason: 'shape' };
  return { ok: true };
}

// ------------------------------------------------------------------ data
let cache = null;
/** Fetch data/strokes.json once (module-level cache). fetchJson(path) -> Promise<object>. */
export function loadStrokes(fetchJson) {
  if (!cache) cache = Promise.resolve(fetchJson('data/strokes.json')).catch((e) => { cache = null; throw e; });
  return cache;
}
/** Test hook. */
export function resetStrokesCache() { cache = null; }

/** Stroke paths (array of d) of one character, or null when the data has none. */
export function strokesFor(data, ch) {
  const list = data && data.chars && data.chars[ch];
  return Array.isArray(list) && list.length ? list : null;
}
