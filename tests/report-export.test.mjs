import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { PDFDocument } from 'pdf-lib';
import { investorReportExport } from '../lib/investorReport.js';
import { monthlyReportExport } from '../lib/monthlyReport.js';
import { makePdf } from '../lib/pdfExport.js';
import { makeXlsx } from '../lib/xlsx.js';

const fixture = JSON.parse(readFileSync(new URL('../supabase/tests/data/investor_snapshot.json', import.meta.url), 'utf8'));

test('investor PDF uses the report sections and identifies the final snapshot', async () => {
  const report = {
    title: 'Kinerja Kuartalan', number: 'LIN-26-001', status: 'final',
    finalized_at: '2026-11-29T03:00:00Z', sections: { ringkasan: 'Penjualan bersih meningkat.' },
  };
  const model = investorReportExport(report, fixture);
  assert.equal(model.status, 'FINAL');
  assert.ok(model.sheets.some((sheet) => sheet.text === report.sections.ringkasan));
  assert.ok(model.sheets.some((sheet) => sheet.caption?.startsWith('Laba rugi')));
  const file = await makePdf(model);
  const pdf = await PDFDocument.load(await file.arrayBuffer());
  assert.equal(pdf.getTitle(), report.title);
  assert.equal(Math.round(pdf.getPage(0).getWidth()), 595);
  assert.ok(pdf.getPageCount() > 1);
  assert.match(investorReportExport({ ...report, status: 'diajukan' }, fixture).status, /^DRAF/);
});

test('transaction PDF starts on the document itself and paginates long rows', async () => {
  const file = await makePdf({
    document: true, title: 'Surat Jalan', business: 'PT Uji', subtitle: 'No. SJ-01',
    sheets: [{ name: 'Barang dikirim', cols: ['Barang', 'Jumlah'], types: ['t', 'n'], rows: [['Nama barang', 2]] }],
    signatures: [['Pengirim', 'Ani'], ['Penerima', 'Budi']],
  });
  const short = await PDFDocument.load(await file.arrayBuffer());
  assert.equal(short.getPageCount(), 1);
  assert.equal(Math.round(short.getPage(0).getHeight()), 842);

  const long = await makePdf({
    title: 'Laporan', business: 'PT Uji',
    sheets: [{ name: 'Catatan', cols: ['Metrik', 'Keterangan'], types: ['t', 't'],
      rows: [['Beban', 'Baris catatan panjang\n'.repeat(180)], ['Arus kas', 'Baris terakhir']] }],
  });
  const multi = await PDFDocument.load(await long.arrayBuffer());
  assert.ok(multi.getPageCount() >= 4);
});

test('monthly export keeps comparison and numeric workbook data', async () => {
  const finance = (revenue) => ({
    from: '2026-11-01', to: '2026-11-30', businesses: [{ name: 'PT Uji', basis: 'Akrual' }],
    accounts: [
      { code: '4-1000', name: 'Penjualan', type: 'pendapatan', period: -revenue, balance: -revenue },
      { code: '6-1000', name: 'Biaya', type: 'beban', period: 20, balance: 20 },
    ],
  });
  const model = monthlyReportExport({
    status: 'approved', published_at: '2026-11-29', month: '2026-11-01', version: 2,
    snapshot: { report: finance(200), previous: finance(125), cash: { saldo_akhir: 80 } },
  });
  assert.equal(model.status, 'Final');
  assert.deepEqual(model.sheets[0].rows[0], ['Pendapatan bersih', 200, 125, 75, 'IDR']);
  const workbook = makeXlsx(model.sheets);
  assert.equal(workbook.type, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  const archive = new TextDecoder().decode(await workbook.arrayBuffer());
  assert.match(archive, /<c r="B2" s="4"><v>200<\/v><\/c>/);
  assert.match(archive, /<c r="D3" s="7"><v>75<\/v><\/c>/);
});
