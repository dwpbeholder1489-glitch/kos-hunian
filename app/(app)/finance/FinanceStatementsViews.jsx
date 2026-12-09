'use client';

import {useState} from 'react';
import {FINANCE_METRICS,knownNumber as n,formatFinanceNumber} from '@/lib/finance-workspace.mjs';
import s from './FinanceStatementsViews.module.css';

const names={cash:'Saldo Akhir Kas',operating_cash:'Arus Kas Operasi',assets:'Aset',liabilities:'Liabilitas',equity:'Ekuitas',current_liabilities:'Liabilitas Jangka Pendek',noncurrent_liabilities:'Liabilitas Jangka Panjang',noncurrent_assets:'Aset Tidak Lancar',opening_cash:'Saldo Awal Kas',opening_equity:'Saldo Awal Ekuitas',cash_opening_entries:'Jurnal Saldo Awal dalam Periode'};
const fmt=new Intl.NumberFormat('id-ID',{maximumFractionDigits:2});
const money=x=>n(x)==null?'—':n(x)<0?'('+fmt.format(-n(x))+')':fmt.format(n(x));
const rp=x=>formatFinanceNumber(x,'');
const label=k=>names[k]??FINANCE_METRICS[k]?.[0]??k;
const shown=x=>n(x)==null?'quiet':n(x)<0?'negative':undefined;
const diff=(x,y)=>n(x)==null||n(y)==null?null:n(x)-n(y);
const pct=(x,y)=>n(x)==null||!(n(y)>0)?null:(x-y)/y;
const monthLabel=x=>new Intl.DateTimeFormat('id-ID',{month:'short',timeZone:'UTC'}).format(new Date(x+'-01T00:00:00Z'));
const expenses=new Set(['cogs','operating_expense','other_expense','depreciation','amortization','interest','tax','cash_out','capex']);

