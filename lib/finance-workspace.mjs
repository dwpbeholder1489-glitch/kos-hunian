export const FINANCE_SECTIONS = [
  ['overview','Financial Overview','Ringkasan keuangan','/analisis'],
  ['statements','Financial Statements','Laporan keuangan','/laporan'],
  ['accounting','Accounting Center','Pusat akuntansi','/buku-besar'],
  ['cash','Cash & Working Capital','Kas dan modal kerja','/kas'],
  ['performance','Financial Performance','Kinerja keuangan','/analisis'],
  ['budget','Budgeting & Forecasting','Anggaran dan proyeksi','/anggaran'],
  ['risk','Financial Health & Risk','Kesehatan dan risiko','/risiko'],
  ['intelligence','Financial Intelligence','Insight dan tindak lanjut','/tindak-lanjut']
];
export const FINANCE_METRICS = {
  revenue:['Pendapatan','Pendapatan yang secara akuntansi diakui dalam periode, bukan hanya penerimaan kas.'],
  cogs:['Harga Pokok Penjualan','Beban langsung penjualan yang diposting ke jurnal.'],
  gross_profit:['Laba Kotor','Pendapatan dikurangi HPP; perubahan stok belum tentu HPP.'],
  operating_expense:['Beban Operasional','Beban operasional yang diposting ke jurnal.'],
  net_income:['Laba Bersih','Pendapatan jurnal setelah HPP, beban, bunga dan pajak tercatat.'],
  pretax_income:['Laba Sebelum Pajak','Laba bersih ditambah pajak penghasilan yang teridentifikasi.'],
  ebit:['EBIT','Laba sebelum beban bunga dan pajak yang teridentifikasi di jurnal.'],
  ebitda:['EBITDA','EBIT ditambah penyusutan dan amortisasi yang dapat diidentifikasi dari jurnal. Bukan ukuran kas.'],
  operating_cash:['Arus Kas Operasional','Arus kas bersih aktivitas operasional. Mutasi internal kas/bank bukan arus eksternal.'],
  capex:['Belanja Aset Tunai','Kas yang dipakai untuk perolehan aset tetap yang dapat diidentifikasi. Tidak memakai arus investasi neto.'],
  fcf:['Free Cash Flow','Arus kas bersih operasional dikurangi belanja aset tetap tunai. Tidak sama dengan saldo kas atau Kas Bebas.'],
  cash_in:['Kas Masuk','Penerimaan kas eksternal dari jurnal.'],
  cash_out:['Kas Keluar','Pengeluaran kas eksternal dari jurnal.'],
  investing_cash:['Arus Kas Investasi','Arus investasi bersih, bukan nilai CAPEX.'],
  financing_cash:['Arus Kas Pendanaan','Arus bersih pinjaman, penyertaan, dan pengambilan pemilik.'],
  opening_equity:['Ekuitas Pembukaan','Saldo ekuitas sebelum hari pertama periode.'],
  cash:['Kas dan Bank','Saldo kas dan bank menurut jurnal hingga akhir periode.'],
  assets:['Total Aset','Saldo akun aset sampai tanggal akhir periode.'],
  liabilities:['Total Kewajiban','Saldo kewajiban sampai tanggal akhir periode.'],
  equity:['Ekuitas','Ekuitas buku termasuk laba ditahan atau berjalan sesuai perhitungan jurnal.'],
  current_assets:['Aset Lancar','Aset yang terklasifikasi lancar pada sumber jurnal.'],
  current_liabilities:['Kewajiban Lancar','Kewajiban yang terklasifikasi lancar pada sumber jurnal.'],
  working_capital:['Modal Kerja Bersih','Aset lancar dikurangi kewajiban lancar yang teridentifikasi.'],
  depreciation:['Penyusutan / Amortisasi','Beban nonkas yang dapat dibedakan dari jurnal.'],
  interest:['Beban Bunga','Beban bunga yang teridentifikasi di jurnal.'],
  tax:['Pajak Penghasilan','Beban pajak penghasilan yang teridentifikasi di jurnal.'],
  current_ratio:['Rasio Lancar','Aset lancar dibagi kewajiban lancar. Tidak tersedia jika pembagi nol atau klasifikasi belum lengkap.'],
  gross_margin:['Gross Margin','Laba kotor dibagi pendapatan.'],
  ebitda_margin:['EBITDA Margin','EBITDA dibagi pendapatan.'],
  net_margin:['Net Margin','Laba bersih dibagi pendapatan.'],
  debt_to_assets:['Kewajiban / Aset','Total kewajiban dibagi total aset.'],
};
export function knownNumber(value){
  if (typeof value==='number' && Number.isFinite(value)) return value;
  if (typeof value==='string' && value.trim() && Number.isFinite(Number(value))) return Number(value);
  return null;
}
export function ratioMetric(value, base){
  const x=knownNumber(value), y=knownNumber(base);
  return x==null || y==null || y<=0 ? null : x/y;
}
export function deriveFinance(m={}){
  const v={...m};
  if(v.working_capital==null && knownNumber(v.current_assets)!=null && knownNumber(v.current_liabilities)!=null) v.working_capital=Number(v.current_assets)-Number(v.current_liabilities);
  const pairs={current_ratio:['current_assets','current_liabilities'],gross_margin:['gross_profit','revenue'],ebitda_margin:['ebitda','revenue'],net_margin:['net_income','revenue'],debt_to_assets:['liabilities','assets']};
  return {...v,...Object.fromEntries(Object.entries(pairs).map(([k,[a,b]])=>[k,ratioMetric(v[a],v[b])]))};
}
export const METRIC_RATIO_KEYS = new Set(['current_ratio','gross_margin','ebitda_margin','net_margin','debt_to_assets']);
export function budgetRows(source){
  if (!source?.aktif) return [];
  const rows=[
    ['revenue','Target Pendapatan',source.pendapatan?.realisasi,source.pendapatan?.target],
    ['operating_expense','Biaya Beranggaran',source.biaya?.realisasi,source.biaya?.anggaran],
  ];
  return rows.map(([key,label,actual,target])=>({key,label,actual:knownNumber(actual),target:knownNumber(target)}))
    .filter(r=>r.actual!=null && r.target!=null && r.target>0);
}
const toMonth=(p)=>String(p?.month??p?.from??'').slice(0,7);
export function formatFinanceNumber(value,key) {
  const n=knownNumber(value);
  if(n==null)return '—';
  if(key==='current_ratio')return n.toLocaleString('id-ID',{maximumFractionDigits:2})+'×';
  if(METRIC_RATIO_KEYS.has(key))return (100*n).toLocaleString('id-ID',{maximumFractionDigits:1})+'%';
  return new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(n);
}
const check=(key,label,value,fn,detail)=>({key,label,value,status:value==null?'Tidak tersedia':fn(value),detail});
export function buildFinanceIntelligence(m,prior={},budgets=[]){
  const d=deriveFinance(m||{}), p=deriveFinance(prior||{});
  const checks=[
    check('current_ratio','Likuiditas',d.current_ratio,n=>n>=1?'Baik':'Perhatian','Berdasarkan rasio lancar. Di bawah 1×, kewajiban lancar melebihi aset lancar tercatat.'),
    check('debt_to_assets','Solvabilitas',d.debt_to_assets,n=>n<=0.7?'Baik':n<=1?'Cukup':'Perhatian','Ambang pantau internal: kewajiban dibanding aset >70% atau >100%. Bukan batas universal.'),
    check('net_margin','Profitabilitas',d.net_margin,n=>n>0?'Baik':n===0?'Cukup':'Perhatian','Margin laba bersih di atas atau di bawah nol pada periode pilihan.'),
    check('gross_margin','Efisiensi',d.gross_margin,n=>n>0?'Baik':n===0?'Cukup':'Perhatian','Saringan awal: apakah pendapatan menutup HPP; bukan perbandingan industri.'),
    check('operating_cash','Arus Kas',knownNumber(d.operating_cash),n=>n>0?'Baik':n===0?'Cukup':'Perhatian','Periksa kas bersih setelah penerimaan dan pengeluaran operasional.'),
  ];
  const available=checks.filter(x=>x.value!=null);
  const score=available.length===checks.length ? Math.round(available.reduce((s,x)=>s+({Baik:100,Cukup:50,Perhatian:0})[x.status],0)/available.length):null;
  const health={score,label:score==null?'Data belum lengkap':score>=80?'Sehat':score>=50?'Perlu dipantau':'Perlu perhatian',checks};
  const insights=[];
  function add(key,title,detail,severity,target){insights.push({key,title,detail,severity,target});}
  if(knownNumber(d.net_income)!=null && knownNumber(p.net_income)!=null && d.net_income>0 && d.net_income>p.net_income) add('income_up','Laba bersih meningkat','Cek akun penyumbang perubahan laba dibanding periode sebelumnya.','good','performance');
  if(knownNumber(d.net_income)!=null && d.net_income<0) add('loss','Periode mencatat rugi','Periksa pendapatan, HPP, dan beban sebelum menyimpulkan penyebabnya.','warn','performance');
  if(knownNumber(d.fcf)!=null && d.fcf<0) add('fcf_negative','Free Cash Flow negatif','Cek apakah belanja aset atau kas dari operasi menjelaskan arus keluar.','warn','cash');
  if(knownNumber(d.net_income)!=null && d.net_income>0 && knownNumber(d.operating_cash)!=null && d.operating_cash<0) add('cash_gap','Untung, tetapi kas operasi negatif','Telusuri piutang, persediaan, dan waktu pembayaran supplier.','warn','cash');
  if(d.current_ratio!=null && d.current_ratio<1) add('liquidity','Likuiditas perlu dipantau','Utamakan pemeriksaan kewajiban lancar dan penerimaan yang belum masuk.','warn','risk');
  if(budgets.some(x=>x.key==='operating_expense'&&x.actual>x.target)) add('budget_over','Biaya melewati anggaran','Cek kategori yang melebihi rencana di Anggaran.','warn','budget');
  return {health,insights};
}
export function financeExport(data, range, business, branch) {
  const rows=Object.entries(FINANCE_METRICS).map(([key,[label,method]])=>[label,METRIC_RATIO_KEYS.has(key)?formatFinanceNumber(data.current?.[key],key):data.current?.[key]??null,METRIC_RATIO_KEYS.has(key)?formatFinanceNumber(data.prior?.[key],key):data.prior?.[key]??null,method]);
  const account=(r)=>[r.code??'',r.name??'',r.amount??r.balance??null];
  const summaries={name:'Finance',cols:['Indikator','Periode ini','Periode pembanding','Dasar'],types:['s','r','r','s'],rows};
  const sheets=[summaries,
    {name:'Tren jurnal',cols:['Bulan','Pendapatan','EBITDA','Laba Bersih','Kas Operasi','FCF'],types:['s','r','r','r','r','r'],rows:(data.series??[]).map(p=>[toMonth(p),p.revenue,p.ebitda,p.net_income,p.operating_cash,p.fcf])},
    {name:'Laba rugi per akun',cols:['Kode','Akun','Nilai'],types:['s','s','r'],rows:(data.statements?.income??[]).map(account)},
    {name:'Neraca per akun',cols:['Kode','Akun','Saldo'],types:['s','s','r'],rows:(data.statements?.balance??[]).map(account)},
    {name:'Arus kas',cols:['Indikator','Nilai','Pembanding'],types:['s','r','r'],rows:['operating_cash','investing_cash','financing_cash','cash_in','cash_out','capex','fcf','cash'].map(key=>[FINANCE_METRICS[key][0],data.current?.[key],data.prior?.[key]])},
    {name:'Perubahan ekuitas',cols:['Pergerakan','Nilai'],types:['s','r'],rows:(data.equityMovements??[]).map(x=>[x.label,x.amount])},
    {name:'Anggaran',cols:['Indikator','Realisasi','Target'],types:['s','r','r'],rows:(data.budget??[]).map(x=>[x.label,x.actual,x.target])},
    {name:'Catatan',cols:['Periode','Cabang','Catatan'],types:['s','s','s'],rows:(data.notes??[]).map(note=>[range.from+' s.d. '+range.to,branch,note])},
  ];
  return {title:'PRASARA Finance · '+business,business,period:range.from+' s.d. '+range.to+' · '+branch,sheets};
}
