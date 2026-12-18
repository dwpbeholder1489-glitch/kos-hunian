'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useKos } from '@/components/KosProvider';
import { Empty, Loading, Tile } from '@/components/ui';
import { can } from '@/lib/admin';
import { angka, rp, tgl } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import styles from '../master.module.css';

export default function PlatformRevenue() {
  const { adminMe } = useKos();
  const allowed = can(adminMe,'finance.view') && can(adminMe,'payments.view');
  const [days,setDays] = useState(30);
  const [attempt,setAttempt] = useState(0);
  const [view,setView] = useState(null);
  const key = JSON.stringify([adminMe?.email, days, attempt]);
  useEffect(() => {
    if (!allowed) return;
    let active = true;
    supabase.rpc('admin_revenue_summary',{p_days:days}).then(({data,error}) => {
      if (active) setView({key,data,failed:Boolean(error) || !data});
    }).catch(() => { if (active) setView({key,failed:true}); });
    return () => { active = false; };
  },[allowed,days,key]);
  if (!allowed) return <Empty title="Tidak punya izin melihat pendapatan platform" />;
  const current = view?.key === key ? view : null;
  const r = current?.data;
  return (
    <div className="stack">
      <h2>Pendapatan Langganan</h2>
      <p className="small muted">Khusus langganan PRASARA. Tidak mengambil transaksi atau laporan bisnis pelanggan.</p>
      <div className="row between"><label>Periode penerimaan <select value={days} onChange={e=>setDays(Number(e.target.value))}>
        {[7,30,90].map(d=><option key={d} value={d}>{d} hari terakhir</option>)}
      </select></label><Link href="/admin/langganan">Buka penagihan & rekonsiliasi ›</Link></div>
      {!current ? <Loading /> : current.failed ? (
        <div role="alert" className="notice bad">Ringkasan belum bisa dimuat. <button onClick={()=>setAttempt(a=>a+1)}>Coba lagi</button></div>
      ) : <>
        <p className="small muted">{tgl(r.date_from)} sampai {tgl(r.date_through)} · WIB</p>
        <div className={styles.metrics}>
          <Tile label="Pembayaran tercatat" value={rp(r.paid_amount)} sub={angka(r.paid_count)+' tagihan cocok'} />
          <Tile label="Butuh pemeriksaan" value={angka(r.review_count)} sub="Tidak masuk total pembayaran" />
        </div>
        <section className="panel">
          <h3>Tagihan terbuka saat ini</h3>
          <div className="list">
            <div className="li"><span>Menunggu ({angka(r.pending.count)})</span><b>{rp(r.pending.amount)}</b></div>
            <div className="li"><span>Lewat jatuh tempo ({angka(r.pending.overdue_count)})</span><b>{rp(r.pending.overdue_amount)}</b></div>
          </div>
          <p className="small muted">Mencakup semua periode. Lewat jatuh tempo sudah termasuk dalam total menunggu, dan bukan pendapatan.</p>
        </section>
        <section className="panel"><h3>Pembayaran per paket</h3>
          {r.by_plan.length === 0 ? <Empty title="Belum ada pembayaran yang cocok pada periode ini" /> :
            <div className="list">{r.by_plan.map(p=><div className="li" key={p.plan}>
              <span>{p.name} · {angka(p.invoices)} tagihan</span><b>{rp(p.amount)}</b>
            </div>)}</div>}
          <p className="small muted">Hanya satu pembayaran berstatus lunas yang cocok dengan tagihan disetujui, nominal, dan mata uang. Ini bukan saldo bank, MRR, atau laba.</p>
        </section>
      </>}
    </div>
  );
}
