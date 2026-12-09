'use client';

import Link from 'next/link';
import NavIcon from '@/components/NavIcon';
import { useKos } from '@/components/KosProvider';
import { pathAllowed } from '@/lib/business';
import { rp } from '@/lib/format';
import { formatFinanceNumber } from '@/lib/finance-workspace.mjs';
import styles from './FinanceSections.module.css';

const NUMBER = new Intl.NumberFormat('id-ID',{maximumFractionDigits:1});
const MONTH = new Intl.DateTimeFormat('id-ID',{month:'long',year:'numeric',timeZone:'UTC'});
const PERIOD = /^\d{4}-(0[1-9]|1[0-2])$/;
const SECTIONS = {
  statements:['Laporan Keuangan','Baca kinerja, arus kas, dan posisi keuangan tanpa mengulang transaksi sumber.','/pembukuan'],
  accounting:['Akuntansi & Pembukuan','Telusuri transaksi dari jurnal, akun, hingga laporan.','/buku-besar'],
  cash:['Kas & Modal Kerja','Pisahkan saldo kas, arus operasi, dan kewajiban jangka pendek.','/kas'],
  performance:['Kinerja Keuangan','Bandingkan hasil usaha dengan periode pembanding.','/analisis'],
  budget:['Anggaran & Proyeksi','Bandingkan realisasi dengan target dan bedakan perkiraan dari angka aktual.','/anggaran'],
  risk:['Kesehatan & Risiko','Pantau likuiditas, struktur modal, dan risiko yang perlu ditindaklanjuti.','/risiko'],
  intelligence:['Intelijen Keuangan','Pahami perubahan yang paling layak diperiksa dan buka data sumbernya.','/analisis'],
};
const amount = value => typeof value==='number'&&Number.isFinite(value) ? value
  : typeof value==='string'&&/^-?\d+(?:\.\d+)?$/.test(value.trim())&&Number.isFinite(Number(value)) ? Number(value) : null;
const currency = value => amount(value)==null?'—':rp(amount(value));
const percent = value => amount(value)==null?'—':NUMBER.format(amount(value))+'%';
const ratio = value => amount(value)==null?'—':NUMBER.format(amount(value))+'×';
const scale = (n,d,mult=1) => amount(n)!=null&&amount(d)>0?amount(n)/amount(d)*mult:null;
const delta = (now,previous) => amount(now)!=null&&amount(previous)!=null?amount(now)-amount(previous):null;
const monthIndex = month => Number(month.slice(0,4))*12+Number(month.slice(5))-1;
const monthAt = index => Math.floor(index/12)+'-'+String(index%12+1).padStart(2,'0');
const periodName = period => PERIOD.test(period||'')?MONTH.format(new Date(period+'-01T00:00:00Z')):'';
const metrics = {
  revenue:['Pendapatan','Pendapatan pada periode laporan.'],
  cogs:['Harga Pokok Penjualan','Beban langsung penjualan dari jurnal.'],
  operating_expense:['Beban Operasional','Beban operasional yang dibukukan pada periode.'],
  gross_profit:['Laba Kotor','Pendapatan dikurangi beban pokok jika tersedia.'],
  net_income:['Laba Bersih','Hasil akhir yang sudah dicatat dalam laporan.'],
  ebit:['EBIT','Laba sebelum bunga dan pajak.'],
  ebitda:['EBITDA','EBIT sebelum penyusutan dan amortisasi.'],
  operating_cash:['Arus Kas Operasi','Kas dari aktivitas operasi, bukan laba akuntansi.'],
  capex:['Belanja Aset Tunai','Kas yang digunakan untuk perolehan aset tetap.'],
  fcf:['Arus Kas Bebas (FCF)','Arus kas operasi setelah belanja modal.'],
  cash:['Saldo Kas','Saldo pada tanggal laporan; berbeda dari kas masuk periode.'],
  assets:['Total Aset','Total sumber daya dalam neraca.'],
  liabilities:['Total Liabilitas','Total kewajiban dalam neraca.'],
  equity:['Total Ekuitas','Kepentingan pemilik setelah dikurangi kewajiban.'],
  current_assets:['Aset Lancar','Aset yang diklasifikasikan lancar di sumber.'],
  current_liabilities:['Liabilitas Lancar','Kewajiban jangka pendek dari data sumber.'],
  working_capital:['Modal Kerja Bersih','Aset lancar dikurangi kewajiban lancar.'],
  depreciation:['Penyusutan','Beban nonkas yang tercatat.'],
  interest:['Bunga','Beban bunga yang dikenali sumber.'],
  tax:['Pajak','Beban pajak yang dikenali sumber.'],
};
const level = value => ['critical','high','danger','bad','merah','kritis','risiko','red','alert'].includes(String(value||'').toLowerCase())?'bad'
  : ['warning','warn','medium','perhatian','waspada','amber','yellow'].includes(String(value||'').toLowerCase())?'warm'
  : ['ok','good','healthy','baik','sehat','positive','green','pass'].includes(String(value||'').toLowerCase())?'good':'quiet';
