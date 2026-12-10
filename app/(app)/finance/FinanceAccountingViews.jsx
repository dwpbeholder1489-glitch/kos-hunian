'use client';

import {useEffect,useState} from 'react';
import Link from 'next/link';
import {supabase} from '@/lib/supabase';
import {canArea,pathAllowed} from '@/lib/business';
import {hasFeature} from '@/lib/plan';
import {SRC,srcHref} from '@/lib/journalSource';
import {knownNumber as n} from '@/lib/finance-workspace.mjs';
import {ledgerAccountCode,ledgerMovementSummary,POSTED_CATEGORIES,postedJournalMatches} from '@/lib/accounting-core-views.mjs';
import {useNavigationState} from '@/components/NavigationBack';
import {Sheet} from '@/components/ui';
import s from './FinanceAccountingViews.module.css';

const num=new Intl.NumberFormat('id-ID',{maximumFractionDigits:2});
const compact=new Intl.NumberFormat('id-ID',{notation:'compact',maximumFractionDigits:1});
const dt=new Intl.DateTimeFormat('id-ID',{day:'2-digit',month:'short',timeZone:'UTC'});
const full=new Intl.DateTimeFormat('id-ID',{day:'2-digit',month:'short',year:'numeric',timeZone:'UTC'});
const empty='—';
const serverJournalSearch=process.env.NEXT_PUBLIC_PRASARA_JOURNAL_SEARCH!=='0';
const money=(value,zeroAsDash=false)=>n(value)==null||(zeroAsDash&&n(value)===0)?empty:num.format(n(value));
const rp=value=>n(value)==null?empty:(n(value)<0?'(Rp'+num.format(-n(value))+')':'Rp'+num.format(n(value)));
const date=(value,withYear=false)=>{
 const d=new Date(String(value??'').slice(0,10)+'T00:00:00Z');
 return Number.isNaN(d.getTime())?empty:(withYear?full:dt).format(d);
};
const JOURNAL=[['all','Semua terposting'],['automatic','Otomatis'],['manual','Manual'],['adjustment','Penyesuaian'],['reversal','Koreksi/Pembalik']];
const TRIAL=[['before','Sebelum Penyesuaian'],['after','Setelah Penyesuaian']];
const labels={journal:'Jurnal Umum',ledger:'Buku Besar',trial:'Neraca Saldo'};
const one=(...args)=>args.find(x=>x!=null);
const array=x=>Array.isArray(x)?x:[];
const sig=(x)=>n(x)<0?s.neg:undefined;
const rowId=(row,i)=>String(one(row.id,row.line_id,row.code,row.number,'baris'))+'-'+i;
const tag=(row)=>Object.hasOwn(POSTED_CATEGORIES,row.category)?[row.category,POSTED_CATEGORIES[row.category]]:['unknown','Jenis tidak tersedia'];
function Tabs({options,active,onChange,label}){
 return <div role="group" aria-label={label} className={s.tabs}>{options.map(([key,title])=><button key={key} type="button" aria-pressed={active===key} onClick={()=>onChange(key)}>{title}</button>)}</div>;
}
function Source({kos,row}){
 const id=row.source_id;
 const type=row.source_type;
 if(!id||!/^[0-9a-f-]{36}$/i.test(String(id)))return null;
 const href=srcHref(type,id,['retail','jasa','kustom'].includes(kos?.business_type));
 return href&&pathAllowed(kos,href.split('?')[0])?<Link className={s.trace} href={href}>Lihat sumber: {SRC[type]??'transaksi'} ↗</Link>:null;
}
function Table({head,type,children,footer,title}){
 const ledger=type==='ledger';
 return <div className={s.scroll}><table aria-label={title} role={ledger?'table':undefined} className={s.table+' '+(s[type+'Table']??'')}>
   <thead role={ledger?'rowgroup':undefined}><tr role={ledger?'row':undefined}>{head.map(([k,number])=><th role={ledger?'columnheader':undefined} className={number?s.number:undefined} scope="col" key={k}>{k}</th>)}</tr></thead>
   <tbody role={ledger?'rowgroup':undefined}>{children}</tbody>{footer&&<tfoot>{footer}</tfoot>}
 </table></div>;
}
function Journal({rows,kos,onAuthor,onReverse,rpcArgs,onDetail,opened,selected,openEntry,closeEntry,isFiltered,periodSearch}){
 const allowed=kos&&!rpcArgs.p_branch&&canArea(kos,'finance')&&hasFeature(kos,'jurnal_manual');
 const focus=rows.find((row,i)=>String(row.id??rowId(row,i))===opened);
 const focusKind=focus&&tag(focus)[0];
 return <>
  {allowed&&onAuthor&&<button type="button" className={s.primary} onClick={onAuthor}><span aria-hidden="true">＋</span> Buat Jurnal</button>}
  {rows.length?<div className={s.list}>{rows.map((row,i)=>{
   const [kind,name]=tag(row);
   const d=one(row.entry_date,row.date);
   const value=one(row.total_debit,row.debit_total,row.amount,row.debit);
   const key=String(row.id??rowId(row,i));
   return <article key={key} className={s.listCard} data-selected={selected===key||undefined}>
    <button className={s.entryTrigger} type="button" aria-haspopup="dialog" onClick={()=>openEntry(key)}>
     <span><strong>{row.number??'Jurnal'}</strong><small>{row.description??row.memo??name}</small><small>{date(d,true)}</small></span>
     <span className={s.right}><strong>{rp(value)}</strong><span className={s.badge} data-kind="posted">Terposting</span><span className={s.entryType} data-kind={kind}>{name}</span></span><i aria-hidden="true">›</i>
    </button>
   </article>;
  })}</div>:<p className={s.message}>{isFiltered?(periodSearch?'Tidak ada jurnal yang cocok di periode dan cakupan ini.':'Tidak ada kecocokan pada halaman ini.'):'Tidak ada jurnal pada halaman ini untuk filter dan periode terpilih.'}</p>}
  {focus&&<Sheet title={focus.number??'Rincian jurnal'} subtitle={focus.description??'Jurnal terposting'} onClose={closeEntry} icon="/pembukuan">
   <div className={s.screen}><p className={s.helper}>Total debit {rp(focus.debit)} · Total kredit {rp(focus.credit)}</p>
    <Entry key={opened} {...{kos,row:focus,rpcArgs,onDetail,onReverse:allowed&&['manual','adjustment'].includes(focusKind)&&focus.kind==='manual'?onReverse:undefined}}/>
   </div>
  </Sheet>}
 </>;
}

