'use client';
import { BackLink } from '@/components/NavigationBack';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { canArea } from '@/lib/business';
import { angka, errMsg, tgl, today } from '@/lib/format';
import { useKos } from '@/components/KosProvider';
import { educationDuration, educationEndTime, educationMethods } from '@/lib/education-defaults.mjs';
import { ModulePage, ModuleHero, ModuleActions, ModuleNote } from '@/components/ModulePage';
import { EducationFacts, EducationPanel, EducationStats, EducationSteps, EducationTabs } from '@/components/Education';
import { FilterToolbar } from '@/components/Page';
import { Empty, Field, Loading, Sheet, toast } from '@/components/ui';
import NavIcon from '@/components/NavIcon';
import InstructorOptions from '@/components/InstructorOptions';
import { ParticipantAvatar } from '../ParticipantViews';
import styles from './Schedule.module.css';
import { TrainingFacilities, TrainingAvailability, useTrainingFacilities } from './TrainingFacilities';

const statuses = ['Terjadwal','Berlangsung','Selesai','Dibatalkan','Dijadwalkan Ulang'];
const days = ['Sen','Sel','Rab','Kam','Jum','Sab','Min'];
const modes = [['day','Harian'],['week','Mingguan'],['month','Bulanan'],['manage','Manajemen']];
const defaults = {name:'',class_id:'',program_id:'',date:'',start:'08:00',end:'09:00',trainer:'',location:'',kind:'Reguler',
  method:'Tatap muka',material:'',note:'',people_mode:'class',participants:[],repeat_until:'',reminder_minutes:'',replaces:''};
