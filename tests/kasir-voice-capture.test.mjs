import test from 'node:test';
import assert from 'node:assert/strict';
import { createVoiceCapture, readVoiceFrame } from '../lib/kasir-voice-capture.mjs';

const row = (transcript, isFinal = true) => Object.assign([{ transcript }], { isFinal });
const optionRow = (entries, isFinal = true) => Object.assign(entries.map(([transcript, confidence]) => ({ transcript, confidence })), { isFinal });

function fixture(canSubmit = s => /\bpcs[.!?]?$/i.test(s)) {
  let at = 0, next = 1;
  const queue = new Map(), engines = [], commands = [], hypotheses = [], notices = [], transcripts = [], listening = [];
  class Recognition {
    constructor() { engines.push(this); }
    start() { this.onstart?.(); }
    abort() { this.aborted = true; this.onend?.(); }
    result(...results) { this.onresult?.({ results }); }
    end() { this.onend?.(); }
    beginSpeech() { this.onspeechstart?.(); }
  }
  const voice = createVoiceCapture({
    makeRecognition: () => new Recognition(),
    onCommand: (s, options) => { commands.push(s); hypotheses.push(options); },
    onNotice: s => notices.push(s),
    onTranscript: s => transcripts.push(s),
    onListening: s => listening.push(s),
    canSubmit,
    now: () => at,
    later: (fn, delay) => { const id = next++; queue.set(id, { fn, at: at + delay }); return id; },
    clear: id => queue.delete(id),
  });
  const wait = (n) => {
    const target = at + n;
    for (;;) {
      const hit = [...queue.entries()].sort((a,b) => a[1].at-b[1].at)[0];
      if (!hit || hit[1].at > target) break;
      queue.delete(hit[0]);
      at = hit[1].at;
      hit[1].fn();
    }
    at = target;
  };
  return { voice, engines, commands, hypotheses, notices, transcripts, listening, wait };
}

test('frame reader uses cursor and separates interim text', () => {
  assert.deepEqual(readVoiceFrame([row('sudah'), row('Kecap.'), row('merah',false)],1), {final:'Kecap.', interim:'merah', hypotheses:[{transcript:'Kecap.',confidence:null,rank:0}]});
});

test('stream displays intermediate text and commits merged finalized segments once', () => {
  const f = fixture();
  assert.equal(f.engines.length, 0);
  f.voice.start();
  const [e] = f.engines;
  assert.equal(e.continuous,true);
  assert.equal(e.interimResults,true);
  assert.equal(e.lang,'id-ID');
  assert.equal(e.maxAlternatives,4);
  e.result(row('Kecap Sedap.'));
  f.wait(1400);
  assert.deepEqual(f.commands,[]);
  e.result(row('Kecap Sedap.'),row('merah tiga',false));
  assert.equal(f.transcripts.at(-1),'Kecap Sedap. merah tiga');
  f.wait(6000);
  assert.deepEqual(f.commands,[]);
  const full = [row('Kecap Sedap.'),row('merah tiga pcs')];
  e.result(...full);
  f.wait(1000);
  e.result(...full);
  e.end();
  e.end();
  assert.deepEqual(f.commands,['Kecap Sedap. merah tiga pcs']);
  assert.deepEqual(f.hypotheses,[[]]);
});

test('native end retains a partial and continues after bounded restart', () => {
  const f=fixture();
  f.voice.start();
  f.engines[0].result(row('Kecap Sedap'));
  f.engines[0].end();
  f.wait(200);
  const e=f.engines[1];
  e.beginSpeech();
  e.result(row('merah tiga pcs'));
  e.end();
  assert.deepEqual(f.commands,['Kecap Sedap merah tiga pcs']);
  f.wait(200);
  f.engines[2].end();
  f.wait(200);
  f.engines[3].end();
  f.wait(3000);
  assert.equal(f.engines.length,4);
  assert.equal(f.listening.at(-1),false);
});

