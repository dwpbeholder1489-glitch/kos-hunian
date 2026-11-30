'use client';
import { useState } from 'react';
import NavIcon from '@/components/NavIcon';
import { Sheet, toast } from '@/components/ui';
import { rp, tgl, waLink } from '@/lib/format';
import { draftNumber } from './purchase-data';
import styles from './drafts.module.css';

const FORMATS = [['pdf','PDF','/tagihan'],['png','PNG','/media'],['jpg','JPG','/media'],['text','Teks','/catatan']];

function textOf({business, reference, date, supplier, note, lines, estimate, prices, status}) {
  return [business, 'Catatan Belanja (' + status + ')', [reference,date].filter(Boolean).join(' · '),
    supplier && 'Kepada: ' + supplier, note && 'Catatan: ' + note, '',
    ...lines.map((l,i)=>`${i+1}. ${l.name} — ${l.qty || '—'} ${l.unit}${prices ? ' · ' + rp(l.price) : ''}`),
    '', prices && 'Total estimasi: ' + rp(estimate), 'Dibuat dari PRASARA'].filter(v=>v !== false).join('\n');
}

function drawPage(data, lines, offset, final) {
  const canvas = document.createElement('canvas');
  canvas.width = 950;
  const c = canvas.getContext('2d');
  const wrap = (value, width, font) => {
    c.font = font;
    const rows = [''];
    for (const char of String(value || '—')) {
      if (char === '\n' || c.measureText(rows.at(-1) + char).width > width) rows.push(char === '\n' ? '' : char);
      else rows[rows.length-1] += char;
    }
    return rows;
  };
  const large = 'bold 34px system-ui', regular = '20px system-ui', strong = 'bold 20px system-ui';
  const notes = [data.business, data.supplier ? 'Kepada: ' + data.supplier : '', data.note ? 'Catatan: ' + data.note : '']
    .filter(Boolean).flatMap(v=>wrap(v,850,regular));
  const rows = lines.map(l=>wrap(l.name,data.prices?500:640,regular));
  canvas.height = 205 + notes.length * 27 + rows.reduce((n,row)=>n + Math.max(42,row.length*24+14),0) + (final && data.prices ? 48 : 0);
  c.fillStyle='#ffffff';c.fillRect(0,0,canvas.width,canvas.height);
  c.fillStyle='#06563c';c.fillRect(0,0,950,103);
  const put=(v,x,y,font=regular,color='#14251f',align='left')=>{
    c.font=font;c.fillStyle=color;c.textAlign=align;c.fillText(v,x,y);
  };
  put('Catatan Belanja',36,48,large,'#fff');
  put([data.status,data.reference,data.date].filter(Boolean).join(' · '),36,80,regular,'#fff');
  let y=136;
  for(const line of notes){put(line,36,y);y+=27;}
  c.fillStyle='#e9f3ed';c.fillRect(31,y-17,888,35);
  put('Produk',40,y+8,strong);
  put('Jumlah / satuan',data.prices?576:698,y+8,strong);
  if(data.prices) put('Estimasi',902,y+8,strong,'#14251f','right');
  y+=44;
  for(const [i,line] of lines.entries()){
    const height=Math.max(42,rows[i].length*24+14);
    rows[i].forEach((value,j)=>put(j===0?`${offset+i+1}. ${value}`:value,40,y+j*24));
    put(`${line.qty || '—'} ${line.unit}`,data.prices?576:698,y);
    if(data.prices) put(rp(line.price),902,y,regular,'#14251f','right');
    c.fillStyle='#e5ede8';c.fillRect(36,y+height-26,878,1);
    y+=height;
  }
  if(final && data.prices){put('Total estimasi',40,y+8,strong);put(rp(data.estimate),902,y+8,strong,'#14251f','right');y+=45;}
  put('Dibuat dari PRASARA',36,y+10,'16px system-ui','#40594d');
  return canvas;
}

async function createFile(data, format) {
  const name = (data.reference || 'catatan-belanja') + '.' + (format === 'text' ? 'txt' : format);
  if(format === 'text') return new File([textOf(data)],name,{type:'text/plain;charset=utf-8'});
  if(format !== 'pdf'){
    const type=format==='jpg'?'image/jpeg':'image/png';
    const blob=await new Promise(resolve=>drawPage(data,data.lines,0,true).toBlob(resolve,type,.92));
    if(!blob) throw new Error('Gambar terlalu besar untuk dibuat di perangkat ini.');
    return new File([blob],name,{type});
  }
  const { PDFDocument } = await import('pdf-lib');
  const pdf=await PDFDocument.create();
  for(let i=0;i<Math.max(1,data.lines.length);i+=16){
    const canvas=drawPage(data,data.lines.slice(i,i+16),i,i+16>=data.lines.length);
    const image=await pdf.embedPng(canvas.toDataURL('image/png'));
    const page=pdf.addPage([595,842]);
    const ratio=Math.min(555/image.width,802/image.height);
    page.drawImage(image,{x:20,y:822-image.height*ratio,width:image.width*ratio,height:image.height*ratio});
  }
  return new File([await pdf.save()],name,{type:'application/pdf'});
}

