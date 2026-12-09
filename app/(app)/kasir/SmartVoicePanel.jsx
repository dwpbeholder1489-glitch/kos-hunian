'use client';
import { useBackLayer } from '@/components/NavigationBack';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import ListThumb from '@/components/media/ListThumb';
import { angka, parseRp, rp } from '@/lib/format';
import css from './smart-voice.module.css';

const icons = {
  mic: <><rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0m-7 7v3m-3 0h6"/></>,
  clock:<><path d="M3 12a9 9 0 1 1 3 6m-3-6V6m0 6h6m3-5v5l4 2"/></>,
  check:<path d="m5 12 4 4L19 6"/>, close:<path d="m6 6 12 12M18 6 6 18"/>,
  down:<path d="m6 9 6 6 6-6"/>, arrow:<path d="M3 12h17m-6-6 6 6-6 6"/>,
  cart:<><path d="M2 3h3l3 12h11l3-9H6"/><circle cx="9" cy="20" r="1"/><circle cx="18" cy="20" r="1"/></>,
  box:<><path d="m12 3 9 5v9l-9 5-9-5V8zm0 10 9-5m-9 5L3 8m9 5v9"/></>,
  pencil:<path d="m4 16-1 5 5-1L20 8l-4-4Zm10-10 4 4"/>,
  sparkle:<><path d="M10 3c0 5-2 7-7 7 5 0 7 2 7 7 0-5 2-7 7-7-5 0-7-2-7-7Zm9 11v6m-3-3h6"/></>,
  stop:<rect x="7" y="7" width="10" height="10" rx="2"/>,
};
function Icon({n,size=20}) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">{icons[n]}</svg>;
}
function Wave({reverse=false}) {
  return <span aria-hidden="true" className={css.wave}>{(reverse ? [3,6,10,16,27,16,10,6,3].reverse() : [3,6,10,8,16,27,16,10,6]).map((h,i)=><i key={i} style={{'--h':h+'px','--i':i}} />)}</span>;
}
function Photo({product,thumbs,size=70}) {
  return <span className={css.photo} style={{width:size,height:size}}>{thumbs?.[product?.id] ? <ListThumb path={thumbs[product.id]} size={size} radius={10} /> : <Icon n="box" size={size/2.4} />}</span>;
}
const nice = value => angka(Number.isFinite(Number(value)) ? Number(value) : 0);
const stockOf = (p,u) => Math.floor((Number(p.stock||0)-Number(p.reserved||0)-Number(p.held||0))/Math.max(.001,Number(u.qty)||1)*1000)/1000;