test('duplicate recognition restart is suppressed, deliberate repeat later is allowed', () => {
  const f=fixture();
  f.voice.start();
  const phrase=row('Kecap tiga pcs');
  f.engines[0].result(phrase); f.engines[0].end();
  f.wait(200);
  f.engines[1].result(phrase); f.engines[1].end();
  assert.equal(f.commands.length,1);
  f.wait(2000);
  f.engines[2].result(phrase); f.engines[2].end();
  assert.equal(f.commands.length,2);
});

test('explicit stop invalidates late result, quiet, end, and restart', () => {
  const f=fixture();
  f.voice.start();
  const e=f.engines[0];
  e.result(row('Kecap tiga pcs'));
  f.voice.stop();
  assert.ok(e.aborted);
  e.result(row('Kecap tiga pcs'));
  e.end();
  f.wait(6000);
  assert.deepEqual(f.commands,[]);
  assert.equal(f.engines.length,1);
  assert.equal(f.listening.at(-1),false);
});

test('interim tail does not commit the preceding final on premature native end', () => {
  const f=fixture(); f.voice.start();
  f.engines[0].result(row('Kecap tiga pcs'),row('emm',false));
  f.engines[0].end();
  f.wait(250);
  f.engines[1].beginSpeech();
  assert.deepEqual(f.commands,[]);
  f.voice.stop();
});

test('unfinished but finalized after long idle can request manual correction once', () => {
  const f=fixture(); f.voice.start();
  f.engines[0].result(row('Kecap Sedap'));
  f.wait(4000);
  assert.deepEqual(f.commands,[]);
  f.wait(1000);
  assert.deepEqual(f.commands,['Kecap Sedap']);
});

test('catalog alternatives keep the original primary, including raw punctuation and case', () => {
  const f = fixture((_primary, alternatives) => alternatives.some(x => /aoka.*pcs/i.test(x.transcript)));
  f.voice.start();
  const [e] = f.engines;
  e.result(optionRow([
    ['Halo Kak, tiga pics!', 0.91],
    ['Aoka, tiga pcs.', 0.72],
    ['halo kak tiga pics', 0.69],
    ['Aoka tiga pak', 0.43],
    ['Aoka dua pak', 0.42],
  ]));
  f.wait(1000);
  assert.deepEqual(f.commands, ['Halo Kak, tiga pics!']);
  assert.equal(f.transcripts.at(-1), 'Halo Kak, tiga pics!');
  assert.deepEqual(f.hypotheses, [[
    {transcript:'Aoka, tiga pcs.',confidence:0.72},
    {transcript:'Aoka tiga pak',confidence:0.43},
  ]]);
});

test('bounded alternatives combine across a native restart and do not include interim guesses', () => {
  const f = fixture();
  f.voice.start();
  f.engines[0].result(optionRow([['Halo Kak',0.9],['Aoka',0.8],['Ocha',0.6],['Aqua',0.5]]));
  f.engines[0].end();
  f.wait(200);
  const e=f.engines[1];
  e.result(optionRow([['tiga pcs.',0.98],['dua pcs',0.7]],false));
  assert.equal(f.transcripts.at(-1),'Halo Kak tiga pcs.');
  f.wait(6000);
  assert.deepEqual(f.commands,[]);
  e.result(optionRow([['tiga pcs.',0.98],['tiga pak',0.75],['tiga box',0.42],['tiga buah',0.3]]));
  e.end();
  assert.deepEqual(f.commands,['Halo Kak tiga pcs.']);
  assert.deepEqual(f.hypotheses, [[
    {transcript:'Aoka tiga pcs.',confidence:0.8},
    {transcript:'Halo Kak tiga pak',confidence:0.75},
    {transcript:'Aoka tiga pak',confidence:0.75},
  ]]);
  assert.ok(f.hypotheses[0].every(x => !x.transcript.includes('dua pcs')));
});

test('alternative confidence missing on one fragment is not invented', () => {
  const f = fixture();
  f.voice.start();
  f.engines[0].result(optionRow([['Halo Kak',0.9],['Aoka',0.8]]),row('tiga pcs'));
  f.wait(1000);
  assert.deepEqual(f.hypotheses, [[{transcript:'Aoka tiga pcs',confidence:null}]]);
});
