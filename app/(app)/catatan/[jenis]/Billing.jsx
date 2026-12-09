'use client';
import { BackLink } from '@/components/NavigationBack';
import {useEffect,useState} from 'react';
import Link from 'next/link';
import {useRouter,useSearchParams} from 'next/navigation';
import {useKos} from '@/components/KosProvider';
import { educationPaymentMethods } from '@/lib/education-defaults.mjs';
import {canArea} from '@/lib/business';
import {ModuleActions,ModuleHero,ModulePage,ModuleNote} from '@/components/ModulePage';
import {EducationFacts,EducationPanel,EducationStats,EducationSteps,EducationTabs} from '@/components/Education';
import {BillDocument} from '@/components/EducationBillDocuments';
import Lampiran from '@/components/Lampiran';
import NavIcon from '@/components/NavIcon';
import {Field,Empty,Loading,toast} from '@/components/ui';
import {errMsg,rp,tgl,today} from '@/lib/format';
import {supabase} from '@/lib/supabase';
import {makeXlsx} from '@/lib/xlsx';
import {download} from '@/lib/zip';
import {ParticipantAvatar} from '../ParticipantViews';
import styles from './Billing.module.css';

const base='/catatan/tagihan';
const detail=(id)=>base+'/'+encodeURIComponent(id);
const methods=['Tunai','Transfer Bank','QRIS','E-wallet','Lainnya'];
const kinds=['Biaya Program','Pendaftaran','Perpanjangan Paket','Biaya Tambahan'];
const cycles=['Bulanan','Per Sesi','Per Jam','Per Paket','Per Semester','Sekali Bayar','Cicilan','Gratis'];
const tabs=[['summary','Ringkasan'],['bills','Tagihan'],['payments','Pembayaran'],['arrears','Piutang']];
const cashName=(value)=>value==='bank'?'Bank':'Kas';
const labels={Lunas:'good',Gratis:'good',Sebagian:'gold','Belum bayar':'bad',Terjadwal:'info',Batal:'void'};
const monthLabel=(date)=>new Date(date+'T12:00:00Z').toLocaleDateString('id-ID',{month:'short',year:'numeric',timeZone:'UTC'});
const getId=()=>crypto.randomUUID();

export default function Billing({view=[]}) {
  const {kos}=useKos();
  const params=useSearchParams();
  const target=view[0]||params.get('buka');
  const create=target==='baru'||(!target&&params.has('baru'));
  if(!canArea(kos,'finance'))return <ModulePage><ModuleHero title="Tagihan & Pembayaran" desc="Halaman ini memerlukan akses keuangan."/></ModulePage>;
  if(create)return <CreateForm participant={params.get('peserta')||''} program={params.get('program')||''}/>;
  if(target) {
    if(view[1]==='bayar')return <PaymentPage id={target}/>;
    if(view[1]==='kuitansi'&&view[2])return <ReceiptPage id={target} receiptId={view[2]}/>;
    return <BillPage id={target}/>;
  }
  return <BillDashboard participant={params.get('peserta')} program={params.get('program')} initialTab={params.get('tab')}/>;
}

function useBilling(month,id=null) {
  const {kosId,ver}=useKos();
  const [result,setResult]=useState(null);
  useEffect(()=>{
    let current=true;
    if(kosId) supabase.rpc('edu_billing',{p_kos:kosId,p_month:month,p_id:id}).then((r)=>{if(current)setResult({...r,month,id});});
    return ()=>{current=false;};
  },[kosId,ver,month,id]);
  return result?.month===month&&result?.id===id?result:null;
}
function Status({bill}) {return <span className={'chip '+labels[bill.status]}>{bill.status}</span>;}
function BillRow({bill}) {
  return <Link href={detail(bill.id)} className={styles.billRow}>
    <span className={styles.icon}><NavIcon name="edu-bill" size={22}/></span>
    <span><b>{bill.participant}</b><small>{bill.number}{bill.program?' · '+bill.program:''}</small></span>
    <span><b>{rp(bill.amount)}</b><Status bill={bill}/></span><NavIcon name="next" size={15}/>
  </Link>;
}

