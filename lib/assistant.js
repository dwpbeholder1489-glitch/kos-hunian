// Label Asisten Bisnis (ChatGPT/Claude) — dipakai halaman Integrasi › Asisten Bisnis.
export const ASSISTANT_MCP_URL = 'https://prasara-id.vercel.app/api/assistant/mcp';
export const ASSISTANT_APPS = { claude: { name: 'Claude' }, chatgpt: { name: 'ChatGPT' } };

const KINDS = {
  biaya: 'Biaya', prive: 'Prive (diambil pemilik)', pendapatan_lain: 'Pendapatan lain', setoran_modal: 'Setoran modal',
  setor_bank: 'Setor kas ke bank', tarik_bank: 'Tarik bank ke kas', bayar_kontak: 'Kasbon / utang', pembelian: 'Pembelian',
  stok: 'Penyesuaian stok', produk: 'Data barang', penjualan: 'Penjualan', bayar_peserta: 'Pembayaran tagihan peserta',
};
export const draftKind = (kind) => KINDS[kind] || kind;
// Jenis lama (tahap 1) = transaksi kas sederhana; jenis lain memakai kartu pemeriksaan umum.
export const SIMPLE_KINDS = new Set(['biaya', 'prive', 'pendapatan_lain', 'setoran_modal', 'setor_bank', 'tarik_bank']);
export const draftTitle = (draft) => draft.judul || draftKind(draft.jenis);

// Halaman catatan asli setelah draf disimpan (path diperiksa pathAllowed oleh pemanggil).
export function draftSourcePath(draft) {
  const month = String(draft.tanggal || '').slice(0, 7);
  switch (draft.ref_table) {
    case 'purchases': return '/belanja';
    case 'sales': return draft.ref_label ? '/penjualan?nota=' + encodeURIComponent(draft.ref_label) : '/penjualan';
    case 'products': return draft.ref_label ? '/barang?cari=' + encodeURIComponent(draft.ref_label) : '/barang';
    case 'stock_moves': return draft.ref_label ? '/barang?cari=' + encodeURIComponent(draft.ref_label) : '/barang';
    case 'debt_payments': return '/kas';
    case 'expenses': return '/kas';
    case 'cash_entries': return '/kas';
    default: return month ? '/pengeluaran?bulan=' + month : '/kas';
  }
}

export function draftStatus(draft) {
  if (draft.status === 'disimpan') return 'Disimpan';
  if (draft.status === 'ditolak') return 'Ditolak';
  return draft.kedaluwarsa ? 'Kedaluwarsa' : 'Menunggu disimpan';
}

const SOURCES = { chatgpt: 'ChatGPT', claude: 'Claude', prasara: 'PRASARA', business_assistant_pilot_check: 'Uji PRASARA' };
export const sourceLabel = (source) => SOURCES[source] || source;

const ACTIONS = {
  financials: 'Baca laba rugi & neraca', cashflow: 'Baca arus kas', info_bisnis: 'Baca info bisnis',
  cari_transaksi: 'Cari catatan biaya & kas', pratinjau: 'Pratinjau transaksi', simpan_draf: 'Simpan draf',
  cari_produk: 'Cari barang & stok', riwayat_stok: 'Baca riwayat stok', kontak: 'Baca pelanggan & supplier',
  penjualan: 'Baca laporan penjualan', saran_belanja: 'Baca saran belanja', pendidikan: 'Baca tagihan peserta',
  tolak_draf: 'Tolak draf', ubah_mode: 'Ubah mode', disconnect: 'Putuskan koneksi',
};
const OUTCOMES = {
  ok: 'Berhasil', invalid_period: 'Periode tidak valid', report_failed: 'Gagal', invalid_input: 'Data belum lengkap',
  not_allowed: 'Ditolak (mode baca saja)', draft_created: 'Draf dibuat', draft_existing: 'Draf yang sama',
  saved: 'Tersimpan', rejected: 'Ditolak', failed: 'Gagal',
};
export function activityLabel(entry) {
  const detail = entry.detail || {};
  let text = (ACTIONS[entry.action] || entry.action) + ' · ' + (OUTCOMES[entry.outcome] || entry.outcome);
  if (entry.action === 'ubah_mode') text = detail.pratinjau ? 'Mode diubah: Baca + Pratinjau' : 'Mode diubah: Baca saja';
  if (detail.judul) text += ` · ${detail.judul}`;
  else if (detail.jenis) text += ` · ${draftKind(detail.jenis)}`;
  if (detail.jenis && detail.jumlah) text += ` Rp${Number(detail.jumlah).toLocaleString('id-ID')}`;
  return text;
}
