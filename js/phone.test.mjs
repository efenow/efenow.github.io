// Run: node --test js/phone.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { still, step } from './phone.js';

const rest = { x: 0, y: 0, rx: 0.1, ry: -0.4, rz: 0.1 };

test('a flicked phone swings past its rest pose and then settles in it', () => {
  const s = still();
  Object.assign(s, rest);
  s.v.ry = 10;
  let over = false;
  for (let i = 0; i < 60 * 4; i++) { step(s, rest, 1 / 60); over ||= s.ry < rest.ry - 0.02; }
  assert.ok(over, 'no swing back');
  for (const a of Object.keys(rest)) assert.ok(Math.abs(s[a] - rest[a]) < 0.01, `${a} is ${s[a]}`);
});

test('it stays facing the reader at 2 frames per second and under hard hits', () => {
  const s = still();
  for (let i = 0; i < 40; i++) {
    s.v.ry += 500; s.v.rx -= 500;
    step(s, rest, 0.5);
    assert.ok(Math.abs(s.ry) <= 1.15 && Math.abs(s.rx) <= 1.15);
  }
});
