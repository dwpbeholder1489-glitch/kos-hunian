import { angka, rp, tgl } from '@/lib/format';

// Teks penjelasan Saran Belanja — memakai angka hasil lib/buyPlan.mjs saja (tidak menghitung ulang).
const r1 = (v) => Math.round(v * 10) / 10;
export const qty = (v, unit) => `${angka(Math.round((Number(v) || 0) * 1000) / 1000)} ${unit || ''}`.trim();
export const hari = (v) => (v == null ? '—' : v < 1 ? 'kurang dari 1 hari' : `${angka(r1(v))} hari`);

export const LEAD_SRC = {
  supplier: 'pengaturan pemasok', catalog: 'pengaturan barang', receipts: 'rata-rata riwayat pesan → terima',
  receipt1: 'satu riwayat pesan → terima', asumsi: 'asumsi Anda',
};
export const PRICE_SRC = { supplier: 'harga pemasok', purchase: 'harga beli terakhir', cost: 'harga modal rata-rata', manual: 'diubah di keranjang' };

export function basisLine(p) {
  const u = p.base_unit;
  if (p.rate <= 0) return `${qty(p.available, u)} tersedia · belum ada penjualan ${p.demand.window ? `dalam ${angka(p.demand.window)} hari tercatat` : 'tercatat'}`;
  const rate = `terjual rata-rata ${qty(r1(p.rate) || Math.round(p.rate * 1000) / 1000, u)}/hari`;
  if (p.available <= 0) return `Stok habis (${qty(p.available, u)} tersedia) · ${rate}`;
  return `${qty(p.available, u)} tersedia · ${rate} · perkiraan habis dalam ${hari(p.daysLeft)}`;
}

export function timingLine(p, ctx) {
  const lead = p.L == null ? '' : ` (waktu kirim ${angka(p.L)} hari${p.lead.source === 'asumsi' ? ', asumsi' : ''})`;
  switch (p.status) {
    case 'habis': return p.rate > 0 ? `Stok habis sekarang${p.L != null ? ` — kiriman baru tiba ±${angka(p.L)} hari setelah dipesan` : ''}.` : 'Stok habis. Belum ada penjualan untuk menghitung jumlah beli.';
    case 'mendesak': return `Kiriman${lead} tiba setelah stok habis — risiko kosong ±${hari(p.gap)}. Pesan hari ini.`;
    case 'minimum': return p.rate > 0 ? `Akan di bawah stok minimum ${qty(p.min, p.base_unit)} sebelum kulakan berikutnya tiba. Pesan paling lambat ${p.orderIn != null && p.orderIn < 1 ? 'hari ini' : tgl(p.orderBy)}.` : `Di bawah stok minimum ${qty(p.min, p.base_unit)}.`;
    case 'pesan': return `Pesan paling lambat ${p.orderIn != null && p.orderIn < 1 ? 'hari ini' : tgl(p.orderBy)}${lead} agar tidak kosong sebelum kulakan berikutnya (${angka(ctx.nextTrip)} hari lagi).`;
    case 'lead': return `Waktu kirim pemasok belum diketahui. Isi waktu kirim agar tanggal pesan dan jumlah beli bisa dihitung.${p.belowMin ? ` Stok sudah di bawah minimum ${qty(p.min, p.base_unit)}.` : ''}`;
    case 'nanti': return `Masih cukup sampai kulakan berikutnya (${angka(ctx.nextTrip)} hari lagi); perlu dibeli saat itu.`;
    case 'nodata': return 'Belum ada penjualan — tanggal habis tidak diperkirakan.';
    default: return p.daysLeft == null ? 'Stok cukup.' : `Stok cukup ±${hari(p.daysLeft)}.`;
  }
}

export function packLine(r, baseUnit) {
  if (!r.unit) return '';
  const pack = Number(r.factor) === 1 ? qty(r.count, r.unit.name) : `${angka(r.count)} ${r.unit.name} × ${qty(r.factor, baseUnit)} = ${qty(r.qtyBase, baseUnit)}`;
  return pack;
}

export function lineMoney(r) {
  if (r.price == null) return 'Harga beli belum ada';
  return `${rp(r.price)}/${r.unit.name} · ${rp(r.subtotal)}`;
}

export function lastsLine(r) {
  if (r.lasts == null) return r.after == null ? '' : 'Setelah tiba ' + angka(r.after);
  return `cukup ±${hari(r.lasts)} setelah tiba`;
}
