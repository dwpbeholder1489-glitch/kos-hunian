// Label Asisten Bisnis (ChatGPT/Claude) — dipakai halaman Integrasi › Asisten Bisnis.
export const ASSISTANT_MCP_URL = 'https://prasara-id.vercel.app/api/assistant/mcp';
export const ASSISTANT_APPS = { claude: { name: 'Claude' }, chatgpt: { name: 'ChatGPT' } };

const KINDS = { biaya: 'Biaya', prive: 'Prive (diambil pemilik)', pendapatan_lain: 'Pendapatan lain' };
export const draftKind = (kind) => KINDS[kind] || kind;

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
  if (detail.jenis && detail.jumlah) text += ` · ${draftKind(detail.jenis)} Rp${Number(detail.jumlah).toLocaleString('id-ID')}`;
  return text;
}
