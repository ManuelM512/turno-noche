import test from 'node:test';
import assert from 'node:assert/strict';
import { hashStr, mulberry32, rngFrom } from '../js/core/rng.js';

test('hashStr is a stable uint32', () => {
  assert.equal(hashStr(''), 0x811c9dc5);
  assert.equal(hashStr('a'), 0xe40c292c); // FNV-1a reference value
  assert.equal(hashStr('konbini'), hashStr('konbini'));
  assert.notEqual(hashStr('a'), hashStr('b'));
  for (const s of ['x', 'こんにちは', 'long'.repeat(50)]) {
    const h = hashStr(s);
    assert.ok(Number.isInteger(h) && h >= 0 && h < 2 ** 32);
  }
});

test('mulberry32 is deterministic, in [0,1), and roughly uniform', () => {
  const a = mulberry32(42), b = mulberry32(42), c = mulberry32(43);
  const sa = Array.from({ length: 20 }, a), sb = Array.from({ length: 20 }, b), sc = Array.from({ length: 20 }, c);
  assert.deepEqual(sa, sb);
  assert.notDeepEqual(sa, sc);
  const r = mulberry32(7);
  let sum = 0;
  const buckets = new Array(10).fill(0);
  const N = 20000;
  for (let i = 0; i < N; i++) {
    const x = r();
    assert.ok(x >= 0 && x < 1);
    sum += x;
    buckets[Math.floor(x * 10)]++;
  }
  assert.ok(Math.abs(sum / N - 0.5) < 0.01);
  for (const n of buckets) assert.ok(Math.abs(n - N / 10) < 250, `bucket ${n}`);
});

test('rngFrom: same parts same stream, different parts differ', () => {
  const a = rngFrom('turno', 2026, 5), b = rngFrom('turno', 2026, 5), c = rngFrom('turno', 2026, 6);
  const sa = Array.from({ length: 10 }, () => a.next());
  assert.deepEqual(sa, Array.from({ length: 10 }, () => b.next()));
  assert.notDeepEqual(sa, Array.from({ length: 10 }, () => c.next()));
});

test('int stays in range and covers it', () => {
  const r = rngFrom('int');
  const seen = new Set();
  for (let i = 0; i < 500; i++) {
    const v = r.int(6);
    assert.ok(Number.isInteger(v) && v >= 0 && v < 6);
    seen.add(v);
  }
  assert.equal(seen.size, 6);
});

test('pick and shuffle', () => {
  const r = rngFrom('s');
  assert.equal(r.pick([]), undefined);
  assert.equal(r.pick(['x']), 'x');
  const arr = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  const copy = arr.slice();
  const sh = r.shuffle(arr);
  assert.deepEqual(arr, copy, 'input not mutated');
  assert.notEqual(sh, arr);
  assert.deepEqual(sh.slice().sort((x, y) => x - y), arr);
  assert.notDeepEqual(sh, arr);
  assert.deepEqual(rngFrom('z').shuffle(arr), rngFrom('z').shuffle(arr));
  // every element can land in position 0
  const firsts = new Set();
  const r2 = rngFrom('pos0');
  for (let i = 0; i < 300; i++) firsts.add(r2.shuffle([1, 2, 3, 4])[0]);
  assert.equal(firsts.size, 4);
});

test('weighted respects weights and ignores zero weights', () => {
  const r = rngFrom('w');
  const items = [{ n: 'a', w: 1 }, { n: 'b', w: 3 }, { n: 'c', w: 0 }];
  const count = { a: 0, b: 0, c: 0 };
  for (let i = 0; i < 8000; i++) count[r.weighted(items, (x) => x.w).n]++;
  assert.equal(count.c, 0);
  assert.ok(Math.abs(count.b / count.a - 3) < 0.4, `ratio ${count.b / count.a}`);
  assert.equal(r.weighted([], () => 1), undefined);
  assert.ok(['p', 'q'].includes(r.weighted(['p', 'q'], () => 0)));
});
