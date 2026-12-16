const shortcuts = [
 ['/kasir','Buka Kasir'],['/belanja','Pembelian'],['/pembayaran','Penerimaan pembayaran'],['/pengeluaran','Pengeluaran kas'],
 ['/barang','Barang dan stok'],['/inventaris','Inventaris'],['/finance','Laporan keuangan'],['/pembukuan','Pembukuan'],
 ['/laporan-toko','Laporan toko'],['/tagihan','Tagihan sewa'],['/kas','Kas dan piutang'],['/pesanan','Pesanan jasa']
];
const events = {
 SaleCreated:['Penjualan','/penjualan'], SaleVoided:['Penjualan','/penjualan','Batal'], SaleReturned:['Retur penjualan','/penjualan'],
 PurchaseOrdered:['Pesanan supplier','/belanja','Dipesan'], GoodsReceived:['Barang diterima','/belanja','Diterima'], PurchaseVoided:['Pembelian','/belanja','Batal'],
 InventoryAdjusted:['Penyesuaian stok','/mutasi'], StockTransferred:['Mutasi stok','/mutasi'],
 ExpenseRecorded:['Pengeluaran kas','/pengeluaran'], ExpenseDeleted:['Pengeluaran','/pengeluaran','Dihapus'],
 ReceivableCollected:['Pelunasan piutang','/kas'], PayablePaid:['Pembayaran utang','/kas'], DebtPaymentVoided:['Pelunasan','/kas','Batal'],
 InvoicePaid:['Pembayaran tagihan','/pembayaran'], PaymentSubmitted:['Bukti bayar','/pembayaran','Menunggu verifikasi'],
 PaymentRejected:['Bukti bayar','/pembayaran','Ditolak'], PaymentVoided:['Pembayaran tagihan','/pembayaran','Batal'],
 PaymentReceived:['Pembayaran jasa','/pesanan'], ProjectPaymentReceived:['Pembayaran proyek','/proyek'], ProjectPaymentVoided:['Pembayaran proyek','/proyek','Batal']
};
const num = x => typeof x==='number'&&Number.isFinite(x) ? x : typeof x==='string'&&x.trim()&&Number.isFinite(+x) ? +x : null;
const day=(value,n)=>{const t=Date.parse(value+'T00:00:00Z');return Number.isFinite(t)?new Date(t+n*864e5).toISOString().slice(0,10):null;};
const date=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&day(x,0)===x;
const list=x=>Array.isArray(x)?x:[];
const validReport=r=>r&&(num(r.trx)>0||num(r.retur_n)>0);
const fetchSafe=async fn=>{try{const r=await fn();return r?.error?{data:null,count:null,failed:true}:r;}catch{return {data:null,count:null,failed:true};}};