const levelLabel = tone => ({bad:'Perlu tindakan',warm:'Perlu diperiksa',good:'Baik',quiet:'Informasi'})[tone];
const checkText = (value,key) => amount(value)!=null&&key?formatFinanceNumber(value,key):typeof value==='string'&&value?value:'—';

/** Estimate the next month only from 3–6 consecutive months explicitly marked closed. */
export function financeNextMonthTrend(history, selectedPeriod) {
  if(!Array.isArray(history))return null;
  const cut=PERIOD.test(selectedPeriod||'')?monthIndex(selectedPeriod):Infinity;
  const months=new Map();
  for(const row of history){
    if(!row||row.closed!==true||!PERIOD.test(row.month||'')||monthIndex(row.month)>cut)continue;
    if(months.has(row.month))return null; // conflicting inputs cannot silently overwrite each other
    months.set(row.month,row);
  }
  const sorted=[...months.values()].sort((a,b)=>b.month.localeCompare(a.month));
  if(!sorted.length)return null;
  const contiguous=[sorted[0]];
  for(let i=1;i<sorted.length&&i<6&&monthIndex(sorted[0].month)-monthIndex(sorted[i].month)===i;i++)contiguous.push(sorted[i]);
  if(contiguous.length<3)return null;
  contiguous.reverse();
  const n=contiguous.length, meanX=(n-1)/2, sumSq=contiguous.reduce((s,_,i)=>s+(i-meanX)**2,0);
  const rows=['revenue','net_income','operating_cash'].flatMap(key=>{
    const ys=contiguous.map(item=>amount(item[key]));
    if(ys.some(y=>y==null))return [];
    const meanY=ys.reduce((s,y)=>s+y,0)/n;
    const slope=ys.reduce((s,y,i)=>s+(i-meanX)*(y-meanY),0)/sumSq;
    const value=Math.round(meanY+slope*(n-meanX));
    return Number.isFinite(value)?[{key,label:metrics[key][0],value:key==='revenue'?Math.max(0,value):value}]:[];
  });
  return rows.length?{rows,months:n,from:contiguous[0].month,through:contiguous.at(-1).month,month:monthAt(monthIndex(contiguous.at(-1).month)+1)}:null;
}

function Panel({title,subtitle,children,icon}) {
  return <section className={styles.panel}>
    <header className={styles.panelHead}>{icon&&<span className={styles.smallIcon}><NavIcon name={icon} size={18}/></span>}
      <div><h3>{title}</h3>{subtitle&&<p>{subtitle}</p>}</div>
    </header>
    <div className={styles.panelBody}>{children}</div>
  </section>;
}

function NativeLinks({items,period}) {
  const {kos}=useKos();
  const available=items.filter(([href])=>kos&&pathAllowed(kos,href.split('?')[0]));
  if(!available.length)return null;
  return <div className={styles.nativeLinks}>{available.map(([href,label,icon])=>{
    const link=period&&href.startsWith('/pembukuan?')?href+'&bulan='+period:href;
    return <Link key={href} href={link}><NavIcon name={icon||href.split('?')[0]} size={17}/>{label}<NavIcon name="next" size={13}/></Link>;
  })}</div>;
}