function download(file) {
  const url=URL.createObjectURL(file);
  const a=document.createElement('a');a.href=url;a.download=file.name;a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}

export default function PurchaseExport({kos,draft,supplier,onClose}) {
  const {resume,exportLines=[],estimate=0}=draft.snapshot;
  const [format,setFormat]=useState('pdf');
  const [show,setShow]=useState({supplier:true,note:true,prices:true});
  const [busy,setBusy]=useState(false);
  const data={business:kos.name,status:draft.status || 'Draf',reference:draft.reference || draftNumber(draft.number),date:resume.date? tgl(resume.date):'',
    supplier:show.supplier&&(supplier?.name||resume.newSup||''),note:show.note&&resume.note,
    prices:show.prices,lines:exportLines,estimate};
  const text=textOf(data);
  async function save() {
    setBusy(true);
    try { download(await createFile(data,format)); }
    catch(e){toast(e.message || 'Ekspor gagal');}
    finally{setBusy(false);}
  }
  async function copy(){
    try{await navigator.clipboard.writeText(text);toast('Catatan disalin');}
    catch{setFormat('text');toast('Pilih teks pada pratinjau untuk menyalin.');}
  }
  // Siapkan berkas sebelum membuka share sheet agar tetap berawal dari ketukan pengguna.
  const [shareFile,setShareFile]=useState(null);
  function change(next){setShareFile(null);setFormat(next);}
  async function share(){
    if(shareFile){
      if(navigator.canShare?.({files:[shareFile]})){
        try{await navigator.share({files:[shareFile],title:'Catatan Belanja'});}
        catch(e){if(e.name!=='AbortError')download(shareFile);}
      }else download(shareFile);
      return;
    }
    setBusy(true);
    try{setShareFile(await createFile(data,format));}
    catch(e){toast(e.message||'Ekspor gagal');}
    finally{setBusy(false);}
  }
  const whatsapp=supplier?.phone ? waLink(supplier.phone,text):`https://wa.me/?text=${encodeURIComponent(text)}`;
  return <Sheet title="Ekspor Catatan Belanja" icon="share" onClose={onClose}>
    <div className={styles.formats}>{FORMATS.map(([id,label,icon])=><button key={id} type="button" disabled={busy} aria-pressed={id===format} onClick={()=>change(id)}>
      <NavIcon name={icon} size={21}/>{label}</button>)}</div>
    <fieldset className={styles.options} disabled={busy}><legend>Informasi yang ditampilkan</legend>
      {Object.entries({supplier:'Supplier',note:'Catatan',prices:'Estimasi harga'}).map(([key,label])=>
        <label key={key}><input type="checkbox" checked={show[key]} onChange={e=>{setShareFile(null);setShow({...show,[key]:e.target.checked});}}/>{label}</label>)}</fieldset>
    {format==='text'? <textarea className={styles.text} aria-label="Pratinjau teks" readOnly value={text} rows={10}/>:<section className={styles.document} aria-label="Pratinjau catatan belanja">
      <header><b>{data.business}</b><small>{[data.reference,data.date].filter(Boolean).join(' · ')}</small></header>
      <h3>Catatan Belanja <span className="chip gold">{data.status}</span></h3>
      {data.supplier && <p>Kepada: {data.supplier}</p>}{data.note && <p>Catatan: {data.note}</p>}
      <table><thead><tr><th>Produk</th><th>Jumlah</th>{data.prices && <th>Estimasi</th>}</tr></thead>
        <tbody>{data.lines.map((l,i)=><tr key={i}><td>{l.name}</td><td>{l.qty || '—'} {l.unit}</td>{data.prices && <td>{rp(l.price)}</td>}</tr>)}</tbody></table>
      {data.prices && <div className={styles.estimate}><b>Total Estimasi</b><b>{rp(estimate)}</b></div>}
      <small>Dibuat dari PRASARA</small>
    </section>}
    <div className={styles.exportActions}>
      <a className={styles.wa} href={whatsapp} target="_blank" rel="noopener noreferrer">Bagikan teks via WhatsApp</a>
      <button type="button" disabled={busy} onClick={save}>Unduh {format==='text'?'TXT':format.toUpperCase()}</button>
      <button type="button" disabled={busy} onClick={format==='text'?copy:share}>{format==='text'?'Salin Teks':shareFile?'Bagikan Berkas':'Siapkan Berkas untuk Dibagikan'}</button>
    </div>
  </Sheet>;
}
