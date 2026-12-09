import {knownNumber as n} from './finance-workspace.mjs';
export const RISK_VIEWS=[['home','Ringkasan'],['health','Health Score'],['risk','Risiko Bisnis'],['assets','Kualitas Aset'],
 ['liquidity','Likuiditas'],['solvency','Solvabilitas'],['resilience','Ketahanan Bisnis'],['controls','Kepatuhan & Kontrol'],
 ['warnings','Peringatan Dini'],['mitigation','Rencana Mitigasi']];
export const DEFAULT_HEALTH_CONFIG={
 liquidity:{weight:20,poor:.75,good:2},solvency:{weight:15,poor:80,good:35},
 profitability:{weight:20,poor:-5,good:15},efficiency:{weight:10,poor:75,good:20},
 asset_quality:{weight:15,poor:45,good:5},cashflow:{weight:20,poor:-15,good:15},
};
const aspect=[
 ['liquidity','Likuiditas','current_ratio','×','higher'],
 ['solvency','Solvabilitas','debt_to_assets','%','lower'],
 ['profitability','Profitabilitas','net_margin','%','higher'],
 ['efficiency','Efisiensi','opex_ratio','%','lower'],
 ['asset_quality','Kualitas Aset · via piutang','overdue_share','%','lower'],
 ['cashflow','Arus Kas','cash_margin','%','higher'],
];
export const RISK_METRICS={
 current_ratio:['Current Ratio','Aset lancar ÷ kewajiban lancar terklasifikasi.','×',['capital_assets','capital_liabilities']],
 quick_ratio:['Quick Ratio','Kas, bank, dan piutang usaha neto ÷ kewajiban lancar terklasifikasi.','×',['capital_quick_assets','capital_liabilities']],
 cash_ratio:['Cash Ratio','Kas & bank ÷ kewajiban lancar terklasifikasi.','×',['cash','capital_liabilities']],
 debt_to_equity:['Debt to Equity Ratio','Total kewajiban dibagi ekuitas buku positif. Ini rasio seluruh kewajiban, bukan hanya utang berbunga.','×',['liabilities','equity']],
 debt_to_assets:['Debt to Asset Ratio','Total kewajiban ÷ aset positif × 100.','%',['liabilities','assets']],
 financing_debt:['Utang Pembiayaan','Saldo utang berbunga yang telah terklasifikasi dari jurnal.','Rp',['liabilities']],
 interest_coverage:['Interest Coverage Ratio','EBIT ÷ beban bunga yang diakui dan positif.','×',['ebit','interest']],
 dscr:['Debt Service Coverage Ratio','Kas tersedia untuk layanan utang ÷ pokok dan bunga terjadwal pada periode yang sama. Tidak diproksikan dari sisa saldo pinjaman.','×',[]],
 cash_runway:['Cash Runway','Kas tersedia ÷ rata-rata pembakaran kas operasi per 30,44 hari. Perlu minimal 28 hari dan arus kas operasi negatif.','bulan',['cash','operating_cash']],
 cash_reserve_months:['Cadangan terhadap OPEX','Kas tersedia ÷ OPEX tercatat yang dinormalisasi per 30,44 hari. Ini bukan runway aktual.','bulan',['cash','operating_expense']],
 overdue_share:['Porsi Piutang Lewat Tempo','Piutang lewat tempo ÷ piutang pada tanggal snapshot. Nilai kosong jika jatuh tempo tak diketahui.','%',['capital_trade_ar']],
 inventory_turnover:['Perputaran Persediaan','HPP ÷ rata-rata saldo persediaan awal/akhir terverifikasi.','×',['cogs','capital_inventory']],
 customer_concentration:['Konsentrasi Pelanggan','Porsi pendapatan bersih pelanggan terbesar yang terhubung; bila ada pendapatan tanpa nama, hasil adalah batas bawah.','%',[]],
 supplier_concentration:['Konsentrasi Supplier','Porsi pembelian stok dari pemasok terbesar; membutuhkan rekonsiliasi pengelompokan pemasok pada cakupan yang sama.','%',[]],
 slow_inventory:['Nilai Persediaan Lambat','Stok positif tanpa penjualan selama jendela observasi yang terverifikasi, bukan penetapan barang rusak.','Rp',[]],
 net_margin:['Margin Bersih','Laba bersih dibagi pendapatan yang positif; ditahan ketika HPP belum lengkap.','%',['net_income','revenue']],
 opex_ratio:['Rasio Beban Operasional','Beban operasional yang tercatat dibagi pendapatan positif.','%',['operating_expense','revenue']],
 cash_margin:['Margin Kas Operasi','Kas operasi bersih dibagi pendapatan positif.','%',['operating_cash','revenue']],
};
const finite=(...a)=>a.every(x=>typeof x==='number'&&Number.isFinite(x));
const ratio=(a,b,scale=1)=>finite(a,b)&&b>0?a/b*scale:null;
const fmt=new Intl.NumberFormat('id-ID',{maximumFractionDigits:2});
const rp=new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0});
const clip=(v,a=0,b=100)=>Math.min(b,Math.max(a,v));
const days=(from,to)=>{if(![from,to].every(d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)))return null;
 const r=(Date.parse(to+'T00:00:00Z')-Date.parse(from+'T00:00:00Z'))/864e5+1;return Number.isFinite(r)&&r>=1&&r<=401?r:null};
