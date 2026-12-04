'use client';

import {useParams} from 'next/navigation';
import {useEffect,useState} from 'react';
import {supabase} from '@/lib/supabase';
import {tgl} from '@/lib/format';

export default function CertificateVerification() {
  const {token}=useParams();
  const [result,setResult]=useState(null);
  useEffect(()=>{
    let current=true;
    if(!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(token||'')){setResult({data:null});return;}
    supabase.rpc('edu_graduation_verify',{p_token:token}).then((response)=>{if(current)setResult(response);});
    return ()=>{current=false;};
  },[token]);
  const cert=result?.data;
  return <main className="stack" style={{maxWidth:640,margin:'0 auto',padding:'24px 16px'}}>
    <header className="panel"><small>PRASARA</small><h1>Verifikasi Sertifikat</h1></header>
    <section className="panel">
      {!result?<p>Memeriksa sertifikat…</p>:result.error?<p role="alert">Verifikasi tidak dapat dimuat. Coba lagi.</p>:!cert?<p role="status">Sertifikat tidak ditemukan atau tidak tersedia.</p>:<>
        <span className="chip good" role="status">Sertifikat terverifikasi</span>
        <h2>{cert.program}</h2>
        <dl className="kv">
          <dt>Nomor</dt><dd>{cert.number}</dd>
          <dt>Jenis</dt><dd>{cert.kind}</dd>
          <dt>Penerbit</dt><dd>{cert.business}</dd>
          <dt>Penerima</dt><dd>{cert.recipient}</dd>
          <dt>Tanggal kelulusan</dt><dd>{tgl(cert.date)}</dd>
        </dl>
        <p className="small muted">Nama penerima disamarkan di halaman verifikasi. Sertifikat diterbitkan oleh bisnis yang tercantum.</p>
      </>}
    </section>
  </main>;
}
