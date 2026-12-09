import {knownNumber as num} from './finance-workspace.mjs';

export const PERFORMANCE_VIEWS=[
 ['home','Ringkasan'],['profit','Profitabilitas'],['efficiency','Efisiensi Operasional'],
 ['returns','Return & Investasi'],['unit','Unit Economics'],['products','Profitabilitas Produk'],
 ['customers','Profitabilitas Pelanggan'],['compare','Perbandingan Kinerja'],['ranking','Peringkat Kinerja'],['targets','Target & Pencapaian'],
];
export const PERFORMANCE_METRICS={
 revenue:['Pendapatan','Pendapatan usaha dari jurnal terposting.','money',['revenue']],
 cogs:['Harga Pokok Penjualan','HPP dari jurnal terposting. HPP kosong tidak dianggap margin penuh.','money',['cogs']],
 gross_profit:['Laba Kotor','Pendapatan dikurangi HPP yang tercatat.','money',['gross_profit']],
 opex:['Biaya Operasional','Beban operasional dari jurnal, tidak termasuk HPP, bunga, pajak, penyusutan dan amortisasi.','money',['operating_expense']],
 net_profit:['Laba Bersih','Laba/rugi setelah seluruh pendapatan dan beban tercatat.','money',['net_income']],
 ebitda:['EBITDA','EBIT + penyusutan + amortisasi yang teridentifikasi. Bukan arus kas.','money',['ebitda']],
 ebit:['EBIT','Laba bersih + beban bunga + pajak penghasilan yang teridentifikasi.','money',['ebit']],
 gross_margin:['Gross Margin','Laba kotor ÷ pendapatan usaha positif × 100.','pct',['gross_profit','revenue']],
 operating_margin:['Operating Margin','Laba operasional ÷ pendapatan usaha positif × 100.','pct',['operating_profit','revenue']],
 net_margin:['Net Margin','Laba bersih ÷ pendapatan usaha positif × 100.','pct',['net_income','revenue']],
 ebitda_margin:['EBITDA Margin','EBITDA ÷ pendapatan usaha positif × 100.','pct',['ebitda','revenue']],
 contribution_profit:['Kontribusi Laba','Pendapatan usaha − total biaya variabel. Biaya variabel harus mencakup komponen langsung dan tidak langsung yang berubah terhadap volume.','money',['revenue']],
 contribution_margin:['Contribution Margin','Kontribusi laba ÷ pendapatan usaha positif × 100.','pct',['revenue']],
 roi:['ROI','Laba bersih investasi ÷ biaya investasi positif × 100. Laba investasi sudah setelah biayanya.','pct',[]],
 roa:['ROA','Laba bersih ÷ rata-rata aset awal dan akhir yang positif × 100. Tidak disetahunkan.','pct',['net_income','opening_assets','assets']],
 roe:['ROE','Laba bersih ÷ rata-rata ekuitas awal dan akhir yang positif × 100. Tidak disetahunkan.','pct',['net_income','opening_equity','equity']],
 roic:['ROIC','Laba operasional setelah pajak parameter ÷ rata-rata utang berbunga dan ekuitas buku × 100. Tidak disetahunkan.','pct',['operating_profit','equity','liabilities']],
 wacc:['WACC','Bobot ekuitas × biaya ekuitas + bobot utang × biaya utang × (1 − tarif pajak). Hasil tahunan.','pct',[]],
 eva:['Economic Value Added (EVA)','NOPAT dikurangi biaya modal periode; WACC tahunan dikonversi sesuai jumlah hari periode.','money',['operating_profit','equity','liabilities']],
 bep:['Break Even Point (Penjualan)','Biaya tetap ÷ rasio kontribusi yang positif. Asumsi bauran dan rasio biaya tetap sama.','money',['revenue']],
 ltv:['Customer Lifetime Value (LTV)','Nilai pesanan rata-rata × pesanan per pelanggan per tahun × umur pelanggan (tahun) × rasio kontribusi. Ini estimasi, bukan transaksi terealisasi.','money',[]],
 cac:['Customer Acquisition Cost (CAC)','Biaya akuisisi ÷ jumlah pelanggan baru yang dapat diatribusikan, dengan cakupan dan periode sama.','money',[]],
 operating_expense_ratio:['Operating Expense Ratio','Beban operasional ÷ pendapatan usaha positif × 100.','pct',['operating_expense','revenue']],
 cost_income_ratio:['Cost to Income Ratio','(HPP + beban operasional + penyusutan + amortisasi) ÷ pendapatan usaha positif × 100.','pct',['cogs','operating_expense','depreciation','amortization','revenue']],
 inventory_turnover:['Inventory Turnover','HPP ÷ rata-rata persediaan awal dan akhir yang tercatat.','times',['cogs','capital_inventory']],
 fixed_asset_turnover:['Fixed Asset Turnover','Pendapatan usaha ÷ rata-rata aset tetap neto awal dan akhir.','times',['revenue','assets']],
 total_asset_turnover:['Total Asset Turnover','Pendapatan usaha ÷ rata-rata aset awal dan akhir.','times',['revenue','opening_assets','assets']],
};
const all=(...a)=>a.every(x=>x!=null);
const ratio=(a,b,m=100)=>all(a,b)&&b>0?a/b*m:null;
const avg=(a,b)=>{a=num(a);b=num(b);return all(a,b)&&a>=0&&b>=0&&a+b>0?(a+b)/2:null};
const divRaw=(p,k)=>num(p?.[k]);
const finite=(p,k,min,max=Infinity)=>{const x=divRaw(p,k);return x!=null&&x>=min&&x<=max?x:null};
const day=(d)=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)?Date.parse(d+'T00:00:00Z'):NaN;
const fmt=new Intl.NumberFormat('id-ID',{maximumFractionDigits:2});
const rupiah=new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0});
export function formatPerformance(value,key){const x=num(value);if(x==null)return '—';const t=PERFORMANCE_METRICS[key]?.[2];return t==='pct'?fmt.format(x)+'%':t==='times'?fmt.format(x)+'×':rupiah.format(x)}
export function periodShift(from,to,count,{monthly=false,today}={}){
 if(!Number.isInteger(count)||!Number.isFinite(day(from))||!Number.isFinite(day(to))||from>to)return null;
 const shift=(s,last=false)=>{const [y,m,d]=s.split('-').map(Number),z=new Date(Date.UTC(y,m-1+count,1)),max=new Date(Date.UTC(z.getUTCFullYear(),z.getUTCMonth()+1,0)).getUTCDate();z.setUTCDate(last?max:Math.min(d,max));return z.toISOString().slice(0,10)};
 const fullMonth=monthly&&from.slice(0,7)===to.slice(0,7)&&from.endsWith('-01')&&to===shiftEnd(to);
 const a=shift(from),b=shift(to,fullMonth);
 if(a>b||(today&&b>today))return null;
 if(!monthly&&day(to)-day(from)!==day(b)-day(a))return null;
 return {from:a,to:b};
}
function shiftEnd(s){const [y,m]=s.split('-').map(Number);return new Date(Date.UTC(y,m,0)).toISOString().slice(0,10)}
function derive(m={},balances={},p={},days=null){
 const get=k=>num(m[k]);
 const warned=num(m.coverage?.no_cost_sales)>0||Object.values(m.notes??{}).some(x=>typeof x==='string'&&x.includes('modal tercatat Rp0'));
 const A=balances?.average??{},O=balances?.opening??{},C=balances?.closing??{};
 const a=num(m.opening_assets)>0&&num(m.assets)>0?avg(m.opening_assets,m.assets):num(O.assets)>0&&num(C.assets)>0?avg(O.assets,C.assets):null;
 const e=num(m.opening_equity)>0&&num(m.equity)>0?avg(m.opening_equity,m.equity):num(O.equity)>0&&num(C.equity)>0?avg(O.equity,C.equity):null;
 const inv=num(A.inventory)??avg(O.inventory,C.inventory);
 const fa=num(A.fixed_assets)??avg(O.fixed_assets,C.fixed_assets);
 const ic=num(A.invested_capital)??avg(O.invested_capital,C.invested_capital);
 const revenue=get('revenue'),cogs=get('cogs'),gross=get('gross_profit'),op=get('operating_profit'),opex=get('operating_expense'),net=get('net_income'),ebit=get('ebit'),ebitda=get('ebitda'),dep=get('depreciation'),am=get('amortization');
 const rates=k=>finite(p,k,0,100);
 const tax=rates('taxRate'),debt=rates('costDebt'),equity=rates('costEquity'),weight=rates('equityWeight');
 const variable=finite(p,'variableCost',0),fixed=finite(p,'fixedCost',0);
 const contribution=all(revenue,variable)?revenue-variable:null, cm=ratio(contribution,revenue);
 const invGain=divRaw(p,'investmentGain'),invCost=finite(p,'investmentCost',0);
 const ticket=finite(p,'averageOrderValue',0),frequency=finite(p,'purchasesPerCustomer',0),years=finite(p,'lifespan',0);
 const acquire=finite(p,'acquisitionCost',0),customers=finite(p,'newCustomers',1);
 const nopat=!warned&&all(op,tax)?op*(1-tax/100):null;
 const wacc=all(equity,debt,weight,tax)?equity*weight/100+debt*(1-weight/100)*(1-tax/100):null;
 const metrics={revenue,cogs,gross_profit:gross,opex,net_profit:net,ebit,ebitda,
  gross_margin:warned?null:ratio(gross,revenue),operating_margin:warned?null:ratio(op,revenue),
  net_margin:warned?null:ratio(net,revenue),ebitda_margin:warned?null:ratio(ebitda,revenue),
  contribution_profit:contribution,contribution_margin:cm,roi:ratio(invGain,invCost),
  roa:warned?null:ratio(net,a),roe:warned?null:ratio(net,e),roic:ratio(nopat,ic),wacc,
  eva:all(nopat,wacc,ic,days)&&ic>0&&days>0?nopat-ic*(Math.pow(1+wacc/100,days/365)-1):null,
  bep:cm>0&&fixed!=null?fixed/(cm/100):null,
  ltv:all(ticket,frequency,years,cm)?ticket*frequency*years*cm/100:null,
  cac:Number.isInteger(customers)?ratio(acquire,customers,1):null,
  operating_expense_ratio:ratio(opex,revenue),
  cost_income_ratio:!warned&&all(cogs,opex,dep,am)?ratio(cogs+opex+dep+am,revenue):null,
  inventory_turnover:!warned&&cogs>=0?ratio(cogs,inv,1):null,
  fixed_asset_turnover:revenue>=0?ratio(revenue,fa,1):null,total_asset_turnover:revenue>=0?ratio(revenue,a,1):null};
 for(const k of Object.keys(metrics))if(!Number.isFinite(metrics[k]))metrics[k]=null;
 const configured=new Set(['roi','roic','wacc','eva','bep','ltv','cac','contribution_profit','contribution_margin']);
 const profit=new Set(['gross_profit','net_profit','ebit','ebitda','cogs','gross_margin','operating_margin','net_margin','ebitda_margin','roa','roe','roic','eva','cost_income_ratio','inventory_turnover']);
 const reasons=Object.fromEntries(Object.keys(metrics).filter(k=>metrics[k]==null||(warned&&profit.has(k))).map(k=>[k,
   warned&&profit.has(k)?'Ada penjualan tanpa HPP tercatat. Angka jurnal yang tersedia belum dapat dijadikan hasil final.':
   configured.has(k)?'Perlu parameter yang terverifikasi untuk cakupan dan periode ini.':
   'Data jurnal atau saldo pembanding belum mencukupi; penyebut harus positif.']));
 return {metrics,reasons,basis:Object.fromEntries(Object.keys(metrics).map(k=>[k,configured.has(k)?'configured':'actual'])),warned};
}
const periodMetrics=['revenue','gross_profit','net_profit','gross_margin','operating_margin','net_margin','operating_expense_ratio'];
function differences(a,b,flags={}){return Object.fromEntries(periodMetrics.map(k=>[k,
  flags.warned&&['gross_profit','net_profit'].includes(k)?null:!all(a[k],b[k])?null:
  PERFORMANCE_METRICS[k][2]==='pct'?a[k]-b[k]:b[k]>0?100*(a[k]-b[k])/b[k]:null]));}