const colors = ['green','blue','gold','purple'];
const parse = (day) => new Date(day+'T12:00:00Z');
const iso = (day) => day.toISOString().slice(0,10);
const addDays = (day,n) => { const d=parse(day);d.setUTCDate(d.getUTCDate()+n);return iso(d); };
const monthStart = (day,n=0) => { const d=parse(day);d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+n);return iso(d); };
const weekday = (day) => (parse(day).getUTCDay()+6)%7;
const weekStart = (day) => addDays(day,-weekday(day));
const zoned = (value,opts) => new Intl.DateTimeFormat('id-ID',{timeZone:'Asia/Jakarta',...opts}).format(new Date(value));
const dateOf = (value) => new Date(Number(new Date(value))+7*3600000).toISOString().slice(0,10);
const hm = (value) => zoned(value,{hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).replace('.',':');
const endAt = (session) => Number(new Date(session.start_at)) + session.minutes * 60000;
const timeLabel = (session) => `${hm(session.start_at)}–${hm(endAt(session))}`;
const labelMonth = (day) => new Intl.DateTimeFormat('id-ID',{timeZone:'UTC',month:'long',year:'numeric'}).format(parse(day));
const chip = (status) => <span className={`chip ${status === 'Selesai' ? 'good' : status === 'Berlangsung' ? 'info' : status === 'Dibatalkan' ? 'bad' : status === 'Dijadwalkan Ulang' ? 'gold' : 'void'}`}>{status}</span>;

function rangeFor(mode,anchor) {
  if (['day','facilities','availability'].includes(mode)) return [anchor,anchor];
  if (mode === 'week') { const start=weekStart(anchor);return [start,addDays(start,6)]; }
  if (mode === 'month') { const start=weekStart(monthStart(anchor));return [start,addDays(start,41)]; }
  return [monthStart(anchor),addDays(monthStart(anchor,1),-1)];
}

export default function Schedule() {
  const {kos,kosId,ver,bump} = useKos();
  const search = useSearchParams();
  const queryId=search.get('buka'), queryNew=search.get('baru'), queryClass=search.get('kelas');
  const queryTrainer=search.get('pengajar'), queryTab=search.get('tab');
  const replacement=search.get('pengganti'), queryProgram=search.get('program'), queryPerson=search.get('peserta');
  const newSession = () => ({class_id:queryClass || '',...(replacement && kos?.edu_settings?.replacement_sessions!==false ? {kind:'Pengganti',replaces:replacement,program_id:queryProgram || '',participants:queryPerson?[queryPerson]:[]} : {})});
  const nameKey=(value)=>value?.trim().toLowerCase().replace(/\s+/g,' ');
  const [catalog,setCatalog] = useState(null);
  const [calendar,setCalendar] = useState(null);
  const [error,setError] = useState('');
  const [anchor,setAnchor] = useState(today);
  const swim=kos?.edu_settings?.preset==='renang'||/\b(renang|swim|aquatic)\b/i.test(kos?.name||'');
  const [mode,setMode] = useState(()=>queryTab==='fasilitas'?'facilities':queryTab==='kosong'?'availability':kos?.edu_settings?.schedule_mode==='Tetap'?'week':'day');
  const [slot,setSlot]=useState({start:'08:00',end:'09:00'});
  const facilities=useTrainingFacilities();
  const allModes=[...modes,['availability','Slot Kosong'],['facilities',swim?'Data Kolam':'Fasilitas']];
  const [q,setQ] = useState('');
  const [status,setStatus] = useState('');
  const [open,setOpen] = useState(queryId);
  const [editing,setEditing] = useState(queryNew ? newSession() : null);
  const [from,to] = rangeFor(mode,anchor);
  const canEdit=canArea(kos,'settings');
  useEffect(() => {
    if(queryTab==='fasilitas')setMode('facilities');
    if(queryTab==='kosong')setMode('availability');
  },[queryTab]);
  useEffect(() => {
    setOpen(queryId);
    if (queryNew) setEditing(newSession());
  },[queryId,queryNew,queryClass,replacement,queryProgram,queryPerson]);
  useEffect(() => {
    if (!kosId) return;
    let active=true;
    Promise.all([supabase.rpc('edu_class_catalog',{p_kos:kosId}),supabase.rpc('edu_schedule_calendar',{p_kos:kosId,p_from:from,p_to:to})])
      .then(([options,sessions]) => {
        if (!active) return;
        const failure=options.error||sessions.error;
        setError(failure ? errMsg(failure) : '');
        if (!failure) {setCatalog(options.data);setCalendar(sessions.data);}
      });
    return () => {active=false;};
  },[kosId,ver,from,to]);
  if (error) return <div className="notice bad">{error}</div>;
  if (!catalog || !calendar) return <Loading/>;
  const color = (id) => {
    const index=Math.max(0,catalog.programs.findIndex((program) => program.id===id));
    if (index<colors.length) return {'data-color':colors[index]};
    const hue=Math.round((index*137.508)%360);
    return {style:{'--session-ink':`hsl(${hue} 57% 36%)`,'--session-bg':`hsl(${hue} 62% 93%)`}};
  };
  const rows = calendar.sessions.filter((s) => (!queryClass || s.class_id===queryClass) && (!status || s.status===status) && (!queryTrainer || nameKey(s.trainer)===nameKey(queryTrainer)) &&
    [s.name,s.class_name,s.program_name,s.trainer,s.location].some((v) => v?.toLowerCase().includes(q.trim().toLowerCase())));
  const daily = rows.filter((s) => dateOf(s.start_at)===anchor);
  const go = (dir) => setAnchor((current) => ['day','availability','facilities'].includes(mode) ? addDays(current,dir) : mode==='week' ? addDays(current,dir*7) : monthStart(current,dir));
  const calendarTitle = mode==='day' ? tgl(anchor) : mode==='week' ? `${tgl(from)} – ${tgl(to)}` : labelMonth(anchor);
  const nextSession = (s) => rows.find((item) => item.id!==s.id && item.start_at>s.start_at && item.status!=='Dibatalkan');
  return <ModulePage>
    <ModuleHero title="Jadwal & Sesi" desc="Atur pertemuan, pengajar, lokasi, dan sesi pengganti." art="alur" help="jadwal-pendidikan"/>
    <ModuleActions items={[
      canEdit && {key:'new',label:'Tambah Jadwal / Sesi',icon:'plus',primary:true,onClick:() => setEditing({class_id:queryClass || '',date:anchor})},
      {key:'calendar',label:'Kalender Mingguan',icon:'/jadwal',onClick:() => {setMode('week');setStatus('');}},
    ]}/>
    {queryTrainer && <ModuleNote>Pengajar: <strong>{queryTrainer}</strong> · <Link href="/catatan/sesi">Lihat semua pengajar</Link></ModuleNote>}
    {queryClass && <BackLink href={`/catatan/kelas?buka=${encodeURIComponent(queryClass)}`}>← Kembali ke kelas</BackLink>}
    <EducationStats items={[
      ['Hari ini',angka(calendar.stats.today),'/jadwal','green'],['Minggu ini',angka(calendar.stats.week),'/jadwal','blue'],
      ['Berlangsung',angka(calendar.stats.running),'/aktivitas','gold'],['Total sesi',angka(calendar.stats.total),'/persetujuan','green'],
    ]}/>
    <EducationTabs tabs={allModes} active={mode} onChange={(value) => {setMode(value);setStatus('');}}/>
    {mode==='facilities' ? <TrainingFacilities swim={swim} facilities={facilities} canEdit={canEdit}
      onPick={name=>setEditing({date:anchor,location:name})}/> : mode==='availability' ? <>
      <EducationPanel title="Cari Slot Kosong" icon="/jadwal">
        <Field label="Tanggal"><input type="date" value={anchor} onChange={e=>{if(e.target.value)setAnchor(e.target.value);}}/></Field>
        <div className={styles.pair}>
          <Field label="Jam mulai"><input type="time" value={slot.start} onChange={e=>setSlot({...slot,start:e.target.value})}/></Field>
          <Field label="Jam selesai"><input type="time" value={slot.end} onChange={e=>setSlot({...slot,end:e.target.value})}/></Field>
        </div>
      </EducationPanel>
      <TrainingAvailability swim={swim} date={anchor} start={slot.start} end={slot.end}
        onPickCoach={canEdit?name=>setEditing({date:anchor,...slot,trainer:name}):undefined}
        onPickFacility={canEdit?name=>setEditing({date:anchor,...slot,location:name}):undefined}/>
    </> : <>
    <div className={styles.controls}>
      <FilterToolbar q={q} onQ={setQ} placeholder="Cari sesi, kelas, pengajar, atau lokasi…"/>
      <select aria-label="Saring status sesi" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Semua status</option>{statuses.map((s) => <option key={s}>{s}</option>)}</select>
    </div>
    <EducationPanel title={mode==='manage' ? 'Manajemen Sesi' : 'Kalender Jadwal'} icon="/jadwal">
      <div className={styles.dateNav}>
        <button type="button" className="sm" aria-label="Periode sebelumnya" onClick={() => go(-1)}>‹</button>
        <b>{calendarTitle}</b><button type="button" className="sm" aria-label="Periode berikutnya" onClick={() => go(1)}>›</button>
      </div>
      <div className={styles.controls}><button className="sm ghost" type="button" onClick={() => setAnchor(today())}>Hari Ini</button>
        <label className={styles.dateField}>Pilih tanggal<input type="date" value={anchor} onChange={(e) => {if (e.target.value) setAnchor(e.target.value);}}/></label></div>
      {mode==='week' && <DayPicker entries={Array.from({length:7},(_,i) => addDays(from,i))} rows={rows} anchor={anchor} onPick={setAnchor} color={color}/>}
      {mode==='month' && <DayPicker month entries={Array.from({length:42},(_,i) => addDays(from,i))} rows={rows} anchor={anchor} onPick={setAnchor} color={color}/>}
      {(mode==='week' || mode==='month') && <p className={styles.caption}>{tgl(anchor)} · {daily.length} sesi</p>}
      <SessionList rows={mode==='manage' ? rows : daily} onOpen={setOpen} color={color}/>
      {(mode==='week' || mode==='month') && <div className={styles.legend}>{catalog.programs.filter((p) => rows.some((r) => r.program_id===p.id)).map((p) => (
        <span key={p.id} {...color(p.id)}><i/>{p.name}</span>
      ))}</div>}
    </EducationPanel>
    </>}
    {open && !editing && <SessionDetail key={open} id={open} canEdit={canEdit} nextSession={nextSession}
      onClose={() => setOpen(null)} onEdit={setEditing} onNext={setOpen}/>}
    {editing && canEdit && <SessionForm key={editing.id || 'new'} initial={editing} catalog={catalog} sessions={calendar.sessions} facilities={facilities.rows} swim={swim}
      onClose={() => setEditing(null)} onSaved={(id) => {setEditing(null);setOpen(id);bump();}}/>}
  </ModulePage>;
}

function DayPicker({ entries,rows,anchor,onPick,color,month=false }) {
  return <div className={styles.calendar} aria-label={month ? 'Kalender bulanan' : 'Kalender mingguan'}>
    {days.map((day) => <span className={styles.dayName} key={day}>{day}</span>)}
    {entries.map((day) => {
      const sessions=rows.filter((s) => dateOf(s.start_at)===day && s.status!=='Dibatalkan');
      return <button type="button" key={day} className={styles.day} aria-pressed={anchor===day} data-outside={month && day.slice(0,7)!==anchor.slice(0,7)}
        aria-label={`${tgl(day)}, ${sessions.length} sesi`} onClick={() => onPick(day)}>
        <b>{parse(day).getUTCDate()}</b><span className={styles.dots}>{sessions.slice(0,4).map((s) => <i {...color(s.program_id)} key={s.id}/>)}</span>
      </button>;
    })}
  </div>;
}

function SessionList({rows,onOpen,color}) {
  if (!rows.length) return <Empty title="Belum ada sesi pada periode ini" text="Pilih tanggal lain atau buat jadwal baru."/>;
  return <ul className={styles.sessions}>{rows.map((s) => <li key={s.id}><button type="button" {...color(s.program_id)} className={styles.session} onClick={() => onOpen(s.id)}>
    <span className={styles.time}><b>{hm(s.start_at)}</b><small>{hm(endAt(s))}</small></span>
    <span className={styles.sessionCopy}><b>{s.name}</b><small>{[s.class_name,s.program_name].filter(Boolean).join(' · ')}</small>
      <small>{[s.trainer,s.location].filter(Boolean).join(' · ') || 'Pengajar dan lokasi belum diisi'}</small></span>
    <span className={styles.sessionEnd}>{chip(s.status)}<small>{angka(s.people)} peserta</small></span>
  </button></li>)}</ul>;
}

function SessionForm({initial,catalog,sessions,facilities,swim,onClose,onSaved}) {
  const {kosId,kos} = useKos();
  const settings=kos?.edu_settings;
  const preferredMethod=educationMethods(settings)[0];
  const allowedKinds=settings?.replacement_sessions===false&&initial.kind!=='Pengganti'?['Reguler','Khusus']:['Reguler','Pengganti','Khusus'];
  const editing=Boolean(initial.id);
  const {programs,classes,participants}=catalog;
  const [data,setData] = useState(() => {
    const preset=classes.find((c)=>c.id===initial.class_id);
    return ({...defaults,method:preferredMethod,...(preset ? {method:preset.method,location:preset.location || '',trainer:preset.trainer || ''} : {}),...Object.fromEntries(Object.entries(initial).filter(([,v]) => v!=null)),
    date:initial.start_at ? dateOf(initial.start_at) : initial.date || today(),start:initial.start_at ? hm(initial.start_at) : initial.start || defaults.start,
    end:initial.start_at ? hm(endAt(initial)) : initial.end || educationEndTime(initial.start||defaults.start,educationDuration(settings),defaults.end),people_mode:editing && initial.participants!==null ? 'selected' : initial.class_id?'class':'selected',
    participants:initial.participants || []});
  });
  const [requestKey] = useState(() => crypto.randomUUID());
  const [repeat,setRepeat] = useState(false);
  const [step,setStep] = useState(0);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [preview,setPreview] = useState(null);
  const update = (key,value) => {
    setError('');setPreview(null);
    setData((previous) => {
      const next={...previous,[key]:value};
      if (key==='class_id') {
        const klass=classes.find((c) => c.id===value);
        next.program_id=klass?.program_id || '';
        next.people_mode=klass?'class':'selected';
        next.trainer=initial.trainer&&previous.trainer===initial.trainer?previous.trainer:klass?.trainer || '';
        next.location=initial.location&&previous.location===initial.location?previous.location:klass?.location || '';
        next.method=klass?.method || preferredMethod;
        next.participants=[];
      }
      if (key==='start' && !editing) next.end=educationEndTime(value,educationDuration(settings),next.end);
      if (key==='kind' && value!=='Pengganti') next.replaces='';
      return next;
    });
  };
  const input=(key,label,props={}) => <Field label={label}><input {...props} value={data[key]} onChange={(e) => update(key,e.target.value)}/></Field>;
  const pickedClass=classes.find((c) => c.id===data.class_id);
  const pid=pickedClass?.program_id || data.program_id;
  const payload=()=>({...data,request_key:requestKey,repeat_until:repeat?data.repeat_until:''});
  const submit=async (event)=>{
    event.preventDefault();
    if (busy) return;
    if (step===0) {
      if (!data.name.trim() || !pid || data.end<=data.start) return setError('Lengkapi kelas atau program dan waktu sesi.');
      setStep(1);return;
    }
    setBusy(true);setError('');
    if (step===1) {
      const {data:result,error} = await supabase.rpc('edu_schedule_preview',{p_kos:kosId,p_id:initial.id || null,p:payload()});
      setBusy(false);
      if (error) return setError(errMsg(error));
      setPreview(result);setStep(2);return;
    }
    const {data:result,error} = await supabase.rpc('edu_schedule_save',{p_kos:kosId,p_id:initial.id || null,p:payload()});
    setBusy(false);
    if (error) return setError(errMsg(error));
    toast(`${angka(result.count)} sesi tersimpan`);
    onSaved(result.id);
  };
  const possibleReplacements=sessions.filter((s) => s.id!==initial.id && s.program_id===pid);
  const btn=step===2?'Simpan jadwal':step===1?'Periksa bentrok →':'Lanjutkan →';
  return <Sheet screen title={editing?'Ubah Jadwal':'Tambah Jadwal'} onClose={onClose}
    footer={<div className={styles.actions}>{step>0 && <button type="button" disabled={busy} onClick={() => {setError('');setStep(step-1);}}>Kembali</button>}
      <button type="submit" form="schedule-form" className="primary" disabled={busy || (step===2 && preview?.conflicts.length>0)}>{busy?'Memproses…':btn}</button></div>}>
    <form id="schedule-form" className={styles.stack} onSubmit={submit}>
      <EducationSteps labels={['Informasi','Pengajar & Peserta','Konfirmasi']} step={step}/>
      {step===0 && <>
        <EducationPanel title="Informasi Sesi" icon="/jadwal">
          {input('name','Nama sesi *',{required:true,maxLength:120,placeholder:'Contoh: Pemula A'})}
          <Field label="Kelas (opsional)"><select value={data.class_id} onChange={(e) => update('class_id',e.target.value)}>
            <option value="">Tanpa kelas / sesi individual</option>{classes.filter((c) => c.status!=='Selesai' || c.id===data.class_id).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
          {!pickedClass && <Field label="Program *"><select required value={data.program_id} onChange={(e)=>update('program_id',e.target.value)}><option value="">Pilih program</option>
            {programs.filter((p)=>p.active||p.id===data.program_id).map((p)=><option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>}
          <div className={styles.pair}><Field label="Jenis sesi"><select value={data.kind} onChange={(e)=>update('kind',e.target.value)}>
            {allowedKinds.map((k)=><option key={k}>{k}</option>)}</select></Field>
            <Field label="Metode"><select value={data.method} onChange={(e)=>update('method',e.target.value)}>{educationMethods(settings,data.method).map((m)=><option key={m}>{m}</option>)}</select></Field></div>
          {data.kind==='Pengganti' && <Field label="Sesi yang diganti (opsional)"><select value={data.replaces} onChange={(e)=>update('replaces',e.target.value)}>
            <option value="">Tidak dipilih</option>{possibleReplacements.map((s)=><option key={s.id} value={s.id}>{s.name} · {tgl(dateOf(s.start_at))}</option>)}
            {data.replaces&&!possibleReplacements.some((s)=>s.id===data.replaces)&&<option value={data.replaces}>Sesi terkait</option>}</select></Field>}
          {input('date','Tanggal *',{required:true,type:'date'})}
          <div className={styles.pair}>{input('start','Mulai (WIB) *',{required:true,type:'time'})}{input('end','Selesai (WIB) *',{required:true,type:'time'})}</div>
          {data.method!=='Online'&&facilities.some(f=>f.active)&&<Field label={swim?'Pilih kolam terdaftar':'Pilih fasilitas terdaftar'}>
            <select value={facilities.some(f=>f.active&&f.name===data.location)?data.location:''} onChange={e=>update('location',e.target.value)}>
              <option value="">Lokasi lain / isi manual</option>{facilities.filter(f=>f.active).map(f=><option key={f.id} value={f.name}>{f.name} · {f.capacity} peserta</option>)}
            </select></Field>}
          {input('location',data.method==='Online'?'Ruang / tautan online':'Lokasi',{maxLength:300,placeholder:'Contoh: Kolam Utama'})}
          <Field label="Materi sesi"><textarea maxLength={2000} rows={2} value={data.material} onChange={(e)=>update('material',e.target.value)}/></Field>
          <Field label="Keterangan (opsional)"><textarea maxLength={2000} rows={2} value={data.note} onChange={(e)=>update('note',e.target.value)}/></Field>
        </EducationPanel>
        {!editing && <EducationPanel title="Jadwal Berulang" icon="/alur"><label className="row"><input type="checkbox" checked={repeat} onChange={(e)=>setRepeat(e.target.checked)}/> Ulang setiap minggu pada hari yang sama</label>
          {repeat&&input('repeat_until','Ulang sampai tanggal *',{required:true,type:'date',min:data.date,max:data.date?addDays(data.date,90):undefined})}</EducationPanel>}
      </>}
      {step===1 && <>
        <EducationPanel title="Pengajar & Peserta" icon="/penghuni">
          <InstructorOptions id="schedule-instructor-options"/>
          {input('trainer','Nama '+(settings?.instructor_label || 'Pengajar').toLowerCase(),{list:'schedule-instructor-options',maxLength:120,placeholder:'Pilih atau isi nama pengajar'})}
          {pickedClass&&<Field label="Peserta sesi"><select value={data.people_mode} onChange={(e)=>update('people_mode',e.target.value)}>
            <option value="class">Ikuti anggota kelas</option><option value="selected">Pilih peserta</option></select></Field>}
          {data.people_mode==='selected'&&<fieldset className={styles.roster}><legend>Pilih peserta (opsional)</legend>{participants.filter((p)=>p.status!=='Selesai' || data.participants.includes(p.id)).map((p)=><label key={p.id}>
            <input type="checkbox" checked={data.participants.includes(p.id)}
              onChange={(e)=>update('participants',e.target.checked?[...data.participants,p.id]:data.participants.filter((id)=>id!==p.id))}/>{p.name}</label>)}
            {!participants.length && <p>Belum ada peserta.</p>}</fieldset>}
        </EducationPanel>
        <TrainingAvailability swim={swim} date={data.date} start={data.start} end={data.end} skip={initial.id||null}
          onPickCoach={name=>update('trainer',name)} onPickFacility={data.method==='Online'?undefined:name=>update('location',name)}/>
        <EducationPanel title="Pengingat Otomatis" icon="/pusat-notifikasi">{settings?.notifications===false&&<p className="muted">Pengingat dijeda dari Pengaturan Pendidikan. Pengaturan sesi lama tetap tersimpan.</p>}<Field label="Pengingat untuk tim di PRASARA">
          <select disabled={settings?.notifications===false} value={data.reminder_minutes} onChange={(e)=>update('reminder_minutes',e.target.value)}><option value="">Tanpa pengingat</option>
            {[[15,'15 menit'],[30,'30 menit'],[60,'1 jam'],[120,'2 jam'],[1440,'1 hari']].map(([value,text])=><option key={value} value={value}>{text} sebelum sesi</option>)}
          </select></Field></EducationPanel>
      </>}
      {step===2 && <>
        <EducationPanel title="Ringkasan Jadwal" icon="/jadwal"><EducationFacts items={[
          ['Sesi',data.name],['Program',programs.find((p)=>p.id===pid)?.name],['Kelas',pickedClass?.name || 'Tanpa kelas'],['Waktu',`${tgl(data.date)} · ${data.start}–${data.end} WIB`],
          ['Lokasi',data.location || pickedClass?.location || null],['Pengajar',data.trainer || pickedClass?.trainer || null],
          ['Jumlah sesi',preview?.count],['Peserta',data.people_mode==='class'?'Anggota kelas':`${data.participants.length} dipilih`],
        ]}/></EducationPanel>
        {preview?.conflicts.length ? <EducationPanel title="Jadwal Bentrok">
          <p className="notice bad" role="alert">Ubah waktu atau penugasan sebelum menyimpan.</p>
          <ul className={styles.conflicts}>{preview.conflicts.map((item)=><li key={item.date}><b>{tgl(item.date)}</b>
            {item.items.map((s)=><small key={s.id}>{s.name} · {hm(s.start_at)} · {s.reasons.join(', ')}</small>)}</li>)}</ul>
        </EducationPanel> : <ModuleNote>Tidak ada bentrok saat diperiksa.</ModuleNote>}
      </>}
      {error&&<div role="alert" className="notice bad">{error}</div>}
    </form>
  </Sheet>;
}

function SessionDetail({id,canEdit,nextSession,onClose,onEdit,onNext}) {
  const {kosId,ver,bump}=useKos();
  const [data,setData]=useState(null);
  const [tab,setTab]=useState('people');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  useEffect(() => {
    let active=true;
    supabase.rpc('edu_schedule_detail',{p_kos:kosId,p_id:id}).then(({data,error})=>{
      if (!active) return;
      setError(error ? errMsg(error) : '');
      if (!error) setData(data);
    });
    return ()=>{active=false;};
  },[kosId,id,ver]);
  const change=async(status)=>{
    if (busy) return;
    if (status==='Dibatalkan' && !window.confirm('Batalkan sesi ini?')) return;
    setBusy(true);setError('');
    const {error}=await supabase.rpc('edu_schedule_status',{p_kos:kosId,p_id:id,p_status:status});
    setBusy(false);
    if (error) return setError(errMsg(error));
    bump();
  };
  const s=data?.session;
  const people=data?.people || [];
  const counts=['Hadir','Izin','Sakit','Alpa'].map((status)=>[status,people.filter((p)=>p.attendance===status).length]);
  const attendanceUrl=s ? `/catatan/absensi?${new URLSearchParams({sesi:id,...(s.class_id?{kelas:s.class_id}:{}),baru:'1'})}` : '#';
  const next=s&&nextSession(s);
  return <Sheet screen title="Detail Sesi" onClose={onClose}
    headerActions={canEdit&&s&&<button type="button" className="sm ghost" aria-label="Ubah jadwal" onClick={()=>onEdit(s)}>✎</button>}
    footer={s&&<div className={styles.actions}><button type="button" onClick={()=>setTab('attendance')}>Laporan Sesi</button>
      {next&&<button type="button" className="primary" onClick={()=>onNext(next.id)}>Sesi Berikutnya →</button>}</div>}>
    {error&&<div role="alert" className="notice bad">{error}</div>}
    {!s&&!error&&<Loading/>}
    {s&&<>
      <div className={styles.hero} data-swim={/renang|swim/i.test(s.program_name || '')||undefined}>
        <span className={styles.badge}><NavIcon name="/jadwal" size={26}/></span>
        <div><h3>{s.name}</h3><p>{[s.class_name,s.program_name].filter(Boolean).join(' · ')}</p>{chip(s.status)}</div>
      </div>
      <EducationFacts items={[
        ['Tanggal & jam',`${tgl(dateOf(s.start_at))} · ${timeLabel(s)} WIB`],['Pengajar',s.trainer || null],['Lokasi',s.location || null],
        ['Metode',s.method],['Jenis',s.kind],['Pengingat',s.reminder_minutes?`${s.reminder_minutes} menit sebelumnya`:'—'],
      ]}/>
      {s.replaces&&<Link href={`/catatan/sesi?buka=${s.replaces}`}>Lihat sesi yang diganti →</Link>}
      <EducationTabs tabs={ [['people',`Peserta (${people.length})`],['attendance','Absensi'],['notes','Catatan'],['evaluation','Evaluasi']] } active={tab} onChange={setTab}/>
      {tab==='people'&&<EducationPanel title="Daftar Peserta" icon="/penghuni">
        {people.length ? people.map((p)=><Link className={styles.person} key={p.id} href={`/catatan/${p.object_key}?buka=${p.id}`}>
          <ParticipantAvatar id={p.id} name={p.name}/><span><b>{p.name}</b><small>{p.number}</small></span>
          <small>{p.attendance || 'Belum dicatat'}</small></Link>) : <p>Belum ada peserta untuk sesi ini.</p>}
      </EducationPanel>}
      {(tab==='people'||tab==='attendance')&&<EducationPanel title="Ringkasan Sesi" icon="/analisis">
        <EducationStats items={counts.map(([label,count])=>[label,count,'/penghuni',label==='Hadir'?'green':label==='Alpa'?'red':'gold'])}/>
        {tab==='attendance'&&<><p>Belum dicatat: {people.filter((p)=>!p.attendance).length}</p>
          {s.status!=='Dibatalkan'&&<Link href={attendanceUrl}>Catat Absensi →</Link>}</>}
      </EducationPanel>}
      {tab==='notes'&&<EducationPanel title="Materi & Catatan" icon="/buku-besar">
        <EducationFacts items={[['Materi',s.material || null],['Keterangan',s.note || null]]}/>
        <Link href={`/catatan/materi_tugas?sesi=${s.id}${s.program_id?'&program='+s.program_id:''}`}>Buka Materi Sesi</Link>
        {data.events.map((e,i)=><small key={i}>{e.text} · {tgl(dateOf(e.at))}</small>)}
      </EducationPanel>}
      {tab==='evaluation'&&<EducationPanel title="Evaluasi Peserta" icon="/analisis">
        {people.length ? people.map((p)=><Link href={`/catatan/evaluasi?peserta=${p.id}`} key={p.id}>Evaluasi {p.name} →</Link>) : <p>Pilih peserta untuk membuka catatan evaluasi.</p>}
      </EducationPanel>}
      {canEdit&&s.status!=='Selesai'&&<EducationPanel title="Status Pelaksanaan" icon="/persetujuan">
        <div className={styles.actions}>
          {['Terjadwal','Dijadwalkan Ulang'].includes(s.status)&&<button type="button" disabled={busy} onClick={()=>change('Berlangsung')}>Mulai Sesi</button>}
          {s.status!=='Dibatalkan'&&<><button type="button" disabled={busy} onClick={()=>change('Selesai')}>Tandai Selesai</button>
            <button type="button" disabled={busy} onClick={()=>change('Dibatalkan')}>Batalkan</button></>}
          {s.status!=='Berlangsung'&&<button type="button" disabled={busy} className="primary" onClick={()=>onEdit(s)}>Jadwalkan Ulang</button>}
        </div>
      </EducationPanel>}
    </>}
  </Sheet>;
}
