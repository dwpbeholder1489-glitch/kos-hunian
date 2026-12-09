// Integrates already-computed financial evidence. This layer neither forecasts nor writes transactions.
import {knownNumber as n} from './finance-workspace.mjs';

export const FINANCE_INTELLIGENCE_SETTINGS=Object.freeze({
  marginDeclinePp:2,opexShareIncreasePp:2,minLiquidityRatio:1,revenueDeclinePct:10,
});
const limits={marginDeclinePp:[.01,100],opexShareIncreasePp:[.01,100],minLiquidityRatio:[.05,20],revenueDeclinePct:[.01,100]};
export function normalizeIntelligenceSettings(input={}){
  return Object.fromEntries(Object.entries(FINANCE_INTELLIGENCE_SETTINGS).map(([key,fallback])=>{
    const v=n(input?.[key]),[min,max]=limits[key];
    return [key,v!==null&&v>=min&&v<=max?v:fallback];
  }));
}
const DAY=864e5;
const monthPattern=/^\d{4}-(0[1-9]|1[0-2])$/;
const date=s=>{
  if(typeof s!=='string'||!/^\d{4}-\d\d-\d\d$/.test(s))return null;
  const v=Date.parse(s+'T00:00:00Z');
  return Number.isFinite(v)&&new Date(v).toISOString().slice(0,10)===s?v:null;
};
const validRange=(a,b)=>date(a)!==null&&date(b)!==null&&a<=b;
const countDays=(a,b)=>validRange(a,b)?(date(b)-date(a))/DAY+1:null;
const monthSpan=(a,b)=>{
  if(!validRange(a,b)||!a.endsWith('-01')||new Date(date(b)+DAY).getUTCDate()!==1)return null;
  return (Number(b.slice(0,4))-Number(a.slice(0,4)))*12+Number(b.slice(5,7))-Number(a.slice(5,7))+1;
};
const aligned=(a,b,c,d)=>{
  if(!validRange(a,b)||!validRange(c,d)||d>=a)return false;
  const days=countDays(a,b),prev=countDays(c,d);
  const months=monthSpan(a,b);
  return days===prev||(months!==null&&months===monthSpan(c,d));
};
const numeric=(...xs)=>xs.map(n).find(x=>x!==null)??null;
const amount=x=>n(x)!==null;
const text=x=>typeof x==='string'&&x.trim()?x.trim():null;
const branchKey=x=>x==null||x===''?null:x;
const permittedScope=(value,from,to,branchId)=>{
  if(!value||typeof value!=='object')return false;
  const own=(k)=>Object.hasOwn(value,k);
  return (!own('from')||value.from===from)&&(!own('to')||value.to===to)&&
    (!own('branch_id')||branchKey(value.branch_id)===branchId)&&
    (!own('branchId')||branchKey(value.branchId)===branchId);
};
const HPP=x=>n(x?.coverage?.no_cost_sales);
const rupiah='Jurnal terposting';
const urls={
  overview:'/finance?m=overview',profit:'/finance?m=performance&performance=profit',
  costs:'/finance?m=performance&performance=efficiency',accounting:'/finance?m=accounting',
  compare:'/finance?m=performance&performance=compare',liquidity:'/finance?m=risk&risk=liquidity',
  variance:'/finance?m=budget&budget=variance',receivables:'/finance?m=cash&capital=receivable',
  forecast:'/finance?m=budget&budget=forecast',cashForecast:'/finance?m=cash&capital=forecast',
  simulate:'/finance?m=budget&budget=simulate',products:'/finance?m=performance&performance=products',
  customers:'/finance?m=performance&performance=customers',supplier:'/belanja',stock:'/barang',
};
const difference=(x,y)=>amount(x)&&amount(y)?n(x)-n(y):null;
const pct=x=>amount(x)?n(x)*100:null;
const deNoise=x=>x==null?null:Math.abs(x)<1e-9?0:x;
const figures=(...xs)=>xs.filter(x=>x&&amount(x.value));
const point=(label,value,unit='idr')=>({label,value:n(value),unit});
const base=({id,section,title,summary,source,formula,value,prior,delta,impact,unit='idr',deltaUnit,metric,href,confidence='verified',coverage='Cakupan terverifikasi',level='info',evidence=[],...rest})=>({
  id,section,title,summary,source,formula,value:n(value),prior:n(prior),delta:deNoise(n(delta)),impact:n(impact),
  unit,deltaUnit:deltaUnit??(unit==='percent'?'pp':unit),metric:metric??null,href:href??null,confidence,coverage,level,evidence,...rest,
});

