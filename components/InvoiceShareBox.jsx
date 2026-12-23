'use client';
import {useState} from 'react';
import {useKos} from '@/components/KosProvider';
import {supabase} from '@/lib/supabase';
import {run,Field} from '@/components/ui';
import {angka,rp,parseRp,errMsg} from '@/lib/format';
import {equalShares,invoicePeople,payerAmounts} from '@/lib/sharedOccupancy';
export default function InvoiceShareBox({d,inv,onChange}) {
  const {bump}=useKos();
  const shares=d.sharesByInvoice.get(inv.id)||[];
  const people=invoicePeople(inv,d.companionsByLease.get(inv.lease_id)||[],shares);
  const paid=payerAmounts(d.payments,inv);
  const [edit,setEdit]=useState(false),[values,setValues]=useState({}),[busy,setBusy]=useState(false);
  if(!d.multiReady||inv.kind!=='sewa'||(people.length<2&&!shares.length))return null;
  const sum=Object.values(values).reduce((n,a)=>n+(parseRp(a)||0),0);
  function begin(){
    const base=shares.length?shares:equalShares(inv.amount,people);
    setValues(Object.fromEntries(people.map(id=>[id,angka(base.find(s=>s.occupant_id===id)?.amount||0)])));
    setEdit(true);
  }
  function equal(){setValues(Object.fromEntries(equalShares(inv.amount,people).map(s=>[s.occupant_id,angka(s.amount)])))}
  async function save(){
    if(sum!==inv.amount)return;
    setBusy(true);
    const rows=people.map(id=>({occupant_id:id,amount:parseRp(values[id])||0}));
    const ok=await run(()=>supabase.rpc('invoice_share_set',{p_invoice:inv.id,p_shares:rows}),'Pembagian disimpan; total tagihan tetap sama.',errMsg);
    setBusy(false);
    if(ok){setEdit(false);onChange?.(rows);bump();}
  }
  async function clear(){
    if(!confirm('Hapus pembagian nominal saja? Pembayaran dan tagihan tetap tersimpan.'))return;
    setBusy(true);
    const ok=await run(()=>supabase.rpc('invoice_share_clear',{p_invoice:inv.id}),'Pembagian dihapus. Pembayaran tetap tercatat.',errMsg);
    setBusy(false);
    if(ok){setEdit(false);onChange?.([]);bump();}
  }
  return <section className="panel stack" style={{gap:10}}>
    <b>Pembayaran bersama</b>
    <small className="muted">Satu tagihan {rp(inv.amount)}. Catat pembayaran dari setiap penghuni secara terpisah.</small>
    {shares.length>0&&<div className="list">{shares.map(s=>{
      const p=paid.get(s.occupant_id)||{paid:0,pending:0}; const remainder=Math.max(0,Number(s.amount)-p.paid);
      return <div className="li" key={s.occupant_id}><div className="main"><b>{d.occName(s.occupant_id)}</b><small>Bagian {rp(s.amount)} · Terbayar {rp(p.paid)}{p.pending>0?' · Verifikasi '+rp(p.pending):''}</small></div><strong>{inv.outstanding<=0?'Kamar lunas':`Sisa porsi ${rp(remainder)}`}</strong></div>;
    })}</div>}
    {shares.length>0&&inv.outstanding>0&&<small className="muted">Porsi adalah kesepakatan, pembayaran lebih dari satu porsi boleh menutup sisa tagihan kamar. Status tagihan mengikuti total dana yang terverifikasi.</small>}
    {inv.status!=='batal'&&inv.outstanding>0&&(edit?<div className="stack" style={{gap:8}}>
      <button className="sm" onClick={equal}>Bagi rata</button>
      {people.map(id=><Field key={id} label={d.occName(id)}><input inputMode="numeric" value={values[id]??''} onChange={e=>setValues(v=>({...v,[id]:e.target.value}))}/></Field>)}
      <div className="row"><b>Total {rp(sum)}</b><small>{sum===inv.amount?'Sesuai tagihan':'Harus '+rp(inv.amount)}</small></div>
      <div className="row"><button onClick={()=>setEdit(false)}>Batal</button><button className="primary" disabled={busy||sum!==inv.amount||people.some(id=>!(parseRp(values[id])>=0))} onClick={save}>{busy?'Menyimpan…':'Simpan pembagian'}</button></div>
    </div>:<div className="row"><button className="sm primary" onClick={begin}>{shares.length?'Ubah pembagian':'Bagi tagihan'}</button>{shares.length>0&&<button className="sm" disabled={busy} onClick={clear}>Hapus pembagian</button>}</div>)}
  </section>;
}
