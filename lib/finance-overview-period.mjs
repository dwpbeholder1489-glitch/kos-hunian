const DATE = /^\d{4}-\d{2}-\d{2}$/;
const SHIFT_LIMIT = '1900-01-01';
const time = value => Date.parse(value+'T00:00:00Z');
const iso = ms => new Date(ms).toISOString().slice(0,10);
const day = 86_400_000;
const valid = value => typeof value==='string' && DATE.test(value) && Number.isFinite(time(value)) && iso(time(value))===value;
export const FINANCE_PERIODS=[['day','Harian'],['week','Mingguan'],['month','Bulanan'],['quarter','Kuartalan'],['year','Tahunan'],['custom','Rentang khusus']];

// Civil dates in business timezone are supplied by today(); UTC here is used only for calendar arithmetic.
export function financePeriod({ mode='month',month,date,customFrom,customTo,today }={}){
  if(!valid(today))return {error:'Tanggal bisnis belum tersedia.'};
  const currentMonth=today.slice(0,7);
  const ym=/^\d{4}-(0[1-9]|1[0-2])$/.test(month||'')&&month<=currentMonth&&month>='1900-01'?month:currentMonth;
  const anchor=valid(date)&&date>=SHIFT_LIMIT&&date<=today?date:today;
  let from,to;
  if(mode==='custom'){
    from=customFrom;to=customTo;
    if(!valid(from)||!valid(to)||from<SHIFT_LIMIT||to>today||from>to)return {error:'Pilih tanggal awal dan akhir yang valid. Periode tidak boleh melewati hari ini.'};
    if((time(to)-time(from))/day>400)return {error:'Rentang laporan maksimal 401 hari.'};
  }else if(mode==='day'||mode==='week'){
    from=to=anchor;
    if(mode==='week'){
      const offset=(new Date(time(anchor)).getUTCDay()+6)%7;
      from=iso(time(anchor)-offset*day);
      to=iso(Math.min(time(today),time(from)+6*day));
      if(from<SHIFT_LIMIT)return {error:'Pilih minggu setelah 1 Januari 1900.'};
    }
  }else{
    const [y,m]=ym.split('-').map(Number);
    from=mode==='year'?y+'-01-01':mode==='quarter'?y+'-'+String(Math.floor((m-1)/3)*3+1).padStart(2,'0')+'-01':ym+'-01';
    to=ym===currentMonth?today:iso(Date.UTC(y,m,0));
  }
  const compareMode=mode==='week'?'week':['day','custom'].includes(mode)?'elapsed':['quarter','year'].includes(mode)?mode:'calendar';
  return {from,to,mode,compareMode,ym};
}