export function formatRiskMetric(value,key){
 const v=n(value);if(v==null)return '—';
 const unit=RISK_METRICS[key]?.[2];
 return unit==='Rp'?rp.format(v):fmt.format(v)+(unit==='bulan'?' bulan':unit??'');
}
export function normalizeHealthConfig(input){
 let err=[];const config={};for(const [key,,,unit,direction] of aspect){
  const raw=input?.[key]??DEFAULT_HEALTH_CONFIG[key];
  const weight=n(raw.weight),poor=n(raw.poor),good=n(raw.good);
  const bound=unit==='×'?100:1000;
  if(!finite(weight,poor,good)||weight<1||weight>100||Math.abs(poor)>bound||Math.abs(good)>bound||
    key==='liquidity'&&Math.min(poor,good)<0||direction==='higher'&&good<=poor||direction==='lower'&&good>=poor){
    err.push(key);config[key]={...DEFAULT_HEALTH_CONFIG[key]};
  } else config[key]={weight,poor,good};
 }
 return {config,errors:err};
}
const healthLabel=x=>x==null?'Data belum mencukupi':x>=90?'Sangat sehat':x>=80?'Sehat':x>=70?'Waspada':x>=60?'Berisiko':'Kritis';
const completeSum=a=>a.length&&a.every(x=>n(x)!=null)?a.reduce((s,x)=>s+Number(x),0):null;
function overdueInfo(a,schedule,kind){
 if(a?.status!=='available'||!Array.isArray(a.buckets))return {amount:null,share:null};
 const total=n(a.total);
 const exactUndated=n(schedule?.[kind+'_without_due_date']);
 const undated=Math.max(exactUndated??0,n(a.buckets.find(x=>x.key==='undated')?.amount)??0);
 const amount=exactUndated>0?n(schedule?.[kind+'_overdue_excluded']):completeSum(a.buckets.filter(x=>/^overdue/.test(x.key)).map(x=>x.amount));
 return {amount,share:total===0&&amount===0?0:undated>0?null:ratio(amount,total,100)};
}
const read=(x,...keys)=>{for(const k of keys){const a=n(x?.[k]);if(a!=null)return a;}return null};
const missingCOGS=m=>n(m.coverage?.no_cost_sales)>0;
const schema=(e)=>e?.metrics??e??{};
const toPeople=(x)=>x==null?'Belum dinilai':x>=15?'Sangat tinggi':x>=10?'Tinggi':x>=5?'Sedang':'Rendah';
export function riskPriority(likelihood,impact){
 const a=n(likelihood),b=n(impact);if(!Number.isInteger(a)||!Number.isInteger(b)||a<1||a>5||b<1||b>5)return {priority:null,label:'Belum dinilai'};
 return {priority:a*b,label:toPeople(a*b)};
}
export function buildRiskHealth({data,working,aging,diagnostics,evidence,budget,config,from,to}={}){
 const m=data?.current??{},p=data?.prior??{},u=working?.metrics??{},ex=schema(evidence);
 const cash=n(m.cash),baseCfo=n(m.operating_cash),opex=n(m.operating_expense),equity=n(m.equity),debt=n(m.liabilities),assets=n(m.assets),interest=n(m.interest),ebit=n(m.ebit);
 const dateCount=days(from,to),a=overdueInfo(aging?.receivables,aging?.schedule,'ar'),ap=overdueInfo(aging?.payables,aging?.schedule,'ap');
 const missing=missingCOGS(m),pastMissing=missingCOGS(p);
 const metrics={
  current_ratio:n(u.current_ratio),quick_ratio:n(u.quick_ratio),cash_ratio:n(u.cash_ratio),
  debt_to_equity:debt>=0?ratio(debt,equity):null,debt_to_assets:debt>=0?ratio(debt,assets,100):null,
  financing_debt:read(ex,'financing_debt','debt'),interest_coverage:missing?null:ratio(ebit,interest),
  dscr:read(ex,'dscr','debt_service_coverage'),
  cash_runway:cash!=null&&cash>=0&&dateCount>=28&&baseCfo<0?cash/(-baseCfo/dateCount*30.44):null,
  cash_reserve_months:cash!=null&&cash>=0&&dateCount>=28&&opex>0?cash/(opex/dateCount*30.44):null,
  overdue_share:a.share,inventory_turnover:missing?null:read(ex,'inventory_turnover')??ratio(n(m.cogs),n(working?.balances?.average?.inventory)),
  customer_concentration:read(ex,'customer_concentration','customer_share'),
  supplier_concentration:read(ex,'supplier_concentration','supplier_share'),
  slow_inventory:read(ex,'slow_inventory','slow_inventory_value'),
  net_margin:missing?null:ratio(n(m.net_income),n(m.revenue),100),
  opex_ratio:ratio(opex,n(m.revenue),100),cash_margin:ratio(baseCfo,n(m.revenue),100),
 };
 const reasons={...working?.reasons,...evidence?.reasons};
 const defaultReasons={
   dscr:'Jadwal pokok, bunga, dan kas sebelum layanan utang belum lengkap untuk periode yang sama.',
   cash_runway:'Runway dihitung dari minimal 28 hari ketika kas operasi tercatat negatif.',
   cash_reserve_months:'Perlu setidaknya 28 hari dan OPEX positif.',
   overdue_share:'Perlu snapshot piutang bertanggal dan cakupan yang dapat diverifikasi.',
   inventory_turnover:missing?'HPP sebagian penjualan belum tercatat.':'Perlu HPP dan saldo persediaan awal/akhir yang lengkap.',
   net_margin:missing?'HPP sebagian penjualan belum tercatat.':'Perlu pendapatan positif dan laba dari jurnal.',
   interest_coverage:missing?'EBIT belum andal karena sebagian HPP belum tercatat.':'Perlu EBIT terverifikasi dan beban bunga positif.',
 };
 for(const k of Object.keys(metrics))if(metrics[k]==null&&!reasons[k])reasons[k]=defaultReasons[k]??'Data aktual pada cakupan ini belum mencukupi.';
 const {config:cfg,errors}=normalizeHealthConfig(config);
 const components=aspect.map(([key,label,metric,unit])=>{
   const value=metrics[metric],{weight,poor,good}=cfg[key],score=value==null?null:clip((value-poor)/(good-poor)*100);
   return {key,label,metric,value,unit,weight,poor,good,score,reason:value==null?reasons[metric]:null};
 });
 const sum=components.reduce((acc,x)=>acc+x.weight,0);
 const score=errors.length===0&&components.every(x=>x.score!=null)?
  Math.round(components.reduce((acc,x)=>acc+x.score*x.weight,0)/sum):null;
 const w=[],add=(key,title,detail,impact,severity,href,metric=key,basis='identified')=>w.push({key,title,detail,impact,severity,href,metric,basis});
 if(a.share>=15&&a.amount>0)add('overdue_share','Piutang lewat tempo menumpuk','Periksa umur piutang dan prioritaskan penagihan dokumen bernilai besar.',a.amount,a.share>=35?'high':'medium','/finance?m=cash&capital=receivable');
 if(ap.amount>0)add('overdue_payable','Utang lewat tempo tercatat','Pastikan status pembayaran dan jadwal pemasok.',ap.amount,'high','/finance?m=cash&capital=payable',null);
 const sched=aging?.schedule;
 if(sched?.status==='available'&&finite(cash)&&Array.isArray(sched.days)&&sched.days.length&&sched.days.every(x=>n(x.net)!=null)){
   let running=cash,low=cash;for(const d of sched.days){running+=n(d.net);low=Math.min(low,running)}
   if(low<0)add('cash_shortfall','Jadwal tercatat berpotensi menekan kas','Ini potensi dari dokumen terjadwal, belum termasuk dokumen lewat tempo, tanpa tanggal, atau transaksi mendatang.',Math.abs(low),'high','/finance?m=cash&capital=forecast',null,'projected');
 }
 if(metrics.current_ratio!=null&&metrics.current_ratio<1)add('current_ratio','Aset lancar di bawah kewajiban lancar','Periksa kecukupan aset lancar dan kewajiban yang segera jatuh tempo.',null,'high','/finance?m=risk&risk=liquidity');
 if(metrics.cash_runway!=null&&metrics.cash_runway<2)add('cash_runway','Cadangan kas kurang dari dua bulan laju pembakaran','Tinjau pengeluaran dan ulangi simulasi dengan keterlambatan penagihan.',null,'high','/finance?m=risk&risk=resilience',null,'projected');
 const priorMargin=pastMissing?null:ratio(n(p.net_income),n(p.revenue),100);
 if(finite(priorMargin,metrics.net_margin)&&priorMargin-metrics.net_margin>=2)add('net_margin','Margin bersih menurun',fmt.format(priorMargin-metrics.net_margin)+' poin persentase dibanding periode pembanding. Periksa biaya dan perubahan bauran pendapatan.',null,'medium','/finance?m=performance&performance=compare');
 if(finite(n(p.liabilities),debt)&&n(p.liabilities)>0&&debt>n(p.liabilities)*1.2)add('debt_to_assets','Kewajiban bertambah lebih dari 20%','Periksa jurnal kewajiban dan jadwal pembayaran sebelum menetapkan risiko kredit.',debt-n(p.liabilities),'medium','/finance?m=risk&risk=solvency');
 if(metrics.interest_coverage!=null&&metrics.interest_coverage<1)add('interest_coverage','EBIT tidak menutup beban bunga','Periksa bunga terutang dan arus kas untuk membayar kewajiban. Ini bukan kesimpulan gagal bayar.',null,'high','/finance?m=risk&risk=solvency');
 if(metrics.dscr!=null&&metrics.dscr<1)add('dscr','Kas layanan utang di bawah jadwal','Tinjau jadwal pokok dan bunga serta sumber kas yang tersedia.',null,'high','/finance?m=risk&risk=solvency');
 if(metrics.customer_concentration>=35)add('customer_concentration','Pendapatan terkonsentrasi pada satu pelanggan','Porsi terverifikasi mencapai '+fmt.format(metrics.customer_concentration)+'%. Uji kehilangan pelanggan utama dan diversifikasi kanal.',null,'medium','/finance?m=performance&performance=customers');
 if(metrics.supplier_concentration>=50)add('supplier_concentration','Pembelian terkonsentrasi pada satu supplier','Siapkan pemasok cadangan dan telaah syarat pembayaran.',null,'medium','/belanja');
 if(metrics.slow_inventory>0)add('slow_inventory','Ada persediaan tidak bergerak','Cek penjualan dan hasil stok opname sebelum menetapkan tindakan.',metrics.slow_inventory,'medium','/barang');
 if(missing)add('missing_cost','Ada penjualan tanpa HPP tercatat','Periksa jurnal dan modal produk sebelum mengandalkan margin.',null,'high','/finance?m=accounting',null);
 const bridge=Array.isArray(diagnostics?.items)?diagnostics.items:Array.isArray(diagnostics?.findings)?diagnostics.findings:[];
 const controls=bridge.map((f,i)=>({key:f.key??f.code??'control_'+i,title:f.title??f.label??'Validasi jurnal',detail:f.detail??f.description??f.reason??'',severity:f.severity??f.status??'normal',href:f.href??'/finance?m=accounting'}));
 for(const issue of controls){
  if(['duplicate_posting','missing_pos_journal','journal_unbalanced','bank_reconciliation'].includes(issue.key))
    add(issue.key,issue.title,issue.detail,null,issue.severity==='critical'?'high':'medium',issue.href,null);
 }
 const variance=budget?.totals?.variance??{};
 if(n(variance.opex)<0)add('budget_opex','Biaya operasional melebihi anggaran disetujui','Anggaran dan realisasi mencakup periode yang sama. Cek kelompok biaya penyumbang selisih.',-n(variance.opex),'medium','/finance?m=budget&budget=variance',null);
 if(n(variance.revenue)<0)add('budget_revenue','Pendapatan di bawah target disetujui','Bandingkan realisasi dan target periode yang setara.',-n(variance.revenue),'medium','/finance?m=budget&budget=kpi',null);
 const resilienceComponents=[
  {key:'reserve',label:'Likuiditas darurat',score:metrics.cash_reserve_months==null?null:clip(metrics.cash_reserve_months/3*100),reason:reasons.cash_reserve_months},
  {key:'clients',label:'Diversifikasi pelanggan',score:metrics.customer_concentration==null||evidence?.coverage?.customer_complete===false?null:clip(100-metrics.customer_concentration),reason:reasons.customer_concentration},
  {key:'suppliers',label:'Diversifikasi supplier',score:metrics.supplier_concentration==null?null:clip(100-metrics.supplier_concentration),reason:reasons.supplier_concentration},
 ];
 const rs=resilienceComponents.every(x=>x.score!=null)?Math.round(resilienceComponents.reduce((acc,x)=>acc+x.score,0)/resilienceComponents.length):null;
 return {score,label:healthLabel(score),components,config:cfg,configErrors:errors,trend:[...(data?.series??[])].filter(x=>x.month).map(x=>({month:x.month,score:x.from===from&&x.to===to?score:null,net_margin:missingCOGS(x)?null:ratio(n(x.net_income),n(x.revenue),100)})),
  metrics,reasons,warnings:w,aging:{receivables:aging?.receivables,payables:aging?.payables},controls,
  resilience:{score:rs,label:rs==null?'Data ketahanan belum lengkap':rs>=75?'Tangguh menurut profil ini':'Perlu diuji',components:resilienceComponents},
  evidence:evidence??null,periodDays:dateCount};
}
export function stressRisk({data,health,stress={},from,to}={}){
 const observed=days(from,to),m=data?.current??{},errors=[];
 const field=(k,b=100)=>{const raw=stress[k];if(raw==null||String(raw).trim()==='')return 0;const v=n(raw);if(v==null||v<0||v>b){errors.push(k);return null}return v};
 const rd=field('revenueDrop'),cd=field('costIncrease',300),outage=field('downtimeDays',observed??0),delay=field('delayDays',365);
 const lose=[true,'true','yes',1].includes(stress.loseCustomer),customer=lose?n(health?.metrics?.customer_concentration):0;
 if(lose&&(customer==null||health?.evidence?.coverage?.customer_complete!==true))errors.push('loseCustomer');
 const input=n(stress.delayAmount);
 if(stress.delayAmount!=null&&String(stress.delayAmount).trim()!==''&&(input==null||input<0))errors.push('delayAmount');
 const opening=n(stress.openingCash);
 if(stress.openingCash!=null&&String(stress.openingCash).trim()!==''&&opening==null)errors.push('openingCash');
 const baseRevenue=n(m.revenue),fixed=n(m.operating_expense),baseCogs=missingCOGS(m)?null:n(m.cogs);
 const remain=errors.length===0&&finite(rd,cd,outage,customer,observed)&&customer>=0&&customer<=100?(1-rd/100)*(1-customer/100)*(1-outage/observed):null;
 const revenue=finite(remain,baseRevenue)?baseRevenue*remain:null;
 const cogs=finite(remain,baseCogs,cd)?baseCogs*remain*(1+cd/100):null;
 const costs=finite(fixed,cd)?fixed*(1+cd/100):null;
 const dep=n(m.depreciation),am=n(m.amortization);
 const op=finite(revenue,cogs,costs,dep,am)?revenue-cogs-costs-dep-am:null;
 const delta=finite(op,n(m.operating_profit))?op-n(m.operating_profit):null;
 const deferred=delay===0?0:finite(delay,input,observed)?input*Math.min(delay/observed,1):null;
 const fcf=finite(n(m.fcf),delta,deferred)?n(m.fcf)+delta-deferred:null;
 // No closing balance without an explicit opening for the modeled repeat period; existing closing balance isn't used twice.
 const cash=finite(opening,fcf)?opening+fcf:null;
 return {active:Object.values(stress).some(v=>v===true||typeof v==='string'&&v.trim()!==''&&v!=='false'||typeof v==='number'&&Number.isFinite(v)),periodDays:observed,revenue,operating_profit:op,fcf,cash,loss:finite(delta)?Math.max(0,-delta):null,delayImpact:deferred,invalid:errors,
  notes:['Simulasi selama durasi laporan, bukan transaksi atau prediksi gagal bayar.',
   'Penurunan penjualan, kehilangan pelanggan, dan hari gangguan digabung secara berurutan, bukan dijumlahkan.',
   'HPP diasumsikan mengikuti volume; kenaikan biaya diterapkan pada HPP per unit dan beban operasional. Penyusutan tidak diubah.',
   'FCF skenario memakai FCF aktual ditambah perubahan laba operasional sebagai pendekatan kas sebelum perubahan pajak dan pendanaan, dikurangi pembayaran yang tertunda. Saldo akhir perlu saldo pembukaan simulasi.']};
}
export function financeRiskExport(health,register,results,{from,to,business,branch}){
 return {title:'PRASARA Finance · Financial Health & Risk',business,period:from+' s.d. '+to+' · '+branch,sheets:[
 {name:'Skor Kesehatan Internal',cols:['Aspek','Nilai','Satuan','Skor','Bobot','Dasar'],types:['s','r','s','r','r','s'],rows:health.components.map(c=>[c.label,c.value,c.unit,c.score,c.weight,c.reason??RISK_METRICS[c.metric][1]])},
 {name:'Indikator Aktual',cols:['Indikator','Nilai','Satuan','Dasar'],types:['s','r','s','s'],rows:Object.entries(RISK_METRICS).map(([k,[label,formula,unit]])=>[label,health.metrics[k],unit,health.reasons[k]??formula])},
 {name:'Peringatan',cols:['Temuan','Basis','Dampak Rupiah','Tindak Lanjut'],types:['s','s','r','s'],rows:health.warnings.map(x=>[x.title,x.basis==='projected'?'Potensi':'Teridentifikasi',x.impact,x.detail])},
 {name:'Risk Register',cols:['Risiko','Kemungkinan','Dampak','Skor','Tenggat','Status'],types:['s','r','r','r','s','s'],rows:(register?.rows??[]).map(x=>[x.title,x.likelihood,x.impact,riskPriority(x.likelihood,x.impact).priority,x.due_date,x.status])},
 {name:'Stress Test Bukan Aktual',cols:['Pendapatan','Laba Operasional','FCF','Saldo Kas','Dampak'],types:['r','r','r','r','r'],rows:results?.active?[[results.revenue,results.operating_profit,results.fcf,results.cash,results.loss]]:[]},
 ]};
}

