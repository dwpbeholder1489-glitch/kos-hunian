const number = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 3 });
const amount = (value) => Math.max(0, Number.isFinite(Number(value)) ? Number(value) : 0);
const rp = (value) => 'Rp ' + number.format(value);
const label = (value, fallback) => String(value ?? '').replace(/[\p{Cc}\p{Cf}\u2028\u2029]+/gu, ' ').trim() || fallback;

// Sales-only snapshot: never include cost/HPP, customer data, notes, serials or IDs.
export function createKasirCartShare({ business, lines = [], subtotal, promo, discount, total, estimated = false }) {
  const sub = amount(subtotal);
  const automatic = Math.min(sub, amount(promo));
  return {
    business: label(business, 'PRASARA'),
    rows: lines.map(({ name, unit, qty, price }) => {
      const q = amount(qty), p = amount(price);
      return [label(name, 'Produk'), q, label(unit, ''), p, Math.round(q * p)];
    }),
    subtotal: sub,
    promo: automatic,
    discount: Math.min(sub - automatic, amount(discount)),
    total: amount(total),
    estimated: Boolean(estimated),
  };
}

const caption = (data) => data.estimated
  ? 'Perkiraan harga. Promo belum dapat dipastikan. Bukan bukti pembayaran.'
  : 'Belum dibayar. Bukan bukti pembayaran.';

const totals = (data) => [
  ['Subtotal', data.subtotal],
  ...(data.promo > 0 ? [['Promo', data.promo]] : []),
  ...(data.discount > 0 ? [['Diskon', data.discount]] : []),
  ['Total belanja', data.total],
];

export function kasirCartShareText(data) {
  return [
    data.business,
    'Ringkasan keranjang',
    '',
    ...data.rows.map(([name, qty, unit, price, sub]) =>
      `${name}: ${number.format(qty)} ${unit} × ${rp(price)} = ${rp(sub)}`),
    '',
    ...totals(data).map(([name, value]) => `${name}: ${rp(value)}`),
    caption(data),
  ].join('\n');
}

export async function makeKasirCartPdf(data) {
  const { makePdf } = await import('./pdfExport.js');
  return makePdf({
    business: data.business,
    title: 'Ringkasan keranjang',
    subtitle: caption(data),
    portrait: true,
    sheets: [
      { name: 'Produk', cols: ['Produk', 'Jumlah', 'Satuan', 'Harga satuan', 'Subtotal'], types: ['s', 'n', 's', 'r', 'r'], rows: data.rows },
      { name: 'Total', cols: ['Rincian', 'Jumlah'], types: ['s', 'r'], rows: totals(data) },
    ],
  });
}

export async function downloadKasirCartPdf(data) {
  const url = URL.createObjectURL(await makeKasirCartPdf(data));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'ringkasan-keranjang.pdf';
  document.body.append(link);
  try { link.click(); }
  finally { link.remove(); setTimeout(() => URL.revokeObjectURL(url), 60_000); }
}

export async function shareKasirCart(data, target = globalThis.navigator) {
  const text = kasirCartShareText(data);
  if (typeof target?.share === 'function') {
    try {
      await target.share({ title: 'Ringkasan keranjang', text });
      return 'shared';
    } catch (error) {
      if (error?.name === 'AbortError') return 'cancelled';
    }
  }
  if (typeof target?.clipboard?.writeText === 'function') {
    try { await target.clipboard.writeText(text); return 'copied'; }
    catch { /* show selectable text when clipboard is unavailable */ }
  }
  return 'manual';
}
