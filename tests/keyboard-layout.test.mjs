import assert from 'node:assert/strict';
import { test } from 'node:test';
import { keyboardGeometry, scrollDelta } from '../lib/keyboard-layout.js';

const mobile = {
  layoutWidth: 390, layoutHeight: 844, restingHeight: 844, touch: true, focused: true,
};

test('uses the visual viewport and its offset when the keyboard pans iOS', () => {
  const visual = { width: 390, height: 502, offsetTop: 63, offsetLeft: 0, scale: 1 };
  assert.deepEqual(keyboardGeometry({ ...mobile, visual }), {
    width: 390, height: 502, top: 63, left: 0, keyboard: true,
  });
  const panned = keyboardGeometry({ ...mobile, visual: { ...visual, offsetTop: 110 } });
  assert.equal(panned.top, 110);
  assert.equal(panned.height, 502);
  assert.equal(keyboardGeometry({ ...mobile, visual, focused: false, wasOpen: true }).keyboard, true);
  assert.equal(keyboardGeometry({ ...mobile, focused: false, wasOpen: true }).keyboard, false);
});

test('supports browsers with resized layout viewports and ignores chrome and pinch zoom', () => {
  assert.equal(keyboardGeometry({ ...mobile, layoutHeight: 500 }).keyboard, true);
  assert.equal(keyboardGeometry({ ...mobile, layoutHeight: 500, touch: false }).keyboard, false);
  assert.equal(keyboardGeometry({ ...mobile, visual: { height: 780 } }).keyboard, false);
  assert.equal(keyboardGeometry({ ...mobile, visual: { height: 500, scale: 1.5 } }).keyboard, false);
});

test('a stale resting height cannot keep keyboard mode active after leaving a field', () => {
  const resized = { ...mobile, layoutHeight: 660 };
  assert.equal(keyboardGeometry(resized).keyboard, true);
  assert.equal(keyboardGeometry({ ...resized, focused: false, wasOpen: true }).keyboard, false);
});

test('scrolls only as far as needed to reveal a field, including tall inputs', () => {
  assert.equal(scrollDelta(140, 185, 90, 280), 0);
  assert.equal(scrollDelta(270, 315, 90, 280), 35);
  assert.equal(scrollDelta(70, 115, 90, 280), -20);
  assert.equal(scrollDelta(130, 400, 90, 280), 40);
});

test('entering a full-page screen without an editable focus keeps the keyboard flag off', () => {
  const input = { ...mobile, focused: null };
  assert.equal(keyboardGeometry(input).keyboard, false);
  assert.equal(keyboardGeometry({ ...input, visual: { height: 520 }, wasOpen: undefined }).keyboard, false);
});
