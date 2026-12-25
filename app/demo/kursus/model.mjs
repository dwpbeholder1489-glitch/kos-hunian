// Public demo; all data is fabricated, browser-local and never sent to an API.
export const DAY='2027-01-12';
export const rupiah=n=>new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(n||0);
export const initial=()=>({
  students:[
    {id:'m1',name:'Alya (Demo)',age:8,guardian:'Wali Alya',packageId:'p1',paid:350000,quota:8},
    {id:'m2',name:'Raka (Demo)',age:10,guardian:'Wali Raka',packageId:'p1',paid:200000,quota:8},
    {id:'m3',name:'Naya (Demo)',age:7,guardian:'Wali Naya',packageId:'p2',paid:250000,quota:4},
    {id:'m4',name:'Dimas (Demo)',age:12,guardian:'Wali Dimas',packageId:'p2',paid:0,quota:4},
    {id:'m5',name:'Kirana (Demo)',age:9,guardian:'Wali Kirana',packageId:'p1',paid:350000,quota:8},
    {id:'m6',name:'Bima (Demo)',age:11,guardian:'Wali Bima',packageId:'p3',paid:500000,quota:4},
  ],
  packages:[{id:'p1',name:'Reguler Pemula',price:350000,sessions:8},{id:'p2',name:'Reguler Dasar',price:250000,sessions:4},{id:'p3',name:'Privat Intensif',price:500000,sessions:4}],
  coaches:[{id:'c1',name:'Pelatih Arif',specialty:'Pemula & keselamatan',start:'08:00',end:'16:00',rate:75000,rating:4.8},{id:'c2',name:'Pelatih Rani',specialty:'Gaya bebas',start:'09:00',end:'17:00',rate:85000,rating:4.9},{id:'c3',name:'Pelatih Dito',specialty:'Teknik privat',start:'12:00',end:'18:00',rate:90000,rating:4.7}],
  pools:[{id:'k1',name:'Kolam A (Demo)',address:'Lokasi simulasi utama',capacity:8,rent:120000},{id:'k2',name:'Kolam B (Demo)',address:'Lokasi simulasi kedua',capacity:4,rent:95000}],
  sessions:[
    {id:'s1',name:'Pemula A',date:DAY,start:'08:00',end:'09:00',coachId:'c1',poolId:'k1',members:['m1','m2','m5'],status:'Selesai'},
    {id:'s2',name:'Dasar B',date:DAY,start:'10:00',end:'11:00',coachId:'c2',poolId:'k1',members:['m3','m4'],status:'Terjadwal'},
    {id:'s3',name:'Privat Bima',date:DAY,start:'13:00',end:'14:00',coachId:'c3',poolId:'k2',members:['m6'],status:'Terjadwal'},
  ],
  attendance:{'s1:m1':'Hadir','s1:m2':'Hadir','s1:m5':'Izin'},
  expenses:[{id:'e1',name:'Sewa kolam latihan',amount:120000},{id:'e2',name:'Peralatan latihan',amount:75000}],
  opening:1000000,
});
export const overlaps=(a,b)=>a.date===b.date&&a.start<b.end&&b.start<a.end&&a.status!=='Dibatalkan'&&b.status!=='Dibatalkan';
export function availability(state,date,start,end){
  const valid=Boolean(date&&start&&end&&start<end);
  if(!valid)return {coaches:[],pools:[]};
  const slot={date,start,end};const booked=state.sessions.filter(s=>overlaps(s,slot));
  return {coaches:state.coaches.map(c=>({...c,available:c.start<=start&&c.end>=end&&!booked.some(s=>s.coachId===c.id)})),
    pools:state.pools.map(k=>({...k,available:!booked.some(s=>s.poolId===k.id)}))};
}
export function sessionError(state,draft){
  if(!draft.name?.trim()||!draft.date||!draft.start||!draft.end||draft.start>=draft.end)return 'Lengkapi nama, tanggal dan rentang waktu.';
  const coach=state.coaches.find(c=>c.id===draft.coachId),pool=state.pools.find(k=>k.id===draft.poolId);
  if(!coach||!pool||!draft.members?.length)return 'Pilih pelatih, kolam, dan minimal satu murid.';
  if(draft.members.length>pool.capacity)return 'Peserta melebihi kapasitas kolam.';
  if(coach.start>draft.start||coach.end<draft.end)return 'Jadwal di luar shift pelatih.';
  if(state.sessions.some(s=>overlaps(s,draft)&&(s.coachId===coach.id||s.poolId===pool.id||s.members.some(m=>draft.members.includes(m)))))return 'Jadwal bentrok dengan pelatih, kolam, atau murid.';
  return '';
}
export const packageFor=(s,m)=>s.packages.find(p=>p.id===m.packageId);
export const remaining=(s,m)=>Math.max(0,packageFor(s,m).price-m.paid);
export const attendanceUsed=(s,m)=>Object.entries(s.attendance).filter(([k,v])=>k.endsWith(':'+m.id)&&v==='Hadir').length;
export const coachPay=(s,c)=>s.sessions.filter(x=>x.status==='Selesai'&&x.coachId===c.id).length*c.rate;
export function summary(s){const income=s.students.reduce((a,m)=>a+m.paid,0),expense=s.expenses.reduce((a,e)=>a+e.amount,0);return {income,expense,cash:s.opening+income-expense,receivable:s.students.reduce((a,m)=>a+remaining(s,m),0),honor:s.coaches.reduce((a,c)=>a+coachPay(s,c),0),students:s.students.length}}
