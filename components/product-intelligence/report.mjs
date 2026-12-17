const WINDOWS = [7, 30, 90, 365];
const fieldTypes = ['t', 't', 'd', 'r', 'r', 'n', 'n', 'r', 'r'];
const dailyColumns = ['Produk', 'SKU', 'Tanggal', 'Omzet bersih', 'Laba kotor', 'Volume bersih', 'Stok akhir', 'Harga jual efektif', 'HPP per satuan'];

export function reportPeriod(query, latest) {
  const fallback = { end: latest, days: 30 };
  const end = query?.akhir;
  const days = typeof query?.hari === 'string' ? Number(query.hari) : NaN;
  if (typeof end !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(end) || end < '2000-01-01' || end > latest) return fallback;
  const date = new Date(end + 'T00:00:00Z');
  if (Number.isNaN(date.valueOf()) || date.toISOString().slice(0, 10) !== end) return fallback;
  return { end, days: WINDOWS.includes(days) ? days : 30 };
}

export function productReportPath(path, end, days) {
  return path + '?' + new URLSearchParams({ akhir: end, hari: String(days) }).toString();
}

function cleanPart(value) {
  return String(value || '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

export function productReport(product, store, range, summary, sample = false) {
  const period = range.from + ' s.d. ' + range.to;
  const filename = [sample ? 'PRASARA-contoh' : 'PRASARA-produk', cleanPart(product.name).slice(0, 48) || 'produk',
    cleanPart(product.sku).slice(0, 16), cleanPart(product.id).slice(0, 8), range.from, range.to].filter(Boolean).join('-');
  const overview = [
    ['Bisnis', store], ['Produk', product.name], ['SKU', product.sku], ['Periode', period],
    ['Omzet bersih', summary.revenue], ['Laba kotor', summary.profit], ['Margin (%)', summary.margin],
    ['Volume bersih (' + product.base_unit + ')', summary.qty],
  ];
  const note = (sample ? 'DATA CONTOH. ' : 'LAPORAN INTERNAL. ') + 'Nilai kosong berarti data tidak tersedia. Laba kotor dan margin tidak dihitung jika ada transaksi tanpa HPP.';
  const sheets = [
    { name: 'Ringkasan', cols: ['Indikator', 'Nilai', 'Nominal (Rp)', 'Angka'], types: ['t', 't', 'r', 'n'],
      rows: [...overview.map(([label, value], i) => i < 4 ? [label, value, null, null] : [label, null, i < 6 ? value : null, i >= 6 ? value : null]), ['Catatan', note]] },
    { name: 'Harian', cols: dailyColumns, types: fieldTypes,
      rows: summary.days.map(d => [product.name, product.sku, d.date, d.revenue, d.profit, d.qty, d.stock, d.price, d.unitCost]) },
  ];
  return { filename, headline: product.name, store, period, sheets, overview, note, sample, daily: summary.days, unit: product.base_unit };
}

export function productCsv(sheet) {
  const cell = (value) => {
    const raw = String(value ?? '');
    const safe = typeof value === 'string' && (/^\s*[=+@-]/.test(raw) || /^[\t\r\n]/.test(raw)) ? "'" + raw : raw;
    return '"' + safe.replaceAll('"', '""') + '"';
  };
  return '\ufeff' + [sheet.cols, ...sheet.rows].map(row => row.map(cell).join(';')).join('\r\n');
}