// Caller verifies the explicit terminal grant and that this is an accessible active tenant.
export async function ownerOperations(db,business,range,{financeAllowed=false,fullBusiness=false}={}) {
 const out={pulse:[],movers:[],activity:[],brief:[],shortcuts:[],operationsStatus:null};
 const {today,yesterday}=range||{};
 if(!business?.id||!date(today)||!date(yesterday)||day(today,-1)!==yesterday)return out;
 const {id,business_type:type,name}=business, prevDay=day(today,-2);
 const rpc=(key,args={})=>fetchSafe(()=>db.rpc(key,{p_kos:id,...args}));
 const retail=d=>rpc('retail_report',{p_from:d,p_to:d});
 const checks=[];
 const [access,feed,now,prev,base,industry]=await Promise.all([
  rpc('my_module_access'),
  fullBusiness?rpc('owner_terminal_ops_feed'):null,
  financeAllowed&&type==='retail'?retail(today):null,
  financeAllowed&&type==='retail'?retail(yesterday):null,
  financeAllowed&&type==='retail'?retail(prevDay):null,
  financeAllowed&&['properti','jasa'].includes(type)?rpc('industry_kpi',{p_from:today,p_to:today,p_cmp_from:null,p_cmp_to:null}):null
 ]);
 checks.push(access,feed,now,prev,base,industry);
 const paths=new Set(list(access?.data?.modules).filter(m=>m?.locked===false).flatMap(m=>list(m.paths)));
 const target=href=>paths.has(href)?href:null;
 out.shortcuts=shortcuts.filter(([href])=>target(href)).map(([href,label])=>({href,label}));
 const card=(id,label,value,previous,source,kind,href,polarity='higher',period=today)=>({id,label,value:num(value),previous:num(previous),source,kind,href:target(href),polarity,period});
 const eventOf=e=>e&&Object.hasOwn(events,e.type)?events[e.type]:null;
 const recent=list(feed?.data?.rows);
 const canceled=new Set(recent.filter(e=>eventOf(e)?.[2]==='Batal'&&e.agg&&e.agg_id).map(e=>e.agg+':'+e.agg_id));
 const seen=new Set();
 for(const e of recent){
  const spec=eventOf(e);
  if(!spec||e.id==null||seen.has(String(e.id))||!Number.isFinite(Date.parse(e.at)))continue;
  seen.add(String(e.id));
  const ref=typeof e.agg_id==='string'&&/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(e.agg_id)?e.agg_id:null;
  out.activity.push({id:String(e.id),label:spec[0],at:e.at,value:financeAllowed?num(e.amount):null,quantity:null,status:spec[2]||(canceled.has(e.agg+':'+e.agg_id)?'Batal':'Tercatat'),ref,href:target(spec[1])||target('/aktivitas'),workspace:name});
  if(out.activity.length===20)break;
 }
 if(type==='retail'){
  const a=now?.data,b=prev?.data,c=base?.data,basis='Laporan ritel PRASARA · WIB';
  const has=validReport(a);
  const [alert,due,payable]=await Promise.all([
   fullBusiness&&target('/barang')?rpc('owner_terminal_low_stock'):null,
   financeAllowed?fetchSafe(()=>db.rpc('receivable_open',{p_kos:id,p_contact:null},{head:true,count:'exact'}).lte('due_date',today)):null,
   financeAllowed?fetchSafe(()=>db.rpc('payable_open',{p_kos:id,p_contact:null},{head:true,count:'exact'}).gte('due_date',today).lte('due_date',day(today,7))):null
  ]);
  checks.push(alert,due,payable);
  const low=num(alert?.data);
  const lowCard=card('retailStock','Produk di bawah atau pada stok minimum',low,null,'Peringatan stok · posisi saat ini','count','/barang','lower');
  const dueCard=card('retailDue','Dokumen piutang jatuh tempo',due?.count,null,'Piutang terbuka · per hari ini','count','/kas','lower');
  out.pulse.push(
   card('retailSales','Penjualan neto hari ini',has?a.omzet:null,null,basis,'currency','/laporan-toko'),
   card('retailTransactions','Transaksi selesai',has?a.trx:null,null,basis,'count','/penjualan'),
   card('retailProducts','Jenis produk terjual (neto)',has&&Array.isArray(a.produk)?a.produk.filter(p=>p?.product_id&&num(p.qty)>0).length:null,null,basis,'count','/laporan-toko'),
   card('retailAverage','Rata-rata nilai transaksi',has&&num(a.trx)>0&&num(a.omzet)!==null?num(a.omzet)/num(a.trx):null,null,basis,'currency','/laporan-toko'),lowCard,dueCard
  );
  if(validReport(b)&&validReport(c)){
   const period=yesterday+' vs '+prevDay;
   out.brief.push(card('retailSalesFullDays','Penjualan neto dua hari lengkap',b.omzet,c.omzet,basis,'currency','/laporan-toko','higher',period));
   if(Array.isArray(b.produk)&&Array.isArray(c.produk)){
    const before=new Map(c.produk.filter(p=>p?.product_id).map(p=>[p.product_id,p]));
    const after=new Map(b.produk.filter(p=>p?.product_id).map(p=>[p.product_id,p]));
    const rows=[...new Set([...before.keys(),...after.keys()])].map(k=>{
     const p=after.get(k),q=before.get(k);
     return card('retailMover-'+k,p?.name||q?.name,p?num(p.omzet):0,q?num(q.omzet):0,'Omzet produk neto · Laporan ritel','currency','/laporan-toko','higher',period);
    }).filter(x=>x.label&&x.value!==null&&x.previous!==null&&x.value!==x.previous);
    const compare=(x,y)=>(y.value-y.previous)-(x.value-x.previous);
    const up=rows.filter(x=>x.value>x.previous).sort(compare).slice(0,3);
    const down=rows.filter(x=>x.value<x.previous).sort((x,y)=>compare(y,x)).slice(0,3);
    out.movers=[...up,...down];
    if(up[0])out.brief.push({...up[0],label:'Penjualan naik: '+up[0].label});
   }
  }
  if(low>0)out.brief.push(lowCard);
  if(num(due?.count)>0)out.brief.push(dueCard);
  if(num(payable?.count)>0)out.brief.push(card('retailPayable7','Kewajiban jatuh tempo hingga 7 hari ke depan',payable.count,null,'Utang usaha terbuka','count','/kas','lower',today+' – '+day(today,7)));
 }else if(type==='properti'){
  const a=industry?.data?.aktif===true?industry.data.cur:null;
  const rooms=num(a?.kamar),occupied=num(a?.terisi_akhir);
  const occupancy=rooms>0&&occupied!==null&&occupied<=rooms?100*occupied/rooms:null;
  const totalEmpty=rooms>0&&occupied!==null&&occupied<=rooms?rooms-occupied:null;
  const propertyInvoices=async late=>financeAllowed&&target('/tagihan')?fetchSafe(()=>{
   const q=db.from('invoice_summary').select('id',{head:true,count:'exact'}).eq('kos_id',id).eq('status','terbit').gt('outstanding',0);
   return late?q.lt('due_date',today):q.eq('due_date',today);
  }):null;
  const [due,late]=await Promise.all([propertyInvoices(false),propertyInvoices(true)]);
  checks.push(due,late);
  const basis='KPI Properti PRASARA · WIB';
  out.pulse.push(card('propertyOccupancy','Tingkat okupansi saat ini',occupancy,null,basis,'rate','/kamar'),
   card('propertyRooms','Kamar tersedia',totalEmpty,null,basis,'count','/kamar'),
   card('propertyRevenue','Pendapatan sewa',null,null,'Butuh sumber pendapatan sewa yang terverifikasi','currency','/pembukuan'),
   card('propertyReceived','Pembayaran terverifikasi',a?.uang_masuk,null,basis,'currency','/pembayaran'),
   card('propertyDue','Tagihan jatuh tempo hari ini',due?.count,null,'Tagihan terbit dan belum lunas','count','/tagihan','lower'),
   card('propertyLate','Dokumen tagihan menunggak',late?.count,null,'Tagihan terbit dan belum lunas','count','/tagihan','lower'));
  out.brief.push(...out.pulse.filter(x=>['propertyDue','propertyLate'].includes(x.id)&&x.value>0));
 }else if(type==='jasa'){
  const a=industry?.data?.aktif===true?industry.data.cur:null;
  const basis='KPI Jasa PRASARA · WIB';
  out.pulse.push(card('serviceOrders','Pesanan selesai',a?.pesanan,null,basis,'count','/pesanan'),
   card('serviceRevenue','Nilai pesanan selesai',a?.pendapatan,null,basis,'currency','/pesanan'),
   card('serviceNew','Pesanan masuk',a?.masuk,null,basis,'count','/pesanan'),
   card('serviceComplaints','Keluhan masuk',a?.keluhan,null,basis,'count','/pesanan','lower'));
 }
 if(checks.some(r=>r?.failed))out.operationsStatus='Sebagian sumber operasional tidak dapat diperbarui.';
 return out;
}
