import { productCsv } from './report.mjs';

const fmt = value => value == null ? '—' : new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 }).format(value);
const money = value => value == null ? '—' : 'Rp ' + fmt(value);

async function makePng(report) {
  const canvas = document.createElement('canvas');
  canvas.width = 960; canvas.height = 720;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Gambar tidak dapat dibuat di perangkat ini.');
  const text = (value, x, y, maxWidth, size, weight, color) => {
    ctx.font = (weight >= 600 ? 'bold ' : '') + size + 'px Arial, sans-serif';
    ctx.fillStyle = color;
    let fit = String(value ?? '');
    if (ctx.measureText(fit).width > maxWidth) {
      let chars = Array.from(fit);
      while (chars.length && ctx.measureText(chars.join('') + '…').width > maxWidth) chars.pop();
      fit = chars.join('') + '…';
    }
    ctx.fillText(fit, x, y);
  };
  ctx.fillStyle = '#f3f8f5'; ctx.fillRect(0, 0, 960, 720);
  ctx.fillStyle = '#064b39'; ctx.fillRect(0, 0, 960, 208);
  text('PRASARA · PRODUCT INTELLIGENCE', 42, 45, 876, 21, 750, '#b9e8cc');
  text(report.headline, 42, 105, 876, 41, 750, '#fff');
  text(report.store + ' · ' + report.period, 42, 158, 876, 22, 500, '#fff');
  const [revenue, profit, margin, volume] = report.overview.slice(4).map(([, value]) => value);
  [['Omzet bersih', money(revenue)], ['Laba kotor', money(profit)], ['Margin kotor', margin == null ? '—' : fmt(margin) + '%'],
    ['Volume bersih', fmt(volume) + ' ' + report.unit]].forEach(([label, value], i) => {
    const x = 42 + i % 2 * 450, y = 231 + Math.floor(i / 2) * 97;
    ctx.fillStyle = '#fff'; ctx.fillRect(x, y, 426, 82);
    text(label, x + 16, y + 27, 394, 17, 600, '#466254');
    text(value, x + 16, y + 62, 394, 27, 750, '#123d2d');
  });
  text('Tren omzet bersih harian', 42, 456, 876, 19, 700, '#123d2d');
  const values = report.daily.map(d => Number(d.revenue)).filter(Number.isFinite);
  if (values.length) {
    const min = Math.min(0, ...values), max = Math.max(0, ...values), span = (max - min) || 1;
    const y0 = 612 - (0 - min) / span * 123;
    ctx.strokeStyle = '#bfd3c8'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(42, y0); ctx.lineTo(918, y0); ctx.stroke();
    ctx.strokeStyle = '#11784c'; ctx.lineWidth = 3; ctx.beginPath();
    values.forEach((value, i) => {
      const x = 42 + 876 * i / Math.max(1, values.length - 1), y = 612 - (value - min) / span * 123;
      if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
    });
    ctx.stroke();
  }
  text(report.sample ? 'DATA CONTOH' : 'LAPORAN INTERNAL', 42, 660, 876, 18, 750, '#123d2d');
  text('Tanda — berarti data tidak tersedia. Rincian harian ada di CSV, Excel, dan PDF.', 42, 686, 876, 17, 500, '#466254');
  return new Promise((resolve, reject) => canvas.toBlob(
    blob => blob ? resolve(blob) : reject(new Error('Gambar gagal dibuat.')), 'image/png'
  ));
}

export async function productReportFile(report, type) {
  if (type === 'csv') return new Blob([productCsv(report.sheets[1])], { type: 'text/csv;charset=utf-8' });
  if (type === 'xlsx') return (await import('@/lib/xlsx')).makeXlsx(report.sheets);
  if (type === 'pdf') return (await import('@/lib/pdfExport')).makePdf({
    title: 'Analisis produk: ' + report.headline, business: report.store, subtitle: report.period,
    status: report.sample ? 'DATA CONTOH' : 'LAPORAN INTERNAL', sheets: report.sheets,
  });
  if (type === 'png') return makePng(report);
  throw new Error('Format ekspor tidak didukung.');
}