function Chart({rows,label,whole}){
 const points=rows.flatMap(row=>n(row.balance)==null?[]:[row]);
 const sampled=points.length<=20?points:points.filter((_,i)=>i===0||i===points.length-1||i%Math.ceil((points.length-1)/18)===0);
 const min=Math.min(...sampled.map(x=>n(x.balance))),max=Math.max(...sampled.map(x=>n(x.balance)));
 const pad=Math.max((max-min)*.08,Math.abs(max)*.025,1);
 const floor=min-pad,top=max+pad;
 const spot=(p,i)=>[42+i*307/Math.max(sampled.length-1,1),12+(top-n(p.balance))*96/(top-floor)];
 const ps=sampled.map(spot);
 const footer=sampled.filter((_,i)=>[0,Math.round((sampled.length-1)/2),sampled.length-1].includes(i));
 return <section className={s.panel}><h3>Grafik Saldo {label}</h3>
  {ps.length>1?<div className={s.chart} role="img" aria-label={'Perubahan saldo '+label+' dari '+rp(sampled[0].balance)+' menjadi '+rp(sampled.at(-1).balance)}>
     <svg viewBox="0 0 360 120" preserveAspectRatio="none" aria-hidden="true">
       {[0,1,2,3].map(i=>{const y=12+i*32;return <g key={i}><line x1="41" y1={y} x2="354" y2={y}/><text x="36" y={y+3} textAnchor="end">{compact.format(top-i*(top-floor)/3)}</text></g>;})}
       <polygon fill="#dff3e5" points={'42,109 '+ps.map(p=>p.join(',')).join(' ')+' '+ps.at(-1)[0]+',109'}/>
       <polyline points={ps.map(p=>p.join(',')).join(' ')}/>
       {ps.map(([x,y],i)=><circle key={i} cx={x} cy={y} r="3"><title>{date(sampled[i].date,true)+': '+rp(sampled[i].balance)}</title></circle>)}
     </svg><div className={s.chartLegend}>{footer.map((p,i)=><span key={i}>{date(p.date)}</span>)}</div>
     {!whole&&<p className={s.helper}>Grafik memakai mutasi pada halaman ini, bukan semua mutasi periode.</p>}
   </div>:<p className={s.helper}>Perlu minimal dua titik saldo yang tersedia untuk menampilkan grafik.</p>}
 </section>;
}

