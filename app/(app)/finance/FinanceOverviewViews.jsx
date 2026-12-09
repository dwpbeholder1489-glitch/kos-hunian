'use client';
import {useId,useState} from 'react';
import NavIcon from '@/components/NavIcon';
import {FINANCE_METRICS,FINANCE_TIMES_KEYS,METRIC_RATIO_KEYS,formatFinanceNumber,knownNumber} from '@/lib/finance-workspace.mjs';
import s from './FinanceOverviewViews.module.css';
const n1=new Intl.NumberFormat('id-ID',{maximumFractionDigits:1});
const monthName=new Intl.DateTimeFormat('id-ID',{month:'short',timeZone:'UTC'});
const palette=['#118447','#197cc3','#8257cc','#d88128'];
const cashPalette=['#16874d','#d8666c','#d89b34','#197cc3'];
const label=(key)=>FINANCE_METRICS[key]?.[0]||key;
const monthKey=r=>String(r?.month??r?.from??'').slice(0,7);
const monthText=r=>monthName.format(new Date(monthKey(r)+'-01T00:00:00Z'));
const value=(n,key)=>formatFinanceNumber(n,key);
const maybe=knownNumber;
const summarize=['revenue','cogs','gross_profit','operating_expense','ebitda','ebit','pretax_income','net_income'];
const compare=['revenue','gross_profit','ebitda','net_income','operating_cash','fcf'];
const ratioGroups=[
 ['profit','Profitabilitas',['gross_margin','ebitda_margin','operating_margin','net_margin','roa','roe'],['gross_margin','ebitda_margin','net_margin']],
 ['liquid','Likuiditas',['current_ratio','cash_ratio','working_capital'],['current_ratio','cash_ratio']],
 ['debt','Solvabilitas',['debt_to_assets','debt_to_equity'],['debt_to_assets']],
 ['eff','Efisiensi',['opex_ratio','asset_turnover'],['opex_ratio']],
];
function short(n){
 if(n===null)return '—';const a=Math.abs(n),sign=n<0?'−':'';
 const sizes=[[1e12,' T'],[1e9,' M'],[1e6,' jt'],[1e3,' rb']];const scale=sizes.find(([q])=>a>=q)??[1,''];
 return sign+n1.format(a/scale[0])+scale[1];
}
function diff(a,b){
 a=maybe(a);b=maybe(b);return a===null||b===null||b===0?null:(a-b)/Math.abs(b);
}
function pc(n){return n===null?'—':(n>0?'+':n<0?'−':'')+n1.format(Math.abs(n)*100)+'%';}
function Panel({title,subtitle,action,actionLabel,children}){
 return <section className={s.panel}><header><div><h3>{title}</h3>{subtitle&&<p>{subtitle}</p>}</div>{action&&<button className={s.arrow} type="button" onClick={action} aria-label={actionLabel??'Buka '+title}><NavIcon name="next" size={18}/></button>}</header>{children}</section>;
}
function Rows({rows,onDetail}){
 return <div className={s.rows}>{rows.map(({key,title,display,amount,highlight,tone})=><button type="button" key={key} data-highlight={highlight||undefined} onClick={()=>onDetail?.(key)}>
  <b>{title||label(key)}</b><strong data-tone={tone??(maybe(amount)<0?'bad':undefined)}>{display??value(amount,key)}</strong><NavIcon name="next" size={14}/>
 </button>)}</div>;
}
function Empty({children}){return <p className={s.empty}>{children||'Belum ada data untuk periode ini.'}</p>;}
function Trend({title,subtitle,series,keys,onDetail,stack=false,lines=true}){
 const uid=useId(),[active,setActive]=useState(null),[focus,setFocus]=useState(null);
 const selected=keys.includes(active)?active:keys[0], colors=stack?cashPalette:palette;
 const flow=keys.slice(0,-1), data=series.flatMap(r=>keys.map(k=>maybe(r[k]))).filter(x=>x!==null);
 const sumSide=(r,sgn)=>flow.reduce((n,k)=>{const v=maybe(r[k])??0;return n+(Math.sign(v)===sgn?v:0)},0);
 const extras=stack?series.flatMap(r=>[sumSide(r,1),sumSide(r,-1)]):[];
 const min=Math.min(0,...data,...extras),max=Math.max(0,...data,...extras),span=max-min||1;
 const x=i=>(i+.5)/Math.max(series.length,1)*480,y=v=>13+(max-v)*120/span;
 const ticks=max===min?[0]:[max,max-span/4,max-span/2,min+span/4,min];
 const formatAxis=n=>FINANCE_TIMES_KEYS.has(keys[0])?n1.format(n)+'×':METRIC_RATIO_KEYS.has(keys[0])?n1.format(n*100)+'%':short(n);
 const w=Math.min(46,285/Math.max(series.length,1));
 return <Panel title={title} subtitle={subtitle}>
 {!data.length?<Empty/>:<>
 <div className={s.legend} role="group" aria-label="Pilih seri grafik">{keys.map((k,i)=><button key={k} type="button" aria-pressed={selected===k} disabled={!series.some(r=>maybe(r[k])!==null)} onClick={()=>setActive(k)}><i style={{background:colors[i]}}/>{label(k)}</button>)}</div>
 <div className={s.chart}><div className={s.axis} aria-hidden="true">{ticks.map(t=><span key={t} style={{top:y(t)/1.48+'%'}}>{formatAxis(t)}</span>)}</div>
 <div className={s.plot} style={{'--points':series.length}} onPointerLeave={()=>setFocus(null)}>
 <svg viewBox="0 0 480 148" preserveAspectRatio="none" aria-hidden="true">
  <defs><linearGradient id={uid} x2="0%" y2="100%"><stop stopColor={colors[0]} stopOpacity=".82"/><stop offset="100%" stopColor={colors[0]} stopOpacity=".19"/></linearGradient></defs>
  {ticks.map(t=><line key={t} y1={y(t)} y2={y(t)} x1="0" x2="480" stroke={t===0?'#b8cac1':'#dae9e0'} />)}
  {keys.map((k,j)=>{
   const v=series.map(r=>maybe(r[k]));const group=selected===k?1:.66;
   if(stack&&j<flow.length||!lines&&j===0)return <g key={k} opacity={group}>{v.map((amount,i)=>{
    if(amount===null||amount===0||stack&&!flow.every(key=>maybe(series[i][key])!==null))return null;
    const pos=stack?flow.slice(0,j).reduce((n,key)=>{const a=maybe(series[i][key]);return n+(Math.sign(a)===Math.sign(amount)?a:0)},0):0;
    return <rect key={i} x={x(i)-w/2} y={Math.min(y(pos),y(pos+amount))} width={w} height={Math.max(1,Math.abs(y(pos)-y(pos+amount)))} rx="3" fill={stack?colors[j]:'url(#'+uid+')'}/>;
   })}</g>;
   const path=v.map((m,i)=>m===null?'':(i===0||v[i-1]===null?'M':'L')+x(i)+' '+y(m)).join(' ');
   return <g key={k} opacity={group}><path d={path} fill="none" stroke={colors[j]} strokeWidth="2" vectorEffect="non-scaling-stroke"/>{v.map((m,i)=>m===null?null:<circle key={i} cx={x(i)} cy={y(m)} r="4" fill={colors[j]}/>)}</g>;
  })}
 </svg>
 <div className={s.chartHit}>{series.map((r,i)=>{
  const k=maybe(r[selected])!==null?selected:keys.find(key=>maybe(r[key])!==null),m=monthText(r);
  return <button key={monthKey(r)} type="button" disabled={!k} title={k?m+' · '+label(k)+' '+value(r[k],k):'Tidak ada data'} aria-label={k?m+' '+label(k)+' '+value(r[k],k):m+' tidak ada data'}
    onClick={()=>onDetail?.(k,monthKey(r))} onFocus={()=>setFocus(i)} onBlur={()=>setFocus(null)} onPointerEnter={()=>setFocus(i)}><span>{m}</span></button>;
 })}</div></div></div>
 {focus!==null&&series[focus]&&<p className={s.tip}>{monthText(series[focus])} · {label(selected)} {value(series[focus][selected],selected)}</p>}
 </>}</Panel>;
}
function Composition({data,onView}){
 const rev=maybe(data.current?.revenue),rows=(data.statements?.income??[]).filter(x=>x?.type==='pendapatan'&&['pendapatan_usaha','retur'].includes(x.cls)&&maybe(x.amount)!==null&&Number(x.amount)!==0);
 const sum=rows.reduce((n,r)=>n+Number(r.amount),0);
 const matches=rev!==null&&Math.abs(sum-rev)<=.01;
 const share=matches&&rev>0&&rows.every(r=>Number(r.amount)>=0);
 let used=0;const stops=share?rows.map((r,i)=>{const from=used;used+=Number(r.amount)/rev*100;return palette[i%palette.length]+' '+from+'% '+used+'%';}):[];
 return <Panel title="Komposisi Pendapatan" subtitle="Berdasarkan akun pendapatan usaha dalam jurnal" action={()=>onView?.('revenue')} actionLabel="Buka detail pendapatan">
  {!rows.length?<Empty/>:<div className={s.composition} data-chart={share}>
   {share&&<button className={s.donut} type="button" onClick={()=>onView?.('revenue')} style={{background:'conic-gradient('+stops.join(',')+')'}} aria-label={'Lihat detail pendapatan '+value(rev,'revenue')}><strong>Rp{short(rev)}</strong></button>}
   <ul>{rows.map((r,i)=><li key={r.code+'-'+i}><i style={{background:palette[i%palette.length]}}/><span>{r.name||r.code}</span><b>{share?n1.format(Number(r.amount)/rev*100)+'%':value(r.amount,'revenue')}</b></li>)}</ul>
  </div>}
  {rows.length>0&&!share&&<p className={s.note}>{matches?'Ada retur atau koreksi; nilai bersih ditampilkan tanpa grafik persentase.':'Total akun belum cocok dengan pendapatan; persentase tidak ditampilkan.'}</p>}
 </Panel>;
}
function Comparison({data,current,prior,onDetail}){
 const growth=['revenue','net_income','operating_cash','fcf'].map(key=>({key,pct:diff(current[key],prior[key])})).filter(x=>x.pct!==null);
 const scale=Math.max(.001,...growth.map(x=>Math.abs(x.pct)));
 return <>
 <Panel title="Perbandingan Kinerja" subtitle={[data.periodTitle,data.priorTitle].filter(Boolean).join(' vs ')}>
  <div className={s.tableWrap}><table><thead><tr><th scope="col">Indikator</th><th scope="col">Periode ini</th><th scope="col">Pembanding</th><th scope="col">Perubahan</th></tr></thead>
  <tbody>{compare.map(k=>{const p=diff(current[k],prior[k]);return <tr key={k}><th scope="row"><button type="button" onClick={()=>onDetail?.(k)}>{label(k)}</button></th>
    <td title={value(current[k],k)}>{short(maybe(current[k]))}</td><td title={value(prior[k],k)}>{short(maybe(prior[k]))}</td><td data-tone={p<0?'bad':p>0?'good':undefined}>{pc(p)}</td></tr>;})}</tbody></table></div>
  <p className={s.note}>Nilai ringkas dalam rupiah. Pertumbuhan = selisih ÷ nilai mutlak pembanding. Tidak dihitung jika pembanding nol atau belum tersedia.</p>
 </Panel>
 <Panel title="Pertumbuhan Utama" subtitle="Perubahan terhadap periode pembanding">
  {growth.length?<div className={s.growth}>{growth.map(({key,pct})=><button type="button" key={key} onClick={()=>onDetail?.(key)}>
    <span className={s.growthPlot}>{pct!==0&&<i data-tone={pct<0?'bad':undefined} style={{height:Math.max(1,Math.abs(pct)/scale*48)+'%',...(pct<0?{top:'50%'}:{bottom:'50%'})}}/>}</span>
    <strong data-tone={pct<0?'bad':'good'}>{pc(pct)}</strong><small>{label(key)}</small>
  </button>)}</div>:<Empty>Belum ada nilai yang bisa dibandingkan.</Empty>}
 </Panel></>;
}
export function FinanceOverviewViews({view='summary',data={},onDetail,onView}){
 const current=data.current??{},prior=data.prior??{};
 const series=(data.series??[]).filter(r=>/^\d{4}-(0[1-9]|1[0-2])$/.test(monthKey(r))).slice(-6);
 const [group,setGroup]=useState('profit');
 const [,groupLabel,ratioKeys,ratioTrend]=ratioGroups.find(x=>x[0]===group)??ratioGroups[0];
 const rows=(keys,options={})=>keys.map(key=>({key,amount:current[key],...options[key]}));
 const net=maybe(current.net_income),cash=maybe(current.operating_cash);
 const insight=net===null||cash===null?'Laba dan kas operasi belum sama-sama tersedia.':net>0&&cash<=0?'Laba positif belum didukung kas operasi. Periksa piutang, persediaan, dan waktu pembayaran.':net>0&&cash>0?'Laba dan kas dari operasi sama-sama positif. Periksa rasio konversi sebelum menyimpulkan kualitas laba.':'Laba bersih dan arus kas mengukur hal yang berbeda; ketuk angka untuk memeriksa transaksi sumber.';
 return <div className={s.views} data-view={view}>
 {view==='cash'?<>
  <Panel title="Arus Kas" subtitle={data.periodTitle}><Rows rows={rows(['operating_cash','investing_cash','financing_cash','net_cash_change'],{net_cash_change:{highlight:true}})} onDetail={onDetail}/></Panel>
  <Trend title="Tren Arus Kas" subtitle="Arus per aktivitas dan perubahan bersih; enam bulan sampai periode terpilih." keys={['operating_cash','investing_cash','financing_cash','net_cash_change']} series={series} onDetail={onDetail} stack/>
  <Panel title="Free Cash Flow (FCF)" subtitle="Kas operasional dikurangi belanja aset tetap tunai."><Rows rows={rows(['fcf','capex','cash_in','cash_out','cash'],{fcf:{highlight:true}})} onDetail={onDetail}/></Panel>
 </>:view==='quality'?<>
  <Panel title="Kualitas Laba" subtitle={data.periodTitle}><Rows rows={[
   {key:'cash_conversion',title:'Konversi Kas',amount:current.cash_conversion},
   {key:'revenue',title:'Kualitas Pendapatan',display:'Lihat rincian'},
   {key:'other_expense',amount:current.other_expense},
   {key:'operating_cash',title:'Dukungan Arus Kas',display:net===null||cash===null?'Belum ada data':net>0&&cash>0?'Positif':net>0?'Perlu dicek':'Lihat tren'},
  ]} onDetail={onDetail}/><p className={s.note}>Sistem tidak menyimpulkan pendapatan berulang tanpa klasifikasi dan riwayat yang memadai.</p></Panel>
  <Trend title="Laba vs Arus Kas Operasional" subtitle="Perbandingan enam bulan dari jurnal." keys={['net_income','operating_cash']} series={series} onDetail={onDetail}/>
  <aside className={s.insight}><NavIcon name="info" size={21}/><div><b>Insight</b><p>{insight}</p></div></aside>
 </>:view==='ratios'?<>
  <div className={s.pills} role="group" aria-label="Jenis rasio">{ratioGroups.map(([k,name])=><button key={k} type="button" aria-pressed={group===k} onClick={()=>setGroup(k)}>{name}</button>)}</div>
  <Panel title={'Rasio '+groupLabel}><Rows rows={rows(ratioKeys)} onDetail={onDetail}/>{group==='profit'&&<p className={s.note}>ROA/ROE memakai saldo awal dan akhir. Tidak disetahunkan.</p>}</Panel>
  <Trend key={group} title={'Tren '+groupLabel} subtitle="Ketuk bulan untuk membuka data sumber." keys={ratioTrend} series={series} onDetail={onDetail} />
 </>:view==='compare'?<Comparison {...{data,current,prior,onDetail}}/>:<>
  <Panel title="Ringkasan Kinerja" subtitle={data.periodTitle}><Rows rows={summarize.map(key=>({key,amount:['cogs','operating_expense'].includes(key)&&maybe(current[key])!==null?-Number(current[key]):current[key],highlight:key==='net_income'}))} onDetail={onDetail}/></Panel>
  <Composition data={data} onView={onView}/>
 </>}
 </div>;
}
