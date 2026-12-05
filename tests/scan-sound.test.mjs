import assert from 'node:assert/strict';
import test from 'node:test';
import { playScanError, playScanSuccess, prepareScanSound } from '../lib/scan-sound.js';

test('scanner audio recovers after interruption without playing a stale beep', async () => {
  const contexts = [];
  let started = 0;
  globalThis.window = {
    AudioContext: class {
      state = 'suspended';
      currentTime = 0;
      destination = {};
      constructor() { contexts.push(this); }
      async resume() { this.state = 'running'; }
      createOscillator() {
        return { frequency: {}, connect() {}, disconnect() {}, start() { started++; }, stop() {} };
      }
      createGain() {
        return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {}, disconnect() {} };
      }
    },
  };
  try {
    assert.equal(await playScanSuccess(), true);
    assert.equal(started, 1);

    const [first] = contexts;
    first.state = 'interrupted';
    let unlock;
    first.resume = () => new Promise((resolve) => { unlock = resolve; });
    assert.equal(await playScanError(), false);
    first.state = 'running';
    unlock();
    assert.equal(started, 1);

    first.state = 'suspended';
    first.resume = async () => { throw new Error('Autoplay blocked'); };
    assert.equal(await playScanSuccess(), false);
    first.resume = async () => { first.state = 'running'; };
    prepareScanSound();
    assert.equal(await playScanError(), true);
    assert.equal(started, 3);

    first.state = 'closed';
    assert.equal(await playScanSuccess(), true);
    assert.equal(contexts.length, 2);
    assert.equal(started, 4);
  } finally {
    delete globalThis.window;
  }
});
