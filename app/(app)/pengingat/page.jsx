'use client';
import TransactionWhatsApp from '@/components/TransactionWhatsApp';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { useKos } from '@/components/KosProvider';
import RekapNotice from '@/components/RekapNotice';
import PageHelp from '@/components/PageHelp';
import { PageHeader } from '@/components/Page';
import { Loading, Empty, run } from '@/components/ui';
import { rp, angka, tgl, today, errMsg } from '@/lib/format';
import { canArea } from '@/lib/business';
import { alertCount } from '@/components/RetailBell';
import { PortalInboxList, usePortalInbox } from '@/components/PortalInbox';
import CrmDue, { useCrmDue } from '@/components/CrmDue';
import StockMinusList from '@/components/StockMinus';

const due = (d) => { const n = Math.round((Date.parse(d) - Date.parse(today())) / 864e5); return n < 0 ? `lewat ${-n} hari` : n === 0 ? 'hari ini' : `${n} hari lagi`; };

// Pengingat toko: hal yang perlu ditindaklanjuti hari ini
export default function Pengingat() {
  const { kosId, kos, user, ver, loadKos } = useKos();
  const portal = usePortalInbox();
  const crmDue = useCrmDue();
  const [a, setA] = useState(null);
  const [err, setErr] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    setA(null);
    setErr(null);
    if (kosId) supabase.rpc('retail_alerts', { p_kos: kosId }).abortSignal(controller.signal).then(({ data, error }) => {
      if (controller.signal.aborted) return;
      if (error) setErr(errMsg(error));
      else setA(data);
    });
    return () => controller.abort();
  }, [kosId, ver]);
  if (err) return <div className="notice bad">{/retail_alerts/.test(err) ? 'Database sedang diperbarui. Coba lagi beberapa menit lagi.' : err}</div>;
  if (!a) return <Loading />;
  const isOwner = kos.owner_id === user?.id;
  const Sec = ({ title, list, children }) => list.length > 0 && <section className="panel"><h3>{title} ({list.length})</h3><div className="list">{children}</div></section>;

  return (
    <div className="stack">
      <PageHeader title="Pengingat toko" help={<PageHelp page="pengingat" />} />
      {alertCount(a) === 0 && !portal.length && !crmDue && <Empty title="Semua aman" text="Tidak ada stok minus atau menipis, pesanan terlambat, kasbon/utang jatuh tempo, transaksi offline, atau pesanan portal yang perlu dicek." />}
      {crmDue > 0 && <section className="panel"><CrmDue count={crmDue} /></section>}
      <RekapNotice kos={kos} />
      {!!a.stok_minus?.length && <div className="panel"><StockMinusList key={kosId} rows={a.stok_minus} canOpen={canArea(kos, 'stock')} /></div>}
      {a.offline?.length > 0 && <section className="panel"><h3>📶 Transaksi offline perlu dicek ({a.offline.length})</h3>
        <p className="small muted" style={{ margin: 0 }}>Penjualan saat internet putus yang terkirim dengan temuan (harga berubah, stok minus, diskon lewat batas) atau tidak bisa disimpan.</p>
        <Link href="/penjualan?tab=offline"><button style={{ width: '100%' }}>Periksa di Penjualan › Offline</button></Link></section>}
      <PortalInboxList rows={portal} />
      <Sec title="🔴 Stok habis" list={a.habis}>{a.habis.map((p) => <div className="li" key={p.id}><span>{p.name}</span><span className="chip bad">{angka(p.stock)} {p.unit}</span></div>)}</Sec>
      <Sec title="🟡 Stok menipis" list={a.menipis}>{a.menipis.map((p) => <div className="li" key={p.id}><span>{p.name}</span><span className="small">{angka(p.stock)} / min {angka(p.min)} {p.unit}</span></div>)}</Sec>
      {(a.habis.length > 0 || a.menipis.length > 0) && canArea(kos, 'stock') && <Link href="/belanja"><button className="primary" style={{ width: '100%' }}>Pesan / belanja barang</button></Link>}
      <Sec title="📦 Pesanan belum datang (lewat perkiraan)" list={a.pesanan}>{a.pesanan.map((b) => <div className="li" key={b.id}><span>{b.number} · {b.supplier || 'tanpa supplier'}</span><span className="small">perkiraan {tgl(b.expected)}</span></div>)}</Sec>
      <Sec title="💰 Kasbon pelanggan jatuh tempo" list={a.kasbon}>{a.kasbon.map((c) => (
        <div className="li" key={c.id}>
          <div className="main"><b className="small">{c.name}</b><span className="small muted">{rp(c.sisa)} · {due(c.due)}</span></div>
          {c.phone && <TransactionWhatsApp kind="sale" receivables={{kosId,contact:c.id}} phone={c.phone} text={`Halo ${c.name}, ini pengingat dari ${kos.name}. Sisa kasbon Anda ${rp(c.sisa)}, janji bayar ${tgl(c.due)}. Terima kasih.`} className="sm">Ingatkan WA</TransactionWhatsApp>}
        </div>
      ))}</Sec>
      <Sec title="🧾 Utang ke supplier jatuh tempo" list={a.utang}>{a.utang.map((c) => <div className="li" key={c.id}><span className="small"><b>{c.name}</b> · {rp(c.sisa)}</span><span className="small">{due(c.due)}</span></div>)}</Sec>
      {(a.kasbon.length > 0 || a.utang.length > 0) && <Link href="/kas"><button style={{ width: '100%' }}>Buka Kas & kasbon</button></Link>}
      {isOwner && kos.daily_digest !== undefined && (
        <section className="panel">
          <label className="row small" style={{ fontWeight: 700 }}><input type="checkbox" style={{ width: 22, minHeight: 22 }} checked={kos.daily_digest !== false}
            onChange={async (e) => { const v = e.target.checked; if (await run(() => supabase.from('kos').update({ daily_digest: v }).eq('id', kos.id), v ? 'Email pagi dinyalakan' : 'Email pagi dimatikan', errMsg)) loadKos(); }} />
            Kirim pengingat ini ke {user?.email} setiap pagi pukul 07.00 (Paket Dasar ke atas, hanya bila ada yang perlu ditindaklanjuti)</label>
        </section>
      )}
      <span className="small muted">Stok menipis memakai "peringatan stok minimum" di setiap barang. Kasbon & utang muncul 3 hari sebelum janji bayar / jatuh tempo.</span>
    </div>
  );
}
