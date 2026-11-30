'use client';
import { useEffect,useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import NavIcon from '@/components/NavIcon';
import { Sheet, toast } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { rp, tgl, errMsg } from '@/lib/format';
import { uid } from '@/lib/retail';
import { draftNumber, purchasePath, savePurchaseDraft } from './purchase-data';
import PurchaseExport from './PurchaseExport';
import styles from './drafts.module.css';

export default function PurchaseDrafts({kos,kosId,month,suppliers,supplierFilter,search,version}) {
  const router=useRouter();
  const [rows,setRows]=useState(null);
  const [error,setError]=useState('');
  const [revision,setRevision]=useState(0);
  const [action,setAction]=useState(null);
  const [exporting,setExporting]=useState(null);
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    const c=new AbortController();
    supabase.from('purchase_drafts').select('id,number,snapshot,revision,updated_at').eq('kos_id',kosId)
      .is('closed_at',null).order('updated_at',{ascending:false}).abortSignal(c.signal)
      .then(({data,error})=>{if(!c.signal.aborted){setRows(data);setError(error?errMsg(error):'');}});
    return()=>c.abort();
  },[kosId,version,revision]);

  const supplierOf=(row)=>suppliers.find(s=>s.id===row.snapshot.resume.supplier);
  const supplierName=(row)=>supplierOf(row)?.name || row.snapshot.resume.newSup || 'Tanpa supplier';
  const titleOf=(row)=>row.snapshot.resume.title || 'Belanja ' + supplierName(row);
  const visible=(rows||[]).filter(row=>(!supplierFilter||row.snapshot.resume.supplier===supplierFilter)&&
    [titleOf(row),draftNumber(row.number),supplierName(row)].join(' ').toLowerCase().includes(search.trim().toLowerCase()));
  async function duplicate(row){
    setBusy(true);
    try{
      const id=uid();
      await savePurchaseDraft(kosId,id,0,{...row.snapshot,request:null,requestNo:null,resume:{...row.snapshot.resume,
        txId:null,title:((row.snapshot.resume.title || 'Belanja') + ' (salinan)').slice(0,80)}});
      setAction(null);
      router.push(purchasePath({month,saved:id}));
    }catch(error){toast(errMsg(error));}
    finally{setBusy(false);}
  }
  async function remove(row){
    if(!window.confirm('Hapus draf pembelian ini?'))return;
    setBusy(true);
    try{
      const {error}=await supabase.rpc('purchase_draft_delete',{p_kos:kosId,p_id:row.id,p_revision:row.revision});
      if(error) throw error;
      setAction(null);setRows(current=>current.filter(x=>x.id!==row.id));toast('Draf dihapus');
    }catch(error){toast(errMsg(error));setRevision(n=>n+1);}
    finally{setBusy(false);}
  }
  return <section className={styles.drafts} aria-label="Draf pembelian">
    <header><h2>Draf Pembelian {rows?.length>0 && <span className="chip gold">{rows.length}</span>}</h2>
      <Link href={purchasePath({month,order:true})}>+ Pembelian</Link></header>
    {error?<p role="alert">{error} <button type="button" onClick={()=>setRevision(n=>n+1)}>Coba lagi</button></p>
      :!rows?<p>Memuat draf…</p>:!visible.length?<p className="muted">{rows.length?'Tidak ada draf yang cocok.':'Belum ada draf pembelian.'}</p>:<>
      <div className={styles.draftTableHead} aria-hidden="true"><span>No. Referensi</span><span>Supplier</span><span>Tanggal</span><span>Jumlah Item</span><span>Total</span><span>Aksi</span></div>
      {visible.map(row=><article className={styles.draftRow} key={row.id}>
        <Link href={purchasePath({month,saved:row.id})} className={styles.draftTitle}><span className="chip gold">Draf</span><b>{titleOf(row)}</b><small>{draftNumber(row.number)}</small></Link>
        <span className={styles.draftSupplier}>{supplierName(row)}</span>
        <span className={styles.draftDate}><small>Diperbarui</small>{tgl(row.updated_at.slice(0,10))}</span>
        <span className={styles.draftQty}>{row.snapshot.resume.lines.length} item</span><b className={styles.draftTotal}>{rp(row.snapshot.estimate)}</b>
        <div className={styles.draftActions}>
          <Link aria-label={'Lanjutkan '+titleOf(row)} href={purchasePath({month,saved:row.id})}><NavIcon name="next" size={17}/></Link>
          <button type="button" aria-label={'Ekspor '+titleOf(row)} disabled={!row.snapshot.exportLines?.length} onClick={()=>setExporting(row)}><NavIcon name="share" size={18}/></button>
          <button type="button" aria-label={'Aksi '+titleOf(row)} onClick={()=>setAction(row)}><NavIcon name="more" size={18}/></button>
        </div></article>)}</>}
    {action && <Sheet title="Pilih Aksi" subtitle={titleOf(action)} onClose={()=>{if(!busy)setAction(null);}}>
      <div className={styles.menu}><Link href={purchasePath({month,saved:action.id})}>Lanjutkan Draf</Link>
        <button type="button" disabled={busy} onClick={()=>duplicate(action)}>Duplikat Draf</button>
        <button type="button" disabled={busy||!action.snapshot.exportLines?.length} onClick={()=>{setExporting(action);setAction(null);}}>Ekspor / Bagikan Catatan</button>
        <button type="button" disabled={busy} className="danger" onClick={()=>remove(action)}>Hapus Draf</button></div>
    </Sheet>}
    {exporting && <PurchaseExport kos={kos} draft={exporting} supplier={supplierOf(exporting)} onClose={()=>setExporting(null)}/>}
  </section>;
}
