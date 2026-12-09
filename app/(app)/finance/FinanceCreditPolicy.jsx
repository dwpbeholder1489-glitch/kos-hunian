'use client';

import {useEffect,useState} from 'react';
import Link from 'next/link';
import {canArea,moduleOn,pathAllowed} from '@/lib/business';
import {rp} from '@/lib/format';
import {supabase} from '@/lib/supabase';
import styles from './FinanceCreditPolicy.module.css';

const PAGE=25;
export function FinanceCreditPolicy({kos,kosId,branch,data,onView}){
  const [page,setPage]=useState(0);
  const [retry,setRetry]=useState(0);
  const [result,setResult]=useState(null);
  const locked=Boolean(kos?.locs?.locked);
  const scoped=Boolean(branch||data?.branch_id);
  const authorized=Boolean(kos&&kosId&&canArea(kos,'finance'));
  const supported=kos?.business_type==='retail'&&moduleOn(kos,'u_kredit')&&pathAllowed(kos,'/kontak');
  useEffect(()=>{
    if(!authorized||!supported||locked)return;
    const controller=new AbortController();
    async function read(){
      try{
        const offset=page*PAGE;
        const {data:rows,error}=await supabase.from('contacts')
          .select('id,name,credit_limit,terms_days').eq('kos_id',kosId)
          .eq('kind','pelanggan').is('archived_at',null)
          .order('name').order('id').range(offset,offset+PAGE).abortSignal(controller.signal);
        if(!controller.signal.aborted)setResult({kosId,page,retry,rows:rows||[],failed:Boolean(error)});
      }catch{
        if(!controller.signal.aborted)setResult({kosId,page,retry,rows:[],failed:true});
      }
    }
    read();
    return ()=>controller.abort();
  },[authorized,supported,locked,kosId,page,retry]);
  if(!authorized)return null;
  const current=result?.kosId===kosId&&result.page===page&&result.retry===retry?result:null;
  return <section className={styles.card} aria-labelledby="finance-credit-policy-title">
    <div className={styles.heading}>
      <div><span className={styles.kicker}>SYARAT PELANGGAN</span><h3 id="finance-credit-policy-title">Kebijakan Kredit</h3>
      <p>Periksa batas kredit dan tempo yang tersimpan untuk setiap pelanggan aktif.</p></div>
      <span className={styles.badge}>Tingkat bisnis</span>
    </div>
    {!supported?<p>Pengaturan batas kredit dan tempo tersedia di bisnis ritel yang mengaktifkan modul Kredit Pelanggan.</p>:locked?
      <p>Akses Anda terbatas pada satu lokasi. Kebijakan kredit berlaku untuk seluruh bisnis dan tidak ditampilkan di sini.</p>:<>
      {scoped&&<div className={styles.note}>Pilihan cabang atau periode laporan tidak mengubah syarat pelanggan ini. PRASARA menyimpannya pada kontak tingkat bisnis.</div>}
      {!current?<p role="status">Memuat syarat pelanggan…</p>:current.failed?
        <p role="alert">Syarat pelanggan tidak dapat dimuat. <button type="button" onClick={()=>setRetry(v=>v+1)}>Coba lagi</button></p>:
        !current.rows.length?<p>{page?'Tidak ada pelanggan di halaman ini.':'Belum ada pelanggan aktif.'}</p>:
        <div className={styles.scroll}><table>
          <thead><tr><th scope="col">Pelanggan</th><th scope="col">Batas Kredit</th><th scope="col">Tempo</th><th scope="col"><span className={styles.srOnly}>Aksi</span></th></tr></thead>
          <tbody>{current.rows.slice(0,PAGE).map(row=><tr key={row.id}>
            <th scope="row">{row.name}</th><td>{row.credit_limit==null?'Tanpa batas':rp(row.credit_limit)}</td>
            <td>{row.terms_days==null?'Belum diatur':`${row.terms_days} hari`}</td>
            <td><Link href={`/kontak?kontak=${encodeURIComponent(row.id)}`} aria-label={`Buka syarat kredit ${row.name}`}>Buka kontak</Link></td>
          </tr>)}</tbody></table></div>}
      {(page>0||current?.rows.length>PAGE)&&<nav className={styles.pager} aria-label="Halaman pelanggan"><button type="button" disabled={!page} onClick={()=>setPage(p=>p-1)}>Sebelumnya</button><span>Halaman {page+1}</span><button type="button" disabled={!current||current.rows.length<=PAGE} onClick={()=>setPage(p=>p+1)}>Berikutnya</button></nav>}
      <p>Untuk mengubah, buka kontak lalu pilih <strong>Syarat pelanggan (grosir)</strong>. Konfirmasi pesanan menghitung piutang, pesanan berjalan, dan nilai pesanan baru. Kredit di atas batas hanya dapat diteruskan oleh pengguna berizin pengaturan dan harus disertai alasan.</p>
    </>}
    {typeof onView==='function'&&<button className={styles.secondary} type="button" onClick={()=>onView('forecast')}>Lihat Forecast Kas</button>}
  </section>;
}
