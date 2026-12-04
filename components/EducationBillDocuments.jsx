'use client';

import {useState} from 'react';
import {rp,tgl} from '@/lib/format';
import {download} from '@/lib/zip';

export function BillDocument({bill,business,receipt}) {
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  return <>
    <button type="button" className="sm" disabled={busy} onClick={async()=>{
      setBusy(true);setError('');
      try {
        const {makePdf}=await import('@/lib/pdfExport');
        const number=receipt?.number||bill.number;
        const sheets=receipt?[{name:'Pembayaran',cols:['Tanggal','Metode','Akun','Nominal'],types:['d','t','t','r'],
          rows:[[receipt.date,receipt.method,receipt.account==='bank'?'Bank':'Kas',receipt.amount]]}]:[
          {name:'Rincian Biaya',cols:['Uraian','Nominal'],types:['t','r'],rows:bill.lines.map((l)=>[l.label,l.amount])},
          {name:'Ringkasan Tagihan',cols:['Rincian','Nominal'],types:['t','r'],
            rows:[['Jumlah tagihan',bill.amount],['Pembayaran diterima',bill.paid],['Sisa tagihan',bill.balance]]}];
        const pdf=await makePdf({document:true,title:(receipt?'Kuitansi':'Tagihan')+' '+number,business,
          subtitle:[bill.participant,bill.program,receipt?'Tagihan '+bill.number:bill.due?'Jatuh tempo '+tgl(bill.due):null].filter(Boolean).join(' · '),
          status:receipt?'Pembayaran diterima · '+rp(receipt.amount):bill.status,sheets});
        download(pdf,number+'.pdf');
      }catch{setError('Dokumen belum bisa diunduh. Coba lagi.');}finally{setBusy(false);}
    }}>{busy?'Menyiapkan PDF…':receipt?'Unduh Kuitansi':'Unduh Tagihan PDF'}</button>
    {error&&<small role="alert">{error}</small>}
  </>;
}
