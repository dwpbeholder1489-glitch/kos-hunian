import {knownNumber as n} from './finance-workspace.mjs';

const exportNames={automatic:'Otomatis',manual:'Manual',adjustment:'Penyesuaian',reversal:'Koreksi/Pembalik'};
export function accountingExport({business,branch,from,to,journal,trial,diagnostics}){
 const tbl=(name,cols,types,rows)=>({name,cols,types,rows});
 const main=Array.isArray(journal?.rows)?journal.rows:[];
 const sheets=[tbl('Jurnal Umum',['Tanggal','Nomor','Jenis','Uraian','Debit','Kredit','Jenis sumber','ID sumber'],['d','s','s','s','r','r','s','s'],
  main.map(x=>[x.date,x.number,exportNames[x.category]??x.kind,x.description,n(x.debit),n(x.credit),x.source_type??'',x.source_id??'']))];
 if(trial?.rows){const lines=trial.rows.map(x=>[x.code,x.name,x.type,n(x.debit),n(x.credit)]);
  lines.push(['','TOTAL','',n(trial.totals?.debit),n(trial.totals?.credit)]);
  sheets.push(tbl('Neraca Saldo',['Kode','Akun','Jenis akun','Debit','Kredit'],['s','s','s','r','r'],lines));
 }
 const issues=(diagnostics?.items??[]).map(x=>[x.label,x.status,n(x.count),x.detail]);
 if(issues.length)sheets.push(tbl('Pemeriksaan',['Temuan','Status','Jumlah','Keterangan'],['s','s','n','s'],issues));
 sheets.push(tbl('Keterangan',['Bagian','Uraian'],['s','s'],[
  ['Cakupan',branch],['Sumber','Jurnal terposting di Pembukuan; tidak ada pencatatan baru.'],
  ['Keterbatasan',journal?.location_gap||trial?.location_gap?'Hanya jurnal yang dapat dipetakan ke cabang; saldo menyeluruh tidak dinyatakan.':'Pemeriksaan ini bukan opini audit.'],
  ['Neraca saldo',trial?'Saldo akun sampai akhir periode, setelah jurnal tercatat. Sel kosong bukan nol.':'Tidak disertakan untuk hak akses atau paket ini.'],
  ['Detail','Ekspor jurnal berisi ringkasan per entri; baris debit/kredit per akun tersedia di detail jurnal dalam aplikasi.'],
 ]));
 return {title:'Accounting Center · '+business,business,period:from+' s.d. '+to+' · '+branch,sheets};
}

export async function collectAccounting(fetchPage,kind,max=1200){
 const list=[];let offset=0,first;
 do{
  const res=await fetchPage(kind,offset);
  if(res?.error)throw res.error;
  const data=res?.data;
  if(!data||!Array.isArray(data.rows))throw Error('Jawaban ekspor jurnal tidak lengkap.');
  if(!first)first=data;
  list.push(...data.rows);
  if(list.length>max||(list.length>=max&&data.next_offset!=null))throw Error('Pilih rentang lebih singkat untuk ekspor lengkap.');
  const next=data.next_offset;
  if(next==null)break;
  if(!Number.isInteger(next)||next<=offset)throw Error('Urutan halaman jurnal tidak valid.');
  offset=next;
 }while(true);
 return {...first,rows:list};
}