function BillDashboard({participant,program,initialTab}) {
  const [tab,setTab]=useState(tabs.some(([key])=>key===initialTab)?initialTab:participant?'bills':'summary');
  const [month,setMonth]=useState(()=>today().slice(0,7));
  const [programId,setProgram]=useState(program||'');
  const [state,setState]=useState('');
  const [q,setQ]=useState('');
  const date=month+'-01';
  const result=useBilling(date);
  const d=result?.data;
  const needle=q.trim().toLowerCase();
  const periodMatch=(b)=>b.issue_on?.slice(0,7)===month||String(b.period||'').slice(0,7)===month;
  const linked=(b)=>(!participant||b.participant_id===participant)&&(!programId||programId===b.program_id);
  const all=(d?.bills||[]).filter(linked);
  const monthBills=all.filter((b)=>periodMatch(b)&&b.status!=='Batal');
  const open=all.filter((b)=>b.balance>0);
  const due=open.filter((b)=>b.due&&b.due<=today());
  const payments=(d?.payments||[]).filter((p)=>(!programId||p.program_id===programId)&&(!participant||p.participant_id===participant));
  const received=payments.reduce((sum,p)=>sum+Number(p.amount),0)+(d?.legacy||[]).filter((p)=>(!programId||p.program_id===programId)&&(!participant||p.participant_id===participant)).reduce((sum,p)=>sum+Number(p.amount),0);
  const rows=(tab==='arrears'?open:all.filter(periodMatch)).filter((b)=>(!state||b.status===state)&&[b.participant,b.number,b.program].some((v)=>v?.toLowerCase().includes(needle)));
  return <ModulePage>
    <ModuleHero title="Tagihan & Pembayaran" desc="Kelola biaya program, cicilan, perpanjangan paket, dan piutang peserta." art="sdm" help="tagihan-pendidikan"/>
    <ModuleActions items={[
      {key:'new',label:'Buat Tagihan',icon:'plus',primary:true,href:base+'/baru'+(participant?'?peserta='+participant:'')},
      {key:'cash',label:'Kas & Bank',icon:'/kas',href:'/kas'},
      {key:'ledger',label:'Jurnal Akuntansi',icon:'/pembukuan',href:'/pembukuan?tab=jurnal'},
    ]}/>
    <EducationTabs tabs={tabs} active={tab} onChange={(t)=>{setTab(t);setState('');}}/>
    <div className={styles.filters}>
      <Field label="Periode"><input type="month" value={month} onChange={(e)=>{if(e.target.value)setMonth(e.target.value);}}/></Field>
      <Field label="Program"><select value={programId} onChange={(e)=>setProgram(e.target.value)}><option value="">Semua program</option>
        {(d?.programs||[]).map((p)=><option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
      <Field label="Cari tagihan"><input type="search" value={q} onChange={(e)=>setQ(e.target.value)} placeholder="Peserta atau nomor tagihan"/></Field>
      {tab==='bills'&&<Field label="Status"><select value={state} onChange={(e)=>setState(e.target.value)}><option value="">Semua status</option>
        {Object.keys(labels).map((s)=><option key={s}>{s}</option>)}</select></Field>}
    </div>
    {result?.error?<div role="alert" className="notice bad">{errMsg(result.error)}</div>:!d?<Loading/>:<>
      <EducationStats items={[
        ['Tagihan diterbitkan',rp(monthBills.filter((b)=>b.status!=='Terjadwal').reduce((sum,b)=>sum+Number(b.amount),0)),'edu-bill','blue'],
        ['Pembayaran bulan ini',rp(received),'/kas','green'],
        ['Piutang berjalan',rp(open.reduce((sum,b)=>sum+Number(b.balance),0)),'/tagihan','gold'],
        ['Jatuh tempo',due.length,'/jadwal','purple'],
      ]}/>
      {tab==='summary'&&<EducationPanel title="Tren Pembayaran · 4 Bulan" icon="/analisis">
        {d.trend.map((m)=><div className={styles.line} key={m.month}><b>{monthLabel(m.month)}</b>
          <progress value={m.amount} max={Math.max(1,...d.trend.map((x)=>x.amount))} aria-label={rp(m.amount)}/><span>{rp(m.amount)}</span></div>)}
        <small className="muted">Tren memakai seluruh pembayaran pendidikan dalam bisnis.</small>
      </EducationPanel>}
      {tab==='payments'?<EducationPanel title="Pembayaran Tercatat" icon="/kas">
        {payments.filter((p)=>p.participant?.toLowerCase().includes(needle)).map((p)=><Link className={styles.billRow} key={p.id} href={detail(p.bill_id)+'/kuitansi/'+p.id}>
          <NavIcon name="/dokumen"/><span><b>{p.participant}</b><small>{tgl(p.date)} · {p.method}</small></span><b>{rp(p.amount)}</b><NavIcon name="next" size={15}/>
        </Link>)}
        {!payments.length&&<Empty title="Belum ada kuitansi pembayaran pada periode ini"/>}
      </EducationPanel>:<EducationPanel title={tab==='arrears'?'Piutang Peserta':'Daftar Tagihan'} icon="edu-bill">
        {rows.map((b)=><BillRow key={b.id} bill={b}/>)}
        {!rows.length&&<Empty title="Belum ada tagihan yang sesuai"/>}
        {!!rows.length&&<button type="button" onClick={()=>download(makeXlsx([{name:'Tagihan',cols:['Nomor','Peserta','Program','Terbit','Jatuh tempo','Tagihan','Diterima','Sisa','Status'],
          types:['t','t','t','d','d','r','r','r','t'],rows:rows.map((b)=>[b.number,b.participant,b.program,b.issue_on,b.due,b.amount,b.paid,b.balance,b.status])}]),'Tagihan-Pendidikan-'+month+'.xlsx')}>Ekspor Excel</button>}
      </EducationPanel>}
    </>}
  </ModulePage>;
}

function BillShell({title,desc,id,children}) {
  return <ModulePage><BackLink href={id?detail(id):base} className={styles.back}>← {id?'Detail Tagihan':'Tagihan & Pembayaran'}</BackLink>
    <ModuleHero title={title} desc={desc} art="sdm"/>
    {children}
  </ModulePage>;
}
function BillPage({id}) {
  const {kos}=useKos();
  const result=useBilling(null,id);
  const b=result?.data;
  const phone=b?.phone?.replace(/\D/g,'').replace(/^0/,'62');
  const reminder=phone&&b.balance>0?'https://wa.me/'+phone+'?text='+encodeURIComponent(`Halo, ini pengingat tagihan ${b.number} untuk ${b.participant} sejumlah ${rp(b.balance)}${b.due?' (jatuh tempo '+tgl(b.due)+')':''}. Terima kasih.`):null;
  return <BillShell title="Detail Tagihan">
    {!result?<Loading/>:result.error?<div className="notice bad" role="alert">{errMsg(result.error)}</div>:!b?<Empty title="Tagihan tidak ditemukan"/>:<>
      <div className={styles.profile}><ParticipantAvatar id={b.participant_id} name={b.participant}/><div><h2>{b.participant}</h2><small>{b.number} · {b.program||b.kind}</small></div><Status bill={b}/></div>
      <EducationPanel title="Rincian Tagihan" icon="edu-bill">
        <EducationFacts items={[[ 'Jenis',b.kind],['Paket',b.package],['Skema',b.cycle],['Periode',b.period],['Terbit',tgl(b.issue_on)],['Jatuh tempo',b.due&&tgl(b.due)]]}/>
        {b.lines.map((l,i)=><div className={styles.line} key={i}><span>{l.label}</span><b>{rp(l.amount)}</b></div>)}
        <EducationFacts items={[[ 'Jumlah tagihan',rp(b.amount)],['Pembayaran diterima',rp(b.paid)],['Sisa tagihan',rp(b.balance)]]}/>
        {!!b.methods.length&&<p className="small muted">Metode yang ditawarkan · {b.methods.join(', ')}</p>}
        {b.note&&<p>{b.note}</p>}
      </EducationPanel>
      <EducationPanel title="Riwayat Pembayaran" icon="/kas">
        {b.receipts.map((p)=><Link className={styles.line} key={p.id} href={detail(id)+'/kuitansi/'+p.id}>
          <span><b>{p.number}</b><small>{tgl(p.date)} · {p.method} · {cashName(p.account)}</small></span><b>{rp(p.amount)}</b>
        </Link>)}
        {!b.receipts.length&&<p>{b.paid>0?'Pembayaran historis dari catatan tagihan lama.':'Belum ada pembayaran tercatat.'}</p>}
      </EducationPanel>
      <div className={styles.actions}>
        {b.balance>0&&<Link className="primary" href={detail(id)+'/bayar'}>Catat Pembayaran</Link>}
        {reminder&&<a href={reminder} target="_blank" rel="noreferrer">Siapkan Pengingat WhatsApp</a>}
        <BillDocument bill={b} business={kos.name}/>
      </div>
    </>}
  </BillShell>;
}

function PaymentPage({id}) {
  const {kosId,bump}=useKos();
  const router=useRouter();
  const result=useBilling(null,id);
  const b=result?.data;
  const [amount,setAmount]=useState('');
  const [date,setDate]=useState(today);
  const [method,setMethod]=useState('Tunai');
  const [account,setAccount]=useState('kas');
  const [reference,setReference]=useState('');
  const [requestId]=useState(getId);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  return <BillShell title="Catat Pembayaran" id={id}>
    {!result?<Loading/>:result.error?<div role="alert" className="notice bad">{errMsg(result.error)}</div>:!b?<Empty title="Tagihan tidak ditemukan"/>:
      !b.balance?<Empty title="Tagihan tidak memiliki sisa pembayaran"/>:
      <form className={styles.screen} onSubmit={async(e)=>{
        e.preventDefault();if(busy)return;setBusy(true);setError('');
        const {data,error}=await supabase.rpc('edu_bill_pay',{p_kos:kosId,p_id:id,p_payment:requestId,p_amount:Number(amount),p_date:date,
          p_method:method,p_account:account,p_reference:reference});
        setBusy(false);if(error)return setError(errMsg(error));
        toast('Pembayaran tercatat');bump();router.replace(detail(id)+'/kuitansi/'+data);
      }}>
        <EducationPanel title={b.participant+' · '+b.number} icon="/kas">
          <EducationFacts items={[[ 'Sisa sebelumnya',rp(b.balance)],['Sisa setelah pembayaran',rp(Math.max(0,b.balance-Number(amount)))]]}/>
          <Field label="Nominal pembayaran (Rp)"><input required type="number" min="1" max={b.balance} value={amount} onChange={(e)=>setAmount(e.target.value)}/></Field>
          <button type="button" className="sm" onClick={()=>setAmount(String(b.balance))}>Isi Sisa Tagihan</button>
          <Field label="Tanggal diterima"><input required type="date" min={b.issue_on} max={today()} value={date} onChange={(e)=>setDate(e.target.value)}/></Field>
          <div className={styles.filters}>
            <Field label="Metode pembayaran"><select value={method} onChange={(e)=>{setMethod(e.target.value);setAccount(e.target.value==='Tunai'?'kas':'bank');}}>
              {methods.map((m)=><option key={m}>{m}</option>)}</select></Field>
            <Field label="Masuk ke akun"><select value={account} onChange={(e)=>setAccount(e.target.value)}><option value="kas">Kas</option><option value="bank">Bank</option></select></Field>
          </div>
          <Field label="Referensi transaksi / catatan"><input maxLength={160} value={reference} onChange={(e)=>setReference(e.target.value)}/></Field>
          <p className="small muted">Pembayaran di bawah sisa tagihan dicatat sebagai cicilan. Bukti pembayaran bisa diunggah setelah kuitansi terbit.</p>
        </EducationPanel>
        {error&&<div className="notice bad" role="alert">{error}</div>}
        <button type="submit" className="primary" disabled={busy}>{busy?'Mencatat…':'Catat & Terbitkan Kuitansi'}</button>
      </form>}
  </BillShell>;
}
function ReceiptPage({id,receiptId}) {
  const {kos}=useKos();
  const result=useBilling(null,id);
  const b=result?.data;
  const p=b?.receipts.find((r)=>r.id===receiptId);
  return <BillShell title="Kuitansi Pembayaran" id={id}>
    {!result?<Loading/>:result.error?<div role="alert" className="notice bad">{errMsg(result.error)}</div>:!p?<Empty title="Kuitansi tidak ditemukan"/>:<>
      <EducationPanel title={p.number} icon="/dokumen"><EducationFacts items={[
        ['Peserta',b.participant],['Tagihan',b.number],['Nominal',rp(p.amount)],['Tanggal',tgl(p.date)],['Metode',p.method],['Masuk ke',cashName(p.account)],
        ['Referensi',p.reference||null],['Sisa tagihan saat ini',rp(b.balance)],
      ]}/><BillDocument bill={b} business={kos.name} receipt={p}/></EducationPanel>
      <Lampiran id={p.id} entity="edu_bill_payment" title="Bukti Pembayaran"/>
    </>}
  </BillShell>;
}

function CreateForm({participant,program}) {
  const {kosId,kos,bump}=useKos();
  const preferredPayments=educationPaymentMethods(kos?.edu_settings);
  const router=useRouter();
  const date=today();
  const result=useBilling(date.slice(0,7)+'-01');
  const [step,setStep]=useState(0);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [data,setData]=useState(()=>({people:participant?[participant]:[],program_id:program,package_id:'',kind:kinds[0],cycle:'Bulanan',
    period:date.slice(0,7),due:date,months:1,units:1,base:0,extra:0,extra_label:'',discount:0,methods:preferredPayments.length?preferredPayments:['Tunai','Transfer Bank'],note:'',request_id:getId()}));
  const update=(key,value)=>setData((p)=>({...p,[key]:value}));
  const input=(key,label,props={})=><Field label={label}><input {...props} value={data[key]} onChange={(e)=>update(key,e.target.value)}/></Field>;
  const usesUnits=['Per Sesi','Per Jam'].includes(data.cycle);
  const net=Number(data.base)*(usesUnits?Number(data.units):1)+Number(data.extra)-Number(data.discount);
  const d=result?.data;
  const people=(d?.people||[]).filter((p)=>!data.program_id||p.programs.includes(data.program_id));
  const stepNext=async(e)=>{
    e.preventDefault();if(busy)return;setError('');
    if(!data.people.length)return setError('Pilih minimal satu peserta.');
    if(step>=1&&net<0)return setError('Diskon melebihi jumlah biaya.');
    if(step<2){setStep(step+1);return;}
    setBusy(true);
    const {data:ids,error}=await supabase.rpc('edu_bill_create',{p_kos:kosId,p:{...data,period:data.period+'-01',units:usesUnits?Number(data.units):1,months:data.cycle==='Bulanan'&&data.kind!=='Perpanjangan Paket'?Number(data.months):1}});
    setBusy(false);if(error)return setError(errMsg(error));
    toast(ids.length+' tagihan tersimpan');bump();router.replace(ids.length===1?detail(ids[0]):base);
  };
  return <BillShell title="Buat Tagihan" desc="Tagihan individual, massal, atau terjadwal bulanan.">
    {!result?<Loading/>:result.error?<div role="alert" className="notice bad">{errMsg(result.error)}</div>:
      <form className={styles.screen} onSubmit={stepNext}>
        <EducationSteps labels={['Data','Rincian','Konfirmasi']} step={step}/>
        {step===0&&<EducationPanel title="Data Tagihan" icon="edu-bill">
          <Field label="Program"><select value={data.program_id} onChange={(e)=>setData((p)=>({...p,program_id:e.target.value,package_id:'',people:[]}))}>
            <option value="">Tanpa program khusus</option>{d.programs.map((p)=><option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
          <Field label="Paket"><select value={data.package_id} onChange={(e)=>{
            const pack=d.packages.find((p)=>p.id===e.target.value);
            setData((p)=>({...p,package_id:e.target.value,base:pack?.price??p.base}));
          }}><option value="">Tanpa paket</option>{d.packages.filter((p)=>p.program_id===data.program_id).map((p)=><option key={p.id} value={p.id}>{p.name} · {rp(p.price)}</option>)}</select></Field>
          <div className={styles.filters}>
            <Field label="Jenis tagihan"><select value={data.kind} onChange={(e)=>update('kind',e.target.value)}>{kinds.map((k)=><option key={k}>{k}</option>)}</select></Field>
            <Field label="Skema pembayaran"><select value={data.cycle} onChange={(e)=>update('cycle',e.target.value)}>{cycles.map((c)=><option key={c}>{c}</option>)}</select></Field>
          </div>
          {input('period','Periode',{required:true,type:'month'})}
          <div className={styles.actions}><b>Peserta · {data.people.length} dipilih</b><button type="button" className="sm" onClick={()=>update('people',people.slice(0,50).map((p)=>p.id))}>Pilih hingga 50</button></div>
          <div className={styles.roster}>{people.map((p)=><label className="row" key={p.id}><input type="checkbox" checked={data.people.includes(p.id)}
            disabled={!data.people.includes(p.id)&&data.people.length>=50} onChange={(e)=>update('people',e.target.checked?[...data.people,p.id]:data.people.filter((id)=>id!==p.id))}/>{p.name} · {p.number}</label>)}</div>
        </EducationPanel>}
        {step===1&&<EducationPanel title="Rincian & Nominal" icon="/kas">
          {input('base',usesUnits?'Tarif per '+(data.cycle==='Per Jam'?'jam':'sesi')+' (Rp)':'Biaya dasar per peserta (Rp)',{type:'number',min:0,required:true})}
          {usesUnits&&input('units',data.cycle==='Per Jam'?'Jumlah jam':'Jumlah sesi',{type:'number',min:1,max:10000,required:true})}
          <div className={styles.filters}>{input('extra_label','Nama biaya tambahan',{maxLength:100})}{input('extra','Biaya tambahan (Rp)',{type:'number',min:0,required:true})}
            {input('discount','Diskon (Rp)',{type:'number',min:0,required:true})}</div>
          {input('due','Jatuh tempo pertama',{required:true,type:'date',min:[date,data.period+'-01'].sort().at(-1)})}
          {data.cycle==='Bulanan'&&data.kind!=='Perpanjangan Paket'&&input('months','Jumlah bulan otomatis',{required:true,type:'number',min:1,max:12})}
          <fieldset><legend>Metode pembayaran yang ditawarkan</legend>{methods.map((m)=><label className="row" key={m}><input type="checkbox" checked={data.methods.includes(m)}
            onChange={(e)=>update('methods',e.target.checked?[...data.methods,m]:data.methods.filter((v)=>v!==m))}/>{m}</label>)}</fieldset>
          <Field label="Catatan internal"><textarea rows={3} maxLength={1000} value={data.note} onChange={(e)=>update('note',e.target.value)}/></Field>
        </EducationPanel>}
        {step===2&&<EducationPanel title="Konfirmasi Tagihan" icon="/persetujuan"><EducationFacts items={[
          ['Peserta',data.people.length],['Tagihan per peserta',rp(net)],['Periode',data.period],['Jatuh tempo pertama',tgl(data.due)],
          ['Jumlah tagihan',data.people.length*(data.cycle==='Bulanan'&&data.kind!=='Perpanjangan Paket'?Number(data.months):1)]
        ]}/><ModuleNote>Tagihan periode mendatang tampil di portal dan masuk jurnal pada tanggal terbitnya.</ModuleNote></EducationPanel>}
        {error&&<div className="notice bad" role="alert">{error}</div>}
        <div className={styles.actions}>{step>0&&<button type="button" disabled={busy} onClick={()=>{setStep(step-1);setError('');}}>Kembali</button>}
          <button type="submit" className="primary" disabled={busy}>{busy?'Menyimpan…':step<2?'Lanjutkan →':'Simpan Tagihan'}</button></div>
      </form>}
  </BillShell>;
}