function FigureRows({keys,current,onDetail,extra=[]}) {
  return <div>{[...keys.map(key=>({key,label:metrics[key][0],description:metrics[key][1],value:current[key]})),...extra].map(({key,label,description,value,format=currency},index)=>{
    const inner=<><span className={styles.rowText}><b>{label}</b>{description&&<small>{description}</small>}</span><strong className={styles.figureValue}>{format(value)}</strong>
      {key&&onDetail&&<NavIcon name="next" size={14}/>}</>;
    return key&&onDetail?<button className={styles.figureRow} type="button" key={key} onClick={()=>onDetail(key)}>{inner}</button>
      :<div className={styles.figureRow} key={key||index}>{inner}</div>;
  })}</div>;
}
function Comparison({keys,current,prior,onDetail}) {
  return <div className={styles.comparison}>
    <div className={styles.compareHead}><span>Metrik</span><span>Periode ini</span><span>Pembanding</span></div>
    {keys.map(key=>{
      const diff=delta(current[key],prior[key]);
      const body=<><span><b>{metrics[key][0]}</b>{diff!=null&&<small>Selisih {currency(diff)}</small>}</span><strong>{currency(current[key])}</strong><span>{currency(prior[key])}</span></>;
      return onDetail?<button key={key} className={styles.compareRow} type="button" onClick={()=>onDetail(key)}>{body}</button>
        :<div key={key} className={styles.compareRow}>{body}</div>;
    })}
  </div>;
}
function Notice({children}) {
  return <aside className={styles.note}><NavIcon name="info" size={17}/><p>{children}</p></aside>;
}
function Empty({children}) {return <p className={styles.empty}>{children}</p>;}
const detailNotes=data=>Array.isArray(data.notes)?data.notes.filter(x=>typeof x==='string'&&x.trim()).slice(0,12):[];

function AccountBreakdown({rows,title}) {
  if(!Array.isArray(rows)||!rows.length)return null;
  return <details className={styles.accounts}><summary>{title}</summary><div>{rows.map((row,index)=>{
    const label=row.label??row.name??row.code;
    if(!label)return null;
    return <div className={styles.account} key={index}><span>{row.code&&<small>{row.code} · </small>}{label}</span>
      <strong>{currency(row.amount??row.balance)}</strong></div>;
  })}</div></details>;
}

function Statements({data,current,onDetail,period}) {
  const equity=Array.isArray(data.equityMovements)?data.equityMovements.filter(x=>x&&typeof x.label==='string'):[];
  const notes=detailNotes(data);
  return <div className={styles.grid}>
    <Panel title="Laporan Laba Rugi" subtitle="Pendapatan, laba, dan beban pada periode laporan.">
      <FigureRows keys={['revenue','cogs','gross_profit','operating_expense','ebit','interest','tax','net_income']} {...{current,onDetail}}/>
      <AccountBreakdown title="Rincian akun laba rugi" rows={data.statements?.income}/>
      <NativeLinks period={period} items={[[ '/pembukuan?tab=laporan','Buka laporan lengkap' ]]}/>
    </Panel>
    <Panel title="Neraca" subtitle="Posisi keuangan di akhir periode.">
      <FigureRows keys={['assets','current_assets','liabilities','current_liabilities','equity']} {...{current,onDetail}}/>
      <AccountBreakdown title="Rincian akun neraca" rows={data.statements?.balance}/>
      <NativeLinks period={period} items={[[ '/pembukuan?tab=laporan','Lihat neraca sumber' ],['/aset','Daftar aset tetap']]}/>
    </Panel>
    <Panel title="Laporan Arus Kas" subtitle="Kas dan aktivitas pada periode laporan.">
      <FigureRows keys={['operating_cash','capex','fcf','cash']} {...{current,onDetail}}
        extra={[{label:'Arus kas investasi',value:current.investing_cash},{label:'Arus kas pendanaan',value:current.financing_cash}]}/>
      <NativeLinks period={period} items={[[ '/pembukuan?tab=arus-kas','Lihat arus kas lengkap' ]]}/>
    </Panel>
    <Panel title="Perubahan Ekuitas">
      {equity.length?<FigureRows current={current} keys={[]} onDetail={onDetail}
        extra={equity.map(({label,amount})=>({label,value:amount}))}/>
        :<Empty>Rincian tambahan modal, laba ditahan, dan penarikan belum tersedia dari sumber ringkasan. Saldo ekuitas bukan pengganti mutasi modal.</Empty>}
      <FigureRows keys={['equity']} {...{current,onDetail}}/>
      <NativeLinks period={period} items={[[ '/pembukuan?tab=buku','Telusuri akun ekuitas' ]]}/>
    </Panel>
    <Panel title="Catatan Atas Laporan Keuangan">
      {notes.length?<ul className={styles.bullets}>{notes.map((note,index)=><li key={index}>{note}</li>)}</ul>
        :<Empty>Belum ada catatan pada ringkasan ini. Rincian akun, transaksi, dan konteks pembukuan tetap tersedia di laporan sumber.</Empty>}
      <NativeLinks period={period} items={[[ '/pembukuan?tab=laporan','Lihat pembukuan sumber' ]]}/>
    </Panel>
  </div>;
}

