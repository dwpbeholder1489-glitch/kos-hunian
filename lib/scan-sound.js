// Bunyi pindai Kasir. Tiga penyebab bip "kadang tidak bunyi" di HP yang ditangani di sini:
// 1. iPhone/Safari: saat kamera menyala, panggilan masuk, atau aplikasi lain berbunyi, AudioContext bisa
//    "interrupted"/"suspended" dan hanya pulih lewat ketukan → setiap ketukan di layar pindai memanggil
//    prepareScanSound(), dan selama belum pulih bip diputar lewat elemen <audio> yang sudah dibuka dari ketukan.
// 2. Banyak HP Android (dan speaker/earphone Bluetooth) mematikan jalur suara setelah beberapa detik hening;
//    bunyi pendek berikutnya terpotong habis saat jalur menyala lagi → holdScanAudio() menjaga jalur tetap
//    hidup dengan sinyal 20 Hz yang sangat pelan (tidak terdengar) selama layar pindai terbuka.
// 3. resume() yang menggantung tidak boleh memutar bip basi beberapa detik kemudian (RESUME_TIMEOUT_MS).
const RESUME_TIMEOUT_MS = 650;
const RATE = 22050;
let audio;
let keep = null;     // { osc, gain } penjaga jalur suara
let holders = 0;     // jumlah layar yang meminta jalur suara tetap hidup
const clips = {};    // { success|error: { el, ready } } cadangan <audio>

function context() {
  const Audio = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
  if (!Audio) return null;
  if (!audio || audio.state === 'closed') { audio = new Audio(); keep = null; }
  return audio;
}

// Panggil dari ketukan/tombol: membangunkan Web Audio dan membuka cadangan <audio> (aturan autoplay browser).
export function prepareScanSound() {
  try {
    const ctx = context();
    if (ctx && ctx.state !== 'running') ctx.resume().then(() => { if (holders) startKeep(); }).catch(() => {});
    else if (ctx && holders) startKeep();
  } catch {
    // Audio availability never changes whether the scan succeeded.
  }
  unlockClip('success'); unlockClip('error');
}

// Layar pindai terbuka: jaga jalur suara tetap hidup. Kembalikan fungsi pelepas.
export function holdScanAudio() {
  holders++;
  startKeep();
  let done = false;
  return () => { if (done) return; done = true; holders = Math.max(0, holders - 1); if (!holders) stopKeep(); };
}

function startKeep() {
  try {
    const ctx = audio;
    if (!ctx || ctx.state !== 'running' || keep || !ctx.createOscillator) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = 20;          // di bawah kemampuan speaker HP & pendengaran
    gain.gain.value = 0.002;           // ±−54 dB: cukup agar sistem tidak menganggap hening
    osc.connect(gain); gain.connect(ctx.destination);
    osc.start();
    keep = { osc, gain };
  } catch { keep = null; }
}

function stopKeep() {
  try { keep?.osc.stop(); keep?.osc.disconnect(); keep?.gain.disconnect(); } catch { /* sudah berhenti */ }
  keep = null;
}

// ---- Cadangan <audio>: WAV dibuat di perangkat (tanpa file), dibuka sekali dari ketukan ----
function wav(steps) {
  const parts = [];
  for (const { freq, ms, gap = 0, level = 0.32 } of steps) {
    const n = Math.round(RATE * ms / 1000);
    const fade = Math.round(RATE * 0.006);
    for (let i = 0; i < n; i++) {
      const env = Math.min(1, i / fade, (n - i) / fade);
      const sq = Math.sin(2 * Math.PI * freq * i / RATE) >= 0 ? 1 : -1;
      parts.push(Math.round(128 + 127 * level * env * sq));
    }
    for (let i = 0; i < Math.round(RATE * gap / 1000); i++) parts.push(128);
  }
  const data = Uint8Array.from(parts);
  const buf = new Uint8Array(44 + data.length);
  const v = new DataView(buf.buffer);
  const str = (o, t) => { for (let i = 0; i < t.length; i++) buf[o + i] = t.charCodeAt(i); };
  str(0, 'RIFF'); v.setUint32(4, 36 + data.length, true); str(8, 'WAVE'); str(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, RATE, true); v.setUint32(28, RATE, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true);
  str(36, 'data'); v.setUint32(40, data.length, true); buf.set(data, 44);
  let bin = ''; for (let i = 0; i < buf.length; i++) bin += String.fromCharCode(buf[i]);
  return 'data:audio/wav;base64,' + btoa(bin);
}

function clip(kind) {
  if (clips[kind]) return clips[kind];
  if (typeof window === 'undefined' || typeof window.Audio !== 'function' || typeof btoa !== 'function') return null;
  try {
    const el = new window.Audio(wav(SOUNDS[kind]));
    el.preload = 'auto';
    clips[kind] = { el, ready: false };
    return clips[kind];
  } catch { return null; }
}

function unlockClip(kind) {
  const c = clip(kind);
  if (!c || c.ready) return;
  try {
    c.el.muted = true;
    const p = c.el.play();
    const ok = () => { c.el.pause(); c.el.currentTime = 0; c.el.muted = false; c.ready = true; };
    if (p && p.then) p.then(ok, () => { c.el.muted = false; }); else ok();
  } catch { c.el.muted = false; }
}

function playClip(kind) {
  const c = clips[kind];
  if (!c?.ready) return false;
  try {
    c.el.currentTime = 0;
    const p = c.el.play();
    if (p && p.catch) p.catch(() => { c.ready = false; });
    return true;
  } catch { return false; }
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

async function tones(kind) {
  const steps = SOUNDS[kind];
  try {
    const ctx = context();
    if (!ctx) return playClip(kind);
    if (ctx.state !== 'running') {
      // Web Audio tertahan (iPhone setelah kamera/panggilan): bunyikan cadangan sekarang, Web Audio dibangunkan di belakang.
      if (playClip(kind)) { ctx.resume().then(() => { if (holders) startKeep(); }).catch(() => {}); return true; }
      if (!(await waitForAudio(ctx))) return false;
      if (holders) startKeep();
    }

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
// Dua bunyi rendah = kode tidak dikenal / harga belum diisi.
const SOUNDS = {
  success: [{ freq: 2700, ms: 110, level: 0.7 }],
  error: [{ freq: 420, ms: 150, gap: 70, level: 0.7 }, { freq: 420, ms: 150, level: 0.7 }],
};

export function playScanSuccess() {
  return tones('success');
}

export function playScanError() {
  return tones('error');
}
