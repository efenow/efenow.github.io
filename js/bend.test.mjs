// Run: node --test js/bend.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { toWire, alignTurns, bend } from './bend.js';

const N = 200;
const line = Array.from({ length: N + 1 }, (_, i) => [i / N * 6, 0, 0]);
const coil = Array.from({ length: N + 1 }, (_, i) => {
  const a = i / N * Math.PI * 6;
  return [Math.cos(a), Math.sin(a), i / N];
});
const length = (p) => { let l = 0; for (let i = 3; i < p.length; i += 3) l += Math.hypot(p[i] - p[i - 3], p[i + 1] - p[i - 2], p[i + 2] - p[i - 1]); return l; };

test('both ends of a bend reproduce the shapes exactly', () => {
  const a = toWire(line), b = toWire(coil);
  alignTurns(a, b);
  const out = new Float32Array((N + 1) * 3);
  for (const [t, shape] of [[0, line], [1, coil]]) {
    bend(a, b, t, out);
    shape.flat().forEach((v, i) => assert.ok(Math.abs(v - out[i]) < 1e-3, `t=${t} i=${i}: ${out[i]} is not ${v}`));
  }
});

test('the wire never tears or outgrows its shapes midway', () => {
  const a = toWire(line), b = toWire(coil);
  const out = new Float32Array((N + 1) * 3);
  const max = Math.max(length(line.flat()), length(coil.flat()));
  for (let t = 0; t <= 1; t += 0.1) {
    bend(a, b, t, out);
    assert.ok(out.every(Number.isFinite));
    assert.ok(length(out) <= max * 1.001);
  }
});