const d=(a,b)=>all(a,b)?a-b:null;
export function buildPerformance({data={},balances,parameters={},from,to,mom,yoy}={}){
 const days=Math.round((day(to)-day(from))/864e5)+1;
 const cur=derive(data?.current??{},balances,parameters,Number.isFinite(days)?days:null);
 const p=derive(data?.prior??{}),m=derive(mom??{}),y=derive(yoy??{}),now=cur.metrics;
 const trend=(data?.series??[]).map(row=>({month:row.month,from:row.from,to:row.to,metrics:derive(row,balances?.series?.find(x=>x.month===row.month)).metrics}));
 const comparison={prior:differences(now,p.metrics,{warned:cur.warned||p.warned}),mom:differences(now,m.metrics,{warned:cur.warned||m.warned}),yoy:differences(now,y.metrics,{warned:cur.warned||y.warned}),periods:{prior:p.metrics,mom:m.metrics,yoy:y.metrics}};
 const curr=data?.current??{}, prev=data?.prior??{};
 const factors=[
  ['Pendapatan','revenue',1],['HPP','cogs',-1],['Beban operasional','operating_expense',-1],
  ['Penyusutan','depreciation',-1],['Amortisasi','amortization',-1],['Pendapatan nonoperasional','other_income',1],
  ['Beban nonoperasional','other_expense',-1],['Bunga','interest',-1],['Pajak','tax',-1],
 ].map(([label,key,sign])=>({label,key,amount:all(num(curr[key]),num(prev[key]))?sign*d(num(curr[key]),num(prev[key])):null}));
 const delta=d(now.net_profit,p.metrics.net_profit);
 if(all(delta,...factors.map(x=>x.amount))){const residual=delta-factors.reduce((s,x)=>s+x.amount,0);if(Math.abs(residual)>.005)factors.push({label:'Selisih pos lain yang belum terurai',key:'net_profit',amount:residual});}
 const signals=[],add=(key,title,detail,href)=>signals.push({key,title,detail,href});
 if(cur.warned)add('cogs','Harga pokok perlu diperiksa','Ada penjualan dengan harga pokok belum tercatat; tinjau jurnal sebelum memakai margin untuk keputusan.','/finance?m=accounting');
 if(comparison.prior.gross_margin!=null&&comparison.prior.gross_margin<=-2)add('gross_margin','Margin kotor turun '+fmt.format(-comparison.prior.gross_margin)+' poin','Periksa perubahan harga dan HPP; selisih ini bukan bukti penyebab.','/finance?m=performance&performance=profit');
 if(comparison.prior.operating_expense_ratio!=null&&comparison.prior.operating_expense_ratio>=2)add('operating_expense_ratio','Porsi biaya operasional naik '+fmt.format(comparison.prior.operating_expense_ratio)+' poin','Cek kategori biaya sebelum menyimpulkan adanya pemborosan.','/finance?m=performance&performance=efficiency');
 if(!cur.warned&&now.net_profit<0)add('net_profit','Laba bersih periode ini negatif','Periksa jurnal pendapatan dan beban yang paling berkontribusi.','/finance?m=performance&performance=profit');
 const past=[...trend].reverse().filter(x=>x.metrics.total_asset_turnover!=null);
 if(past.length>=2&&past[0].to&&past[1].to&&past[0].metrics.total_asset_turnover<past[1].metrics.total_asset_turnover*.9&&past[0].to===shiftEnd(past[0].to)&&past[1].to===shiftEnd(past[1].to))add('total_asset_turnover','Perputaran aset turun lebih dari 10%','Dua bulan penuh terakhir yang tersedia dibandingkan. Tinjau aset menganggur dan pertumbuhan pendapatan.','/finance?m=performance&performance=efficiency');
 if(now.eva!=null&&now.eva<0)add('eva','Pengembalian di bawah biaya modal (skenario)','Uji kembali tarif dan bobot modal sebelum mengambil keputusan.','/finance?m=performance&performance=returns');
 return {...cur,trend,comparison,factors,signals};
}
export function performanceExport(report,data,segments,targets,range,business,branch){
 const sheets=[{name:'Financial Performance',cols:['Indikator','Nilai','Satuan','Dasar','Catatan'],types:['s','r','s','s','s'],
  rows:Object.entries(PERFORMANCE_METRICS).map(([k,[label,formula,t]])=>[label,report.metrics[k],t==='pct'?'%':t==='times'?'kali':'IDR',report.basis[k]==='configured'?'Parameter skenario, bukan data aktual':'Jurnal terposting',report.reasons[k]??formula])},
 {name:'Perbandingan',cols:['Indikator','MoM','YoY','Satuan'],types:['s','r','r','s'],
  rows:periodMetrics.map(k=>[PERFORMANCE_METRICS[k][0],report.comparison.mom[k],report.comparison.yoy[k],PERFORMANCE_METRICS[k][2]==='pct'?'poin persentase':'%'])},
 {name:'Tren jurnal',cols:['Bulan','Pendapatan','Margin kotor %','Margin bersih %','ROA %','ROE %','Perputaran aset (kali)'],types:['s','r','r','r','r','r','r'],
  rows:report.trend.map(x=>[x.month,...['revenue','gross_margin','net_margin','roa','roe','total_asset_turnover'].map(k=>x.metrics[k])])},
 {name:'Faktor perubahan laba',cols:['Pos jurnal','Kontribusi perubahan'],types:['s','r'],rows:report.factors.map(x=>[x.label,x.amount])},
 {name:'Target Anggaran',cols:['Indikator','Realisasi','Target'],types:['s','r','r'],rows:(targets??[]).map(x=>[x.label,x.actual,x.target])}];
 if(segments?.rows?.length)sheets.push({name:'Segmen terpilih',cols:['Jenis','Grup (baris termuat)','Pendapatan','HPP tercatat','Laba kotor terverifikasi','Margin kotor (%)','Status'],types:['s','s','r','r','r','r','s'],
   rows:segments.rows.map(x=>[segments.dimension,x.label,x.revenue,x.cogs,x.gross_profit,x.gross_margin,x.unknown_cost?'HPP perlu diperiksa':'Jurnal/sumber teratribusi'])});
 return {title:'PRASARA Finance · Financial Performance' ,business,period:range.from+' s.d. '+range.to+' · '+branch,sheets};
}