function LedgerRow({day,description,journal,source,debit,credit,balance}){
 return <tr role="row" className={s.ledgerRow}>
  <td role="cell" className={s.ledgerDate}><time dateTime={day??undefined}>{date(day)}</time></td>
  <td role="cell" className={s.ledgerDescription}>
   <div>{description}</div>
   {(journal||source)&&<div className={s.ledgerMeta}>
    {journal&&journal!==description&&<small className={s.ref}>{journal}</small>}{source}
   </div>}
  </td>
  {[['Debit',debit,true],['Kredit',credit,true],['Saldo',balance,false]].map(([label,value,zeroDash])=>
   <td role="cell" key={label} className={s.number+' '+s.ledgerAmount+' '+(label==='Saldo'?(sig(value)??''):'')} data-amount={label}>
    <span className={s.ledgerAmountLabel} aria-hidden="true">{label}</span>
    <span className={s.ledgerAmountValue}>{money(value,zeroDash)}</span>
   </td>)}
 </tr>;
}
function Ledger({selected,accounts,rows,kos,from,to,model,offset,setCode,ledgerTab,setLedgerTab}){
 const focus=accounts.find(a=>String(a.code)===String(selected))??model.account??{};
 const opening=one(model.opening,model.opening_balance);
 const closing=one(model.closing,model.closing_balance);
 const reportEnd=one(model.info?.to,to);
 const points=rows.map(row=>({date:one(row.entry_date,row.date),balance:one(row.balance,row.running_balance,row.running)}));
 const name=focus.name??'Akun';
 const totals=ledgerMovementSummary(model,offset);
 return <>
  {accounts.length>0&&<label className={s.selectBox}>Akun <select value={selected??''} onChange={e=>setCode(e.target.value)} aria-label="Pilih akun buku besar">
    {selected==null&&<option value="">Pilih akun</option>}
    {accounts.map(a=><option key={a.code} value={a.code}>{a.code}{a.name?' · '+a.name:''}{a.active===false?' (arsip)':''}</option>)}
  </select></label>}
  <Tabs options={ [['balance','Saldo Akun'],['movement','Mutasi'],['detail','Rincian']]} active={ledgerTab} onChange={setLedgerTab} label="Tampilan Buku Besar"/>
  <div className={s.hero}><span className={s.icon} aria-hidden="true">▣</span><div className={s.heroText}><h3>Saldo Akhir</h3>
    <strong className={sig(closing)}>{rp(closing)}</strong><p className={s.helper}>per {date(reportEnd,true)}</p></div>
    {n(closing)!=null&&n(opening)!=null&&<span className={s.badge}>Awal {rp(opening)}</span>}
  </div>
  {ledgerTab==='balance'&&<Chart label={name} rows={[...(offset===0&&n(opening)!=null?[{date:from,balance:opening}]:[]),...points]} whole={totals!==null}/>}
  {ledgerTab!=='balance'&&<section className={s.panel}><h3>{ledgerTab==='movement'?'Mutasi akun':'Rincian dan sumber jurnal'}</h3><Table title={'Mutasi buku besar '+name} head={[[ 'Tanggal' ],[ 'Uraian' ],['Debit',true],['Kredit',true],['Saldo',true]]} type="ledger">
    {offset===0&&<LedgerRow day={from} description="Saldo Awal" debit={0} credit={0} balance={opening}/>}
    {rows.map((row,i)=><LedgerRow key={rowId(row,i)} day={points[i].date}
      description={row.description??row.memo??row.number??'Jurnal'} journal={row.number} source={ledgerTab==='detail'&&row.source_id?<Source {...{row,kos}}/>:null}
      debit={row.debit} credit={row.credit} balance={points[i].balance}/>)}
   </Table>{!rows.length&&<p className={s.helper}>Tidak ada mutasi pada halaman ini.</p>}</section>}
  <section className={s.panel}><h3>Ringkasan saldo periode</h3>
   <dl className={s.ledgerTotals}>{[['Saldo awal',opening],['Total debit',totals?.debit],['Total kredit',totals?.credit],['Saldo akhir',closing]].map(([label,value])=>
    <div key={label}><dt>{label}</dt><dd className={sig(value)}>{rp(value)}</dd></div>)}</dl>
   {!totals&&<p className={s.helper}>Total mutasi ditampilkan hanya saat respons mencakup seluruh periode dan saldo terverifikasi. Nilai pada satu halaman tidak dianggap total.</p>}
  </section>
 </>;
}
function Trial({rows,model,filter,openLedger}){
 const totals=model.totals??{};
 const debit=one(totals.debit,model.total_debit), credit=one(totals.credit,model.total_credit);
 const balanced=model.location_gap||model.complete===false?null:typeof model.balanced==='boolean'?model.balanced:
  n(debit)!=null&&n(credit)!=null?Math.abs(n(debit)-n(credit))<.005:null;
 const fd=<tr><th colSpan={2} scope="row">Total</th><td className={s.number}>{money(debit)}</td><td className={s.number}>{money(credit)}</td></tr>;
 return <>
   <section className={s.panel}>
    <Table title="Neraca saldo per akun" head={[[ 'Kode' ],[ 'Nama Akun' ],[ 'Debit',true ],[ 'Kredit',true ]]} type="trial" footer={fd}>
      {rows.map((row,i)=><tr key={rowId(row,i)}><td className={s.code}>{row.code}</td><td>
        {row.code?<button type="button" className={s.trace} onClick={()=>openLedger(String(row.code))}>{row.name??row.code} <span aria-hidden="true">›</span></button>:row.name??'Akun'}
       </td><td className={s.number}>{money(one(row.debit,row.debit_balance),true)}</td><td className={s.number}>{money(one(row.credit,row.credit_balance),true)}</td></tr>)}
    </Table>
    {!rows.length&&<p className={s.helper}>Tidak ada saldo akun untuk cakupan ini.</p>}
   </section>
   <div className={s.status} data-kind={balanced===true?'ok':balanced===false?'warn':'neutral'}>
    <span className={s.icon} aria-hidden="true">{balanced===true?'✓':balanced===false?'!':'–'}</span><span>
     <strong>{balanced===true?'Seimbang':balanced===false?'Perlu diperiksa':'Belum dapat diverifikasi'}</strong>
     <small>{balanced===true?'Total debit sama dengan total kredit.':balanced===false?'Total debit berbeda dari total kredit.':'Data lengkap diperlukan untuk menguji keseimbangan.'}</small>
    </span>
   </div>
   <p className={s.helper}>{filter==='after'?'Menyertakan jurnal penyesuaian yang diposting.':'Tidak menyertakan penyusutan dan jurnal yang ditandai sebagai penyesuaian dalam rentang ini. Jurnal manual lama tanpa tanda tetap disertakan.'}</p>
 </>;
}

