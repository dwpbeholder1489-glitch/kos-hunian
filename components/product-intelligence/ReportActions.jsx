'use client';

import { useRef, useState } from 'react';
import NavIcon from '@/components/NavIcon';
import { Sheet } from '@/components/ui';
import { useKuotaEkspor } from '@/lib/ekspor';
import { errMsg } from '@/lib/format';
import { download } from '@/lib/zip';
import { productReport, productReportPath } from './report.mjs';
import { productReportFile } from './report-file';
import styles from './terminal.module.css';

const formats = [
  ['csv', 'CSV', 'Data harian dalam tabel sederhana.'],
  ['xlsx', 'Excel', 'Ringkasan dan data harian di dua lembar kerja.'],
  ['pdf', 'PDF', 'Ringkasan dan tabel harian, siap dicetak.'],
  ['png', 'Gambar PNG', 'Ringkasan satu gambar dengan grafik omzet.'],
];

export default function ReportActions({ product, store, end, days, summary, range, demo, kosId, allowExport }) {
  const [panel, setPanel] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [prepared, setPrepared] = useState(null);
  const [includeVolume, setIncludeVolume] = useState(false);
  const inFlight = useRef(false);
  const quota = useKuotaEkspor(!demo && allowExport ? kosId : null);
  const privatePath = '/analisis/product-intelligence/' + encodeURIComponent(product.id);
  const relative = demo ? '/demo/product-intelligence' : productReportPath(privatePath, end, days);
  const link = typeof window === 'undefined' ? relative : new URL(relative, window.location.origin).href;
  const volume = includeVolume && summary
    ? 'Volume bersih: ' + new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 }).format(summary.qty) + ' ' + product.base_unit : null;
  const summaryText = [demo ? 'Contoh Product Intelligence · PRASARA' : 'Ringkasan produk · ' + store,
    product.name, range ? 'Periode: ' + range.from + ' s.d. ' + range.to : null, volume].filter(Boolean).join('\n');

  function open(next) {
    setNotice(''); setPrepared(null); setPanel(next);
  }
  async function copy(text, kind) {
    try {
      if (!navigator.clipboard?.writeText) throw new Error();
      await navigator.clipboard.writeText(text);
      setNotice(kind + ' disalin.');
    } catch {
      setNotice('Tidak bisa menyalin otomatis. Tekan lama pada kolom untuk menyalin manual.');
    }
  }
  async function share() {
    try {
      if (navigator.share && (!navigator.canShare || navigator.canShare({ text: summaryText }))) {
        await navigator.share({ title: 'Ringkasan produk', text: summaryText });
        return;
      }
    } catch (error) {
      if (error?.name === 'AbortError') return;
    }
    await copy(summaryText, 'Ringkasan');
  }

  async function prepare(type) {
    if (!summary || !range || inFlight.current) return;
    if (!demo && type !== 'csv' && !allowExport) return;
    inFlight.current = true; setBusy(true); setPrepared(null); setNotice('');
    try {
      const report = productReport(product, store, range, summary, demo);
      // Generate before charging quota and require a direct tap to start download on mobile.
      const blob = await productReportFile(report, type);
      const ready = () => setPrepared({ blob, filename: report.filename + '.' + type });
      if (!demo && type !== 'csv') await quota.jalankan('laporan_produk_' + type, ready);
      else ready();
    } catch (error) { setNotice(errMsg(error)); }
    finally { inFlight.current = false; setBusy(false); }
  }

  return <>
    <button type="button" className={styles.button} onClick={() => open('share')}><NavIcon name="share" size={16} /> Bagikan</button>
    <button type="button" className={styles.primary} onClick={() => open('export')}><NavIcon name="export" size={16} /> Ekspor</button>
    {panel === 'share' && <Sheet title="Bagikan produk" onClose={() => setPanel('')}>
      <div className={styles.reportSheet}>
        <b>{demo ? 'Tautan demo' : 'Tautan internal PRASARA'}</b>
        {!demo && <small>Hanya bisa dibuka pengguna yang punya akses ke toko ini.</small>}
        <input aria-label="Tautan produk untuk disalin" value={link} readOnly onFocus={event => event.currentTarget.select()} />
        <button type="button" onClick={() => copy(link, 'Tautan')}>Salin tautan</button>
        <hr />
        <b>Ringkasan untuk dibagikan</b>
        <small>Harga modal, laba, dan data pelanggan tidak disertakan.</small>
        {summary && <label><input type="checkbox" checked={includeVolume} onChange={event => setIncludeVolume(event.target.checked)} /> Sertakan volume bersih</label>}
        <textarea aria-label="Pratinjau ringkasan" value={summaryText} rows={5} readOnly onFocus={event => event.currentTarget.select()} />
        <button type="button" onClick={share}>Bagikan ringkasan</button>
        <button type="button" onClick={() => copy(summaryText, 'Ringkasan')}>Salin ringkasan</button>
        {notice && <p role="status">{notice}</p>}
      </div>
    </Sheet>}
    {panel === 'export' && <Sheet title="Ekspor laporan produk" onClose={() => setPanel('')}>
      <div className={styles.reportSheet}>
        <small>{range ? 'Periode: ' + range.from + ' s.d. ' + range.to : 'Data periode belum siap. Tunggu sampai detail produk selesai dimuat.'}</small>
        <small>{demo ? 'File berisi data contoh.' : 'File laporan internal memuat data finansial produk. Periksa sebelum meneruskan.'}</small>
        {!demo && !allowExport && <small>Excel, PDF, dan gambar mengikuti paket ekspor laporan PRASARA.</small>}
        {!demo && quota.info && <small>{quota.info}</small>}
        {!demo && quota.habis && <small>Kuota untuk Excel, PDF, dan gambar sudah habis. CSV tetap tersedia.</small>}
        {formats.map(([type, label, description]) => <button key={type} type="button"
          disabled={!summary || busy || (!demo && type !== 'csv' && (!allowExport || quota.habis))}
          onClick={() => prepare(type)}><b>{label}</b><small>{description}</small></button>)}
        {busy && <p role="status">Menyiapkan file…</p>}
        {prepared && <>
          <p className={styles.exportFilename} role="status">File siap: {prepared.filename}</p>
          <button type="button" onClick={() => {
            try { download(prepared.blob, prepared.filename); setNotice('Unduhan dimulai. Cek folder Unduhan jika file tidak terbuka.'); }
            catch (error) { setNotice(errMsg(error)); }
          }}>Unduh file</button>
        </>}
        {notice && <p role="status">{notice}</p>}
      </div>
    </Sheet>}
  </>;
}
