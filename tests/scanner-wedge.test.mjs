import assert from 'node:assert/strict';
import test from 'node:test';
import { createWedge, isTypingTarget } from '../lib/scanner-wedge.mjs';

const type = (wedge, text, start, gap, end = 'Enter') => {
  let t = start;
  for (const key of text) wedge({ key, time: (t += gap) });
  return wedge({ key: end, time: t + gap });
};

test('a fast burst ending in Enter is a scanned code', () => {
  const codes = [];
  const wedge = createWedge((code) => codes.push(code));
  assert.equal(type(wedge, '8992761111113', 1000, 8), true);
  assert.deepEqual(codes, ['8992761111113']);
});

test('human typing (slow keys) is ignored', () => {
  const codes = [];
  const wedge = createWedge((code) => codes.push(code));
  assert.equal(type(wedge, 'gula', 1000, 180), false);
  assert.deepEqual(codes, []);
});

test('a pause before the burst does not leak earlier keys into the code', () => {
  const codes = [];
  const wedge = createWedge((code) => codes.push(code));
  wedge({ key: 'x', time: 0 });
  type(wedge, '12345', 5000, 10);
  assert.deepEqual(codes, ['12345']);
});

test('short bursts and shortcut keys do not trigger', () => {
  const codes = [];
  const wedge = createWedge((code) => codes.push(code));
  type(wedge, 'ab', 0, 5);
  wedge({ key: 'F2', time: 100 });
  wedge({ key: 'c', time: 101, ctrl: true });
  assert.deepEqual(codes, []);
});

test('typing targets are left alone', () => {
  assert.equal(isTypingTarget({ tagName: 'INPUT', type: 'search' }), true);
  assert.equal(isTypingTarget({ tagName: 'TEXTAREA' }), true);
  assert.equal(isTypingTarget({ tagName: 'INPUT', type: 'checkbox' }), false);
  assert.equal(isTypingTarget({ tagName: 'BUTTON' }), false);
  assert.equal(isTypingTarget(null), false);
});