function Icon({name}){
 const path={
  income:'M3 20h18M5 17V9h3v8m3 0V4h3v13m3 0v-6h3v6',
  cash:'M2 13l6-6 4 4 8-8m-5 0h5v5M2 20l5-3 4 2 6-5m-5 0h5v5',
  notes:'M7 2h8l5 5v15H4V2h3m8 0v6h5M7 12h10m-10 4h10',
  equity:'M2 7l10-5 10 5-10 5-10-5m0 5l10 5 10-5M2 17l10 5 10-5',
 }[name]??'M5 12l4 4 10-10';
 return <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={path}/></svg>;
}
function Panel({title,children,subtitle}){
 return <section className={s.panel}>{title&&<header className={s.header}><h3>{title}</h3>{subtitle&&<p>{subtitle}</p>}</header>}{children}</section>;
}
function Tabs({items,value,onChange}){
 return <div className={s.tabs} role="group" aria-label="Tampilan laporan">{items.map(([k,title])=><button key={k} type="button" aria-pressed={k===value} onClick={()=>onChange(k)}>{title}</button>)}</div>;
}
function Row({title,value,onClick,tone,highlight,nested}){
 const Tag=onClick?'button':'div';
 return <Tag {...(onClick?{type:'button',onClick}:{})} className={s.row} data-tone={tone} data-highlight={highlight||undefined} data-nested={nested||undefined}>
  <span>{onClick&&nested&&<span className={s.chevron} aria-hidden="true">›</span>}{title}</span><strong data-sign={shown(value)}>{money(value)}</strong>
 </Tag>;
}
function Table({period,children}){
 return <section className={s.table}><header><span>Uraian</span><span>{period||'Jumlah'}</span></header>{children}</section>;
}
function Metric({id,current,prior,priorTitle,series,onDetail,icon}){
 const value=n(current[id]), change=pct(value,prior[id]);
 const ys=series.slice(-6).map(row=>n(row[id])), valid=ys.filter(x=>x!=null);
 const floor=Math.min(...valid), ceil=Math.max(...valid);
 let segment='', drawings=[];
 ys.forEach((y,i)=>{if(y==null){if(segment)drawings.push(segment);segment='';return;}segment+=(segment?' L':'M')+((i/(Math.max(ys.length-1,1)))*102)+','+(30-(y-floor)*25/(ceil-floor||1));});
 if(segment)drawings.push(segment);
 return <button type="button" className={s.metric} onClick={()=>onDetail?.(id)}>
   <span className={s.icon}><Icon name={icon}/></span>
   <span className={s.metricBody}><small>{label(id)}</small><strong data-sign={shown(value)}>{rp(value)}</strong>{change!=null&&priorTitle&&<span className={s.change}><b data-sign={shown(change)}>{change>0?'↑ +':change<0?'↓ ':''}{fmt.format(change*100)}%</b> vs {priorTitle}</span>}</span>
   {valid.length>1&&<svg className={s.spark} viewBox="0 0 104 34" aria-hidden="true"><path d={drawings.join(' ')} fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"/></svg>}
 </button>;
}
function Trend({title,series,id,onDetail}){
 const points=series.map(x=>({month:String(x.month??x.from??'').slice(0,7),value:n(x[id])})).filter(x=>/^\d{4}-(0[1-9]|1[0-2])$/.test(x.month)).slice(-6);
 const numeric=points.flatMap(x=>x.value==null?[]:[x.value]);
 const min=Math.min(0,...numeric), max=Math.max(0,...numeric);
 const y=v=>110-(v-min)/(max-min||1)*96;
 const compact=x=>new Intl.NumberFormat('id-ID',{notation:'compact',maximumFractionDigits:1}).format(x);
 return <Panel title={title}>{numeric.length?<div className={s.chart}>
   <div className={s.chartBody}>
    <svg viewBox="0 0 360 120" preserveAspectRatio="none" aria-hidden="true">
      {[14,y(0),110].map((yy,i)=><line key={i} x1="37" x2="357" y1={yy} y2={yy} className={i===1?s.zero:s.grid}/>)}
      {(max?[[max,14]]:[]).concat([[0,y(0)]],min?[[min,110]]:[]).map(([value,yy])=><text key={value} x="33" textAnchor="end" y={Math.min(117,yy+4)}>{compact(value)}</text>)}
      {points.map(({month,value},i)=>value==null?null:<rect key={month} x={41+(i+.18)*315/points.length} y={value===0?y(0)-1:Math.min(y(value),y(0))}
      width={Math.min(46,315/points.length*.6)} height={Math.max(2,Math.abs(y(value)-y(0)))} rx="3" data-sign={shown(value)}/>)}
    </svg>
    <div className={s.chartButtons} style={{gridTemplateColumns:'repeat('+points.length+', minmax(0,1fr))'}}>
     {points.map(x=><button key={x.month} type="button" onClick={()=>onDetail?.(id,x.month)} aria-label={x.month+': '+rp(x.value)} title={rp(x.value)}>{monthLabel(x.month)}</button>)}
    </div>
   </div>
   <p className={s.helper}>Ketuk bulan untuk menelusuri jurnalnya. Bulan tanpa angka tidak dianggap nol.</p>
  </div>:<p className={s.helper}>Belum ada nilai tren yang tersedia.</p>}</Panel>;
}
function Accounts({rows,scope,onDetail,title,children}){
 return <details className={s.accounts}><summary>{title}</summary>
   {Array.isArray(rows)&&rows.length?rows.map((row,i)=>{const value=scope==='income'&&row.type==='beban'&&n(row.amount)!=null?-n(row.amount):row.amount;const onClick=row.code==='~retained'?()=>onDetail?.('equity'):row.code?()=>onDetail?.('statement_account',undefined,{account:String(row.code),accountName:row.name,scope,value:row.amount}):null;return <Row key={String(row.code??i)} title={row.name||row.code||'Akun jurnal'} value={value} onClick={onClick} nested/>;}):<p className={s.helper}>{Array.isArray(rows)?'Tidak ada akun dengan nilai pada cakupan laporan ini.':'Rincian akun belum tersedia untuk cakupan laporan ini.'}</p>}
   {children}
 </details>;
}
function Income({current,prior,series,data,onDetail,tab}){
 const lineKeys=['revenue','cogs','gross_profit','operating_expense','other_income','other_expense','ebitda','depreciation','amortization','ebit','interest','pretax_income','tax','net_income'];
 const bold=new Set(['gross_profit','ebitda','ebit','pretax_income','net_income']);
 const graph=<Trend title="Tren Laba Bersih (6 Bulan)" series={series} id="net_income" onDetail={onDetail}/>;
 const ratios=['gross_margin','ebitda_margin','net_margin'];
 return <>
  <Metric id="net_income" {...{current,prior,series,onDetail}} priorTitle={data.priorTitle} icon="income"/>
  {tab==='report'&&<><Table period={data.periodTitle}>{lineKeys.map(k=><Row key={k} title={label(k)} value={expenses.has(k)&&n(current[k])!=null?-n(current[k]):current[k]} onClick={()=>onDetail?.(k)} tone={k==='net_income'?'green':undefined} highlight={bold.has(k)}/>)}</Table>
    <Accounts rows={data.statements?.income} scope="income" onDetail={onDetail} title="Rincian akun laba rugi"/>{graph}</>}
  {tab==='trend'&&<>{graph}<Trend title="Tren Pendapatan (6 Bulan)" series={series} id="revenue" onDetail={onDetail}/></>}
  {tab==='analysis'&&<Panel title="Analisis Laba Rugi" subtitle={data.priorTitle?'Dibandingkan dengan '+data.priorTitle:'Periode pembanding belum tersedia.'}><div className={s.ratios}>{ratios.map(k=><button type="button" key={k} onClick={()=>onDetail?.(k)}><span>{label(k)}</span><strong>{formatFinanceNumber(current[k],k)}</strong><small>Pembanding: {formatFinanceNumber(prior[k],k)}</small></button>)}</div><p className={s.helper}>EBITDA bukan saldo kas. Margin tidak tersedia jika tidak dapat dihitung dari jurnal.</p></Panel>}
 </>;
}
function Composition({total,current}){
 const t=n(total), a=n(current);
 const ready=t>0&&a!=null&&a>=0&&a<=t;
 const part=ready?a/t*100:0;
 return <Panel title="Komposisi Aset">{ready?<div className={s.composition}>
   <div className={s.donut} style={{'--asset-share':part+'%'}} aria-hidden="true"><span><strong>{rp(t)}</strong><small>Total Aset</small></span></div>
   <div><p><i/>Aset Lancar <strong>{fmt.format(part)}%</strong></p><p><i/>Aset Tidak Lancar <strong>{fmt.format(100-part)}%</strong></p></div>
 </div>:<p className={s.helper}>Komposisi belum dapat ditampilkan. Total dan kelompok aset harus tersedia dan konsisten.</p>}</Panel>;
}
function Balance({data,current,onDetail,tab}){
 const all=data.statements?.balance;
 const groups=[['assets','aset','green',['current_assets','noncurrent_assets']],['liabilities','kewajiban','blue',['current_liabilities','noncurrent_liabilities']],['equity','ekuitas','lilac',[]]];
 const special={noncurrent_assets:diff(current.assets,current.current_assets),noncurrent_liabilities:diff(current.liabilities,current.current_liabilities)};
 const composition=<Composition total={current.assets} current={current.current_assets}/>;
 return <>
  <div className={s.totals}>{groups.map(([k,,tone])=><button key={k} type="button" data-tone={tone} onClick={()=>onDetail?.(k)}><span>{label(k)}</span><strong>{rp(current[k])}</strong></button>)}</div>
  {tab==='report'&&<Table period={data.periodTitle}>{groups.map(([k,type,tone,children])=><div key={k}>
    <Row title={label(k)} value={current[k]} onClick={()=>onDetail?.(k)} tone={tone} highlight/>
    {children.map(child=><Row key={child} title={label(child)} value={special[child]??current[child]} onClick={()=>onDetail?.(child)} nested/>)}
    <Accounts title={'Rincian '+label(k).toLowerCase()} rows={Array.isArray(all)?all.filter(r=>r.type===type):null} scope="balance" onDetail={onDetail}/>
   </div>)}</Table>}
  {composition}
  <p className={s.helper}>Saldo per akhir periode. Pengelompokan lancar/tidak lancar mengikuti pemetaan akun PRASARA.</p>
 </>;
}
function Cash({data,current,prior,series,onDetail,tab,validation}){
 const balances=validation?.reconciliation?.cash??data.validation?.reconciliation?.cash??{};
 const values={...current,opening_cash:current.opening_cash??balances.opening,cash_opening_entries:current.cash_opening_entries??balances.opening_entries};
 const groups=[['operating_cash',[]],['investing_cash',['capex']],['financing_cash',[]]];
 const graph=<Trend title="Tren Arus Kas Bersih" series={series} id="net_cash_change" onDetail={onDetail}/>;
 return <>
   <Metric id="net_cash_change" {...{current,prior,series,onDetail}} priorTitle={data.priorTitle} icon="cash"/>
   {tab==='report'&&<><Table period={data.periodTitle}>
     <Row title={label('opening_cash')} value={values.opening_cash} onClick={()=>onDetail?.('opening_cash')} />
     {groups.map(([key,sub])=><div key={key}><Row title={label(key)} value={values[key]} onClick={()=>onDetail?.(key)} tone="green" highlight/>
      {sub.map(k=><Row key={k} title={label(k)} value={n(values[k])==null?null:-n(values[k])} onClick={()=>onDetail?.(k)} nested/> )}</div>)}
     <Row title={label('net_cash_change')} value={current.net_cash_change} tone="green" highlight onClick={()=>onDetail?.('net_cash_change')}/>
     {n(values.cash_opening_entries)!=null&&n(values.cash_opening_entries)!==0&&<Row title={label('cash_opening_entries')} value={values.cash_opening_entries} onClick={()=>onDetail?.('opening_cash_entries')}/>}
     {n(balances.unclassified_absolute)>0&&<Row title="Arus yang belum terklasifikasi (bersih)" value={balances.unclassified} onClick={()=>onDetail?.('journal')}/>}
     <Row title={label('cash')} value={current.cash} onClick={()=>onDetail?.('cash')} highlight/>
   </Table><Panel title="Arus Masuk dan Keluar Eksternal">
     {['cash_in','cash_out'].map(k=><Row key={k} title={label(k)} value={n(current[k])==null?null:expenses.has(k)?-n(current[k]):current[k]} onClick={()=>onDetail?.(k)}/>)}
     <p className={s.helper}>Arus per kategori ditelusuri dari jurnal. Mutasi antarkas/bank tidak dihitung sebagai penerimaan atau pengeluaran eksternal.</p>
   </Panel>{graph}</>}
   {tab==='trend'&&<>{graph}{groups.map(([id])=><Trend key={id} title={'Tren '+label(id)} {...{series,id,onDetail}}/>)}</>}
 </>;
}
function Equity({data,current,onDetail,onView}){
 const movements=Array.isArray(data.equityMovements)?data.equityMovements:[];
 const lines=movements.length?movements:[{key:'opening_equity',label:label('opening_equity'),amount:current.opening_equity},{key:'net_income',label:'Laba Bersih Periode Berjalan',amount:current.net_income},{key:'equity',label:'Saldo Akhir Ekuitas',amount:current.equity}];
 return <>
   <Table period="Jumlah">{lines.map((row,i)=>{
     const last=i===lines.length-1;
     return <Row key={String(row.code??'')+'-'+i} title={row.label||label(row.key||'equity')} value={row.amount} tone={last?'green':undefined} highlight={last}
       onClick={row.code?()=>onDetail?.('statement_account',undefined,{account:String(row.code),accountName:row.label,scope:'flow_equity',value:row.amount}):()=>onDetail?.(row.key||'equity')}/>;
   })}</Table>
   {!movements.length&&<p className={s.helper}>Rincian mutasi modal belum tersedia. Nilai kosong tidak dianggap nol.</p>}
   <button className={s.related} type="button" onClick={()=>onView?.('notes')}><span className={s.icon}><Icon name="notes"/></span><span><strong>Catatan atas Laporan Keuangan</strong><small>Informasi tambahan dan dasar penyusunan laporan.</small></span><b aria-hidden="true">›</b></button>
 </>;
}
function Notes({data}){
 const notes=Array.isArray(data.notes)?data.notes.filter(x=>typeof x==='string'&&x.trim()):[];
 const coverage=data.coverage??{};
 const available=[['income_missing','Jurnal laba rugi tanpa lokasi'],['balance_missing','Jurnal neraca tanpa lokasi'],['cash_unclassified_count','Arus kas belum terklasifikasi'],['no_cost_sales','Baris penjualan tercatat dengan HPP nol']]
  .filter(([k])=>n(coverage[k])!=null&&n(coverage[k])>0);
 const basis=data.basis==='akrual_sederhana'?'Akrual sederhana':data.basis==='kas'?'Kas':null;
 return <><Panel title="Dasar Penyusunan" subtitle={data.periodTitle}>
    <p className={s.helper}>{basis?'Basis yang digunakan PRASARA: '+basis+'. ':''}Penamaan laporan bukan pernyataan bahwa laporan sudah diaudit atau memenuhi seluruh ketentuan SAK/IFRS.</p>
    {notes.length?<ul className={s.notes}>{notes.map((text,i)=><li key={i}>{text}</li>)}</ul>:<p className={s.helper}>Tidak ada catatan otomatis untuk cakupan ini.</p>}
  </Panel>{available.length>0&&<Panel title="Bukti yang Perlu Ditinjau">{available.map(([k,title])=><Row key={k} title={title} value={coverage[k]}/>)}</Panel>}</>;
}
const tabs={
 income:[['report','Laba Rugi'],['trend','Tren'],['analysis','Analisis']],
 balance:[['report','Posisi Keuangan'],['summary','Ringkasan']],
 cash:[['report','Arus Kas'],['trend','Grafik']],
 equity:[['report','Perubahan Ekuitas'],['notes','Catatan']],
 notes:[['report','Perubahan Ekuitas'],['notes','Catatan']],
};
export function FinanceStatementsViews({view,data={},onDetail,onView,validation}){
 const [selection,setSelection]=useState({});
 if(!tabs[view])return null;
 const tab=selection[view]??(view==='notes'?'notes':'report');
 const shared={tab,data,onDetail,onView,validation,current:data.current??{},prior:data.prior??{},series:Array.isArray(data.series)?data.series:[]};
 const Component={income:Income,balance:Balance,cash:Cash,equity:Equity,notes:Notes}[view];
 return <div className={s.view}>
   <Tabs items={tabs[view]} value={tab} onChange={key=>view==='equity'||view==='notes'?onView?.(key==='notes'?'notes':'equity'):setSelection(x=>({...x,[view]:key}))}/>
   <Component {...shared}/>
  </div>;
}
