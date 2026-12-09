'use client';

import {useState} from 'react';
import Link from 'next/link';
import {knownNumber as number,formatFinanceNumber} from '@/lib/finance-workspace.mjs';
import {pathAllowed} from '@/lib/business';
import {PERFORMANCE_METRICS} from '@/lib/finance-performance.mjs';
import s from './FinancePerformance.module.css';

const MENU=[['profit','Profitabilitas','bars'],['efficiency','Efisiensi Operasional','layers'],['returns','Return & Investasi','target'],['unit','Unit Economics','grid'],['products','Profitabilitas Produk','box'],['customers','Profitabilitas Pelanggan','people'],['compare','Perbandingan Kinerja','switch'],['ranking','Peringkat Kinerja','trophy'],['targets','Target & Pencapaian','target']];
const glyph={bars:'M3 20h18M5 17V9h3v8m3 0V4h3v13m3 0v-6h3v6',layers:'M2 8l10-6 10 6-10 6-10-6m0 5l10 6 10-6M2 18l10 5 10-5',target:'M20 10a9 9 0 1 1-6-7m-2 4a5 5 0 1 0 5 5m-5 0 9-9m-5 0h5v5',grid:'M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z',box:'M3 7l9-5 9 5v10l-9 5-9-5zm0 0 9 5 9-5m-9 5v10',people:'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm6-7a4 4 0 0 1 0 6m-6 4c-5 0-7 2-7 5v2h14v-2c0-3-2-5-7-5zm7 0c4 0 6 2 6 5v2h-3',switch:'M3 8h16m-4-4 4 4-4 4m6 4H5m4-4-4 4 4 4',trophy:'M7 3h10v7a5 5 0 0 1-10 0zm0 2H3v3a4 4 0 0 0 4 4m10-7h4v3a4 4 0 0 1-4 4m-5 3v5m-5 1h10'};
const Icon=({type,size=22})=><svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={glyph[type]??glyph.bars}/></svg>;
const names={revenue:'Pendapatan',cogs:'Harga Pokok Penjualan',gross_profit:'Laba Kotor',opex:'Beban Operasional',net_profit:'Laba Bersih',ebitda:'EBITDA',ebit:'EBIT',gross_margin:'Gross Margin',operating_margin:'Operating Margin',net_margin:'Net Margin',ebitda_margin:'EBITDA Margin',contribution_margin:'Margin Kontribusi',contribution_profit:'Laba Kontribusi',roi:'ROI',roa:'ROA',roe:'ROE',roic:'ROIC',wacc:'WACC (Biaya Modal Rata-rata)',eva:'Economic Value Added (EVA)',bep:'Break-Even Point (BEP)',ltv:'Lifetime Value (LTV)',cac:'Biaya Akuisisi Pelanggan (CAC)',operating_expense_ratio:'Operating Expense Ratio',cost_income_ratio:'Cost to Income Ratio',inventory_turnover:'Inventory Turnover',fixed_asset_turnover:'Fixed Asset Turnover',total_asset_turnover:'Total Asset Turnover'};
const ratios=new Set('gross_margin operating_margin net_margin ebitda_margin contribution_margin roi roa roe roic wacc operating_expense_ratio cost_income_ratio'.split(' '));
const times=new Set(['inventory_turnover','fixed_asset_turnover','total_asset_turnover']);
const nf=new Intl.NumberFormat('id-ID',{maximumFractionDigits:2});
const compact=new Intl.NumberFormat('id-ID',{notation:'compact',maximumFractionDigits:1});
const months=new Intl.DateTimeFormat('id-ID',{month:'short',timeZone:'UTC'});
const palette=['#15954a','#2186cd','#8655cc','#ca8a1c','#168575','#b04456','#5b6b81'];
const title=k=>names[k]??k;
const n=number, num=(v,suffix='')=>n(v)==null?'—':nf.format(n(v))+suffix;
const rp=v=>n(v)==null?'—':n(v)<0?'('+formatFinanceNumber(-n(v),'')+')':formatFinanceNumber(n(v),'');
const fm=(v,k)=>ratios.has(k)?num(v,'%'):times.has(k)?num(v,'×'):rp(v);
const arr=v=>Array.isArray(v)?v:[];
const drill=(fn,key,month)=>fn&&Object.hasOwn(PERFORMANCE_METRICS,key)?()=>fn(key,month?{month}:undefined):undefined;
const pctChange=(a,b)=>n(a)==null||!(n(b)>0)?null:(n(a)-n(b))/n(b)*100;
const tone=v=>n(v)<0?'negative':undefined;

