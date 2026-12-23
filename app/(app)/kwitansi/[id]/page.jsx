'use client';
import { BackLink } from '@/components/NavigationBack';
import TransactionWhatsApp from '@/components/TransactionWhatsApp';
import { PrintReceiptButton } from '@/components/PrinterManager';
import DocumentFile from '@/components/DocumentFile';
import { LogoMark } from '@/components/Logo';
import { useParams } from 'next/navigation';
import { useKos } from '@/components/KosProvider';
import { useData } from '@/lib/useData';
import { Loading, Empty } from '@/components/ui';
import Locked from '@/components/Locked';
import { hasFeature } from '@/lib/plan';
import { rp, tgl, invTitle, METHOD } from '@/lib/format';

import { kwitansiText, receiptNumber, terbilang } from '@/lib/kwitansi';

export default function Kwitansi() {
  const { id } = useParams();
  const { kos } = useKos();
  const d = useData({ fullRoomHistory: true });
  if (!hasFeature(kos, 'kwitansi')) return <Locked need="dasar" title="Kwitansi PDF" text="Cetak dan kirim kwitansi resmi ke penghuni mulai Paket Dasar." />;
  if (!d.ready) return <Loading />;
  const p = d.payments.find((x) => x.id === id);
  const inv = p && d.invById.get(p.invoice_id);
  if (!p || !inv) return <Empty title="Kwitansi tidak ditemukan" />;
  if (p.status !== 'terverifikasi') return <Empty title="Pembayaran belum terverifikasi" text="Kwitansi hanya untuk pembayaran yang sudah diterima." />;

  const occ = d.occById.get(p.payer_occupant_id || inv.occupant_id);
  const no = receiptNumber(p);
  const words = terbilang(p.amount);
  const receipt = {
    document: true, title: 'Kuitansi Pembayaran', business: kos.name, subtitle: `No. ${no} · ${tgl(p.paid_at)}`,
    issuer: [kos.address].filter(Boolean),
    sheets: [
      { name: 'Rincian pembayaran', cols: ['Keterangan', 'Rincian'], types: ['t', 't'], rows: [
        ['Telah terima dari', occ?.name || '—'], ['Kamar', d.roomCode(inv.room_id)], ['Untuk pembayaran', invTitle(inv)],
        ['Tanggal bayar', tgl(p.paid_at)], ['Metode', METHOD[p.method] || p.method], ...(p.ref ? [['Referensi', p.ref]] : []),
      ] },
      { name: 'Nilai pembayaran', cols: ['Keterangan', 'Jumlah'], types: ['t', 'r'], rows: [
        ['Total tagihan', inv.amount], ['Sisa tagihan', inv.outstanding], ['Jumlah diterima', p.amount],
      ], totalRows: [2] },
    ],
    notes: [`Terbilang: ${words} rupiah`],
    signatures: [['Pengelola', kos.name]],
  };
  const msg = `Halo ${occ?.name || ''}, terima kasih. Pembayaran Anda sudah kami terima:\n\nNo. ${no}\n${invTitle(inv)} · Kamar ${d.roomCode(inv.room_id)}\nJumlah: ${rp(p.amount)}\nTanggal: ${tgl(p.paid_at)}\nSisa tagihan ini: ${rp(inv.outstanding)}\n\n— ${kos.name}`;

  return (
    <div className="stack">
      <div className="row between noprint">
        <BackLink href="/tagihan" className="btn ghost">← Tagihan</BackLink>
        <div className="row">
          {occ?.phone && <TransactionWhatsApp kind="payment" id={id} phone={occ.phone} text={msg}>Kirim ringkasan via WhatsApp</TransactionWhatsApp>}
          <PrintReceiptButton kosId={kos.id} renderText={() => kwitansiText(kos, p, inv, occ?.name || '—', d.roomCode(inv.room_id))}>Cetak via printer default</PrintReceiptButton>
          <DocumentFile document={receipt} filename={`Kuitansi-${no}.pdf`} />
          <button onClick={() => window.print()}>Cetak kuitansi</button>
        </div>
      </div>
      <p className="small muted noprint" style={{ margin: 0 }}>Jika perangkat tidak mendukung berbagi file, unduh PDF lalu lampirkan ke pesan WhatsApp.</p>

      <section className="panel" style={{ gap: 16 }}>
        <div className="row between" style={{ alignItems: 'flex-start' }}>
          <div className="brand"><LogoMark size={30} /><div><b style={{ fontSize: 18 }}>{kos.name}</b>{kos.address && <div className="small muted">{kos.address}</div>}</div></div>
          <div style={{ textAlign: 'right' }}><div style={{ fontFamily: 'var(--display)', fontSize: 28, lineHeight: 1 }}>Kwitansi</div><div className="small muted">No. {no}</div></div>
        </div>
        <dl className="kv" style={{ fontSize: 15 }}>
          <dt>Telah terima dari</dt><dd>{occ?.name || '—'}</dd>
          <dt>Kamar</dt><dd>{d.roomCode(inv.room_id)}</dd>
          <dt>Untuk pembayaran</dt><dd>{invTitle(inv)}</dd>
          <dt>Tanggal bayar</dt><dd>{tgl(p.paid_at)}</dd>
          <dt>Metode</dt><dd>{METHOD[p.method]}{p.ref ? ` · ${p.ref}` : ''}</dd>
        </dl>
        <div style={{ background: 'var(--sunk)', borderRadius: 10, padding: '12px 14px' }}>
          <div className="label">Jumlah</div>
          <div style={{ fontSize: 26, fontWeight: 800 }}>{rp(p.amount)}</div>
          <div className="small muted" style={{ fontStyle: 'italic', textTransform: 'capitalize' }}>{words} rupiah</div>
        </div>
        <dl className="kv">
          <dt>Total tagihan</dt><dd>{rp(inv.amount)}</dd>
          <dt>Sisa tagihan</dt><dd>{inv.outstanding > 0 ? rp(inv.outstanding) : 'Lunas'}</dd>
        </dl>
        <div className="row between" style={{ alignItems: 'flex-end', marginTop: 12 }}>
          <span className="small muted">Dibuat dengan PRASARA</span>
          <div style={{ textAlign: 'center', minWidth: 160 }}>
            <div className="small muted">{tgl(p.paid_at)}</div>
            <div style={{ height: 56 }} />
            <div style={{ borderTop: '1px solid var(--fg)', paddingTop: 4, fontWeight: 700 }}>Pengelola {kos.name}</div>
          </div>
        </div>
      </section>
    </div>
  );
}
