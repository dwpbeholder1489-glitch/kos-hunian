'use client';
// Catat pembayaran satu tagihan (tunai/transfer/e-wallet, atau potong deposit) — dipakai Tagihan, Penghuni, Kamar.
import { useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useKos } from '@/components/KosProvider';
import { Sheet, Field, run, toast } from '@/components/ui';
import { rp, today, parseRp, angka, invTitle, METHOD, errMsg } from '@/lib/format';
import { printVerifiedPayment } from '@/lib/print-payment';
import { uid } from '@/lib/retail';
import InvoiceShareBox from '@/components/InvoiceShareBox';
import {invoicePeople,payerAmounts} from '@/lib/sharedOccupancy';

export default function PaySheet({ d, inv, onClose }) {
  const { kos, bump } = useKos();
  const [amt, setAmt] = useState(()=>{
    if(!inv)return '';
    const ownShare=d.sharesByInvoice?.get(inv.id)?.find(s=>s.occupant_id===inv.occupant_id);
    const own=ownShare&&payerAmounts(d.payments,inv).get(inv.occupant_id);
    return angka(ownShare?Math.max(0,Math.min(inv.outstanding-inv.pending,Number(ownShare.amount)-(own?.paid||0)-(own?.pending||0))):inv.outstanding);
  });
  const [date, setDate] = useState(today());
  const [method, setMethod] = useState('tunai');
  const [ref, setRef] = useState('');
  const [notes, setNotes] = useState('');
  const [verified, setVerified] = useState(true);
  const [busy, setBusy] = useState(false);
  const [payer,setPayer]=useState(inv?.occupant_id||'');
  const [shareDraft,setShareDraft]=useState(null);
  const [opId] = useState(uid); // satu kali kirim walau tombol ditekan dua kali
  if (!inv) return null;
  const dep = d.depByLease?.get(inv.lease_id) || 0; // saldo deposit penghuni (bisa dipotong untuk tagihan ini)
  const shares=shareDraft??(d.sharesByInvoice?.get(inv.id)||[]);
  const people=d.multiReady?invoicePeople(inv,d.companionsByLease.get(inv.lease_id)||[],shares):[inv.occupant_id];
  function choosePayer(id,rows=shares){
    setPayer(id);
    const share=rows.find(x=>x.occupant_id===id);
    if(share){const own=payerAmounts(d.payments,inv).get(id)||{paid:0,pending:0};setAmt(angka(Math.max(0,Math.min(inv.outstanding-inv.pending,Number(share.amount)-own.paid-own.pending))));}
  }
  const methods = Object.entries(METHOD).filter(([k]) => k !== 'deposit' || dep > 0);
  async function save() {
    const a = parseRp(amt);
    if (!(a > 0)) return run(() => { throw new Error('Isi jumlah pembayaran.'); });
    if (method === 'deposit') {
      if (a > Math.min(dep, inv.outstanding)) return run(() => { throw new Error(`Maksimal ${rp(Math.min(dep, inv.outstanding))} (saldo deposit ${rp(dep)}, sisa tagihan ${rp(inv.outstanding)}).`); });
      if (!confirm(`Potong ${rp(a)} dari deposit ${d.occName(inv.occupant_id)}? Sisa deposit menjadi ${rp(dep - a)}.`)) return;
      setBusy(true);
      const ok2 = await run(() => supabase.rpc('deposit_add', { p_id: opId, p_lease: inv.lease_id, p_kind: 'potong', p_amount: a, p_date: date, p_account: null, p_reason: notes.trim() || null, p_invoice: inv.id }), 'Dibayar dari deposit', errMsg);
      setBusy(false);
      if (ok2) { bump(); onClose(); }
      return;
    }
    if (a > inv.outstanding + 0.5 && !confirm(`Jumlah melebihi sisa tagihan (${rp(inv.outstanding)}). Tetap simpan?`)) return;
    setBusy(true);
    const payment = {
      id: opId, invoice_id: inv.id, kos_id: inv.kos_id, amount: a, paid_at: date, method, ref: ref.trim() || null, notes: notes.trim() || null,
      ...(d.multiReady && people.length>1 ? {payer_occupant_id:payer} : {}),
      status: verified ? 'terverifikasi' : 'menunggu', verified_at: verified ? new Date().toISOString() : null,
    };
    const ok = await run(() => supabase.from('payments').insert(payment), 'Pembayaran dicatat', errMsg);
    setBusy(false);
    if (ok) {
      if (verified) printVerifiedPayment(kos, d, payment, (error) =>
        toast('Pembayaran tersimpan. Cetak otomatis gagal: ' + errMsg(error) + ' Buka kwitansi untuk mencetak ulang.'));
      bump();
      onClose();
    }
  }
  return (
    <Sheet title={`Bayar · ${d.occName(inv.occupant_id)}`} onClose={onClose}
      footer={<button className="cta" onClick={save} disabled={busy}>{busy ? 'Menyimpan…' : (verified || method==='deposit') && parseRp(amt) >= inv.outstanding ? `Simpan · tagihan lunas` : 'Simpan pembayaran'}</button>}>
      <p className="small muted" style={{ margin: 0 }}>{invTitle(inv)} · sisa {rp(inv.outstanding)}</p>
      <InvoiceShareBox d={d} inv={inv} onChange={rows=>{setShareDraft(rows);choosePayer(payer,rows);}} />
      {people.length>1&&method!=='deposit'&&<Field label="Dibayar oleh"><select value={payer} onChange={e=>choosePayer(e.target.value)}>{people.map(id=><option key={id} value={id}>{d.occName(id)}</option>)}</select></Field>}
      <span className="small">{people.length>1?'Masukkan jumlah yang benar-benar dibayar orang ini. Pembayaran berikutnya dicatat terpisah.':'Jumlah sudah terisi sisa tagihan. Bayar sebagian? Ubah jumlahnya.'}</span>
      <div className="row">
        <Field label="Jumlah"><input inputMode="numeric" value={amt} onChange={(e) => setAmt(e.target.value)} /></Field>
        <Field label="Tanggal bayar"><input type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value)} /></Field>
      </div>
      <div className="row">
        <Field label="Metode"><select value={method} onChange={(e) => setMethod(e.target.value)}>{methods.map(([k, l]) => <option key={k} value={k}>{k === 'deposit' ? `${l} (saldo ${rp(dep)})` : l}</option>)}</select></Field>
        <Field label="No. referensi (opsional)"><input value={ref} onChange={(e) => setRef(e.target.value)} /></Field>
      </div>
      <Field label="Catatan (opsional)"><input value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      {method === 'deposit' ? <p className="small muted" style={{ margin: 0 }}>Tidak ada uang masuk baru: tagihan dilunasi dari deposit yang sudah dipegang. Batalkan lewat Penghuni › Deposit bila salah.</p>
        : <label className="row small" style={{ fontWeight: 700 }}><input type="checkbox" style={{ width: 22, minHeight: 22 }} checked={verified} onChange={(e) => setVerified(e.target.checked)} /> Uang sudah saya terima (langsung terverifikasi)</label>}
    </Sheet>
  );
}
