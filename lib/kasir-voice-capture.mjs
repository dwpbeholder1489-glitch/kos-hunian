import { joinVoiceParts } from './kasir-voice.mjs';

const QUIET_COMPLETE = 900;
const QUIET_INCOMPLETE = 4800;
const RESTART_DELAY = 180;
const REPLAY_WINDOW = 1700;
const MAX_EMPTY_ENDS = 2;

const errorText = {
  'not-allowed': 'Mikrofon tidak diizinkan. Izinkan akses mikrofon atau gunakan pencarian manual.',
  'service-not-allowed': 'Pengenalan suara ditolak oleh browser. Gunakan pencarian manual.',
  'audio-capture': 'Mikrofon tidak tersedia. Gunakan pencarian manual.',
  'language-not-supported': 'Pengenalan Bahasa Indonesia tidak tersedia di perangkat ini.',
  network: 'Pengenalan suara tidak tersambung. Coba lagi atau gunakan pencarian manual.',
};

const commandKey = (text) => text.normalize('NFKC').toLowerCase()
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// A native instance can emit cumulative final results, plus replaceable interim results.
export function readVoiceFrame(results, from = 0) {
  const finals = [], interim = [];
  for (let i = from; i < (results?.length || 0); i++) {
    const row = results[i];
    if (!row?.[0]?.transcript?.trim()) continue;
    (row.isFinal ? finals : interim).push(row[0].transcript);
  }
  return { final: joinVoiceParts(...finals), interim: joinVoiceParts(...interim) };
}

// Browser-independent state machine. Nothing starts until the mic button calls start().
export function createVoiceCapture({
  makeRecognition, onCommand, onNotice, onTranscript, onListening, canSubmit,
  later = setTimeout, clear = clearTimeout, now = Date.now,
}) {
  let wanted = false, current = null, carry = '', quiet = null, retry = null;
  let silentEnds = 0, speech = false, last = null, carryProvisional = false;
  const clearQuiet = () => { clear(quiet); quiet = null; };
  const clearRetry = () => { clear(retry); retry = null; };
  const stop = () => {
    wanted = false;
    clearQuiet();
    clearRetry();
    carry = '';
    carryProvisional = false;
    speech = false;
    const previous = current;
    current = null;
    if (previous) {
      try { previous.engine.abort(); } catch {}
    }
    onListening(false);
  };

  const parts = () => ({
    final: joinVoiceParts(carry, current?.final),
    interim: current?.interim || '',
  });
  const submit = (allowIncomplete = false) => {
    if (!wanted) return false;
    const { final, interim } = parts();
    if (!final || interim || carryProvisional || (!allowIncomplete && !canSubmit(final))) return false;
    const key = commandKey(final);
    // Consume first: synchronous/duplicate onend or result cannot replay this frame.
    carry = '';
    if (current) {
      current.cursor = current.resultsLength;
      current.final = '';
      current.interim = '';
    }
    clearQuiet();
    if (last?.key === key && now() - last.at < REPLAY_WINDOW) return true;
    last = { key, at: now() };
    onTranscript(final);
    onCommand(final);
    return true;
  };
  const armQuiet = () => {
    clearQuiet();
    const { final, interim } = parts();
    if (!wanted || !final || interim || carryProvisional) return;
    const complete = canSubmit(final);
    quiet = later(() => {
      quiet = null;
      submit(!complete);
    }, complete ? QUIET_COMPLETE : QUIET_INCOMPLETE);
  };
  const fail = (code) => {
    stop();
    onNotice(errorText[code] || 'Mikrofon tidak dapat dibuka. Coba lagi atau gunakan pencarian manual.');
  };

  const begin = (restarted) => {
    if (!wanted) return;
    try {
      const engine = makeRecognition();
      const session = { engine, cursor: 0, resultsLength: 0, final: '', interim: '', gotAudio: false };
      current = session;
      const active = () => wanted && current === session;
      engine.lang = 'id-ID';
      engine.continuous = true;
      engine.interimResults = true;
      engine.maxAlternatives = 1;
      engine.onstart = () => { if (active()) onListening(true); };
      engine.onspeechstart = () => {
        if (!active()) return;
        // Delimit distinct utterances before subsequent segments are appended.
        if (!speech) submit();
        speech = true;
        clearQuiet();
      };
      engine.onspeechend = () => {
        if (!active()) return;
        speech = false;
        armQuiet();
      };
      engine.onresult = (event) => {
        if (!active()) return;
        session.resultsLength = event.results?.length || 0;
        const frame = readVoiceFrame(event.results, session.cursor);
        session.final = frame.final;
        session.interim = frame.interim;
        if (frame.final) carryProvisional = false;
        if (frame.final || frame.interim) {
          session.gotAudio = true;
          silentEnds = 0;
          onTranscript(joinVoiceParts(carry, frame.final, frame.interim));
        }
        armQuiet();
      };
      engine.onerror = (event) => {
        if (!active()) return;
        if (event.error === 'no-speech') return; // onend retries while the user still has voice open.
        if (event.error === 'aborted') {
          stop();
          onNotice('Mikrofon berhenti. Ketuk mikrofon untuk lanjut.');
          return;
        }
        fail(event.error);
      };
      engine.onend = () => {
        if (!active()) return;
        speech = false;
        clearQuiet();
        const hadInterim = Boolean(session.interim);
        // Honor native finality. A provisional tail is never committed.
        if (!hadInterim && submit()) {
          if (!active()) return;
        } else {
          carry = joinVoiceParts(carry, session.final);
          carryProvisional ||= hadInterim;
        }
        current = null;
        if (!session.gotAudio) silentEnds++;
        if (silentEnds >= MAX_EMPTY_ENDS) {
          stop();
          onNotice('Belum ada ucapan yang terbaca. Ketuk mikrofon untuk lanjut atau gunakan pencarian manual.');
          return;
        }
        if (!hadInterim) armQuiet();
        retry = later(() => { retry = null; begin(true); }, RESTART_DELAY);
      };
      engine.start();
    } catch {
      if (restarted) {
        stop();
        onNotice('Browser menghentikan mikrofon. Ketuk mikrofon untuk lanjut.');
      } else fail();
    }
  };

  const start = () => {
    if (wanted) return;
    wanted = true;
    silentEnds = 0;
    carry = '';
    carryProvisional = false;
    last = null;
    onTranscript('');
    onNotice('');
    onListening(true);
    begin(false);
  };

  return { start, stop, reset: () => { stop(); last = null; onTranscript(''); onNotice(''); } };
}
