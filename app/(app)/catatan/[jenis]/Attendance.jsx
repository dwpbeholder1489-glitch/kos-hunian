'use client';

import { useNavigationState } from '@/components/NavigationBack';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useKos } from '@/components/KosProvider';
import NavIcon from '@/components/NavIcon';
import { ModulePage, ModuleHero, ModuleActions, ModuleNote } from '@/components/ModulePage';
import { EducationPanel, EducationTabs, EducationStats, EducationFacts } from '@/components/Education';
import { Empty, Field, Loading, Sheet, toast } from '@/components/ui';
import { errMsg, tgl, today } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { qrMatrix } from '@/lib/qr';
import { makeXlsx } from '@/lib/xlsx';
import { download } from '@/lib/zip';
import { ParticipantAvatar } from '../ParticipantViews';
import styles from './Attendance.module.css';

const statuses = ['Hadir','Izin','Sakit','Alpa'];
const tone = { Hadir:'good', Izin:'gold', Sakit:'info', Alpa:'bad' };
const tabs = [['day','Hari Ini'],['week','Mingguan'],['month','Bulanan'],['report','Rekap']];
const dateOf = (value) => new Date(new Date(value).getTime()+7*3600000).toISOString().slice(0,10);
const plus = (day,n) => new Date(new Date(day+'T00:00Z').getTime()+n*86400000).toISOString().slice(0,10);
const clock = (value) => new Date(value).toLocaleTimeString('id-ID',{timeZone:'Asia/Jakarta',hour:'2-digit',minute:'2-digit'});
const monthEnd = (day) => new Date(Date.UTC(+day.slice(0,4),+day.slice(5,7),0)).toISOString().slice(0,10);
const elapsed = (s) => new Date(s.start_at).getTime()<=Date.now();
const blank = {status:'',note:'',late_mins:0};
function period(mode,day) {
  if(mode==='day') return [day,day];
  if(mode==='week') {
    const first=plus(day,-((new Date(day+'T00:00Z').getUTCDay()+6)%7));
    return [first,plus(first,6)];
  }
  return [day.slice(0,7)+'-01',monthEnd(day)];
}

function tally(rows) {
  const total = rows.length;
  const present = rows.filter((a)=>a.status==='Hadir').length;
  return {total,present,pct:total?Math.round(present/total*100):null,
    absent:rows.filter((a)=>a.status==='Alpa').length,excused:rows.filter((a)=>['Izin','Sakit'].includes(a.status)).length};
}
function Stats({marks,missing}) {
  const counts=tally(marks);
  const items=[
    ['Kehadiran',counts.pct==null?'—':counts.pct+'%','/analisis','green'],
    ['Hadir',counts.present,'/penghuni','green'],['Izin / Sakit',counts.excused,'/jadwal','gold'],
    ['Alpa',counts.absent,'/persetujuan','blue'],
  ];
  if(missing!=null) items.push(['Sesi belum lengkap',missing,'/jadwal','purple']);
  return <EducationStats items={items}/>;
}

