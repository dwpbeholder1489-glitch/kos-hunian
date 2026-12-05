// Alat scan barcode USB/Bluetooth = "keyboard" yang mengetik kode sangat cepat lalu Enter.
// Ini mengenali ketikan seperti itu walau kotak cari tidak sedang aktif, tanpa mengganggu ketikan manusia
// (manusia mengetik >60 ms per huruf; alat scan biasanya <30 ms).
export const WEDGE = { maxGapMs: 60, minLength: 3, maxLength: 64 };

export function createWedge(onCode, { maxGapMs = WEDGE.maxGapMs, minLength = WEDGE.minLength, maxLength = WEDGE.maxLength } = {}) {
  let buffer = '';
  let last = 0;
  // Mengembalikan true bila tombol dipakai oleh pemindai (pemanggil boleh preventDefault).
  let overflow = false;
  const reset = () => { buffer = ''; overflow = false; last = 0; };
  function key({ key, time, ctrl = false, alt = false, meta = false }) {
    if (ctrl || alt || meta) { reset(); return false; }
    if (key === 'Shift') return false;
    const gap = time - last;
    last = time;
    if (key === 'Enter' || key === 'Tab') {
      const code = buffer;
      const valid = !overflow && code.length >= minLength && gap <= maxGapMs;
      reset();
      if (valid) { onCode(code); return true; }
      return false;
    }
    if (typeof key !== 'string' || key.length !== 1) { reset(); return false; }
    if (gap > maxGapMs) { buffer = ''; overflow = false; }
    if (buffer.length === maxLength) overflow = true;
    else buffer += key;
    return false;
  }
  key.reset = reset;
  return key;
}

// Kolom isian yang sedang dipakai mengetik: jangan ambil alih (kecuali pemanggil sendiri menangani Enter-nya).
export function isTypingTarget(element) {
  if (!element || typeof element !== 'object') return false;
  const tag = String(element.tagName || '').toUpperCase();
  if (tag === 'TEXTAREA' || tag === 'SELECT' || element.isContentEditable) return true;
  if (tag !== 'INPUT') return false;
  const type = String(element.type || 'text').toLowerCase();
  return !['button', 'checkbox', 'radio', 'submit', 'reset', 'range', 'color', 'file'].includes(type);
}