export default function SmartVoicePanel({
  listening=false,supported=true,autoCorrection=true,transcript,notice,history=[],found,review,cartSummary={},thumbs,units=[],priceOf,
  onToggleListen,onClose,onSwitchScan,onFinish,onManualSearch,onText,onPick,onQty,onUnit,onPrice,onAddMore,onUndo,canUndo=true,
}) {
  useBackLayer(onClose);
  const [tab,setTab] = useState('voice');
  const [manual,setManual] = useState(false);
  const [draft,setDraft] = useState('');
  const [tips,setTips] = useState(true);
  const [price,setPrice] = useState(null);
  const [showUndo,setShowUndo] = useState(true);
  const panel=useRef(null), close=useRef(null), closeAction=useRef(onClose);
  closeAction.current=onClose;
  useEffect(()=>{
    const previous=document.activeElement, old=document.body.style.overflow;
    document.body.style.overflow='hidden';
    close.current?.focus({preventScroll:true});
    const keys=e=>{
      if(e.key==='Escape'){e.preventDefault();e.stopPropagation();closeAction.current?.();}
      if(e.key==='Tab'){
        const items=[...panel.current?.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), [href]')||[]].filter(el=>el.getClientRects().length);
        if(!items.length) return;
        if(e.shiftKey&&(document.activeElement===items[0]||!panel.current?.contains(document.activeElement))){e.preventDefault();items.at(-1).focus();}
        else if(!e.shiftKey&&(document.activeElement===items.at(-1)||!panel.current?.contains(document.activeElement))){e.preventDefault();items[0].focus();}
      }
    };
    document.addEventListener('keydown',keys);
    return ()=>{document.removeEventListener('keydown',keys);document.body.style.overflow=old;if(previous?.isConnected) previous.focus({preventScroll:true});};
  },[]);
  useEffect(()=>{setPrice(null);setShowUndo(true);},[found?.line?.key,found?.line?.qty,found?.line?.price]);
  const product=found?.product, unit=found?.unit,line=found?.line;
  const group=product ? units.filter(u=>u.product_id===product.id) : [];
  const foundValid=Boolean(product&&unit&&line);
  const historyRows=(all=false)=> (all ? history : history.slice(0,2)).map((entry,i)=><li key={entry.id??i}>
    <span className={css.smallIcon}><Icon n="mic" size={16}/></span>
    <div><strong>{entry.text ? '“'+entry.text+'”' : entry.label}</strong><small>{[entry.label, entry.qty && entry.unit ? nice(entry.qty)+' '+entry.unit : '', Number.isFinite(Number(entry.price)) && entry.price!==null && entry.price!==undefined ? rp(entry.price) : ''].filter(Boolean).join(' · ')}</small></div>
    {entry.qty && entry.unit ? <span className={css.pill}>{nice(entry.qty)} {entry.unit}</span> : null}
  </li>);
  if(typeof document==='undefined') return null;
  return createPortal(<div className={css.overlay} onMouseDown={e=>{if(e.target===e.currentTarget) onClose?.();}} data-scan-screen data-smart-voice data-keyboard-screen>
    <section className={css.panel} ref={panel} role="dialog" aria-modal="true" aria-labelledby="smart-voice-title">
      <div className={css.grip} aria-hidden="true"/>
      <header className={css.header}>
        <span className={css.headingIcon}><Icon n="mic" size={23}/></span>
        <h2 id="smart-voice-title">Tambah dengan Suara</h2><span className={css.beta}><Icon n="sparkle" size={12}/> Beta</span>
        <button type="button" ref={close} className={css.close} onClick={onClose}><Icon n="close" size={15}/> Tutup</button>
      </header>
      {onSwitchScan&&<nav aria-label="Pindah mode pemindai" className={css.tabs}>
        <button type="button" onClick={()=>onSwitchScan('barcode')}>Barcode</button>
        <button type="button" onClick={()=>onSwitchScan('visual')}>Visual</button>
      </nav>}
      <nav aria-label="Tampilan Kasir suara" className={css.tabs}>
        <button type="button" aria-pressed={tab==='voice'} onClick={()=>setTab('voice')}><Icon n="mic" size={18}/> Ucapkan Perintah</button>
        <button type="button" aria-pressed={tab==='history'} onClick={()=>setTab('history')}><Icon n="clock" size={18}/> Riwayat Suara</button>
      </nav>
      <div className={css.body}>
      {tab==='voice'? <>
        <section className={css.listen} data-on={listening}>
          <div className={css.listenMain}><Wave/><button type="button" className={css.mic} onClick={onToggleListen} disabled={!supported} aria-label={listening?'Jeda mikrofon':'Aktifkan mikrofon'} aria-pressed={listening}><Icon n="mic" size={32}/></button><Wave reverse/></div>
          <b>{listening?'Mendengarkan…':supported?'Ketuk mikrofon untuk bicara':'Mikrofon browser tidak tersedia'}</b>
          {!autoCorrection && <small>Koreksi otomatis nonaktif</small>}
          <small>Mikrofon aktif sampai dijeda. Browser dapat memproses suara secara online; PRASARA tidak menyimpan rekaman.</small>
        </section>
        {transcript && <div className={css.transcript} role="status"><strong>“{transcript}”</strong>{foundValid&&!review&&<span><Icon n="check" size={14}/></span>}</div>}
        {notice && <p className={css.notice} role="status">{notice}</p>}
        {review?.choices?.length>0 && <section className={css.card} aria-label="Saran produk">
          <h3>Apakah yang Anda maksud?</h3>
          <p className={css.reviewHint}>{review.message || "Pilih produk atau sebut nomor pilihannya."}</p>
          <div className={css.suggestions}>{review.choices.map((choice,i)=>{
            const {product:p,unit:u,line:l}=choice;
            const value=u ? priceOf?.(u,review.qty||1) : l?.price;
            return <button type="button" key={(p?.id||i)+'|'+(u?.name||'')+'|'+(l?.key||'')} onClick={()=>onPick?.(choice)}>
              <span className={css.number}>{i+1}</span><Photo product={p} thumbs={thumbs} size={42}/>
              <span><strong>{p?.name||l?.name}</strong><small>{[u?.name||l?.unit,value>0?rp(value):'',p&&u?'Stok: '+nice(stockOf(p,u)):''].filter(Boolean).join(' · ')}</small></span><Icon n="arrow" size={16}/>
            </button>;
          })}</div>
        </section>}
        {foundValid && <section className={css.card} aria-label="Produk ditemukan">
          <div className={css.product}>
            <Photo product={product} thumbs={thumbs} size={74}/>
            <div><div className={css.ok}><span><Icon n="check" size={12}/></span> Produk ditemukan</div>
              <h3>{product.name}</h3>
              {(unit.barcode||product.barcode||product.sku)&&<small>Kode: {unit.barcode||product.barcode||product.sku}</small>}
              <div className={css.chips}><span className={css.pill}>{unit.name}</span><span className={css.stockChip}>Stok: {nice(stockOf(product,unit))} {unit.name}</span></div>
            </div>
          </div>
          <div className={css.priceBand}>
            <div><small>Harga Jual</small>{price===null ? <button type="button" className={css.priceButton} onClick={()=>{if(listening) onToggleListen?.();setPrice(String(line.price));}} aria-label="Ubah harga"><strong>{rp(line.price)}</strong> / {unit.name} <Icon n="pencil" size={15}/></button>
              : <form className={css.priceForm} onSubmit={e=>{e.preventDefault();const v=parseRp(price);if(v>0){onPrice?.(found,v);setPrice(null);}}}><input aria-label="Harga jual baru" inputMode="numeric" value={price} onChange={e=>setPrice(e.target.value)}/><button type="submit" aria-label="Simpan harga"><Icon n="check" size={16}/></button><button type="button" aria-label="Batal ubah harga" onClick={()=>setPrice(null)}><Icon n="close" size={16}/></button></form>}</div>
            <div className={css.bandStock}><small>Stok</small><span><Icon n="box" size={19}/><strong>{nice(stockOf(product,unit))}</strong> {unit.name}</span></div>
          </div>
          <div className={css.actions}>
            <div className={css.stepper}><button type="button" aria-label="Kurangi jumlah" onClick={()=>onQty?.(found,Math.max(0,Number(line.qty)-1))}>−</button><output aria-label="Jumlah di keranjang">{nice(line.qty)}</output><button type="button" aria-label="Tambah jumlah" onClick={()=>onQty?.(found,Number(line.qty)+1)}>+</button></div>
            <label className={css.unit}><select aria-label="Satuan" value={unit.name} onChange={e=>{const u=group.find(x=>x.name===e.target.value);if(u) onUnit?.(found,u);}}>{group.some(u=>u.name===unit.name)?null:<option value={unit.name}>{unit.name}</option>}{group.map(u=><option key={u.name} value={u.name}>{u.name}</option>)}</select><Icon n="down" size={16}/></label>
            <button type="button" className={css.primary} onClick={()=>onAddMore?.(found)}><Icon n="cart" size={17}/> + Lagi</button>
          </div>
          {onUndo&&canUndo&&showUndo&&<button type="button" className={css.undo} onClick={()=>{onUndo();setShowUndo(false);}}>Urungkan</button>}
        </section>}
        {!foundValid && onUndo && canUndo && <button type="button" className={css.undo} onClick={onUndo}>Urungkan perubahan terakhir</button>}
        <section>
          <div className={css.recentHead}><h3>Terakhir Diucapkan <span>({history.length})</span></h3><button type="button" onClick={()=>setTab('history')}>Lihat Semua <Icon n="arrow" size={16}/></button></div>
          {history.length>0?<ul className={css.history}>{historyRows()}</ul>:<p className={css.empty}>Perintah yang berhasil akan muncul di sini.</p>}
        </section>
        {tips&&<aside className={css.tips}><Icon n="sparkle" size={20}/><div><strong>Tips Perintah Suara</strong><small>Sebut nama produk, jumlah, dan satuan. Contoh: “Aqua 600 ml 1 karton”.</small></div><button type="button" aria-label="Tutup tips" onClick={()=>setTips(false)}><Icon n="close" size={14}/></button></aside>}
        {(manual||!supported) ? <form className={css.manualForm} onSubmit={e=>{e.preventDefault();if(draft.trim()) onText?.(draft.trim());}}>
          <label htmlFor="smart-voice-manual">Ketik perintah</label><input id="smart-voice-manual" value={draft} maxLength={160} onChange={e=>setDraft(e.target.value)} placeholder="Nama barang, jumlah, dan satuan"/>
          <div><button type="submit" disabled={!draft.trim()}>Jalankan perintah</button><button type="button" onClick={()=>onManualSearch?.(draft||transcript||'')}>Cari produk biasa</button></div>
        </form>:<button type="button" className={css.manualButton} onClick={()=>{if(listening) onToggleListen?.();setDraft(transcript||'');setManual(true);}}>Ketik atau cari manual</button>}
      </>:<section aria-label="Riwayat Suara"><div className={css.recentHead}><h3>Riwayat Suara <span>({history.length})</span></h3>{listening&&<button type="button" onClick={onToggleListen}><Icon n="stop" size={14}/> Jeda mikrofon</button>}</div>{history.length>0?<ul className={css.history}>{historyRows(true)}</ul>:<p className={css.empty}>Belum ada perintah yang tersimpan di perangkat ini.</p>}</section>}
      </div>
      <footer className={css.footer}>
        <div className={css.total}><span><Icon n="cart" size={23}/> <strong>{nice(cartSummary.count)} item</strong></span><span><small>{cartSummary.pending?'Menghitung total…':cartSummary.estimated?'Estimasi Total':'Total Belanja'}</small><strong>{rp(Number(cartSummary.total)||0)}</strong></span></div>
        <button type="button" className={css.primary} onClick={onFinish}><Icon n="check" size={21}/> Selesaikan</button>
      </footer>
    </section>
  </div>,document.body);
}
