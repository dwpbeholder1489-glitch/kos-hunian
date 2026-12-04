'use client';
import {useEffect,useState} from 'react';
import {supabase} from '@/lib/supabase';
import {rp,tgl} from '@/lib/format';
import {BillDocument} from '@/components/EducationBillDocuments';

export default function ParticipantBills({token,onPaymentHelp}) {
  const [result,setResult]=useState(null);
  useEffect(()=>{
    let current=true;
    supabase.rpc('edu_bill_portal',{p_token:token}).then((r)=>{if(current)setResult(r);});
    return ()=>{current=false;};
  },[token]);
  if(!result)return null;
  return <section className="panel stack">
    <h2>Tagihan & Pembayaran</h2>
    {result.error?<p role="alert">Tagihan belum dapat dimuat.</p>:!result.data.length?<p>Belum ada tagihan yang diterbitkan.</p>:
      result.data.map((b)=><details key={b.id} style={{borderBottom:'1px solid var(--line)',padding:'8px 0'}}>
        <summary><b>{b.number}</b> · {b.status} · {rp(b.balance)} tersisa</summary>
        <p>{b.kind}{b.program?' · '+b.program:''}{b.due?' · Jatuh tempo '+tgl(b.due):''}</p>
        {!!b.methods.length&&<p>Metode pembayaran · {b.methods.join(', ')}</p>}
        <dl className="kv">{b.lines.map((line,i)=><div key={i} style={{display:'contents'}}><dt>{line.label}</dt><dd>{rp(line.amount)}</dd></div>)}
          <dt>Pembayaran diterima</dt><dd>{rp(b.paid)}</dd><dt>Sisa tagihan</dt><dd>{rp(b.balance)}</dd></dl>
        <BillDocument bill={b} business={b.business}/>
        {b.balance>0&&onPaymentHelp&&<button type="button" onClick={()=>onPaymentHelp(b.number)}>Instruksi atau bukti pembayaran</button>}
        {b.receipts.map((p)=><div className="row between" key={p.id}><span>{tgl(p.date)} · {p.method} · {rp(p.amount)}</span>
          <BillDocument bill={b} business={b.business} receipt={p}/></div>)}
      </details>)}
  </section>;
}