function Panel({heading,caption,children}){return <section className={s.panel}><header><h3>{heading}</h3>{caption&&<p>{caption}</p>}</header>{children}</section>;}
function Hint({children}){return <p className={s.hint}>{children}</p>;}
function Row({label,value,reason,action,emphasis,basis,icon}){
 const Tag=action?'button':'div';
 return <Tag {...(action?{type:'button',onClick:action}:{})} className={s.row} data-emphasis={emphasis||undefined}>
  <span>{icon&&<i><Icon type={icon} size={16}/></i>}{label}{basis==='configured'&&<small className={s.scenario}>Skenario</small>}
  {reason&&<small>{reason}</small>}</span><strong data-sign={String(value).startsWith('(')||String(value).startsWith('-')?'negative':undefined}>{value}</strong>
 </Tag>;
}
function KPIs({keys,metrics,basis,reasons,onDetail}){
 return <div className={s.kpis}>{keys.map((k,i)=>{
  const action=drill(onDetail,k),Tag=action?'button':'div';
  return <Tag key={k} {...(action?{type:'button',onClick:action}:{})}>
   <span className={s.kpiIcon}><Icon type={['target','layers','bars','box'][i%4]}/></span>
   <span>{title(k)}<strong data-sign={tone(metrics[k])}>{fm(metrics[k],k)}</strong>
   {basis[k]==='configured'&&<small className={s.scenario}>Skenario</small>}
   {n(metrics[k])==null&&reasons[k]&&<small>{reasons[k]}</small>}</span>
  </Tag>;
 })}</div>;
}
function Chart({heading,items,trend,onDetail,caption}){
 const p=arr(trend).map(row=>({month:String(row.month??'').slice(0,7),metrics:row.metrics??{}})).filter(x=>/^\d{4}-(0[1-9]|1[0-2])$/.test(x.month)).slice(-6);
 const all=p.flatMap(row=>items.map(k=>n(row.metrics[k]))).filter(v=>v!=null);
 if(!all.length)return <Panel {...{heading,caption}}><Hint>Belum ada data historis yang dapat dibandingkan.</Hint></Panel>;
 const max=Math.max(0,...all), min=Math.min(0,...all), axis=items[0], scale=v=>ratios.has(axis)?num(v,'%'):times.has(axis)?num(v,'×'):compact.format(v);
 const px=i=>44+(i+.5)*308/p.length,py=v=>109-94*(v-min)/(max-min||1);
 return <Panel {...{heading,caption}}>
  <div className={s.chart}><svg viewBox="0 0 360 119" preserveAspectRatio="none" aria-hidden="true">
   {[0,1,2,3].map(i=>{const yy=15+i*31.3;return <g key={i}><line x1="43" x2="352" y1={yy} y2={yy}/>{(i===0||i===3)&&<text x="38" y={yy+4} textAnchor="end">{scale(i===0?max:min)}</text>}</g>;})}
   {items.map((k,i)=>{
    let d='',started=false;
    p.forEach((x,idx)=>{const y=n(x.metrics[k]);if(y==null){started=false;return;}d+=(started?' L':' M')+px(idx)+','+py(y);started=true;});
    return <g key={k} color={palette[i%palette.length]}><path d={d}/>{p.map((x,idx)=>n(x.metrics[k])==null?null:<circle key={idx} cx={px(idx)} cy={py(n(x.metrics[k]))} r="3.1"/>)}</g>;
   })}
  </svg><div className={s.axis} style={{gridTemplateColumns:'repeat('+p.length+',minmax(0,1fr))'}}>{p.map((r,i)=>{
   const summary=items.map(k=>title(k)+': '+fm(r.metrics[k],k)).join(', ');
   const primary=items.find(k=>n(r.metrics[k])!=null&&Object.hasOwn(PERFORMANCE_METRICS,k));
   const action=drill(onDetail,primary,r.month),Tag=action?'button':'span';
   return <Tag key={r.month+i} {...(action?{type:'button',onClick:action}:{})} aria-label={r.month+', '+summary} title={summary}>{months.format(new Date(r.month+'-01T00:00:00Z'))}</Tag>;
  })}</div></div>
  <div className={s.legend}>{items.map((k,i)=><span key={k}><i style={{background:palette[i]}}/>{title(k)}</span>)}</div>
 </Panel>;
}
function Native({href,kos,children}){
 if(typeof href!=='string'||!/^\/[a-z0-9][^\s]*$/i.test(href)||href.includes('\\')||!kos||!pathAllowed(kos,href.split(/[?#]/)[0]))return null;
 return <Link className={s.link} href={href}>{children}<span aria-hidden="true">›</span></Link>;
}
function Action({onClick,children}){return <button type="button" className={s.link} onClick={onClick}>{children}<span aria-hidden="true">›</span></button>;}
function Signals({signals,kos}){
 const rows=arr(signals);
 return <Panel heading="Insight & Tindak Lanjut">{rows.length?rows.map(({key,title,detail,href},i)=><div className={s.signal} key={key??i}>
  <span className={s.kpiIcon}><Icon type="target" size={17}/></span><div><strong>{title}</strong>{detail&&<p>{detail}</p>}{href&&<Native {...{href,kos}}>Buka tindak lanjut</Native>}</div>
 </div>):<Hint>Belum ada temuan berbasis data untuk cakupan ini. Status kinerja tidak ditaksir.</Hint>}</Panel>;
}
function Home({data,performance,onView,kos}){
 return <>
  <section className={s.homeTitle}><span className={s.kpiIcon}><Icon type="bars" size={25}/></span><div><small>Finance</small><h2>Financial Performance</h2><p>Analisis profitabilitas, efisiensi, dan tingkat pengembalian bisnis.</p></div></section>
  <nav aria-label="Bagian Financial Performance" className={s.grid}>{MENU.map(([k,t,icon])=><button key={k} type="button" onClick={()=>onView?.(k)}><Icon type={icon} size={26}/><strong>{t}</strong></button>)}</nav>
  <Signals signals={performance?.signals} kos={kos}/>
 </>;
}
function Hero({k,metrics,data,trend,onDetail}){
 const v=n(metrics[k]);
 const prev=k==='net_profit'?data.prior?.net_income:data.prior?.[k];
 const incomplete=n(data.current?.coverage?.no_cost_sales)>0||n(data.prior?.coverage?.no_cost_sales)>0;
 const delta=incomplete?null:pctChange(v,prev);
 const action=drill(onDetail,k),Tag=action?'button':'div';
 const ys=arr(trend).map(x=>n(x.metrics?.[k])).slice(-6),min=Math.min(...ys.filter(y=>y!=null)),max=Math.max(...ys.filter(y=>y!=null));
 let d='',started=false;
 ys.forEach((y,i)=>{if(y==null){started=false;return;}d+=(started?' L':' M')+(4+i*98/Math.max(ys.length-1,1))+','+(27-(y-min)*22/(max-min||1));started=true;});
 return <Tag className={s.hero} {...(action?{type:'button',onClick:action}:{})}>
  <span className={s.kpiIcon}><Icon type="bars"/></span><span><small>{title(k)}</small><strong data-sign={tone(v)}>{fm(v,k)}</strong>
  {delta!=null&&data.priorTitle&&<span className={s.delta}><b data-sign={tone(delta)}>{delta>0?'↑ +':delta<0?'↓ ':''}{num(delta,'%')}</b> vs {data.priorTitle}</span>}</span>
  {ys.filter(y=>y!=null).length>1&&<svg className={s.spark} viewBox="0 0 107 32" aria-hidden="true"><path d={d} fill="none" stroke="currentColor" strokeWidth="2.3"/></svg>}
 </Tag>;
}
const tabs={
 profit:[['summary','Ringkasan'],['margin','Margin'],['detail','Rincian']],
 efficiency:[['summary','Rasio Efisiensi'],['costs','Biaya Operasional']],
 returns:[['summary','Ringkasan'],['roi','ROI'],['roa','ROA'],['roe','ROE']],
 unit:[['summary','Ringkasan'],['scenario','Skenario']],
 compare:[['mom','Bulanan'],['yoy','Tahunan'],['prior','Periode Pembanding']]
};
function Profit({tab,metrics,reasons,basis,data,trend,onDetail}){
 const income=['revenue','cogs','gross_profit','opex','ebitda','ebit','net_profit'];
 const margins=['gross_margin','operating_margin','ebitda_margin','net_margin'];
 return <>
  <Hero k="net_profit" {...{metrics,data,trend,onDetail}}/>
  {tab!=='margin'&&<Panel heading="Laba Rugi" caption={data.periodTitle}>{income.map(k=>{
   const value=n(metrics[k]);
   return <Row key={k} label={title(k)} value={fm((k==='cogs'||k==='opex')&&value!=null?-value:value,k)}
    reason={tab==='detail'?reasons[k]:undefined} emphasis={k==='net_profit'} action={drill(onDetail,k)}/>;
  })}</Panel>}
  {tab==='margin'&&<Panel heading="Rasio Profitabilitas">{margins.map(k=><Row key={k} label={title(k)} value={fm(metrics[k],k)} reason={reasons[k]} action={drill(onDetail,k)}/>)}</Panel>}
  {(tab==='summary'||tab==='margin')&&<Chart heading="Tren Margin" items={['gross_margin','ebitda_margin','net_margin']} {...{trend,onDetail}}/>}
  {tab==='detail'&&<Hint>Ketuk angka untuk menelusuri jurnal sumber. EBITDA berbeda dari arus kas.</Hint>}
 </>;
}
function Efficiency({tab,metrics,reasons,trend,performance,onDetail,kos}){
 const keys=['operating_expense_ratio','cost_income_ratio','inventory_turnover','fixed_asset_turnover','total_asset_turnover'];
 return <>
  <Panel heading={tab==='costs'?'Biaya Operasional':'Rasio Efisiensi'}>
   {(tab==='costs'?['opex','operating_expense_ratio','cost_income_ratio']:keys).map((k,i)=><Row key={k} label={title(k)} icon={['layers','target','box','grid','bars'][i]}
    value={fm(metrics[k],k)} reason={reasons[k]} action={drill(onDetail,k)}/>)}
   {tab==='costs'&&arr(performance.factors).map(({label,amount},i)=><Row key={i} label={label} value={rp(amount)} />)}
  </Panel>
  {tab==='summary'&&<Chart heading="Tren Efisiensi Aset (TATO)" items={['total_asset_turnover']} {...{trend,onDetail}}/>}
  <Signals signals={performance.signals} kos={kos}/>
 </>;
}

const paramLabels={
 taxRate:'Tarif pajak (%)',costEquity:'Biaya ekuitas (%)',costDebt:'Biaya utang (%)',equityWeight:'Bobot ekuitas (%)',
 investmentCost:'Modal investasi (Rp)',investmentGain:'Hasil investasi bersih (Rp)',variableCost:'Biaya variabel (Rp)',fixedCost:'Biaya tetap (Rp)',
 acquisitionCost:'Biaya akuisisi (Rp)',newCustomers:'Pelanggan baru',averageOrderValue:'Nilai rata-rata pesanan (Rp)',purchasesPerCustomer:'Pesanan per pelanggan per tahun',lifespan:'Durasi pelanggan (tahun)'
};
function Scenario({keys,parameters,onParameters}){
 const [draft,setDraft]=useState(null);
 if(!onParameters)return null;
 const current=draft??parameters??{};
 return <details className={s.parameters}>
  <summary>Asumsi Skenario (bukan angka aktual)</summary>
  <form onSubmit={e=>{e.preventDefault();onParameters({...parameters,...current});setDraft(null);}}>
   <p>Isi hanya asumsi yang dimiliki. Kosongkan untuk tidak menghitung hasil yang bergantung pada asumsi itu. Skenario tidak mengubah jurnal.</p>
   <div>{keys.map(k=><label key={k}>{paramLabels[k]}<input inputMode="decimal" type="text" value={current[k]??''}
     onChange={e=>setDraft({...current,[k]:e.target.value})}/></label>)}</div>
   <footer><button type="submit">Terapkan Skenario</button><button type="button" onClick={()=>{onParameters({...parameters,...Object.fromEntries(keys.map(k=>[k,'']))});setDraft(null);}}>Kosongkan</button></footer>
  </form>
 </details>;
}
function Returns({tab,metrics,reasons,basis,trend,onDetail,parameters,onParameters}){
 const defs={roi:'Pengembalian relatif terhadap modal investasi. Memerlukan input investasi dan hasil yang terukur.',roa:'Laba bersih dibanding rata-rata aset periode terpilih, tidak disetahunkan.',roe:'Laba bersih dibanding rata-rata ekuitas periode terpilih, tidak disetahunkan.'};
 const keys=['roi','roa','roe','roic'];
 return <>
  <KPIs keys={tab==='summary'?keys:[tab]} {...{metrics,reasons,basis,onDetail}}/>
  {tab==='summary'&&<Chart heading="Tren Return" items={['roi','roe','roa']} {...{trend,onDetail}} caption="Angka historis memakai data yang tersedia; skenario saat ini tidak disalin ke masa lalu."/>}
  {tab!=='summary'&&<Panel heading={title(tab)}><Hint>{defs[tab]}</Hint><Chart heading={'Tren '+title(tab)} items={[tab]} {...{trend,onDetail}}/></Panel>}
  {tab==='summary'&&<Panel heading="WACC & Nilai Tambah">{['wacc','roic','eva'].map(k=><Row key={k} label={title(k)} value={fm(metrics[k],k)} reason={reasons[k]} basis={basis[k]} action={drill(onDetail,k)} emphasis={k==='eva'}/>)}</Panel>}
  {(tab==='summary'||tab==='roi')&&<Scenario keys={tab==='roi'?['investmentCost','investmentGain']:['taxRate','costEquity','costDebt','equityWeight','investmentCost','investmentGain']} {...{parameters,onParameters}}/>}
 </>;
}
function Unit({tab,metrics,reasons,basis,onDetail,parameters,onParameters,onView}){
 return <>
  <KPIs keys={['contribution_margin','bep','ltv','cac']} {...{metrics,reasons,basis,onDetail}}/>
  <Panel heading="Ekonomi per Unit"><Row label={title('contribution_profit')} value={fm(metrics.contribution_profit,'contribution_profit')} reason={reasons.contribution_profit} basis={basis.contribution_profit} action={drill(onDetail,'contribution_profit')}/>
  <Hint>Laba kontribusi mengurangi biaya variabel. Ini berbeda dari laba kotor setelah HPP.</Hint></Panel>
  <Scenario keys={['variableCost','fixedCost','acquisitionCost','newCustomers','averageOrderValue','purchasesPerCustomer','lifespan']} {...{parameters,onParameters}}/>
  {tab==='summary'&&onView&&<div className={s.actions}><Action onClick={()=>onView('products')}>Lihat Produk</Action><Action onClick={()=>onView('customers')}>Lihat Pelanggan</Action></div>}
 </>;
}
const dimensions={product:'Produk',category:'Kategori',customer:'Pelanggan',branch:'Cabang',tier:'Ecer / Grosir',segment:'Segmen',service:'Layanan',unit:'Unit bisnis'};
function GroupList({rows,field,onDetail}){
 const max=Math.max(0,...rows.map(r=>Math.abs(n(r[field])??0)));
 return <div className={s.rank}>{rows.map((r,i)=>{
  const val=n(r[field]),width=max>0&&val!=null?Math.abs(val)*100/max:0;
  const Tag=onDetail?'button':'div';
  return <Tag key={r.key??i} {...(onDetail?{type:'button',onClick:()=>onDetail('segment',r)}:{})}><span className={s.rankIcon}><Icon type="box" size={15}/></span><div><strong>{r.label??'Tanpa nama'}</strong>
   <div aria-hidden="true" className={s.bar}><span style={{width:width+'%',background:val<0?'#cb514d':undefined}}/></div>
   <small>{field==='gross_margin'?rp(r.gross_profit):'Pendapatan '+rp(r.revenue)}{r.unknown_cost?' · HPP belum lengkap':''}</small>
  </div><strong data-sign={tone(val)}>{field==='gross_margin'?num(val,'%'):rp(val)}</strong></Tag>;
 })}</div>;
}
function Contribution({rows,totals,coverage,hasMore}){
 const total=n(totals?.gross_profit);
 const sum=rows.reduce((acc,r)=>acc+(n(r.gross_profit)??0),0);
 const complete=!hasMore&&rows.length>0&&total>0&&Math.abs(sum-total)<.01&&rows.every(r=>n(r.gross_profit)!=null&&n(r.gross_profit)>=0&&!(n(r.unknown_cost)>0))&&coverage?.branch_gaps!==true&&coverage?.unknown_cost!==true&&!(n(coverage?.unknown_cost)>0);
 if(!complete)return <Panel heading="Komposisi Kontribusi Laba Kotor"><Hint>Komposisi persentase tidak ditampilkan bila kelompok belum lengkap, mengandung nilai negatif, atau tidak cocok dengan total.</Hint></Panel>;
 const ranked=rows.filter(r=>n(r.gross_profit)>0).sort((a,b)=>n(b.gross_profit)-n(a.gross_profit));
 const shown=ranked.slice(0,5);
 if(ranked.length>5)shown.push({label:'Kelompok lainnya',gross_profit:ranked.slice(5).reduce((acc,r)=>acc+n(r.gross_profit),0)});
 let offset=0;
 const stops=shown.map((r,i)=>{const a=offset;offset+=n(r.gross_profit)/total*100;return palette[i]+' '+a+'% '+offset+'%';});
 return <Panel heading="Komposisi Kontribusi Laba Kotor"><div className={s.mix}>
   <div className={s.donut} style={{background:'conic-gradient('+stops.join(',')+')'}} aria-hidden="true"><span><strong>{compact.format(total)}</strong><small>Laba Kotor</small></span></div>
   <div>{shown.map((r,i)=><Row key={i} icon="box" label={r.label} value={num(n(r.gross_profit)/total*100,'%')}/>)}</div>
 </div></Panel>;
}
function Segments({segments={},view,onView,onDetail}){
 const {dimension='product',rows=[],totals,coverage,loading,error,next_offset,onMore,onDimension,onAllocate,allocation}=segments;
 const [sort,setSort]=useState('gross_profit');
 const rank=arr(rows).filter(r=>n(r[sort])!=null).slice().sort((a,b)=>n(b[sort])-n(a[sort]));
 const label=dimensions[dimension]??'Kelompok';
 const options=view==='products'?['product','category','service','unit']:view==='customers'?['customer','tier','segment']:['category','product','customer','branch','tier','segment','service','unit'];
 const source=coverage?.reason??coverage?.note;
 return <>
   {onDimension&&<label className={s.select}>Kelompok <select value={dimension} onChange={e=>onDimension(e.target.value)}>{options.map(k=><option key={k} value={k}>{dimensions[k]}</option>)}</select></label>}
   {n(totals?.revenue)!=null&&<div className={s.kpis}><div><span className={s.kpiIcon}><Icon type="bars"/></span><span>Pendapatan tercakup<strong>{rp(totals.revenue)}</strong></span></div>
     <div><span className={s.kpiIcon}><Icon type="target"/></span><span>Laba Kotor tercakup<strong>{rp(totals.gross_profit)}</strong></span></div></div>}
   <Panel heading={'Peringkat '+label} caption="Diurutkan dari baris yang sudah dimuat. Ukuran ini bukan laba bersih.">
    <div className={s.tabs} role="group" aria-label="Urutkan berdasarkan">{[['gross_profit','Laba Kotor'],['gross_margin','Margin'],['revenue','Pendapatan']].map(([k,v])=><button key={k} type="button" aria-pressed={sort===k} onClick={()=>setSort(k)}>{v}</button>)}</div>
    {error&&<Hint>{typeof error==='string'?error:'Tidak dapat memuat data kelompok.'}</Hint>}
    {loading&&!rank.length&&<p className={s.hint} role="status">Memuat kelompok…</p>}
    {!loading&&!error&&!rank.length&&<Hint>{source||'Belum ada data kelompok yang dapat diberi peringkat untuk cakupan ini.'}</Hint>}
    {rank.length>0&&<GroupList rows={rank} field={sort} onDetail={onDetail}/>}
    {next_offset!=null&&onMore&&<Action onClick={onMore}>Muat lebih banyak</Action>}
   </Panel>
   {rank.length>0&&<Contribution rows={arr(rows)} totals={totals} coverage={coverage} hasMore={next_offset!=null}/>}
   {source&&rank.length>0&&<Hint>{source}</Hint>}
   {coverage?.branch_gaps&&<Hint>Sebagian jurnal belum memiliki lokasi; angka hanya mencakup transaksi yang terhubung ke cabang ini.</Hint>}
   {coverage?.customer_metadata_current&&<Hint>Nama dan segmen pelanggan mengikuti data pelanggan terkini.</Hint>}
   {coverage?.catalog_metadata_current&&<Hint>Nama dan kategori mengikuti katalog terkini; HPP memakai transaksi yang sudah diposting.</Hint>}
   {coverage?.has_unassigned&&<Hint>Ada jurnal tanpa atribusi lengkap. Nilainya tetap dicatat sebagai kelompok terpisah, bukan dibagi rata.</Hint>}
   {totals?.unknown_cost&&<Hint>HPP tercatat dapat dilihat, tetapi laba kotor total ditahan karena sebagian HPP belum terverifikasi.</Hint>}
   {['product','category'].includes(dimension)&&rows.some(r=>n(r.gross_profit)<0)&&<Panel heading="Tindak Lanjut Margin">
    {rows.filter(r=>n(r.gross_profit)<0).sort((a,b)=>n(a.gross_profit)-n(b.gross_profit)).slice(0,3).map(r=><Row key={r.key} label={r.label} value={rp(r.gross_profit)} reason="Laba kotor negatif. Periksa harga, HPP, dan retur yang teratribusi." action={onDetail?()=>onDetail('segment',r):undefined}/>)}
   </Panel>}
   {onAllocate&&<details className={s.parameters}><summary>Alokasi biaya (skenario)</summary>
    <div className={s.allocation}><Hint>Alokasi simulasi, bukan margin aktual atau jurnal.</Hint>
     <label className={s.select}>Dasar alokasi <select value={typeof allocation==='string'?allocation:allocation?.mode??'direct'} onChange={e=>onAllocate(e.target.value)}>
       <option value="direct">Tanpa alokasi</option><option value="revenue">Proporsi pendapatan</option><option value="gross">Proporsi laba kotor</option>
     </select></label>
     {arr(allocation?.rows??rows).filter(r=>n(r.scenario_profit??r.allocated_profit)!=null).map((r,i)=><Row key={r.key??i} label={r.label??'Kelompok'}
      value={rp(r.scenario_profit??r.allocated_profit)} reason={n(r.allocated_opex)!=null?'Beban dialokasikan '+rp(r.allocated_opex):undefined} basis="configured"/>)}
     {segments.allocationUnavailable&&<Hint>Alokasi tidak dihitung ketika atribusi belum lengkap atau dasar alokasi tidak dapat diverifikasi.</Hint>}
    </div>
   </details>}
   {onView&&view!=='ranking'&&<Action onClick={()=>onView('ranking')}>Buka Peringkat Kinerja</Action>}
 </>;
}
function Compare({performance,tab,data,comparison,metrics,onDetail}){
 const model=performance.comparison?.[tab]??{};
 return <Panel heading={tab==='yoy'?'Perbandingan Tahunan (YoY)':tab==='prior'?'Periode Pembanding':'Perbandingan Bulanan (MoM)'} caption={data.periodTitle}>
   <div className={s.compare}>
    {['revenue','gross_profit','net_profit','gross_margin'].map(k=>{
     const r=model[k];const isObj=r&&typeof r==='object';const points=k==='gross_margin';
     const suffix=points?' poin persentase':'%';
     const val=isObj?(points?r.delta_points??r.delta??r.change:r.change_pct??r.pct_change??r.pct??r.percent??r.change):r;
     const prior=performance.comparison?.periods?.[tab]?.[k]??(isObj?r.prior??r.previous:null);
     const current=metrics[k]??(isObj?r.current??r.actual:null);
     const action=drill(onDetail,k);
     return <div key={k}><Row label={title(k)} value={num(val,suffix)} action={action}/>
       {(n(current)!=null&&n(prior)!=null)&&<Hint>{fm(current,k)} saat ini · {fm(prior,k)} pembanding</Hint>}</div>;
    })}
   </div>
   <Hint>Pertumbuhan nominal menggunakan pembanding positif. Margin dibandingkan dalam poin persentase.</Hint>
 </Panel>;
}
function Targets({targets,kos,onDetail}){
 const rows=arr(targets?.rows??targets);
 return <Panel heading="Target & Pencapaian" caption="Target mengikuti anggaran aktif; tidak dibuat dari data simulasi.">
   {rows.length?rows.map((r,i)=>{
    const a=n(r.actual??r.realisasi),t=n(r.target),gap=a!=null&&t!=null?a-t:null,pct=a!=null&&t>0?a/t*100:null;
    return <Row key={r.key??i} label={r.label??r.key??'Target'} value={num(pct,'%')}
      reason={'Realisasi '+rp(a)+' · Target '+rp(t)+' · Selisih '+rp(gap)} action={onDetail?()=>onDetail('target',r):undefined}/>;
   }):<Hint>Belum ada target terukur untuk filter ini.</Hint>}
   <Native href="/anggaran" kos={kos}>Kelola Anggaran & Target</Native>
 </Panel>;
}
export function FinancePerformance({view='home',onView,data={},comparison,performance={},segments,targets,parameters,onParameters,onDetail,from,to,branch,kos}){
 const [active,setTab]=useState({});
 const items=tabs[view];
 const tab=active[view]??items?.[0]?.[0];
 const shared={view,tab,onView,data,comparison,performance,segments,targets,parameters,onParameters,onDetail,kos,
  metrics:performance.metrics??{},basis:performance.basis??{},reasons:performance.reasons??{},trend:arr(performance.trend)};
 const Component={home:Home,profit:Profit,efficiency:Efficiency,returns:Returns,unit:Unit,products:Segments,customers:Segments,ranking:Segments,compare:Compare,targets:Targets}[view];
 if(!Component)return null;
 return <div className={s.screen}>
   {items&&<div className={s.tabs} role="group" aria-label="Pilih tampilan analisis">{items.map(([k,v])=><button type="button" aria-pressed={tab===k} key={k} onClick={()=>setTab(x=>({...x,[view]:k}))}>{v}</button>)}</div>}
   <Component {...shared}/>
 </div>;
}