function Accounting({current,onDetail,period}) {
  return <div className={styles.grid}>
    <Panel title="Pembukuan" subtitle="Buka catatan asli sesuai hak akses dan periode yang dipilih.">
      <NativeLinks period={period} items={[
        ['/pembukuan?tab=jurnal','Jurnal umum'],['/pembukuan?tab=buku','Buku besar'],
        ['/pembukuan?tab=saldo','Neraca saldo'],['/pembukuan?tab=bank','Rekonsiliasi bank'],
      ]}/>
      <FigureRows keys={['assets','liabilities','equity']} {...{current,onDetail}} />
    </Panel>
    <Panel title="Periode & Penyesuaian" subtitle="Penyesuaian harus dilakukan dari pembukuan sumber.">
      <Empty>Pusat keuangan tidak menulis jurnal, tidak merekonsiliasi bank, dan tidak menutup periode secara otomatis.</Empty>
      <NativeLinks period={period} items={[
        ['/pembukuan?tab=periode','Periode & jurnal manual'],['/pembukuan?tab=pusat','Pusat laporan bulanan'],['/aset','Aset tetap & penyusutan'],
      ]}/>
    </Panel>
  </div>;
}
function Cash({current,prior,onDetail,period}) {
  return <div className={styles.grid}>
    <Panel title="Pergerakan Kas" subtitle="Periode ini dan pembanding dari catatan kas.">
      <Comparison keys={['operating_cash','capex','fcf','cash']} {...{current,prior,onDetail}}/>
      <NativeLinks period={period} items={[[ '/pembukuan?tab=arus-kas','Buka arus kas' ],['/kas','Kas & Bank']]}/>
    </Panel>
    <Panel title="Sumber Kas" subtitle="Pisahkan penerimaan, pengeluaran, dan perpindahan antar-akun.">
      <FigureRows current={current} keys={[]} extra={[
        {label:'Kas masuk',value:current.cash_in},{label:'Kas keluar',value:current.cash_out},
        {label:'Kas investasi',value:current.investing_cash},{label:'Kas pendanaan',value:current.financing_cash},
      ]}/>
      <NativeLinks period={period} items={[[ '/pembukuan?tab=bank','Rekonsiliasi Bank' ],['/dana','Alokasi Dana']]}/>
    </Panel>
    <Panel title="Modal Kerja">
      <FigureRows keys={['current_assets','current_liabilities','working_capital']} {...{current,onDetail}}/>
      <NativeLinks period={period} items={[[ '/pembukuan?tab=laporan','Lihat neraca sumber' ]]}/>
    </Panel>
    <Notice>Arus kas tidak identik dengan laba. Transfer antar akun kas bukan pendapatan atau beban. FCF bukan jumlah kas yang pasti boleh dibelanjakan.</Notice>
  </div>;
}
function Performance({current,prior,onDetail,period}) {
  return <div className={styles.grid}>
    <Panel title="Profitabilitas" subtitle="Tidak membagi dengan pendapatan nol atau negatif.">
      <FigureRows current={current} keys={[]} extra={[
        {label:'Margin laba kotor',description:'Laba kotor ÷ pendapatan × 100%',value:scale(current.gross_profit,current.revenue,100),format:percent},
        {label:'Margin laba bersih',description:'Laba bersih ÷ pendapatan × 100%',value:scale(current.net_income,current.revenue,100),format:percent},
        {label:'Margin EBITDA',description:'EBITDA ÷ pendapatan × 100%',value:scale(current.ebitda,current.revenue,100),format:percent},
      ]}/>
      <NativeLinks items={[[ '/laporan-analisis','Laporan & Analisis' ],['/analisis','Analisis Bisnis']]}/>
    </Panel>
    <Panel title="Pembanding Periode" subtitle="Selisih nominal, bukan perkiraan pertumbuhan.">
      <Comparison keys={['revenue','gross_profit','net_income','ebit','ebitda','operating_cash']} {...{current,prior,onDetail}}/>
      <NativeLinks period={period} items={[[ '/pembukuan?tab=laporan','Cek laporan sumber' ]]}/>
    </Panel>
    <Notice>EBITDA tidak sama dengan kas. Bila bunga, pajak, atau penyusutan belum dipisah di sumber, periksa metode penghitungan sebelum memakai angka ini untuk keputusan.</Notice>
  </div>;
}
function Budget({data,period,onDetail}) {
  const rows=Array.isArray(data.budget)?data.budget.filter(x=>x&&typeof x.label==='string'):[];
  const project=financeNextMonthTrend(data.closedMonths,period);
  return <div className={styles.grid}>
    <Panel title="Target & Realisasi" subtitle="Anggaran per kategori sesuai laporan sumber, bukan saldo rekening.">
      {rows.length?<div className={styles.comparison}>
        <div className={styles.compareHead}><span>Kategori</span><span>Realisasi</span><span>Target</span></div>
        {rows.map(({key,label,actual,target},index)=>{
          const over=amount(actual)!=null&&amount(target)!=null&&amount(actual)>amount(target);
          const revenue=key==='revenue';
          const usage=scale(actual,target,100);
          const message=revenue?(usage!=null?percent(usage)+' dari target':'Belum bisa dibandingkan')
            :over?'Melebihi anggaran':usage!=null?percent(usage)+' terpakai':amount(target)===0?'Tanpa alokasi':'Belum bisa dibandingkan';
          const body=<><span><b>{label}</b><small data-tone={over&&!revenue?'bad':'quiet'}>{message}</small></span><strong>{currency(actual)}</strong><span>{currency(target)}</span></>;
          return key&&onDetail?<button key={key} type="button" className={styles.compareRow} onClick={()=>onDetail(key)}>{body}</button>
            :<div key={key||index} className={styles.compareRow}>{body}</div>;
        })}
      </div>:<Empty>Data target dan realisasi belum tersedia untuk periode atau hak akses ini.</Empty>}
      <NativeLinks items={[[ '/anggaran','Buka Anggaran' ]]}/>
    </Panel>
    <Panel title="Proyeksi Bulan Berikutnya" subtitle={project?periodName(project.month)+' · Perkiraan, bukan aktual':'Memerlukan data historis yang sudah ditutup.'}>
      {project?<><FigureRows current={{}} keys={[]} extra={project.rows}/>
        <Notice>Tren linear dari {project.months} bulan berturut-turut yang sudah ditutup ({periodName(project.from)}–{periodName(project.through)}). Pendapatan minimum nol. Belum memperhitungkan musim, kontrak baru, atau perubahan harga.</Notice></>
        :<Empty>Belum bisa diproyeksikan. Perlu sedikitnya tiga bulan berturut-turut yang sudah ditutup serta memiliki angka aktual yang lengkap untuk metrik yang diproyeksikan.</Empty>}
      <NativeLinks period={period} items={[[ '/pembukuan?tab=pusat','Cek laporan bulanan' ]]}/>
    </Panel>
  </div>;
}
function Risk({current,health,period}) {
  const score=amount(health?.score);
  const checks=Array.isArray(health?.checks)?health.checks.filter(x=>x&&typeof x.label==='string'):[];
  return <div className={styles.grid}>
    <Panel title="Kesehatan Keuangan" subtitle="Indikator internal, bukan penilaian kredit atau audit.">
      <div className={styles.score}><strong>{score!=null&&score>=0&&score<=100?NUMBER.format(score)+'/100':'—'}</strong><span>{health?.label||'Belum dinilai'}</span></div>
      {checks.length?<ul className={styles.statusList}>{checks.map(({key,label,status,value,detail},index)=>{
        const tone=level(status);
        return <li key={key||index}><div><b>{label}</b>{detail&&<small>{detail}</small>}</div><span className={styles.statusValue}><strong>{checkText(value,key)}</strong><small data-tone={tone}>{levelLabel(tone)}</small></span></li>;
      })}</ul>:<Empty>Belum ada hasil pemeriksaan yang dapat ditampilkan.</Empty>}
      <NativeLinks items={[[ '/risiko','Daftar Risiko' ],['/tindak-lanjut','Tindak Lanjut']]}/>
    </Panel>
    <Panel title="Likuiditas & Struktur Modal">
      <FigureRows current={current} keys={[]} extra={[
        {label:'Rasio lancar',description:'Aset lancar ÷ liabilitas lancar.',value:scale(current.current_assets,current.current_liabilities),format:ratio},
        {label:'Liabilitas terhadap ekuitas',description:'Total liabilitas ÷ ekuitas positif.',value:scale(current.liabilities,current.equity),format:ratio},
        {label:'Modal kerja bersih',description:'Aset lancar dikurangi liabilitas lancar.',value:delta(current.current_assets,current.current_liabilities)},
      ]}/>
      <NativeLinks period={period} items={[[ '/pembukuan?tab=laporan','Neraca sumber' ]]}/>
      <Notice>Rasio tidak ditampilkan jika data pembaginya kosong atau tidak positif. Angka yang hilang bukan indikasi risiko rendah.</Notice>
    </Panel>
  </div>;
}
function Intelligence({insights,onNavigate,onDetail}) {
  const items=Array.isArray(insights)?insights.filter(x=>x&&typeof x.title==='string'):[];
  return <div className={styles.grid}>
    <Panel title="Temuan Keuangan" subtitle="Temuan dari aturan yang dapat diperiksa, bukan instruksi otomatis.">
      {items.length?<ul className={styles.insights}>{items.map(({key,title,detail,severity,target},index)=>{
        const tone=level(severity);
        const navigate=target&&Object.hasOwn(SECTIONS,target)&&target!=='intelligence'&&onNavigate;
        const drill=target&&Object.hasOwn(metrics,target)&&onDetail;
        return <li key={key||index} data-tone={tone}><div><span>{levelLabel(tone)}</span><h4>{title}</h4>{detail&&<p>{detail}</p>}</div>
          {(navigate||drill)&&<button type="button" onClick={()=>navigate?onNavigate(target):onDetail(target)}>Lihat rincian <NavIcon name="next" size={13}/></button>}
        </li>;
      })}</ul>:<Empty>Belum ada temuan dari data periode ini. Itu tidak berarti seluruh indikator sehat; cek kelengkapan data di laporan sumber.</Empty>}
      <NativeLinks items={[[ '/analisis','Analisis Bisnis' ],['/tindak-lanjut','Pusat Tindak Lanjut']]}/>
    </Panel>
  </div>;
}

export function FinanceSections({section,data,insights,health,onDetail,onNavigate}) {
  if(!Object.hasOwn(SECTIONS,section))return null;
  const [title,description,icon]=SECTIONS[section], safe=data||{}, current=safe.current||{}, prior=safe.prior||{};
  const requestedMonth=(safe.month??safe.from??current.period??current.from)?.slice?.(0,7);
  const period=PERIOD.test(requestedMonth||'')?requestedMonth:'';
  const shared={data:safe,current,prior,period,onDetail};
  const views={statements:<Statements {...shared}/>,accounting:<Accounting {...shared}/>,cash:<Cash {...shared}/>,
    performance:<Performance {...shared}/>,budget:<Budget {...shared}/>,risk:<Risk {...shared} health={health}/>,
    intelligence:<Intelligence insights={insights} onNavigate={onNavigate} onDetail={onDetail}/>};
  return <div className={styles.workspace}>
    <header className={styles.heading}><span><NavIcon name={icon} size={23}/></span><div><h2>{title}</h2><p>{description}</p></div></header>
    {views[section]}
  </div>;
}