export function buildFinanceIntelligence({overview,workingCapital,budget,risk,performance,segments,forecast,from,to,branchId,settings}={}){
  const config=normalizeIntelligenceSettings(settings);
  const out={descriptive:[],diagnostic:[],predictive:[],prescriptive:[]};
  const add=(section,card)=>out[section].push(base({section,...card}));
  const todayFrom=from??overview?.from;
  const todayTo=to??overview?.to;
  const expectedBranch=branchKey(branchId)??branchKey(overview?.branch_id);
  const selected=validRange(todayFrom,todayTo);
  const scoped=value=>selected&&permittedScope(value,todayFrom,todayTo,expectedBranch);
  const o=scoped(overview)?overview:null;
  const pr=scoped(performance)?performance:null;
  const w=scoped(workingCapital)?workingCapital:null;
  const plan=scoped(budget)?budget:null;
  const h=scoped(risk)&&(!risk?.evidence||scoped(risk.evidence))?risk:null;
  const fc=scoped(forecast)?forecast:null;
  const sg=scoped(segments??performance?.segments??(Array.isArray(performance?.rows)?performance:null))
    ?(segments??performance?.segments??performance):null;
  const c=o?.current??{},p=o?.prior??{},metrics=pr?.metrics??{},previous=pr?.comparison?.periods?.prior??{};
  const priorFrom=o?.prior_from??p?.from,priorTo=o?.prior_to??p?.to;
  const hasComparable=!!o&&aligned(todayFrom,todayTo,priorFrom,priorTo)&&(!p?.from||p.from===priorFrom)&&(!p?.to||p.to===priorTo);
  const hppCount=numeric(HPP(c),n(o?.coverage?.no_cost_sales));
  const hppMissing=hppCount>0||pr?.warned===true;
  const profitKnown=!hppMissing&&(hppCount===0||pr?.warned===false);
  const priorProfitKnown=hasComparable&&HPP(p)===0;
  const notes={};
  if(!o)notes.overview='Ringkasan jurnal belum tersedia untuk periode atau cabang yang dipilih.';
  if(!hasComparable)notes.comparison='Rentang pembanding belum tersedia atau durasi kalender tidak setara. Selisih antarperiode tidak dihitung.';
  if(!profitKnown)notes.profit=hppMissing?'Sebagian penjualan belum memiliki HPP tercatat. Margin dan laba belum andal.':'Cakupan HPP belum terverifikasi.';
  if(!w||n(w.metrics?.current_ratio)===null)notes.liquidity=w?.reasons?.current_ratio??'Saldo aset dan kewajiban lancar yang dapat dibandingkan belum lengkap.';
  if(!plan||Object.values(plan.totals?.variance??{}).every(x=>n(x)===null))notes.budget='Tidak ada selisih anggaran yang sah untuk cakupan ini: perlu bulan lengkap dan pembanding disetujui.';
  const currentRev=n(c.revenue),priorRev=hasComparable?n(p.revenue):null;
  const net=n(c.net_income),priorNet=priorProfitKnown?n(p.net_income):null;
  const currentCash=n(c.cash),priorCash=hasComparable?n(p.cash):null;
  const currentOpex=n(c.operating_expense),priorOpex=hasComparable?n(p.operating_expense):null;
  const reportCoverage=hasComparable?'Periode pembanding sebanding':'Tanpa pembanding yang sebanding';
  const quick=n(w?.metrics?.quick_ratio),currentRatio=n(w?.metrics?.current_ratio);
  const descriptive=[
    ['revenue','Pendapatan usaha',currentRev,priorRev,'Pendapatan usaha terposting setelah retur.',urls.overview],
    ['net_income','Laba bersih',profitKnown?net:null,priorNet,'Pendapatan dikurangi HPP, beban, bunga dan pajak yang diposting.',urls.profit],
    ['cash','Saldo kas dan bank',currentCash,priorCash,'Saldo kumulatif kas dan bank pada akhir periode.',urls.liquidity],
    ['operating_expense','Beban operasional',currentOpex,priorOpex,'Beban yang diklasifikasikan sebagai operasional di jurnal.',urls.costs],
  ];
  for(const [key,title,value,prior,formula,href] of descriptive){
    if(value!==null)add('descriptive',{id:'posted-'+key,title,summary:'Angka aktual pada periode terpilih.',source:rupiah,
      formula,value,prior,delta:difference(value,prior),coverage:reportCoverage,metric:key,href});
  }
  if(currentRatio!==null)add('descriptive',{id:'strict-current-ratio',title:'Rasio lancar',summary:'Perbandingan aset lancar dan kewajiban lancar dari saldo yang terklasifikasi.',
    source:'Modal kerja · jurnal terposting',formula:'Aset lancar ÷ kewajiban lancar',value:currentRatio,unit:'ratio',metric:'current_ratio',href:urls.liquidity,
    evidence:figures(point('Rasio cepat',quick,'ratio'))});
  if(hppMissing)add('diagnostic',{id:'missing-hpp',title:'HPP sebagian penjualan belum tersedia',summary:notes.profit,
    source:'Cakupan jurnal penjualan',formula:'Jumlah baris penjualan bernilai positif tanpa HPP tercatat',
    value:hppCount,unit:'count',confidence:'limited',level:'warning',coverage:'Laba dan margin tidak dipakai untuk kesimpulan',href:urls.accounting});
  const gross=profitKnown?numeric(metrics.gross_margin,pct(c.gross_margin)):null;
  const priorGross=priorProfitKnown?numeric(previous.gross_margin,pct(p.gross_margin)):null;
  const opexShare=numeric(metrics.operating_expense_ratio,pct(c.opex_ratio));
  const priorOpexShare=hasComparable?numeric(previous.operating_expense_ratio,pct(p.opex_ratio)):null;
  const marginDelta=deNoise(difference(gross,priorGross));
  const opexDelta=deNoise(difference(opexShare,priorOpexShare));
  if(marginDelta!==null&&marginDelta<=-config.marginDeclinePp){
    add('diagnostic',{id:'gross-margin-drop',title:'Margin kotor menurun',summary:'Cocokkan harga jual, diskon, retur dan perubahan HPP. Selisih ini tidak membuktikan penyebab.',
      source:'Kinerja keuangan · jurnal terposting',formula:'(Laba kotor ÷ pendapatan usaha) periode kini − pembanding; selisih dalam poin persentase.',
      value:gross,prior:priorGross,delta:marginDelta,unit:'percent',metric:'gross_margin',href:urls.profit,level:'warning',
      evidence:figures(point('Perubahan pendapatan',difference(currentRev,priorRev)),point('Perubahan HPP',difference(c.cogs,p.cogs)))});
    add('prescriptive',{id:'audit-margin',title:'Cek produk dengan penjualan tinggi dan margin yang turun',summary:'Mulai dari HPP, diskon dan retur tiap produk. Jangan ubah harga sebelum penyebabnya terverifikasi.',
      source:'Tindak lanjut berdasarkan selisih margin aktual',formula:'Pemicu: penurunan margin kotor melewati ambang yang ditetapkan.',
      value:gross,prior:priorGross,delta:marginDelta,unit:'percent',metric:'gross_margin',href:urls.products,confidence:'conditional',level:'action'});
  }
  if(opexDelta!==null&&opexDelta>=config.opexShareIncreasePp){
    const change=difference(currentOpex,priorOpex);
    add('diagnostic',{id:'opex-share-increase',title:'Porsi beban operasional terhadap pendapatan naik',
      summary:'Porsi bisa naik karena beban bertambah atau pendapatan turun. Periksa keduanya sebelum menyimpulkan pemborosan.',
      source:'Kinerja keuangan · jurnal terposting',formula:'(Beban operasional ÷ pendapatan usaha) periode kini − pembanding.',
      value:opexShare,prior:priorOpexShare,delta:opexDelta,unit:'percent',metric:'opex_ratio',href:urls.costs,level:'warning',
      impact:change!==null&&change>0?change:null,impactLabel:'Kenaikan beban tercatat, bukan potensi penghematan',
      evidence:figures(point('Perubahan beban',change),point('Perubahan pendapatan',difference(currentRev,priorRev)))});
  }
  if(hasComparable&&currentRev!==null&&priorRev>0&&(priorRev-currentRev)/priorRev*100>=config.revenueDeclinePct)
    add('diagnostic',{id:'revenue-decline',title:'Pendapatan usaha di bawah pembanding',summary:'Periksa transaksi penjualan dan retur yang tercatat. Data ini tidak memisahkan efek harga dan volume.',
      source:rupiah,formula:'(Pendapatan periode – pendapatan pembanding) ÷ pendapatan pembanding positif.',
      value:currentRev,prior:priorRev,delta:difference(currentRev,priorRev),changePct:(currentRev-priorRev)/priorRev*100,
      impact:priorRev-currentRev,impactLabel:'Selisih pendapatan tercatat',metric:'revenue',href:urls.compare,level:'warning'});
  const netDelta=profitKnown&&priorProfitKnown?difference(net,priorNet):null;
  const drivers=(pr?.factors??[]).filter(Boolean);
  if(netDelta!==null&&Math.abs(netDelta)>=.01&&drivers.length&&drivers.every(d=>amount(d.amount))&&
      Math.abs(drivers.reduce((s,d)=>s+n(d.amount),0)-netDelta)<.01){
    const biggest=[...drivers].sort((a,b)=>Math.abs(n(b.amount))-Math.abs(n(a.amount)))[0];
    if(n(biggest.amount)!==0&&biggest.key!=='net_profit')
      add('diagnostic',{id:'net-profit-bridge',title:'Pos jurnal terbesar dalam perubahan laba',
        summary:(text(biggest.label)??'Pos jurnal')+' memiliki selisih terbesar secara aritmetika. Ini rekonsiliasi, bukan penjelasan sebab-akibat.',
        source:'Jembatan laba · Financial Performance',formula:'Jumlah kontribusi perubahan akun yang sama dengan perubahan laba bersih.',
        value:net,prior:priorNet,delta:netDelta,impact:Math.abs(n(biggest.amount)),impactLabel:'Nilai absolut kontribusi aritmetika pos jurnal',
        metric:'net_income',href:urls.compare,evidence:[point(biggest.label,n(biggest.amount))]});
  }
  if(currentRatio!==null&&currentRatio<config.minLiquidityRatio)
    add('prescriptive',{id:'liquidity-review',title:'Tinjau pembayaran dan penerimaan yang terdekat',
      summary:'Rasio lancar di bawah ambang tinjauan. Cocokkan jatuh tempo dan saldo kas nyata sebelum menggeser pembayaran.',
      source:'Modal kerja · saldo lancar terverifikasi',formula:'Aset lancar ÷ kewajiban lancar. Ambang bukan kepastian gagal bayar.',
      value:currentRatio,unit:'ratio',threshold:config.minLiquidityRatio,metric:'current_ratio',href:urls.liquidity,confidence:'conditional',level:'action'});
  const budgetDelta=n(plan?.totals?.variance?.opex);
  if(budgetDelta!==null&&budgetDelta<0&&plan?.coverage?.partial_selection!==true&&plan?.coverage?.branch_gaps!==true){
    const groups=Array.isArray(plan.groups)?plan.groups:[];
    const cost=[...groups].filter(x=>x.kind==='opex'&&x.category_id&&n(x.variance)<0).sort((a,b)=>n(a.variance)-n(b.variance))[0];
    add('prescriptive',{id:'approved-opex-overrun',title:'Tinjau beban di atas anggaran disetujui',
      summary:cost?'Mulai dari '+cost.label+'; verifikasi transaksi dan kebutuhan sebelum mengubah anggaran.':'Periksa pos pengeluaran dengan bukti jurnal, bukan menganggap seluruh selisih dapat dihemat.',
      source:'Anggaran bulanan disetujui · realisasi jurnal',formula:'Anggaran OPEX disetujui − OPEX aktual pada bulan-bulan sebanding.',
      value:n(plan.totals?.actual?.opex),prior:n(plan.totals?.budget?.opex),delta:budgetDelta,
      impact:-budgetDelta,impactLabel:'Kelebihan realisasi dibanding rencana',metric:'opex',href:urls.variance,confidence:'conditional',level:'action',
      evidence:figures(cost&&point(cost.label,n(cost.variance)))});
  }
  const knownInactive=numeric(h?.metrics?.slow_inventory,h?.inventory?.inactive_value);
  if(knownInactive!==null&&knownInactive>0&&h?.evidence?.coverage?.inventory_complete!==false)
    add('prescriptive',{id:'inactive-stock-review',title:'Periksa stok yang tidak bergerak',summary:'Cocokkan stok fisik dan umur persediaan sebelum promosi, retur pemasok, atau perubahan pembelian.',
      source:'Bukti risiko · persediaan terverifikasi',formula:'Stok fisik tercatat × modal saat ini untuk produk tanpa penjualan dalam jendela yang terverifikasi.',
      value:knownInactive,impact:knownInactive,impactLabel:'Nilai persediaan tercatat, bukan dana yang pasti pulih',
      metric:'slow_inventory',href:urls.stock,confidence:'conditional',level:'action'});
  const concentration=numeric(h?.metrics?.customer_concentration,h?.concentration?.customer?.share);
  if(concentration!==null&&concentration>=35&&
      (h?.warnings?.some?.(x=>x?.key==='customer_concentration')||h?.concentration?.customer?.share===concentration))
    add('prescriptive',{id:'customer-diversification',title:'Uji ketahanan terhadap perubahan pelanggan utama',
      summary:'Periksa porsi pelanggan terverifikasi dan simulasikan perubahan pesanan tanpa menganggap pelanggan akan pergi.',
      source:'Bukti risiko · konsentrasi pelanggan terverifikasi',formula:'Penjualan bersih pelanggan terbesar ÷ penjualan bersih yang cakupannya lengkap.',
      value:concentration,unit:'percent',metric:'customer_concentration',href:urls.customers,confidence:'conditional',level:'action'});
  if(sg?.coverage?.allocation_eligible===true&&sg.next_offset===null&&Array.isArray(sg.rows)&&['product','category','customer'].includes(sg.dimension)){
    const best=[...sg.rows].filter(r=>r.attribution==='attributed'&&!r.unknown_cost&&n(r.gross_profit)>0&&n(r.revenue)>0&&text(r.label))
      .sort((a,b)=>n(b.gross_profit)-n(a.gross_profit)||String(a.key).localeCompare(String(b.key)))[0];
    if(best)add('prescriptive',{id:'verified-gross-opportunity',title:'Tinjau '+best.label+' untuk peluang penjualan ulang',
      summary:'Kelompok ini mencatat laba kotor tertinggi di daftar lengkap. Cek repeat order, persediaan dan biaya tambahan; angka bukan laba bersih.',
      source:'Kinerja · pendapatan dan HPP teratribusi',formula:'Pendapatan bersih teratribusi − HPP teratribusi.',
      value:n(best.gross_profit),metric:'gross_profit',groupKey:best.key,href:sg.dimension==='customer'?urls.customers:urls.products,
      confidence:'conditional',level:'action',evidence:figures(point('Pendapatan',best.revenue),point('Margin kotor',best.gross_margin,'percent'))});
  }
  const scenarioRows=Array.isArray(fc?.rows)?fc.rows:[];
  const projected=scenarioRows.find(row=>monthPattern.test(row?.month??'')&&row.month.slice(0,7)>=todayTo?.slice(0,7)&&n(row.revenue)!==null);
  const trustedProjection=projected&&text(fc.method)&&n(fc.sliding?.historyMonthCount)>=3&&
      (!Array.isArray(fc.assumptionsErrors)||fc.assumptionsErrors.length===0);
  if(trustedProjection){
    const low=n(projected.low),high=n(projected.high),revenue=n(projected.revenue);
    const band=low!==null&&high!==null&&low<=revenue&&high>=revenue?[low,high]:null;
    add('predictive',{id:'provided-forecast',title:'Proyeksi pendapatan '+projected.month.slice(0,7),
      summary:'Angka bersyarat dari modul Forecast, bukan transaksi aktual atau target yang dijamin.',
      source:'Budgeting & Forecasting · '+fc.method,formula:fc.method,coverage:'Skenario model: '+(text(fc.confidence)??'ketidakpastian belum diberi label'),
      value:revenue,range:band,scenario:text(fc.scenario),confidence:'projected',href:urls.forecast,metric:'revenue',
      evidence:figures(point('Proyeksi laba bersih',projected.net_profit),point('Proyeksi FCF',projected.fcf))});
    if(n(projected.funding)>0)add('predictive',{id:'provided-funding-gap',title:'Skenario menandai kebutuhan tambahan kas',
      summary:'Kebutuhan ini hanya berlaku pada asumsi skenario yang dipakai. Uji jadwal tagihan, cadangan kas, dan pembelian sebelum bertindak.',
      source:'Budgeting & Forecasting · kebutuhan kas hasil skenario',formula:'Nilai kebutuhan kas dari modul Forecast; tidak dihitung ulang.',
      value:projected.funding,confidence:'projected',coverage:'Skenario, bukan kekurangan kas tercatat.',href:urls.simulate,level:'warning'});
  }
  if(fc?.ready===true&&fc?.complete===true&&n(fc.minimum)<0)
    add('predictive',{id:'provided-cash-schedule',title:'Saldo jadwal kas tercatat berpotensi negatif',
      summary:'Proyeksi berdasarkan jadwal yang tercatat saja. Dokumen lewat tempo, dokumen tanpa tanggal, dan transaksi baru belum tentu ikut.',
      source:'Proyeksi kas dari jadwal dokumen · Cash & Working Capital',formula:'Titik saldo minimum dari proyeksi jadwal yang sudah dihitung.',
      value:fc.minimum,href:urls.cashForecast,confidence:'projected',coverage:'Hanya jadwal yang tercatat',level:'warning'});
  const cashWarn=h?.warnings?.find?.(x=>x?.key==='cash_shortfall'&&x?.basis==='projected'&&n(x.impact)>0);
  if(cashWarn&&!out.predictive.some(x=>x.id==='provided-cash-schedule'))
    add('predictive',{id:'risk-cash-schedule',title:'Potensi kekurangan kas dari jadwal tercatat',
      summary:text(cashWarn.detail)??'Proyeksi ini hanya berlaku untuk jadwal yang tercatat.',
      source:'Financial Health & Risk · jadwal kas',formula:'Kekurangan pada titik saldo terendah dari modul risiko.',
      value:cashWarn.impact,href:urls.cashForecast,confidence:'projected',coverage:'Jadwal tercatat, tidak mencakup semua kewajiban',level:'warning'});
  if(o){
    const stats=completedMonthlyStatistics(o.series,todayTo);
    if(stats.anomaly) {
      const {value,baseline,score,month,samples}=stats.anomaly;
      add('diagnostic',{id:'monthly-revenue-anomaly',title:'Pendapatan '+month+' tidak biasa dibanding riwayat terbaru',
        summary:'Penyimpangan statistik tidak berarti terjadi kesalahan. Tinjau musim, retur, dan tanggal pencatatan.',
        source:'Pendapatan bulanan lengkap · jurnal terposting',formula:'Z robust = 0,67449 × (nilai − median) ÷ median deviasi absolut, |Z| ≥ 3,5.',
        value,prior:baseline,delta:value-baseline,metric:'revenue',href:urls.compare,level:'warning',confidence:'limited',
        options:{month:month+'-01'},evidence:figures(point('Bulan acuan',samples,'count'),point('Z robust',score,'index'))});
    }
    if(stats.correlation) {
      const {r,samples}=stats.correlation;
      add('diagnostic',{id:'revenue-opex-correlation',title:'Perubahan pendapatan dan OPEX cenderung bergerak '+(r>0?'searah':'berlawanan'),
        summary:'Hubungan historis ini tidak menunjukkan sebab-akibat. Periksa campuran penjualan, biaya tetap, dan periode musiman.',
        source:'Perubahan bulanan pendapatan dan beban operasional · jurnal',formula:'Korelasi Pearson atas perubahan rupiah bulan-ke-bulan, dengan minimal lima pasangan dan |r| ≥ 0,7.',
        value:r,unit:'index',confidence:'limited',href:urls.costs,evidence:figures(point('Pasangan perubahan',samples,'count'))});
    }
  }
  const opexReview=out.diagnostic.find(x=>x.id==='opex-share-increase'&&x.impact>0);
  if(opexReview&&!out.prescriptive.some(x=>x.id==='approved-opex-overrun')){
    add('prescriptive',{id:'review-opex',title:'Periksa pos yang menaikkan biaya operasional',
      summary:'Mulai dari klasifikasi dan transaksi sumber. Jangan memangkas biaya sebelum memeriksa kegiatan yang terdampak.',
      source:opexReview.source,formula:'Pemicu: porsi OPEX naik melampaui ambang dan beban rupiah ikut naik.',
      value:currentOpex,prior:priorOpex,delta:currentOpex-priorOpex,impact:opexReview.impact,impactLabel:'Kenaikan beban, bukan penghematan',
      metric:'operating_expense',href:urls.costs,confidence:'conditional',level:'action'});
  }
  const revenueReview=out.diagnostic.find(x=>x.id==='revenue-decline');
  if(revenueReview){
    add('prescriptive',{id:'review-revenue',title:'Telusuri sumber penurunan pendapatan',
      summary:'Bandingkan produk atau layanan dan retur dari kedua periode. Ukur kembali pendapatan setelah perbaikan yang dipilih.',
      source:revenueReview.source,formula:'Pemicu: penurunan pendapatan pada periode sebanding melewati ambang.',
      value:currentRev,prior:priorRev,delta:currentRev-priorRev,impact:revenueReview.impact,impactLabel:'Selisih pendapatan historis, bukan target yang dijamin',
      metric:'revenue',href:urls.overview,confidence:'conditional',level:'action'});
  }
  if(!out.predictive.length)notes.forecast='Tidak ada proyeksi terverifikasi atau jadwal kas yang cukup untuk ditampilkan. Tidak dilakukan ekstrapolasi baru.';
  if(!out.prescriptive.length)notes.action='Belum ada saran dengan data pendukung yang cukup.';
  return {...out,settings:config,coverage:{from:todayFrom??null,to:todayTo??null,branchId:expectedBranch,
    source:rupiah,comparable:hasComparable,priorFrom:hasComparable?priorFrom:null,priorTo:hasComparable?priorTo:null,
    profitKnown,overviewAvailable:!!o,workingCapitalAvailable:!!w,budgetAvailable:!!plan,predictiveAvailable:out.predictive.length>0,reasons:notes}};
}
export const financeIntelligence=buildFinanceIntelligence;


