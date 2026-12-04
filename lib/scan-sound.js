// Bunyi pemindai seperti mesin kasir. Web Audio hanya boleh berbunyi setelah ada ketukan/tombol dari pengguna,
// jadi `prepareScanSound` dipanggil dari ketukan pertama, dan bunyi tetap dicoba walau konteks masih ditangguhkan.
// Catatan: di iPhone, sakelar senyap (mode diam) mematikan bunyi halaman web.
let audio;

function context() {
  const Audio = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
  if (!Audio) return null;
  audio ||= new Audio();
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

function tones(steps) {
  try {
    const ctx = context();
    if (!ctx) return;
    const play = () => {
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
    };
    if (ctx.state === 'running') play();
    else ctx.resume().then(play, () => {});
  } catch {
    // Audio can be interrupted by the device while the product is accepted.
  }
}

// "Bip" pendek bernada tinggi, keras (mendekati batas maksimum tanpa pecah) = barang masuk, mirip pemindai kasir.
export function playScanSuccess() {
  tones([{ freq: 2700, ms: 110, level: 0.7 }]);
}

// Dua bunyi rendah = kode tidak dikenal / harga belum diisi.
export function playScanError() {
  tones([{ freq: 420, ms: 150, gap: 70, level: 0.7 }, { freq: 420, ms: 150, level: 0.7 }]);
}
