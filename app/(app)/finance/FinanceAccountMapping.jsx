'use client';

import { useEffect, useMemo, useState } from 'react';
import {useNavigationState} from '@/components/NavigationBack';
import {COA_CLASSES,groupCoreAccounts} from '@/lib/finance-accounting-core.mjs';
import { canArea } from '@/lib/business';
import { supabase } from '@/lib/supabase';
import styles from './FinanceAccountMapping.module.css';

const TYPES=COA_CLASSES;
// Match fixed posting rules in acct_desired. Cash/bank rows are alternatives,
// not additional journal lines. Use tenant account names/codes from acct_accounts.
const PAY = [['Tunai','kas'],['Transfer','bank']];
const rules = [
  ['Penjualan selesai',[...PAY,['Kasbon','piutang'],['Pendapatan','penjualan'],['HPP','hpp'],['Pengurangan stok','persediaan']]],
  ['Retur penjualan',[...PAY,['Kasbon','piutang'],['Retur','retur_penjualan'],['Pembalikan HPP','hpp'],['Pemulihan stok','persediaan']]],
  ['Pembelian diterima (termasuk sebagian)',[...PAY,['Pembelian kredit','utang'],['Persediaan','persediaan']]],
  ['Penerimaan piutang',[['Kas','kas'],['Bank','bank'],['Pelunasan','piutang']]],
  ['Pembayaran utang',[['Kas','kas'],['Bank','bank'],['Pelunasan','utang']]],
  ['Stok awal & penyesuaian',[['Persediaan','persediaan'],['Lawan stok awal','saldo_awal'],['Lawan koreksi stok','selisih_persediaan']]],
  ['Pengeluaran',[['Kas','kas'],['Bank','bank'],['Operasional','beban_operasional'],['Modal/aset','aset_tetap'],['Lainnya','beban_lain']]],
  ['Pembayaran sewa terverifikasi',[...PAY,['Pendapatan sewa','pendapatan_sewa']]],
];

export function FinanceAccountMapping({kos,kosId,data,onOpenLedgerAccount}) {
  const [snapshot,setSnapshot]=useState(null);
  const [query,setQuery]=useNavigationState('accounting.coa.query','');
  const [type,setType]=useNavigationState('accounting.coa.type','');
  const [retry,setRetry]=useState(0);
  const authorized=!!kosId&&canArea(kos,'finance');
  useEffect(()=>{
    if(!authorized) return;
    const controller=new AbortController();
    async function load() {
      try {
        // COA metadata is business-wide. No balances, journal lines or posting calls.
        const {data:rows,error}=await supabase.from('acct_accounts')
          .select('id,code,name,type,sys_key,active').eq('kos_id',kosId).order('code')
          .limit(500).abortSignal(controller.signal);
        if(controller.signal.aborted) return;
        setSnapshot({kosId,retry,rows:rows||[],error:!!error});
      } catch {
        if(!controller.signal.aborted) setSnapshot({kosId,retry,rows:[],error:true});
      }
    }
    load();
    return ()=>controller.abort();
  },[authorized,kosId,retry]);
  const current=snapshot?.kosId===kosId&&snapshot.retry===retry?snapshot:null;
  const accounts=current?.rows;
  const groups=useMemo(()=>groupCoreAccounts(accounts||[],query,type),[accounts,query,type]);
  const mappings=useMemo(()=>{
    const active=new Map((accounts||[]).filter(a=>a.active&&a.sys_key).map(a=>[a.sys_key,a]));
    return rules.map(([title,targets])=>[title,targets.flatMap(([label,key])=>active.has(key)?[[label,active.get(key)]]:[])]).filter(([,targets])=>targets.length);
  },[accounts]);
  if(!authorized) return null;
  const advanced=data?.advanced===true;
  return <div className={styles.root}>
    <section className={styles.card} aria-labelledby="coa-heading">
      <div className={styles.head}><div><span className={styles.eyebrow}>REFERENSI PEMBUKUAN</span><h3 id="coa-heading">Bagan Akun (COA)</h3>
        <p>Kelompok dan akun berasal dari bagan yang sudah ada. Saldo per akun dibuka di Buku Besar sesuai cakupan saat ini.</p></div><span className={styles.badge}>Baca saja</span></div>
      <div className={styles.filters}>
        <input type="search" aria-label="Cari kode atau nama akun" placeholder="Cari kode atau nama akun…" value={query} onChange={e=>setQuery(e.target.value)}/>
        <select aria-label="Jenis akun" value={type} onChange={e=>setType(e.target.value)}><option value="">Semua jenis</option>{Object.entries(TYPES).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select>
      </div>
      {!current?<p role="status">Memuat bagan akun…</p>:current.error?<p role="alert">Bagan akun tidak dapat dimuat. <button type="button" onClick={()=>setRetry(v=>v+1)}>Coba lagi</button></p>:
       !accounts.length?<p>Belum ada akun yang tersedia untuk bisnis ini.</p>:
       !groups.length?<p>Tidak ada akun yang cocok dengan pencarian.</p>:
       <div className={styles.mapping}>{groups.map(g=><details key={g.key} open={Boolean(query||type)||undefined}>
        <summary>{g.label} <span className={styles.badge}>{g.accounts.length} akun</span></summary>
        <div className={styles.scroll}><table><thead><tr><th scope="col">Kode</th><th scope="col">Akun</th><th scope="col">Status</th></tr></thead><tbody>{g.accounts.map(a=><tr key={a.id}>
         <td>{a.code}</td><td>{advanced&&onOpenLedgerAccount?<button className={styles.accountLink} type="button" onClick={()=>onOpenLedgerAccount(a.code)}>{a.name} <span aria-hidden="true">›</span></button>:a.name}</td><td>{a.active?'Aktif':'Nonaktif'}</td>
        </tr>)}</tbody></table></div>
       </details>)}</div>}
      {accounts?.length===500&&<p>Menampilkan maksimal 500 akun.</p>}
    </section>
    <section className={styles.card} aria-labelledby="mapping-heading">
      <div className={styles.head}><div><h3 id="mapping-heading">Mapping Akun Otomatis</h3><p>Contoh aturan aktif yang dipakai mesin posting dan sudah memiliki akun terkait. Akun pembayaran mengikuti metode transaksi; tidak semua akun dipakai sekaligus.</p></div><span className={styles.badge}>Aturan sistem</span></div>
      {mappings.length>0&&<div className={styles.mapping}>{mappings.map(([title,targets])=><details key={title}><summary>{title}</summary><dl>{targets.map(([label,a])=><div key={label}><dt>{label}</dt><dd><strong>{a.code}</strong> · {a.name}</dd></div>)}</dl></details>)}</div>}
      <p>Aturan ini belum dapat diubah dari PRASARA. Tidak ada perubahan pada jurnal yang sudah diposting.</p>
    </section>
  </div>;
}