export function completedMonthlyStatistics(input,asOf) {
 const median=xs=>{const s=[...xs].sort((a,b)=>a-b),i=Math.floor(s.length/2);return s.length%2?s[i]:(s[i-1]+s[i])/2;};
 const months=new Map();
 for(const row of Array.isArray(input)?input:[]){
   if(!validRange(row?.from,row?.to)||row.to>asOf||monthSpan(row.from,row.to)!==1||!(n(row.journal_count)>0))continue;
   const i=Number(row.from.slice(0,4))*12+Number(row.from.slice(5,7));
   if(months.has(i))return {};
   months.set(i,{month:row.from.slice(0,7),revenue:n(row.revenue),opex:n(row.operating_expense)});
 }
 if(!months.size)return {};
 const tail=Math.max(...months.keys()),chain=[];
 for(let i=tail;months.has(i);i--)chain.unshift(months.get(i));
 const baseRows=chain.slice(-7,-1);
 const latest=chain.at(-1);
 let anomaly=null,correlation=null;
 if(latest?.revenue!=null&&baseRows.length>=4&&baseRows.every(x=>x.revenue!=null)){
   const xs=baseRows.map(x=>x.revenue),baseline=median(xs);
   const mad=median(xs.map(x=>Math.abs(x-baseline)));
   const score=mad>0?.67449*(latest.revenue-baseline)/mad:null;
   if(score!==null&&Math.abs(score)>=3.5)anomaly={value:latest.revenue,baseline,score,month:latest.month,samples:xs.length};
 }
 const recent=chain.slice(-12);
 if(recent.length>=6&&recent.every(x=>x.revenue!=null&&x.opex!=null)){
   const pairs=recent.slice(1).map((x,i)=>[x.revenue-recent[i].revenue,x.opex-recent[i].opex]);
   const len=pairs.length,mean=k=>pairs.reduce((v,p)=>v+p[k],0)/len,rx=mean(0),oy=mean(1);
   const centered=pairs.map(([x,y])=>[x-rx,y-oy]),ss=k=>centered.reduce((v,p)=>v+p[k]**2,0);
   const denom=Math.sqrt(ss(0)*ss(1)),r=denom>0?Math.max(-1,Math.min(1,centered.reduce((v,[x,y])=>v+x*y,0)/denom)):null;
   if(r!==null&&Math.abs(r)>=.7)correlation={r,samples:len};
 }
 return {anomaly,correlation};
}
