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

test('scan screen keeps the audio path awake and falls back to an unlocked <audio> beep', async () => {
  const oscs = [];
  const played = [];
  class Ctx {
    state = 'running';
    currentTime = 0;
    destination = {};
    async resume() { this.state = 'running'; }
    createOscillator() {
      const o = { frequency: {}, started: 0, stopped: 0, connect() {}, disconnect() {}, start() { this.started++; }, stop() { this.stopped++; } };
      oscs.push(o); return o;
    }
    createGain() { return { gain: { value: 1, setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {}, disconnect() {} }; }
  }
  class FakeAudio {
    constructor(src) { this.src = src; this.muted = false; this.currentTime = 0; }
    play() { played.push({ src: this.src.slice(0, 22), muted: this.muted }); return Promise.resolve(); }
    pause() {}
  }
  globalThis.window = { AudioContext: Ctx, Audio: FakeAudio };
  try {
    const mod = await import('../lib/scan-sound.js?keep');
    mod.prepareScanSound();
    const release = mod.holdScanAudio();
    const keep = oscs.find((o) => o.frequency.value === 20);
    assert.ok(keep && keep.started === 1, 'penjaga jalur suara 20 Hz berjalan');
    assert.ok(played.length >= 2 && played.every((p) => p.muted && p.src === 'data:audio/wav;base64,'), 'cadangan dibuka diam-diam saat ketukan');
    await new Promise((r) => setTimeout(r, 0));
    release();
    assert.equal(keep.stopped, 1, 'penjaga berhenti saat layar pindai ditutup');

    // iPhone: Web Audio tertahan dan resume() menggantung → bip tetap terdengar lewat <audio>, tanpa menunggu.
    const before = played.length;
    const ctxs = [];
    globalThis.window.AudioContext = class extends Ctx { constructor() { super(); ctxs.push(this); } };
    const mod2 = await import('../lib/scan-sound.js?fallback');
    mod2.prepareScanSound();
    await new Promise((r) => setTimeout(r, 0));
    ctxs[0].state = 'interrupted';
    ctxs[0].resume = () => new Promise(() => {});
    const t0 = Date.now();
    assert.equal(await mod2.playScanSuccess(), true);
    assert.ok(Date.now() - t0 < 200, 'tidak menunggu resume');
    const last = played.at(-1);
    assert.equal(last.muted, false);
    assert.ok(played.length > before);
  } finally {
    delete globalThis.window;
  }
});
