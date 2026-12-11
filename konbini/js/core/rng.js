// Deterministic RNG helpers. Pure, no DOM.

/** FNV-1a 32-bit hash of a string -> uint32. */
export function hashStr(s) {
  s = String(s);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32 PRNG: seed (uint32) -> () => float in [0,1). */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Seeded generator from any parts (joined with '|'). */
export function rngFrom(...parts) {
  const f = mulberry32(hashStr(parts.map(String).join('|')));
  const api = {
    next: f,
    int(n) { return Math.floor(f() * n); },
    pick(arr) { return arr.length ? arr[Math.floor(f() * arr.length)] : undefined; },
    shuffle(arr) {
      const a = arr.slice();
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(f() * (i + 1));
        const t = a[i]; a[i] = a[j]; a[j] = t;
      }
      return a;
    },
    weighted(items, weightFn) {
      let total = 0;
      const ws = items.map((it) => {
        const w = Math.max(0, Number(weightFn(it)) || 0);
        total += w;
        return w;
      });
      if (!items.length) return undefined;
      if (total <= 0) return items[Math.floor(f() * items.length)];
      let r = f() * total;
      for (let i = 0; i < items.length; i++) {
        r -= ws[i];
        if (r < 0 && ws[i] > 0) return items[i];
      }
      for (let i = items.length - 1; i >= 0; i--) if (ws[i] > 0) return items[i];
      return items[items.length - 1];
    },
  };
  return api;
}
