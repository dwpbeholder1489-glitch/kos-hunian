// Some browsers keep resume() pending until a user gesture. Drop stale scan sounds.
const RESUME_TIMEOUT_MS = 650;
let audio;

function context() {
  const Audio = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
  if (!Audio) return null;
  if (!audio || audio.state === 'closed') audio = new Audio();
  return audio;
}

export function prepareScanSound() {
  try {
    const ctx = context();
    if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {});
  } catch {
    // Audio availability never changes whether the scan succeeded.
  }
}

async function waitForAudio(ctx) {
  let timeout;
  try {
    const resumed = await Promise.race([
      ctx.resume().then(() => true),
      new Promise((resolve) => { timeout = setTimeout(() => resolve(false), RESUME_TIMEOUT_MS); }),
    ]);
    return resumed && ctx.state === 'running';
  } finally {
    clearTimeout(timeout);
  }
}

async function tones(steps) {
  try {
    const ctx = context();
    if (!ctx || (ctx.state !== 'running' && !(await waitForAudio(ctx)))) return false;

    let at = ctx.currentTime + 0.005;
    for (const { freq, ms, gap = 0, level = 0.32 } of steps) {
      const tone = ctx.createOscillator();
      const gain = ctx.createGain();
      tone.type = 'square';
      tone.frequency.value = freq;
      const end = at + ms / 1000;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(level, at + 0.006);
      gain.gain.setValueAtTime(level, end - 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, end);
      tone.connect(gain);
      gain.connect(ctx.destination);
      tone.onended = () => { tone.disconnect(); gain.disconnect(); };
      tone.start(at);
      tone.stop(end + 0.01);
      at = end + gap / 1000;
    }
    return true;
  } catch {
    return false;
  }
}

// "Bip" pendek bernada tinggi, keras (mendekati batas maksimum tanpa pecah) = barang masuk, mirip pemindai kasir.
export function playScanSuccess() {
  return tones([{ freq: 2700, ms: 110, level: 0.7 }]);
}

// Dua bunyi rendah = kode tidak dikenal / harga belum diisi.
export function playScanError() {
  return tones([{ freq: 420, ms: 150, gap: 70, level: 0.7 }, { freq: 420, ms: 150, level: 0.7 }]);
}
