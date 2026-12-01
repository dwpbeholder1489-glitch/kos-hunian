export const INVOICE_PROMPT = 'Baca foto ini dan keluarkan satu objek JSON tanpa markdown. Untuk pengeluaran yang sudah dibayar: {"type":"expense","date":"YYYY-MM-DD","issuer":"Nama penerbit","reference":"Nomor nota","amount":200000}. Untuk pembelian: {"type":"purchase","date":"YYYY-MM-DD","issuer":"Nama supplier","reference":"Nomor faktur","amount":30000,"lines":[{"name":"Nama produk","unit":"Satuan","quantity":2,"unitPrice":15000}]}. Harga per satuan adalah rupiah bulat setelah diskon per baris. Jika ada pajak, ongkir, diskon total, atau biaya lain yang belum tercermin pada harga per baris, jangan konversi faktur ini. Jangan tebak data yang tidak jelas. Tanya saya atau gunakan null. Jangan kirim data ke layanan lain.';

function requiredText(value, label, max) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max || /[\x00-\x1f\x7f]/.test(value)) {
    throw new Error(`${label} wajib diisi dan maksimal ${max} karakter.`);
  }
  return value.trim();
}

export function parseInvoiceIntake(raw, expected, today) {
  if (typeof raw !== 'string' || raw.length > 24000) throw new Error('Data nota terlalu panjang.');
  let value;
  try {
    const text = raw.trim();
    value = JSON.parse(text.replace(/^```(?:json)?\s*\n([\s\S]*?)\n```$/i, '$1'));
  } catch {
    throw new Error('Tempel hasil JSON nota dari ChatGPT.');
  }
  if (!value || value.type !== expected) throw new Error('Jenis nota tidak cocok dengan formulir ini.');
  const date = value.date;
  const parsed = typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(date + 'T00:00:00Z') : null;
  if (!parsed || !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date || date < '0001-01-01' || date > today) {
    throw new Error('Isi tanggal nota yang valid.');
  }
  const issuer = requiredText(value.issuer, 'Penerbit nota', 100);
  const reference = requiredText(value.reference, 'Nomor nota', 80);
  if (expected === 'expense') {
    if (!Number.isSafeInteger(value.amount) || value.amount < 1 || value.amount > 999999999999) {
      throw new Error('Jumlah pengeluaran harus berupa rupiah bulat yang lebih besar dari nol.');
    }
    return { date, issuer, reference, amount: value.amount };
  }
  if (!Array.isArray(value.lines) || !value.lines.length || value.lines.length > 100) throw new Error('Isi 1–100 baris pembelian.');
  const lines = value.lines.map((line, index) => {
    const name = requiredText(line?.name, `Produk baris ${index + 1}`, 120);
    const unit = requiredText(line?.unit, `Satuan ${name}`, 40);
    const { quantity, unitPrice } = line;
    if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 999999999 || Number(quantity.toFixed(6)) !== quantity
      || !Number.isSafeInteger(unitPrice) || unitPrice < 0 || unitPrice > 999999999999) {
      throw new Error(`Periksa jumlah dan harga per satuan ${name}.`);
    }
    return { name, unit, quantity, unitPrice };
  });
  const total = lines.reduce((sum, line) => sum + Math.round(line.quantity * line.unitPrice * 100), 0);
  if (!Number.isSafeInteger(value.amount) || value.amount < 1 || value.amount > 999999999999 || total !== value.amount * 100) {
    throw new Error('Jumlah semua baris harus sama dengan total faktur. Periksa pajak, ongkir, dan diskon.');
  }
  return { date, issuer, reference, amount: value.amount, lines };
}

export const invoiceTextKey = (value) => (value || '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();

export function invoiceNote({ issuer, reference }) {
  return `Nota ${reference} · ${issuer}`;
}