export default function Attendance() {
  const {kosId,ver,bump}=useKos();
  const params=useSearchParams();
  const sessionParam=params.get('sesi');
  const personParam=params.get('peserta');
  const classParam=params.get('kelas')||'';
  const [day,setDay]=useState(today);
  const [mode,setMode]=useState('day');
  const [search,setSearch]=useNavigationState('catatan/[jenis]/Attendance.search', '');
  const [klass,setKlass]=useState(classParam);
  const [teacher,setTeacher]=useState('');
  const [person,setPerson]=useState('');
  const [onlyMissing,setOnlyMissing]=useState(false);
  const [sheet,setSheet]=useState(null);
  const [response,setResponse]=useState(null);
  const [catalogResult,setCatalogResult]=useState(null);
  const [from,to]=period(mode,day);
  useEffect(()=>{
    setKlass(classParam);
    if(sessionParam) setSheet({type:'session',id:sessionParam});
    else if(personParam) setSheet({type:'person',id:personParam});
    else setSheet(null);
  },[sessionParam,personParam,classParam]);
  useEffect(()=>{
    let current=true;
    if(kosId) supabase.rpc('edu_class_catalog',{p_kos:kosId}).then((r)=>{if(current)setCatalogResult({...r,kosId});});
    return ()=>{current=false;};
  },[kosId,ver]);
  useEffect(()=>{
    let current=true;
    if(kosId) supabase.rpc('edu_att_dashboard',{p_kos:kosId,p_from:from,p_to:to}).then((r)=>{
      if(current)setResponse({...r,from,to,kosId});
    });
    return ()=>{current=false;};
  },[kosId,from,to,ver]);
  const result=response?.from===from&&response?.to===to&&response?.kosId===kosId ? response : null;
  const data=result?.data;
  const catalogResponse=catalogResult?.kosId===kosId?catalogResult:null;
  const catalog=catalogResponse?.data;
  const participants=useMemo(()=>{
    const index=new Map((catalog?.participants||[]).map((p)=>[p.id,p.name]));
    data?.sessions.forEach((s)=>s.records.forEach((p)=>index.set(p.id,p.name)));
    return [...index].sort((a,b)=>a[1].localeCompare(b[1],'id'));
  },[catalog,data]);
  const people=participants.filter(([id])=>!person||id===person);
  const needle=search.toLowerCase().trim();
  const missing=(s)=>elapsed(s)&&(s.unmarked>0||(s.trainer&&!s.teacher_status));
  const sessions=(data?.sessions||[]).filter((s)=>(!klass||s.class_id===klass)&&(!teacher||s.trainer===teacher)
    &&(!onlyMissing||missing(s))&&(!person||s.roster.includes(person)||s.records.some((r)=>r.id===person))
    &&[s.name,s.class_name,s.program_name,s.trainer,s.location].some((v)=>v?.toLowerCase().includes(needle)));
  const records=sessions.flatMap((s)=>s.records.filter((r)=>!person||r.id===person));
  const teachers=[...new Set((data?.sessions||[]).map((s)=>s.trainer).filter(Boolean))].sort();
  const classes=new Map((catalog?.classes||[]).map((c)=>[c.id,c.name]));
  data?.sessions.forEach((s)=>{if(s.class_id)classes.set(s.class_id,s.class_name);});
  const openPerson=(id)=>setSheet({type:'person',id});
  const openSession=(id)=>setSheet({type:'session',id});
  return <ModulePage>
    <ModuleHero title="Absensi" desc="Catat kehadiran peserta dan pengajar per sesi, lalu pantau rekap dan kuota belajar." art="sdm" help="absensi-pendidikan"/>
    <ModuleActions items={[
      {key:'portal',label:'Portal Peserta',icon:'/halaman',primary:true,onClick:()=>setSheet({type:'portal'})},
      {key:'miss',label:onlyMissing?'Tampilkan Semua Sesi':'Sesi Belum Diabsen',icon:'clock',onClick:()=>setOnlyMissing(!onlyMissing)},
      {key:'report',label:'Rekap Absensi',icon:'/analisis',onClick:()=>setMode('report')},
      data?.owner&&{key:'settings',label:'Aturan Absensi',icon:'/pengaturan',onClick:()=>setSheet({type:'rules'})},
    ]}/>
    <EducationTabs tabs={tabs} active={mode} onChange={(value)=>{setMode(value);if(value==='day')setDay(today());}}/>
    <div className={styles.filters}>
      <Field label="Tanggal acuan"><input type="date" value={day} onChange={(e)=>{if(e.target.value)setDay(e.target.value);}}/></Field>
      <Field label="Cari sesi"><input type="search" value={search} placeholder="Kelas, pengajar, atau lokasi" onChange={(e)=>setSearch(e.target.value)}/></Field>
      <Field label="Kelas"><select value={klass} onChange={(e)=>setKlass(e.target.value)}><option value="">Semua kelas</option>
        {[...classes].map(([id,name])=><option value={id} key={id}>{name}</option>)}</select></Field>
      <Field label="Pengajar"><select value={teacher} onChange={(e)=>setTeacher(e.target.value)}><option value="">Semua pengajar</option>
        {teachers.map((name)=><option key={name}>{name}</option>)}</select></Field>
      <Field label="Peserta"><select value={person} onChange={(e)=>setPerson(e.target.value)}><option value="">Semua peserta</option>
        {participants.map(([id,name])=><option value={id} key={id}>{name}</option>)}</select></Field>
    </div>
    {result?.error ? <div role="alert" className="notice bad">{errMsg(result.error)}</div> : !data ? <Loading/> : <>
      <Stats marks={records} missing={person?null:sessions.filter(missing).length}/>
      {mode==='report' ? <Recap sessions={sessions} people={people} personFilter={person} from={from} to={to} onPerson={openPerson}/>
        : <EducationPanel title={'Absensi · '+tgl(from)+(from!==to?' – '+tgl(to):'')} icon="/jadwal">
          {person&&<button type="button" onClick={()=>openPerson(person)}>Detail Kehadiran Peserta</button>}
          {!sessions.length&&<Empty title="Tidak ada sesi pada periode ini" text="Ubah tanggal atau filter, atau buka Jadwal & Sesi."><Link href="/catatan/sesi">Buka Jadwal & Sesi</Link></Empty>}
          <ul className={styles.list}>{sessions.map((s)=><li key={s.id}><button className={styles.session} type="button" onClick={()=>openSession(s.id)}>
            <time>{clock(s.start_at)}<small>{tgl(dateOf(s.start_at))}</small></time>
            <span><b>{s.name}</b><small>{[s.program_name,s.trainer,s.location].filter(Boolean).join(' · ')}</small></span>
            <span><b>{s.records.length}/{Math.max(s.expected,s.records.length)}</b><small>{missing(s)?'Belum lengkap':s.status}</small></span><NavIcon name="next" size={15}/>
          </button></li>)}</ul>
        </EducationPanel>}
    </>}
    {sheet?.type==='session'&&<SessionAttendance key={sheet.id} id={sheet.id} onClose={()=>setSheet(null)} onPerson={openPerson}/>}
    {sheet?.type==='person'&&<PersonAttendance key={sheet.id} id={sheet.id} onClose={()=>setSheet(null)} onSession={openSession}/>}
    {sheet?.type==='portal'&&<PortalAccess people={participants} catalogResponse={catalogResponse} initialPerson={person} onClose={()=>setSheet(null)}/>}
    {sheet?.type==='rules'&&data?.owner&&<RuleForm initial={data.rules} onClose={()=>setSheet(null)} onSave={()=>{setSheet(null);bump();}}/>}
  </ModulePage>;
}