function Entry({kos,row,rpcArgs,onDetail,onReverse}){
 const [entry,setEntry]=useState({busy:true});
 const [attempt,retry]=useState(0),[pages,setPages]=useState([0]);
 const offset=pages.at(-1);
 useEffect(()=>{
  if(!row.id)return;
  let alive=true;
  supabase.rpc('finance_accounting_read',{...rpcArgs,p_view:'entry',p_code:String(row.id),p_filter:null,p_offset:offset}).then(({data,error})=>{
   if(alive)setEntry(error?{error:true}:{data});
  }).catch(()=>{if(alive)setEntry({error:true});});
  return()=>{alive=false;};
 },[row.id,rpcArgs.p_kos,rpcArgs.p_from,rpcArgs.p_to,rpcArgs.p_branch,attempt,offset]);
 const lines=array(entry.data?.rows);
 return <>
  {row.id&&entry.busy&&<p className={s.helper} role="status">Memuat baris jurnal…</p>}
  {entry.error&&<p className={s.warning} role="alert">Rincian jurnal gagal dimuat. <button type="button" className={s.retry} onClick={()=>{setEntry({busy:true});retry(x=>x+1);}}>Coba lagi</button></p>}
  {lines.length>0&&<Table title={'Baris akun jurnal '+(row.number??'')} head={[[ 'Akun' ],['Debit',true],['Kredit',true]]} type="entry">
   {lines.map((line,j)=><tr key={rowId(line,j)}><td>{line.name??line.code??'Akun jurnal'}{line.code&&line.name&&<small className={s.ref}>{line.code}</small>}{line.memo&&<small className={s.ref}>{line.memo}</small>}</td>
    <td className={s.number}>{money(line.debit,true)}</td><td className={s.number}>{money(line.credit,true)}</td></tr>)}
  </Table>}
  {!entry.busy&&!entry.error&&!lines.length&&<p className={s.helper}>Tidak ada rincian baris untuk jurnal ini.</p>}
  {(pages.length>1||entry.data?.next_offset!=null)&&<div className={s.actions}>
   {pages.length>1&&<button type="button" className={s.trace} onClick={()=>{setEntry({busy:true});setPages(p=>p.slice(0,-1));}}>Baris sebelumnya</button>}
   {entry.data?.next_offset!=null&&<button type="button" className={s.trace} onClick={()=>{const n=entry.data.next_offset;setEntry({busy:true});setPages(p=>[...p,n]);}}>Baris berikutnya</button>}
  </div>}
  <div className={s.actions}><Source {...{kos,row}}/>
   {onDetail&&<button type="button" className={s.trace} onClick={()=>onDetail('journal',String(row.date??row.entry_date??'').slice(0,10),{daily:true})}>Jurnal pada tanggal ini</button>}
   {onReverse&&lines.length>0&&<button type="button" className={s.trace} data-danger="true" onClick={()=>onReverse(row.id)}>Siapkan jurnal pembalik</button>}
  </div>
 </>;
}
export function FinanceAccountingViews({view,kos,kosId,branch,from,to,onDetail,onView,onAuthor,onReverse,revision,initialLedgerCode,onOpenLedgerAccount,onOpenDrafts}){
 const [journal,setJournal]=useNavigationState('accounting.journal.filter','all');
 const [trial,setTrial]=useNavigationState('accounting.trial.filter','before');
 const [code,setCode]=useNavigationState('accounting.ledger.account','');
 const [ledgerTab,setLedgerTab]=useNavigationState('accounting.ledger.tab','movement');
 const [paging,setPaging]=useNavigationState('accounting.read.pages',null);
 const [journalSearch,setJournalSearch]=useNavigationState('accounting.journal.search',null);
 const [appliedSearch,setAppliedSearch]=useNavigationState('accounting.journal.applied-search',null);
 const [entry,setSelectedEntry]=useNavigationState('accounting.journal.entry',null);
 const [sheetEntry,setSheetEntry]=useState(null);
 const [response,setResponse]=useState(null);
 const [version,setVersion]=useState(0);
 const viewValid=Object.hasOwn(labels,view);
 const filter=view==='journal'?journal:view==='trial'?trial:null;
 const urlCode=ledgerAccountCode(initialLedgerCode);
 const invalidUrl=view==='ledger'&&Boolean(initialLedgerCode)&&!urlCode;
 const wantedCode=view==='ledger'?(urlCode??(!onOpenLedgerAccount?ledgerAccountCode(code):null)):null;
 const baseScope=JSON.stringify([kosId,from,to,branch??null,view,filter,wantedCode]);
 const query=journalSearch?.scope===baseScope?journalSearch.text:'';
 const periodSearch=serverJournalSearch&&view==='journal';
 const applied=periodSearch&&appliedSearch?.scope===baseScope?appliedSearch.text:'';
 const scope=applied?JSON.stringify([baseScope,applied]):baseScope;
 const history=paging?.scope===scope?paging.pages:[0];
 const offset=history.at(-1)??0;
 const token=JSON.stringify([scope,offset,version,revision]);
 const rpcArgs={p_kos:kosId,p_from:from,p_to:to,p_branch:branch||null};
 useEffect(()=>{
  if(!viewValid||invalidUrl||!kosId||!from||!to)return;
  let alive=true;
  const searchArgs={...rpcArgs,p_filter:filter,p_offset:offset};
  const request=applied?supabase.rpc('finance_accounting_journal_search',{...searchArgs,p_query:applied}):
   supabase.rpc('finance_accounting_read',{...searchArgs,p_view:view,p_code:wantedCode});
  request.then(({data,error})=>{
   if(alive)setResponse({token,data,error:error||!data||data.ok===false});
  }).catch(()=>{if(alive)setResponse({token,error:true});});
  return()=>{alive=false;};
 },[token,viewValid,invalidUrl]);
 if(!viewValid)return null;
 const state=response?.token===token?response:null;
 const model=state?.data??{};
 const list=array(model.rows);
 const accounts=array(model.accounts);
 const selected=wantedCode??model.account?.code??accounts[0]?.code;
 const next=n(model.next_offset);
 const resetPaging=()=>setPaging(null);
 const pickCode=value=>{
  const nextCode=ledgerAccountCode(value);
  if(onOpenLedgerAccount){onOpenLedgerAccount(nextCode);return;}
  setCode(nextCode??'');resetPaging();
  if(view!=='ledger')onView?.('ledger');
 };
 const selectedEntry=entry?.scope===scope&&entry.offset===offset?entry.id:null;
 const opened=sheetEntry?.scope===scope&&sheetEntry.offset===offset?sheetEntry.id:null;
 const openEntry=id=>{const selection={scope,offset,id};setSelectedEntry(selection);setSheetEntry(selection);};
 const closeEntry=()=>setSheetEntry(null);
 const ledgerError=view==='ledger'&&Boolean(wantedCode)&&state?.error?.code==='22023';
 const draftAction=onOpenDrafts??(onView?()=>onView('workflow'):null);
 return <div className={s.screen}>
   {view==='journal'&&<>
    <div className={s.viewTitle}><div><h3>Daftar Jurnal Terposting</h3><p>{date(from,true)} – {date(to,true)}</p></div>
     {draftAction&&<button type="button" className={s.secondary} onClick={draftAction}>Draf & Pengajuan</button>}</div>
    <Tabs options={JOURNAL} active={journal} label="Jenis jurnal terposting" onChange={v=>{if(v!==journal){setJournal(v);resetPaging();}}}/>
    {periodSearch?<form onSubmit={ev=>{
     ev.preventDefault();
     const term=query.trim();
     if(Array.from(term).length<2||term===applied)return;
     closeEntry();resetPaging();setAppliedSearch({scope:baseScope,text:term});
    }}>
     <label className={s.search}>Cari jurnal pada periode ini<input type="search" value={query} maxLength={128} placeholder="Nomor atau uraian" onChange={e=>setJournalSearch({scope:baseScope,text:e.target.value})}/></label>
     <div className={s.actions}><button type="submit" className={s.secondary} disabled={Array.from(query.trim()).length<2}>Cari</button>
      {applied&&<button type="button" className={s.trace} onClick={()=>{closeEntry();resetPaging();setAppliedSearch(null);setJournalSearch(null);}}>Hapus pencarian</button>}</div>
     <p className={s.helper}>{applied?'Hasil pencarian untuk “'+applied+'”.':'Minimal 2 karakter. Pencarian mengikuti periode, cabang, dan jenis jurnal.'}</p>
    </form>:<>
     <label className={s.search}>Cari pada halaman ini<input type="search" value={query} maxLength={128} placeholder="Nomor, uraian, tanggal, atau jenis" onChange={e=>setJournalSearch({scope:baseScope,text:e.target.value})}/></label>
     <p className={s.helper}>Pencarian memeriksa maksimal 40 jurnal yang dimuat pada halaman ini, bukan seluruh periode.</p>
    </>}
   </>}
   {view==='trial'&&<Tabs options={TRIAL} active={trial} label="Jenis neraca saldo" onChange={v=>{if(v!==trial){setTrial(v);resetPaging();}}}/>}
   {invalidUrl||ledgerError?<div className={s.warning} role="alert">Kode akun dari tautan tidak tersedia pada bisnis ini. <button type="button" className={s.retry} onClick={()=>pickCode(null)}>Lihat akun bawaan</button></div>:
    !state?<p className={s.message} role="status">Memuat {labels[view].toLowerCase()}…</p>:state.error?<div className={s.warning} role="alert">Laporan tidak dapat dimuat untuk cakupan ini.<br/>
     <button type="button" className={s.retry} onClick={()=>setVersion(x=>x+1)}>Coba lagi</button></div>:<>
     {model.location_gap&&<p className={s.warning} role="status">Sebagian jurnal belum memiliki lokasi. Data cabang ini belum mewakili seluruh jurnal yang mungkin terkait.</p>}
     {view==='journal'&&<Journal rows={periodSearch?list:postedJournalMatches(list,query)} isFiltered={Boolean(periodSearch?applied:query.trim())} periodSearch={periodSearch} {...{kos,onAuthor,onReverse,rpcArgs,onDetail,opened,openEntry,closeEntry}} selected={selectedEntry}/>}
     {view==='ledger'&&<Ledger {...{selected,accounts,kos,from,to,model,offset,ledgerTab,setLedgerTab}} rows={list} setCode={pickCode}/>}
     {view==='trial'&&<Trial rows={list} {...{model,filter}} openLedger={pickCode}/>}
     {(next>offset||history.length>1)&&<nav className={s.pages} aria-label="Halaman laporan">
       {history.length>1&&<button type="button" className={s.more} onClick={()=>setPaging({scope,pages:history.slice(0,-1)})}>Sebelumnya</button>}
       {next>offset&&<button type="button" className={s.more} onClick={()=>setPaging({scope,pages:[...history,next]})}>Berikutnya</button>}
     </nav>}
   </>}
 </div>;
}
