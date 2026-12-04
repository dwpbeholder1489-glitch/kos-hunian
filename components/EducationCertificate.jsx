'use client';
import {useState} from 'react';
import {qrMatrix} from '@/lib/qr';
import {tgl} from '@/lib/format';
import {logoUrl} from '@/lib/logo';
import {certificateColors,downloadCertificate,verifyUrl} from '@/lib/certificatePdf';
import styles from './EducationCertificate.module.css';

export function CertificatePreview({item}) {
  const token=item.token;
  const matrix=token&&typeof window!=='undefined'?qrMatrix(verifyUrl(token)):null;
  return <figure className={styles.certificate} style={{'--cert':certificateColors[item.theme]||certificateColors.green}}>
    {logoUrl(item.logo_path)&&<img src={logoUrl(item.logo_path)} alt="Logo bisnis" className={styles.logo}/>}
    <strong>{item.business}</strong>
    <h2>Sertifikat</h2>
    <span>{item.kind}</span>
    <small>Diberikan kepada</small>
    <h3>{item.name}</h3>
    <b>{item.program}</b>
    <small>{item.number||'Nomor dibuat saat penerbitan'}{item.date?' · '+tgl(item.date):''}</small>
    <div className={styles.foot}>
      <div className={styles.sign}><em>{item.signer||'Nama penandatangan'}</em><small>{item.signer_role||'Penandatangan'}</small></div>
      {matrix&&<a href={verifyUrl(token)} rel="noreferrer" target="_blank" aria-label="Buka verifikasi sertifikat">
        <svg role="img" aria-label="Kode QR verifikasi" width="76" height="76" viewBox={`-4 -4 ${matrix.length+8} ${matrix.length+8}`} shapeRendering="crispEdges">
          <rect x="-4" y="-4" width={matrix.length+8} height={matrix.length+8} fill="white"/>
          <path d={matrix.map((row,y)=>row.map((on,x)=>on?`M${x} ${y}h1v1h-1z`:'').join('')).join('')}/>
        </svg>
      </a>}
    </div>
  </figure>;
}

export function CertificateActions({item}) {
  const [busy,setBusy]=useState(false);
  const [text,setText]=useState('');
  return <div className={styles.actions}>
    <button type="button" className="primary" disabled={busy} onClick={async()=>{
      setBusy(true);setText('');
      try{await downloadCertificate(item);}catch{setText('PDF belum dapat diunduh. Coba lagi.');}finally{setBusy(false);}
    }}>{busy?'Menyiapkan PDF…':'Unduh PDF'}</button>
    <button type="button" onClick={async()=>{
      const url=verifyUrl(item.token);
      try {
        if(navigator.share)await navigator.share({title:'Verifikasi '+item.number,url});
        else {await navigator.clipboard.writeText(url);setText('Tautan verifikasi disalin.');}
      } catch(error){if(error.name!=='AbortError')setText(url);}
    }}>Bagikan Verifikasi</button>
    {text&&<small role="status">{text}</small>}
  </div>;
}
