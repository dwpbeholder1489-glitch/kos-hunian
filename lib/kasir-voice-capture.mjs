const QUIET_COMPLETE = 900;
const QUIET_INCOMPLETE = 4800;
const RESTART_DELAY = 180;
const REPLAY_WINDOW = 1700;
const MAX_EMPTY_ENDS = 2;
const MAX_HYPOTHESES = 4;

const errorText = {
  'not-allowed': 'Mikrofon tidak diizinkan. Izinkan akses mikrofon atau gunakan pencarian manual.',
  'service-not-allowed': 'Pengenalan suara ditolak oleh browser. Gunakan pencarian manual.',
  'audio-capture': 'Mikrofon tidak tersedia. Gunakan pencarian manual.',
  'language-not-supported': 'Pengenalan Bahasa Indonesia tidak tersedia di perangkat ini.',
  network: 'Pengenalan suara tidak tersambung. Coba lagi atau gunakan pencarian manual.',
};

const commandKey = (text) => text.normalize('NFKC').toLowerCase()
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// Keep recognizer wording, case and punctuation intact. Each result row is independently
// padded by some native engines, so trim only its edges before joining across utterance splits.
const joinRaw = (...parts) => parts.map(part => String(part ?? '').trim()).filter(Boolean).join(' ');
const confidenceOf = value => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1 ? value : null;
const distinctKey = text => commandKey(text) || text;
const joinConfidence = (a, b) => a == null || b == null ? null : Math.min(a, b);

// Retain the native primary at index 0 even if another option is scored higher.
// Remaining beam slots prefer fewer/lower-ranked recognizer substitutions, then confidence.
function joinHypotheses(left, right) {
  if (!left.length) return right;
  if (!right.length) return left;
  const combinations = left.flatMap(a => right.map(b => ({
    transcript: joinRaw(a.transcript, b.transcript),
    confidence: joinConfidence(a.confidence, b.confidence),
    rank: a.rank + b.rank,
  })));
  const [primary, ...rest] = combinations;
  rest.sort((a, b) => a.rank - b.rank || (b.confidence ?? -1) - (a.confidence ?? -1));
  const seen = new Set();
  return [primary, ...rest].filter(candidate => {
    const key = distinctKey(candidate.transcript);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, MAX_HYPOTHESES);
}

function rowHypotheses(row) {
  const primary = row?.[0]?.transcript?.trim();
  if (!primary) return [];
  const seen = new Set();
  const output = [];
  for (let i = 0; i < Math.min(row.length ?? 1, MAX_HYPOTHESES); i++) {
    const hypothesis = row[i];
    const transcript = hypothesis?.transcript?.trim();
    if (!transcript) continue;
    const key = distinctKey(transcript);
    if (seen.has(key)) continue;
    seen.add(key);
    output.push({ transcript, confidence: confidenceOf(hypothesis.confidence), rank: i });
  }
  return output;
}

// Native results are cumulative, but only final alternatives can participate in a command.
export function readVoiceFrame(results, from = 0) {
  let hypotheses = [];
  const interim = [];
  for (let i = from; i < (results?.length || 0); i++) {
    const row = results[i];
    if (row?.isFinal) hypotheses = joinHypotheses(hypotheses, rowHypotheses(row));
    else if (row?.[0]?.transcript?.trim()) interim.push(row[0].transcript);
  }
  return { final: hypotheses[0]?.transcript || '', interim: joinRaw(...interim), hypotheses };
}

// Browser-independent state machine. Nothing starts until the mic button calls start().
export function createVoiceCapture({
  makeRecognition, onCommand, onNotice, onTranscript, onListening, canSubmit,
  later = setTimeout, clear = clearTimeout, now = Date.now,
}) {
  let wanted = false, current = null, carry = [], quiet = null, retry = null;
  let silentEnds = 0, speech = false, last = null, carryProvisional = false;
  const clearQuiet = () => { clear(quiet); quiet = null; };
  const clearRetry = () => { clear(retry); retry = null; };
  const stop = () => {
    wanted = false;
    clearQuiet();
    clearRetry();
    carry = [];
    carryProvisional = false;
    speech = false;
    const previous = current;
    current = null;
    if (previous) {
      try { previous.engine.abort(); } catch {}
    }
    onListening(false);
  };

  const parts = () => {
    const hypotheses = joinHypotheses(carry, current?.hypotheses || []);
    return {
      final: hypotheses[0]?.transcript || '',
      interim: current?.interim || '',
      alternatives: hypotheses.slice(1).map(({ transcript, confidence }) => ({ transcript, confidence })),
    };
  };
  const submit = (allowIncomplete = false) => {
    if (!wanted) return false;
    const { final, interim, alternatives } = parts();
    if (!final || interim || carryProvisional || (!allowIncomplete && !canSubmit(final, alternatives))) return false;
    const key = commandKey(final);
    // Consume first: synchronous/duplicate onend or result cannot replay this frame.
    carry = [];
    if (current) {
      current.cursor = current.resultsLength;
      current.hypotheses = [];
      current.interim = '';
    }
    clearQuiet();
    if (last?.key === key && now() - last.at < REPLAY_WINDOW) return true;
    last = { key, at: now() };
    onTranscript(final);
    onCommand(final, alternatives);
    return true;
  };
  const armQuiet = () => {
    clearQuiet();
    const { final, interim, alternatives } = parts();
    if (!wanted || !final || interim || carryProvisional) return;
    const complete = canSubmit(final, alternatives);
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
      const session = { engine, cursor: 0, resultsLength: 0, hypotheses: [], interim: '', gotAudio: false };
      current = session;
      const active = () => wanted && current === session;
      engine.lang = 'id-ID';
      engine.continuous = true;
      engine.interimResults = true;
      engine.maxAlternatives = MAX_HYPOTHESES;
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
        session.hypotheses = frame.hypotheses;
        session.interim = frame.interim;
        if (frame.final) carryProvisional = false;
        if (frame.final || frame.interim) {
          session.gotAudio = true;
          silentEnds = 0;
          onTranscript(joinRaw(parts().final, frame.interim));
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
          carry = joinHypotheses(carry, session.hypotheses);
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
    carry = [];
    carryProvisional = false;
    last = null;
    onTranscript('');
    onNotice('');
    onListening(true);
    begin(false);
  };

  return { start, stop, reset: () => { stop(); last = null; onTranscript(''); onNotice(''); } };
}
