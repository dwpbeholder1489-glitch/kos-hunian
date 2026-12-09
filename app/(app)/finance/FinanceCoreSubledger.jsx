'use client';

import {useEffect,useState} from 'react';
import {supabase} from '@/lib/supabase';
import {today,tgl} from '@/lib/format';
import {knownNumber as n} from '@/lib/finance-workspace.mjs';
import s from './FinanceAccountingCenter.module.css';

const cfg=process.env.NEXT_PUBLIC_PRASARA_CORE_SUBLEDGER==='1';
const format=new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',minimumFractionDigits:0,maximumFractionDigits:2});
const money=v=>n(v)===null?'—':format.format(n(v));
const statuses={
 matched_total:'Saldo kontrol cocok dengan bukti yang diuji',
 difference:'Ada selisih antara buku pembantu dan buku besar',
 incomplete:'Bukti belum lengkap; saldo belum dapat dinyatakan cocok',
 no_evidence:'Belum ada bukti saldo untuk dibandingkan',
 branch_unavailable:'Pemeriksaan belum didukung per cabang',
 historical_unavailable:'Pemeriksaan hanya tersedia untuk posisi hari ini',
 scope_unavailable:'Pemeriksaan baru tersedia untuk piutang dan utang dagang ritel',
};

export default function FinanceCoreSubledger({kosId,branch,to,revision,open}){
 const [state,set]=useState(null),[retry,refresh]=useState(0);
 const isToday=to===today();
 const active=cfg&&Boolean(kosId)&&isToday&&!branch;
 const key=JSON.stringify([kosId,to,branch,revision,retry]);
 useEffect(()=>{
  if(!active)return;
  const ctrl=new AbortController();
  supabase.rpc('finance_accounting_subledger',{p_kos:kosId,p_asof:to,p_branch:null}).abortSignal(ctrl.signal)
   .then(({data,error})=>{if(!ctrl.signal.aborted)set({key,data,error:Boolean(error)});})
   .catch(()=>{if(!ctrl.signal.aborted)set({key,error:true});});
  return ()=>ctrl.abort();
 },[active,key,kosId,to]);
 const snap=state?.key===key?state:null;
 return <section className={s.panel}><h3>Buku Pembantu Piutang & Utang</h3>
  <p>Telusuri piutang pelanggan dan utang supplier melalui modul yang sudah ada. Umur tagihan hanya tersedia pada tanggal yang didukung sumber.</p>
  <div className={s.actions}><button type="button" onClick={()=>open('receivable')}>Buka Piutang</button><button type="button" onClick={()=>open('payable')}>Buka Utang</button></div>
  {cfg&&!active&&<p className={s.notice}>Pilih tanggal akhir hari ini dan seluruh cabang untuk memeriksa saldo dagang. Posisi historis tidak disamakan dengan posisi hari ini.</p>}
  {active&&(!snap?<p role="status">Memeriksa saldo buku pembantu…</p>:snap.error?<p role="alert">Pemeriksaan belum tersedia. <button type="button" onClick={()=>refresh(x=>x+1)}>Coba lagi</button></p>:<>
   <h4>Rekonsiliasi akun kontrol · {tgl(snap.data?.asof)}</h4>
   {[['ar','Piutang dagang'],['ap','Utang dagang']].map(([id,label])=>{
    const r=snap.data?.[id];
    return <div key={id} className={s.notice}><strong>{label}</strong><p>{statuses[r?.status]??'Status belum tersedia'}</p>
     {n(r?.subledger_balance)!==null&&<p>Buku pembantu {money(r.subledger_balance)} · Buku besar {money(r.gl_balance)} · Selisih {money(r.difference)}</p>}
     {n(r?.source_gaps)>0&&<p>{r.source_gaps} sumber tidak cocok atau belum terverifikasi.</p>}
    </div>;
   })}
  </>)}
 </section>;
}