function SessionAttendance({id,onClose,onPerson}) {
  const {kosId,bump}=useKos();
  const [data,setData]=useState(null);
  const [marks,setMarks]=useState({});
  const [teacher,setTeacher]=useState(blank);
  const [tab,setTab]=useState('people');
  const [query,setQuery]=useState('');
  const [expanded,setExpanded]=useState(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [qrPerson,setQrPerson]=useState(null);
  useEffect(()=>{
    let current=true;
    supabase.rpc('edu_att_session',{p_kos:kosId,p_session:id}).then(({data,error})=>{
      if(!current)return;
      if(error)return setError(errMsg(error));
      setData(data);
      setMarks(Object.fromEntries(data.records.map((r)=>[r.person_id,r])));
      setTeacher(data.teacher||blank);
    });
    return ()=>{current=false;};
  },[kosId,id]);
  const [changed,setChanged]=useState([]);
  const [teacherChanged,setTeacherChanged]=useState(false);
  const mark=(id,key,value)=>{
    setMarks((prev)=>({...prev,[id]:{...(prev[id]||blank),[key]:value}}));
    setChanged((prev)=>prev.includes(id)?prev:[...prev,id]);
  };
  const save=async()=>{
    if(busy)return;
    setBusy(true);setError('');
    const people=changed.filter((id)=>marks[id]?.status).map((id)=>({id,status:marks[id].status,note:marks[id].note,late_mins:marks[id].late_mins}));
    const {error}=await supabase.rpc('edu_att_save',{p_kos:kosId,p_session:id,p_people:people,p_teacher:teacherChanged&&teacher.status?teacher:null});
    setBusy(false);
    if(error)return setError(errMsg(error));
    setChanged([]);setTeacherChanged(false);toast('Absensi tersimpan');bump();
  };
  const s=data?.session;
  const editable=Boolean(s&&s.status!=='Dibatalkan');
  const filtered=data?.people.filter((p)=>[p.name,p.number].some((x)=>x?.toLowerCase().includes(query.toLowerCase())))||[];
  return <Sheet screen title="Absensi Sesi" onClose={onClose} footer={editable&&<div className={styles.actions}>
    <button className="primary" type="button" disabled={busy||(!changed.length&&!teacherChanged)} onClick={save}>{busy?'Menyimpan…':'Simpan Absensi'}</button>
  </div>}>
    <div className={styles.screen}>
      {error&&<div role="alert" className="notice bad">{error}</div>}
      {!s&&!error&&<Loading/>}
      {s&&<>
        <div className={styles.cover}><NavIcon name="/jadwal" size={28}/><div><h2>{s.name}</h2><small>{[s.program_name,s.trainer,s.location].filter(Boolean).join(' · ')}</small>
          <p>{tgl(dateOf(s.start_at))} · {clock(s.start_at)}–{clock(new Date(s.start_at).getTime()+s.minutes*60000)} WIB</p></div></div>
        <EducationTabs tabs={[['people','Absensi Peserta'],['teacher','Absensi Pengajar']]} active={tab} onChange={setTab}/>
        {tab==='teacher'?<EducationPanel title={s.trainer||'Pengajar belum ditetapkan'} icon="/karyawan">
          {s.trainer&&<fieldset disabled={!editable||busy} className={styles.fields}>
            <StatusInput status={teacher.status} onChange={(status)=>{setTeacher({...teacher,status});setTeacherChanged(true);}}/>
            <Field label="Catatan pengajar"><textarea rows={3} maxLength={1000} value={teacher.note} onChange={(e)=>{setTeacher({...teacher,note:e.target.value});setTeacherChanged(true);}}/></Field>
          </fieldset>}
          <ModuleNote>Untuk honor per jam dan per sesi, ketidakhadiran pengajar mengecualikan sesi selesai tersebut dari perhitungan honor mengajar. Rekap shift tetap tersedia di SDM & Gaji.</ModuleNote>
        </EducationPanel>:<>
          <Stats marks={Object.values(marks).filter((p)=>p.status)}/>
          <div className={styles.actions}>
            <input type="search" aria-label="Cari nama peserta" placeholder="Cari nama peserta…" value={query} onChange={(e)=>setQuery(e.target.value)}/>
            {editable&&<button type="button" disabled={busy||!data.people.length} onClick={()=>{
              const unmarked=data.people.filter((p)=>!marks[p.id]?.status);
              unmarked.forEach((p)=>mark(p.id,'status','Hadir'));
            }}>Tandai yang belum dicatat hadir</button>}
          </div>
          <EducationPanel title={'Daftar Peserta · '+data.people.length} icon="/penghuni">
            {!filtered.length&&<p>Belum ada peserta yang sesuai.</p>}
            <ul className={styles.list}>{filtered.map((p)=>{
              const value=marks[p.id]||blank;
              return <li className={styles.roster} key={p.id}>
                <div className={styles.rosterHead}><ParticipantAvatar id={p.id} name={p.name}/><button type="button" className="sm ghost" onClick={()=>onPerson(p.id)}>
                  <b>{p.name}</b><small>{p.number}{value.source==='Mandiri'?' · Check-in mandiri':''}</small></button></div>
                <fieldset className={styles.fields} disabled={!editable||busy}>
                  <legend className={styles.sr}>Status {p.name}</legend>
                  <StatusInput status={value.status} onChange={(v)=>mark(p.id,'status',v)}/>
                  <div className={styles.actions}><button type="button" className="sm ghost" aria-expanded={expanded===p.id} onClick={()=>setExpanded(expanded===p.id?null:p.id)}>Catatan</button>
                    <button type="button" className="sm ghost" onClick={()=>setQrPerson(p)}>QR Peserta</button></div>
                  {expanded===p.id&&<><Field label={'Catatan '+p.name}><textarea maxLength={1000} rows={2} value={value.note} onChange={(e)=>mark(p.id,'note',e.target.value)}/></Field>
                    {value.status==='Hadir'&&<Field label="Menit terlambat"><input type="number" min="0" max="1440" value={value.late_mins} onChange={(e)=>{
                      const n=Number(e.target.value);if(n>=0&&n<=1440)mark(p.id,'late_mins',n);
                    }}/></Field>}</>}
                </fieldset>
              </li>;
            })}</ul>
          </EducationPanel>
        </>}
      </>}
    </div>
    {qrPerson&&<Sheet title={'QR · '+qrPerson.name} onClose={()=>setQrPerson(null)}><PortalPass id={qrPerson.id}/></Sheet>}
  </Sheet>;
}
function StatusInput({status,onChange}) {
  return <div className={styles.status}>{statuses.map((item)=><button type="button" key={item} aria-pressed={status===item} data-tone={tone[item]} onClick={()=>onChange(item)}>{item}</button>)}</div>;
}

function RuleForm({initial,onClose,onSave}) {
  const {kosId}=useKos();
  const [data,setData]=useState(initial);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const update=(k,v)=>setData((p)=>({...p,[k]:v}));
  const toggle=(k,label)=><label className="row"><input type="checkbox" checked={data[k]} onChange={(e)=>update(k,e.target.checked)}/>{label}</label>;
  const minutes=(key,label)=><Field label={label}><input required type="number" min="0" max="120" value={data[key]} onChange={(e)=>update(key,e.target.value)}/></Field>;
  return <Sheet screen title="Aturan Absensi" onClose={onClose}>
    <form className={styles.screen} onSubmit={async(e)=>{
      e.preventDefault();if(busy)return;setBusy(true);setError('');
      const {error}=await supabase.rpc('edu_att_rule_save',{p_kos:kosId,p:data});setBusy(false);
      if(error)return setError(errMsg(error));
      toast('Aturan absensi tersimpan');onSave();
    }}>
      <EducationPanel title="Status yang memakai kuota sesi" icon="/layanan">
        {statuses.map((s)=><label className="row" key={s}><input type="checkbox" checked={data.debit_statuses.includes(s)} onChange={(e)=>update('debit_statuses',
          e.target.checked?[...data.debit_statuses,s]:data.debit_statuses.filter((k)=>k!==s))}/>{s}</label>)}
        {toggle('debit_replacement','Sesi pengganti juga memakai kuota')}
        <p className="small muted">Catatan baru memakai aturan ini. Penggunaan kuota catatan lama tanpa aturan tersimpan mengikuti pengaturan yang berlaku.</p>
      </EducationPanel>
      <EducationPanel title="Keterlambatan & Check-in" icon="/jadwal">
        {minutes('late_minutes','Toleransi keterlambatan (menit)')}
        {toggle('self_checkin','Izinkan check-in mandiri melalui Portal Peserta')}
        {data.self_checkin&&<div className={styles.filters}>{minutes('checkin_before','Dibuka sebelum mulai (menit)')}{minutes('checkin_after','Ditutup setelah mulai (menit)')}</div>}
      </EducationPanel>
      {error&&<div role="alert" className="notice bad">{error}</div>}
      <button type="submit" className="primary" disabled={busy}>Simpan Aturan</button>
    </form>
  </Sheet>;
}

function PersonAttendance({id,onClose,onSession}) {
  const {kosId,ver}=useKos();
  const [response,setResponse]=useState(null);
  const [tab,setTab]=useState('history');
  useEffect(()=>{
    let current=true;
    supabase.rpc('edu_att_person',{p_kos:kosId,p_person:id}).then((r)=>{if(current)setResponse(r);});
    return ()=>{current=false;};
  },[kosId,id,ver]);
  const p=response?.data;
  const e=p?.enrollment;
  const sessions=p?.sessions||[];
  const marks=sessions.filter((s)=>s.status);
  return <Sheet screen title="Detail Kehadiran Peserta" onClose={onClose}>
    <div className={styles.screen}>
      {response?.error?<div className="notice bad" role="alert">{errMsg(response.error)}</div>:!p?<Loading/>:<>
        <div className={styles.cover}><ParticipantAvatar id={id} name={p.name}/><div><h2>{p.name}</h2><small>{p.number} · {e?.package_name||'Peserta'}</small></div></div>
        <EducationTabs tabs={[['history','Kehadiran'],['portal','Portal & QR']]} active={tab} onChange={setTab}/>
        {tab==='portal'?<PortalPass id={id}/>:<>
          <EducationStats items={[
            ['Sesi terpakai',e?.used??'—','/layanan','green'],['Sisa sesi',e?.remaining??'—','/jadwal','green'],
            ['Terlambat',p.totals.late,'/jadwal','gold'],['Alpa',p.totals.absent,'/persetujuan','blue'],
          ]}/>
          <EducationPanel title="Paket & Riwayat" icon="/jadwal">
            <EducationFacts items={[
              ['Kuota paket',e?.quota],['Berlaku sampai',e?.valid_until&&tgl(e.valid_until)],['Pembayaran',e?.bill_id&&<Link href={'/catatan/tagihan?buka='+e.bill_id}>{e.bill_status||'Lihat tagihan'}</Link>],
              ['Hadir',p.totals.present],['Izin / Sakit',p.totals.excused],
            ]}/>
            <div className={styles.actions}><Link href={'/catatan/'+p.object_key+'?buka='+id}>Profil peserta</Link>
              <Link href={'/catatan/evaluasi?peserta='+id}>Evaluasi & Progres</Link></div>
            <ul className={styles.list}>{[...sessions].sort((a,b)=>b.start_at.localeCompare(a.start_at)).map((s)=><li key={s.id} className={styles.history}>
              <button className="ghost" type="button" onClick={()=>onSession(s.id)}><b>{s.name}</b><small>{tgl(dateOf(s.start_at))} · {s.kind||'Reguler'}
                {s.late_mins>0?' · Terlambat '+s.late_mins+' menit':''}</small></button>
              <span className={'chip '+(tone[s.status]||'void')}>{s.status||s.session_status}</span>
              {s.note&&<small>{s.note}</small>}
              {s.status&&s.status!=='Hadir'&&s.program_id&&!sessions.some((item)=>item.replaces===s.id)&&<Link href={'/catatan/sesi?'+new URLSearchParams({baru:'1',pengganti:s.id,program:s.program_id,peserta:id})}>Jadwalkan sesi pengganti</Link>}
            </li>)}</ul>
            {!marks.length&&<p className="small muted">Belum ada kehadiran tercatat.</p>}
          </EducationPanel>
        </>}
      </>}
    </div>
  </Sheet>;
}

function PortalAccess({people,catalogResponse,initialPerson,onClose}) {
  const [selected,setSelected]=useState(initialPerson);
  const participant=people.find(([id])=>id===selected);
  return <Sheet screen title="Portal Peserta" onClose={onClose}>
    <div className={styles.screen}>
      <EducationPanel title="Akses peserta dan wali" icon="/halaman">
        <p>Pilih peserta untuk membuat tautan pribadi, QR, atau undangan akun wali.</p>
        {people.length?<Field label="Pilih peserta"><select value={participant?.[0]||''} onChange={(e)=>setSelected(e.target.value)}>
          <option value="">Pilih nama peserta</option>
          {people.map(([id,name])=><option key={id} value={id}>{name}</option>)}
        </select></Field>:catalogResponse?.error?<p role="alert">Daftar peserta belum bisa dimuat.</p>:catalogResponse?<Empty title="Belum ada peserta" text="Tambahkan peserta dari menu Siswa atau Peserta terlebih dahulu."/>:<Loading/>}
        <Link href="/c/peserta" target="_blank" rel="noreferrer">Buka halaman masuk portal</Link>
      </EducationPanel>
      {participant&&<PortalPass key={participant[0]} id={participant[0]}/>}
    </div>
  </Sheet>;
}

function PortalPass({id}) {
  const {kosId}=useKos();
  const [email,setEmail]=useState('');
  const [url,setUrl]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const change=async(revoke,invite=false)=>{
    if(busy)return;
    if(!window.confirm(revoke?'Cabut akses Portal Peserta?':'Buat tautan baru? Tautan sebelumnya akan berhenti berlaku.'))return;
    setBusy(true);setError('');
    const {data,error}=invite
      ? await supabase.rpc('edu_portal_invite',{p_kos:kosId,p_person:id,p_email:email})
      : await supabase.rpc('edu_att_pass',{p_kos:kosId,p_person:id,p_revoke:revoke});
    setBusy(false);
    if(error)return setError(errMsg(error));
    setUrl(data?window.location.origin+'/c/peserta#'+(invite?'undangan=':'')+data:'');
    toast(revoke?'Akses portal dicabut':'Tautan siap dibagikan');
  };
  const matrix=useMemo(()=>url?qrMatrix(url):null,[url]);
  return <EducationPanel title="Akses Pribadi Portal Peserta" icon="/halaman">
    <p>Bagikan tautan atau QR hanya kepada peserta dan wali. Tautan berlaku 30 hari dan dapat dicabut. Check-in mandiri mengikuti aturan bisnis dan jadwal sesi.</p>
    <form onSubmit={(e)=>{e.preventDefault();change(false,true);}} className="stack">
      <label>Email akun wali<input type="email" required maxLength={254} value={email} onChange={(e)=>setEmail(e.target.value)}/></label>
      <button type="submit" disabled={busy}>Buat undangan akun wali</button>
    </form>
    {matrix&&<div className={styles.qr}>
      <svg width="180" height="180" viewBox={`-4 -4 ${matrix.length+8} ${matrix.length+8}`} role="img" aria-label="QR akses Portal Peserta" shapeRendering="crispEdges">
        <rect x="-4" y="-4" width={matrix.length+8} height={matrix.length+8} fill="white"/>
        <path fill="black" d={matrix.map((row,y)=>row.map((on,x)=>on?`M${x} ${y}h1v1h-1z`:'').join('')).join('')}/>
      </svg>
      <input readOnly aria-label="Tautan Portal Peserta" value={url} onFocus={(e)=>e.target.select()}/>
      <button type="button" onClick={async()=>{try{await navigator.clipboard.writeText(url);toast('Tautan disalin');}catch{setError('Pilih dan salin tautan pada kolom.');}}}>Salin Tautan</button>
    </div>}
    {error&&<div role="alert" className="notice bad">{error}</div>}
    <div className={styles.actions}><button className="primary" type="button" disabled={busy} onClick={()=>change(false)}>Buat Tautan & QR</button>
      <button type="button" disabled={busy} onClick={()=>change(true)}>Cabut Akses</button></div>
  </EducationPanel>;
}

function Recap({sessions,people,personFilter,from,to,onPerson}) {
  const {kos}=useKos();
  const [pdfBusy,setPdfBusy]=useState(false);
  const [group,setGroup]=useState('class');
  const [calendarDay,setCalendarDay]=useState('');
  const allSessions=sessions.filter((s)=>!calendarDay||dateOf(s.start_at)===calendarDay);
  const groups=new Map();
  const weeks=new Map();
  const summary=[];
  const excel=[];
  for(const s of allSessions){
    const source=group==='teacher'?(s.teacher_status?[{name:s.trainer,status:s.teacher_status}]:[]):s.records.filter((r)=>!personFilter||r.id===personFilter);
    const week=period('week',dateOf(s.start_at))[0];
    if(!weeks.has(week))weeks.set(week,[]);
    for(const r of source){
      const key=group==='person'?r.id:group==='teacher'?s.trainer:s.class_id||'independent';
      const label=group==='class'?s.class_name||'Tanpa kelas':r.name;
      if(!groups.has(key))groups.set(key,{label,marks:[]});
      groups.get(key).marks.push(r);weeks.get(week).push(r);summary.push(r);
      excel.push([dateOf(s.start_at),s.name,s.class_name||'',s.trainer||'',r.name,r.status,r.late||0]);
    }
  }
  const fileTitle='Rekap-Absensi-'+from;
  const sheet={name:'Absensi',cols:['Tanggal','Sesi','Kelas','Pengajar','Nama','Status','Menit terlambat'],
    types:['d','t','t','t','t','t','n'],rows:excel};
  const pdf=async()=>{
    setPdfBusy(true);
    try {
      const {makePdf}=await import('@/lib/pdfExport');
      download(await makePdf({title:'Rekap Absensi',business:kos?.name,subtitle:tgl(calendarDay||from)+' – '+tgl(calendarDay||to),sheets:[sheet]}),fileTitle+'.pdf');
    } catch(error) { toast(errMsg(error)); } finally { setPdfBusy(false); }
  };
  const reportStats=tally(summary);
  const calendarOffset=(new Date(from+'T00:00Z').getUTCDay()+6)%7;
  const calendar=Array.from({length:Math.round((new Date(to)-new Date(from))/86400000)+1},(_,i)=>plus(from,i));
  const busyDays=new Set(sessions.map((s)=>dateOf(s.start_at)));
  return <>
    <EducationTabs tabs={[['class','Per Kelas'],['person','Per Peserta'],['teacher','Per Pengajar']]} active={group} onChange={setGroup}/>
    <EducationPanel title="Kalender Kehadiran" icon="/jadwal">
      <div className={styles.calendar}>{['Sen','Sel','Rab','Kam','Jum','Sab','Min'].map((weekday)=><small key={weekday}>{weekday}</small>)}
        {Array.from({length:calendarOffset},(_,i)=><span key={i} aria-hidden="true"/>)}{calendar.map((day)=><button key={day} type="button" aria-label={tgl(day)}
        aria-pressed={day===calendarDay} data-busy={busyDays.has(day)||undefined} onClick={()=>setCalendarDay(day===calendarDay?'':day)}>{day.slice(8)}</button>)}</div>
      {calendarDay&&<button type="button" className="sm ghost" onClick={()=>setCalendarDay('')}>Tampilkan seluruh periode</button>}
    </EducationPanel>
    <EducationPanel title="Ringkasan Kehadiran" icon="/analisis">
      <div className={styles.recapSummary}>
        <div className={styles.ring} style={{'--percent':(reportStats.pct||0)+'%'}}><span><b>{reportStats.pct==null?'—':reportStats.pct+'%'}</b><small>Kehadiran</small></span></div>
        <EducationFacts items={[['Hadir',reportStats.present],['Izin / Sakit',reportStats.excused],['Alpa',reportStats.absent],['Total absensi',reportStats.total]]}/>
      </div>
      <div className={styles.report}>{[...groups].map(([id,r])=>{
        const counts=tally(r.marks);
        return <div key={id} className={styles.group}>
          {group==='person'?<button className="sm ghost" type="button" onClick={()=>onPerson(id)}>{r.label}</button>:<b>{r.label}</b>}
          <progress max={100} value={counts.pct||0} aria-label={'Kehadiran '+r.label}/>
          <small>{counts.pct}% · {counts.present} hadir / {counts.excused} izin-sakit / {counts.absent} alpa</small>
        </div>;
      })}</div>
      {!summary.length&&<p>Belum ada absensi tercatat pada pilihan ini.</p>}
      {group==='person'&&!!people.length&&<Field label="Buka detail peserta"><select value="" onChange={(e)=>{if(e.target.value)onPerson(e.target.value);}}>
        <option value="">Pilih peserta</option>{people.map(([id,name])=><option value={id} key={id}>{name}</option>)}</select></Field>}
    </EducationPanel>
    <EducationPanel title="Tren Kehadiran Mingguan" icon="/analisis">
      <div className={styles.report}>{[...weeks].sort(([a],[b])=>a.localeCompare(b)).map(([week,entries])=>{
        const {pct}=tally(entries);
        return <div className={styles.group} key={week}><b>{tgl(week)}</b><progress max="100" value={pct||0} aria-label={'Kehadiran minggu '+tgl(week)}/><small>{pct==null?'Belum tercatat':pct+'%'}</small></div>;
      })}</div>
    </EducationPanel>
    <div className={styles.actions}>
      <button type="button" disabled={pdfBusy} onClick={pdf}>{pdfBusy?'Membuat PDF…':'Unduh PDF'}</button>
      <button type="button" onClick={()=>download(makeXlsx([sheet]),fileTitle+'.xlsx')}>Ekspor Excel</button>
    </div>
  </>;
}
