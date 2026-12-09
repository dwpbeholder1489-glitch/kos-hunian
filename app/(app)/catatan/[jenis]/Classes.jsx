'use client';
import { useNavigationState } from '@/components/NavigationBack';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { canArea } from '@/lib/business';
import { angka, errMsg, tglTs, today } from '@/lib/format';
import { useKos } from '@/components/KosProvider';
import { educationMethods } from '@/lib/education-defaults.mjs';
import { ModulePage, ModuleHero, ModuleActions, ModuleNote } from '@/components/ModulePage';
import { EducationFacts, EducationPanel, EducationStats, EducationSteps, EducationTabs, registrationNumber } from '@/components/Education';
import { DataTable, FilterToolbar } from '@/components/Page';
import { Empty, Field, Loading, Sheet, toast } from '@/components/ui';
import NavIcon from '@/components/NavIcon';
import InstructorOptions from '@/components/InstructorOptions';
import { ParticipantAvatar } from '../ParticipantViews';
import styles from '@/components/Education.module.css';

const statuses = ['Aktif','Akan Mulai','Selesai'];
const kinds = ['Kelompok','Privat 1:1','Rombongan belajar','Batch','Angkatan','Tim olahraga','Kelas online'];
const days = ['Sen','Sel','Rab','Kam','Jum','Sab','Min'];
const defaults = {name:'',program_id:'',kind:'Kelompok',method:'Tatap muka',capacity:10,status:'Aktif',trainer:'',location:'',period:'',description:'',days:[],start_time:'',end_time:'',participants:[]};
const chip = (status) => <span className={`chip ${status === 'Aktif' ? 'good' : status === 'Akan Mulai' ? 'info' : 'void'}`}>{status}</span>;
const recurring = (item) => item.days?.length && item.start_time ? `${item.days.map((day) => days[day-1]).join(', ')} · ${item.start_time.slice(0,5)}–${item.end_time.slice(0,5)} WIB` : 'Belum diatur';
const dateText = (start) => start ? `${tglTs(start)} · ${new Date(start).toLocaleTimeString('id-ID',{timeZone:'Asia/Jakarta',hour:'2-digit',minute:'2-digit'})} WIB` : '—';
const percent = (value) => value != null && Number.isFinite(Number(value)) && Number(value) >= 0 && Number(value) <= 100 ? Number(value) : null;

function Occupancy({ item }) {
  return <span className={styles.classOccupancy}><b>{angka(item.occupied)} / {angka(item.capacity)} peserta</b>
    <progress value={Math.min(item.occupied,item.capacity)} max={item.capacity} aria-label="Kapasitas terisi"/></span>;
}

export default function Classes() {
  const { kos, kosId, ver, bump } = useKos();
  const search = useSearchParams();
  const requestId = search.get('buka');
  const requestNew = search.get('baru');
  const requestProgram = search.get('program');
  const [catalog,setCatalog] = useState(null);
  const [error,setError] = useState('');
  const [q,setQ] = useNavigationState('catatan/[jenis]/Classes.q', '');
  const [status,setStatus] = useNavigationState('catatan/[jenis]/Classes.status', 'Semua');
  const [kind,setKind] = useState('');
  const [open,setOpen] = useState(requestId);
  const [editing,setEditing] = useState(requestNew ? {program_id:requestProgram || ''} : null);
  const canEdit = canArea(kos,'settings');
  useEffect(() => {setOpen(requestId);setEditing(requestNew ? {program_id:requestProgram || ''} : null);},[requestId,requestNew,requestProgram]);
  useEffect(() => {
    if (!kosId) return;
    let active = true;
    supabase.rpc('edu_class_catalog',{p_kos:kosId}).then(({data,error}) => {
      if (!active) return;
      setError(error ? errMsg(error) : '');
      if (!error) setCatalog(data);
    });
    return () => {active = false;};
  },[kosId,ver]);
  if (error) return <div role="alert" className="notice bad">{error}</div>;
  if (!catalog) return <Loading/>;
  const {classes,programs,participants} = catalog;
  const findProgram = (id) => programs.find((program) => program.id === id);
  const chosen = classes.find((item) => item.id === open);
  const rows = classes.filter((item) => (status === 'Semua' || item.status === status) && (!kind || item.kind === kind) &&
    [item.name,findProgram(item.program_id)?.name,item.trainer].some((text) => text?.toLowerCase().includes(q.trim().toLowerCase())));
  const active = classes.filter((item) => item.status === 'Aktif');
  const available = classes.filter((item) => item.status !== 'Selesai');
  return <ModulePage>
    <ModuleHero title="Kelas & Kelompok" desc="Kelola kelompok belajar, kapasitas, pengajar, dan jadwal kelas." art="alur" help="kelas"/>
    <ModuleActions items={[
      canEdit && {key:'new',label:'Tambah Kelas',icon:'plus',primary:true,onClick:() => setEditing({})},
      {key:'siswa',label:'Peserta',icon:'/penghuni',href:`/catatan/${kos.bb?.menu.some(([key]) => key === 'siswa') ? 'siswa' : 'peserta'}`},
    ]}/>
    <EducationStats items={[
      ['Total kelas',classes.length,'/layanan','blue'],['Aktif',active.length,'/penghuni','green'],
      ['Akan mulai',classes.filter((x) => x.status === 'Akan Mulai').length,'/jadwal','blue'],
      ['Selesai',classes.filter((x) => x.status === 'Selesai').length,'/persetujuan','green'],
    ]}/>
    <EducationFacts items={[
      ['Kapasitas kelas tersedia',angka(available.reduce((sum,item) => sum + item.capacity,0))],
      ['Peserta di kelas',angka(available.reduce((sum,item) => sum + item.occupied,0))],
      ['Pengajar terdaftar',angka(new Set(available.map((item) => item.trainer?.trim()).filter(Boolean)).size)],
    ]}/>
    <EducationTabs tabs={['Semua',...statuses].map((item) => [item,item])} active={status} onChange={setStatus}/>
    <div className={styles.classFilters}>
      <FilterToolbar q={q} onQ={setQ} placeholder="Cari nama kelas, program, atau pengajar…"/>
      <select aria-label="Saring tipe kelas" value={kind} onChange={(e) => setKind(e.target.value)}><option value="">Semua tipe</option>{kinds.map((item) => <option key={item}>{item}</option>)}</select>
    </div>
    {rows.length ? <DataTable rows={rows} caption="Daftar Kelas" rowLabel={(item) => item.name} onRow={(item) => setOpen(item.id)} pageSize={10}
      columns={[
        {key:'name',label:'Kelas',render:(item) => <b>{item.name}</b>},
        {key:'program',label:'Program',render:(item) => findProgram(item.program_id)?.name || '—'},
        {key:'trainer',label:'Pengajar',render:(item) => item.trainer || '—'},
        {key:'kind',label:'Tipe',render:(item) => item.kind},
        {key:'capacity',label:'Kapasitas',render:(item) => <Occupancy item={item}/>},
        {key:'status',label:'Status',render:(item) => chip(item.status)},
      ]}
      card={(item) => <div className={styles.row}><span className={styles.avatar}><NavIcon name="/layanan" size={19}/></span>
        <span className="main"><b>{item.name}</b><small>{findProgram(item.program_id)?.name || item.kind}{item.trainer ? ` · ${item.trainer}` : ''}</small>
          <Occupancy item={item}/></span>{chip(item.status)}</div>}/>
      : <Empty title="Belum ada kelas yang cocok" text={canEdit ? 'Gunakan Tambah Kelas untuk membentuk kelompok, atau biarkan peserta belajar secara individual.' : 'Coba ubah pencarian atau filter.'}/>}
    {chosen && !editing && <ClassDetail key={chosen.id} item={chosen} program={findProgram(chosen.program_id)} catalog={catalog} canEdit={canEdit}
      onClose={() => setOpen(null)} onEdit={() => setEditing(chosen)}/>}
    {editing && canEdit && <ClassForm key={editing.id || 'new'} initial={editing} programs={programs} participants={participants}
      onClose={() => setEditing(null)} onSaved={(id) => {setEditing(null);setOpen(id);bump();}}/>}
  </ModulePage>;
}

function ClassForm({initial,programs,participants,onClose,onSaved}) {
  const {kosId,kos} = useKos();
  const settings=kos?.edu_settings;
  const editing = Boolean(initial.id);
  const preferredKind=kinds.includes(settings?.class_mode)?settings.class_mode:defaults.kind;
  const [data,setData] = useState(() => {
    const kind=initial.kind??preferredKind;
    const methods=educationMethods(settings);
    return {...defaults,period:settings?.academic_period || '',...Object.fromEntries(Object.entries(initial).filter(([,value]) => value != null)),kind,
      method:initial.method ?? (kind==='Kelas online'?'Online':methods[0]),
      capacity:initial.capacity ?? (kind==='Privat 1:1'?1:(programs.find((p) => p.id === initial.program_id)?.capacity ?? defaults.capacity))};
  });
  const [step,setStep] = useState(0);
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const eligible = participants.filter((person) => !person.class_id && person.status !== 'Selesai');
  const change = (key,value) => {
    setError('');
    setData((previous) => {
      const next = {...previous,[key]:value};
      if (key === 'program_id' && !editing && previous.kind !== 'Privat 1:1') next.capacity = programs.find((p) => p.id === value)?.capacity || defaults.capacity;
      if (key === 'kind' && value === 'Privat 1:1') next.capacity = 1;
      if (key === 'kind' && value === 'Kelas online') next.method = 'Online';
      return next;
    });
  };
  const input = (key,label,props = {}) => <Field label={label}><input {...props} value={data[key]} onChange={(e) => change(key,e.target.value)}/></Field>;
  const select = (key,label,values) => <Field label={label}><select value={data[key]} onChange={(e) => change(key,e.target.value)}>{values.map((item) => <option key={item}>{item}</option>)}</select></Field>;
  const save = async (event) => {
    event.preventDefault();
    if (busy) return;
    if (step === 1 && data.days.length && (!data.start_time || !data.end_time || data.end_time <= data.start_time)) return setError('Isi jam mulai dan selesai yang sesuai.');
    if (step < 2) {setStep(step+1);return;}
    if (data.participants.length > Number(data.capacity)) return setError('Jumlah peserta awal melebihi kapasitas kelas.');
    setBusy(true);setError('');
    const {data:id,error} = await supabase.rpc('edu_class_save',{p_kos:kosId,p_id:initial.id || null,p:data});
    setBusy(false);
    if (error) return setError(errMsg(error));
    onSaved(id);
  };
  return <Sheet screen title={editing ? 'Ubah Kelas' : 'Tambah Kelas'} onClose={onClose}
    footer={<div className={styles.actions}>{step > 0 && <button disabled={busy} type="button" onClick={() => {setError('');setStep(step-1);}}>Kembali</button>}
      <button className="primary" type="submit" form="class-form" disabled={busy}>{busy ? 'Menyimpan…' : step < 2 ? 'Lanjutkan →' : 'Simpan kelas'}</button></div>}>
    <form id="class-form" className={styles.screen} onSubmit={save}>
      <EducationSteps labels={['Informasi','Jadwal & Pengajar','Peserta']} step={step}/>
      {step === 0 && <>
        <EducationPanel title="Informasi Kelas" icon="/layanan">
          {input('name','Nama kelas *',{required:true,maxLength:120,placeholder:'Contoh: Pemula A'})}
          <Field label="Program *"><select value={data.program_id} required onChange={(e) => change('program_id',e.target.value)}><option value="">Pilih program</option>
            {programs.filter((p) => p.active || p.id === data.program_id).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select></Field>
          {!programs.some((p) => p.active) && <Link href="/program-paket?baru=1">Buat program aktif →</Link>}
          <div className={styles.pair}>{select('kind','Tipe kelas',kinds)}{select('method','Metode pembelajaran',educationMethods(settings,data.method))}</div>
          <div className={styles.pair}>{input('capacity','Kapasitas peserta *',{required:true,type:'number',min:1,max:10000,readOnly:data.kind === 'Privat 1:1'})}{select('status','Status kelas',statuses)}</div>
          {input('period','Periode / angkatan',{maxLength:120,placeholder:'Contoh: Okt–Des 2026'})}
          <Field label="Deskripsi kelas"><textarea rows={3} maxLength={2000} value={data.description} onChange={(e) => change('description',e.target.value)}/></Field>
        </EducationPanel>
        <ModuleNote tone="att">Gunakan nama yang membedakan kelas, misalnya Pemula A atau Batch Sabtu.</ModuleNote>
      </>}
      {step === 1 && <>
        <EducationPanel title="Pengajar & Lokasi" icon="/karyawan">
          <InstructorOptions id="classes-instructor-options"/>
          {input('trainer','Nama pengajar',{list:'classes-instructor-options',maxLength:120,placeholder:'Pilih atau isi nama pengajar'})}
          {input('location',data.method === 'Online' ? 'Tautan atau ruang kelas online' : 'Lokasi kelas',{maxLength:300,placeholder:data.method === 'Online' ? 'Contoh: Ruang daring A' : 'Contoh: Kolam Utama'})}
        </EducationPanel>
        <EducationPanel title="Jadwal Rutin" icon="/jadwal">
          <fieldset className={styles.weekdays}><legend>Hari belajar</legend>{days.map((label,i) =>
            <label key={label}><input type="checkbox" checked={data.days.includes(i+1)}
              onChange={(e) => change('days',e.target.checked ? [...data.days,i+1] : data.days.filter((day) => day !== i+1))}/>{label}</label>)}</fieldset>
          <div className={styles.pair}>{input('start_time','Jam mulai (WIB)',{type:'time',required:data.days.length>0})}{input('end_time','Jam selesai (WIB)',{type:'time',required:data.days.length>0})}</div>
          <p className="small muted">Sesi dapat dibuat dari jadwal rutin setelah kelas disimpan.</p>
        </EducationPanel>
      </>}
      {step === 2 && <>
        <EducationPanel title="Ringkasan Kelas"><EducationFacts items={[
          ['Kelas',data.name],['Program',programs.find((p) => p.id === data.program_id)?.name],['Kapasitas',data.capacity],
          ['Pengajar',data.trainer || null],['Jadwal rutin',recurring(data)],
        ]}/></EducationPanel>
        <EducationPanel title="Peserta Awal" icon="/penghuni">{editing ? <p>Ubah penempatan peserta dari tab Peserta.</p> : eligible.length ? <>
          <p className="small muted">Opsional. Pilih peserta yang belum ditempatkan.</p>
          <div className={styles.classQueue}>{eligible.map((person) => <label className="row" key={person.id}>
            <input type="checkbox" checked={data.participants.includes(person.id)} onChange={(e) => change('participants',e.target.checked ? [...data.participants,person.id] : data.participants.filter((id) => id !== person.id))}/>{person.name}
          </label>)}</div></> : <p>Belum ada peserta tanpa kelas. Kelas tetap bisa disimpan.</p>}</EducationPanel>
      </>}
      {error && <div role="alert" className="notice bad">{error}</div>}
    </form>
  </Sheet>;
}

function ClassDetail({item,program,catalog,canEdit,onClose,onEdit}) {
  const {kosId,ver,bump} = useKos();
  const [detail,setDetail] = useState(null);
  const [tab,setTab] = useState('summary');
  const [q,setQ] = useState('');
  const [memberFilter,setMemberFilter] = useState('');
  const [editMember,setEditMember] = useState(null);
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const [range,setRange] = useState({from:today(),to:today()});
  useEffect(() => {
    let active = true;
    supabase.rpc('edu_class_detail',{p_kos:kosId,p_class:item.id}).then(({data,error}) => {
      if (!active) return;
      setError(error ? errMsg(error) : '');
      if (!error) setDetail(data);
    });
    return () => {active = false;};
  },[kosId,item.id,ver]);
  const sessions = detail?.sessions || [];
  const attendanceSession = sessions.filter((s) => s.start && new Date(s.start).getTime() <= Date.now()).at(-1) || sessions[0];
  const members = detail?.members || [];
  const memberRows = members.filter((m) => (!memberFilter || m.status === memberFilter) && [m.name,m.number].some((v) => v?.toLowerCase().includes(q.trim().toLowerCase())));
  const scored = members.map((m) => percent(m.progress)).filter((n) => n != null);
  const average = scored.length ? Math.round(scored.reduce((total,n) => total+n,0)/scored.length) : null;
  const generate = async (event) => {
    event.preventDefault();
    if (busy) return;
    setError(''); setBusy(true);
    const {data,error} = await supabase.rpc('edu_class_generate',{p_kos:kosId,p_class:item.id,p_from:range.from,p_to:range.to});
    setBusy(false);
    if (error) return setError(errMsg(error));
    toast(`${angka(data)} sesi ditambahkan`);
    bump();
  };
  const queueAction = async (person,action) => {
    if (busy) return;
    setBusy(true);setError('');
    const {error} = await supabase.rpc('edu_class_action',{p_kos:kosId,p_class:item.id,p_participant:person.id,p_action:action});
    setBusy(false);
    if (error) return setError(errMsg(error));
    bump();
  };
  return <>
    <Sheet screen title={tab === 'members' ? 'Peserta Kelas' : 'Detail Kelas'} onClose={onClose}
      headerActions={canEdit && <button type="button" className="sm ghost" aria-label="Ubah kelas" onClick={onEdit}>✎</button>}
      footer={<div className={styles.actions}>
        {tab === 'members' && canEdit && item.status !== 'Selesai' ? <button type="button" className="primary" onClick={() => setEditMember({})}>+ Tambah Peserta ke Kelas</button>
          : <button type="button" onClick={() => setTab('members')}>Lihat Peserta</button>}
        {tab !== 'members' && (attendanceSession ? <Link className="primary" href={`/catatan/absensi?baru=1&sesi=${attendanceSession.id}&kelas=${item.id}`}>Catat Absensi</Link> :
          <button type="button" className="primary" onClick={() => setTab('schedule')}>Buka Jadwal</button>)}
      </div>}>
      <div className={styles.hero} data-swim={/renang|swim/i.test(program?.name || '') || undefined}>
        <span className={styles.avatar}><NavIcon name="/layanan" size={25}/></span>
        <div className="main"><h3>{item.name}</h3><small>{program?.name || item.kind}</small> {chip(item.status)}</div>
        {tab === 'members' && <Occupancy item={item}/>}
      </div>
      {tab !== 'members' && <EducationFacts items={[
        ['Pengajar',item.trainer || null],['Jadwal',recurring(item)],['Lokasi',item.location || null],
        ['Peserta',`${item.occupied} / ${item.capacity}`],
      ]}/>}
      <EducationTabs tabs={ [['summary','Ringkasan'],['members','Peserta'],['schedule','Jadwal'],['evaluation','Evaluasi']] } active={tab} onChange={setTab}/>
      {error && <div role="alert" className="notice bad">{error}</div>}
      {!detail && !error && <Loading/>}
      {tab === 'summary' && detail && <>
        <EducationStats items={[
          ['Peserta aktif',item.occupied,'/penghuni','green'],['Kapasitas',item.capacity,'/penghuni','blue'],
          ['Sesi terjadwal',sessions.length,'/jadwal','blue'],['Rata-rata progres',average == null ? '—' : `${average}%`,'/analisis','green'],
        ]}/>
        <EducationPanel title="Informasi Kelas"><EducationFacts items={[
          ['Program',program?.name],['Tipe kelas',item.kind],['Metode',item.method],['Periode',item.period || null],['Durasi per sesi',program?.minutes ? `${program.minutes} menit` : null],
          ['Total sesi program',program?.sessions],['Target',program?.outcome || null],['Status',item.status],['Deskripsi',item.description || null],
        ]}/></EducationPanel>
      </>}
      {tab === 'members' && detail && <>
        <FilterToolbar q={q} onQ={setQ} placeholder="Cari nama atau nomor peserta…"/>
        <select aria-label="Saring status peserta kelas" value={memberFilter} onChange={(e) => setMemberFilter(e.target.value)}><option value="">Semua status peserta</option>
          {[...new Set(members.map((p) => p.status))].map((status) => <option key={status}>{status}</option>)}</select>
        <div className="list">{memberRows.map((person) => <div className={`li ${styles.classMember}`} key={person.id}>
          <ParticipantAvatar id={person.id} name={person.name}/><Link className="main" href={`/catatan/${person.key}?buka=${person.id}`}><b>{person.name}</b><small>{person.number}</small>
            <small>Kehadiran {person.attendance.present}/{person.attendance.total} · Progres {percent(person.progress) == null ? '—' : `${person.progress}%`}</small></Link>
          {canEdit ? <button className="sm ghost" aria-label={`Pindahkan ${person.name}`} onClick={() => setEditMember(person)}><NavIcon name="swap" size={17}/></button> : chip(person.status)}
        </div>)}</div>
        {!memberRows.length && <p className="small muted">Tidak ada peserta yang cocok.</p>}
        <EducationPanel title="Daftar Tunggu" icon="/jadwal">
          {!detail.waiting.length && !detail.admissions.length && <p>Belum ada peserta yang menunggu.</p>}
          {detail.waiting.map((person) => <div className={styles.row} key={person.id}><b>{person.name}</b>{canEdit && <>
            <button className="sm" disabled={busy || item.status === 'Selesai'} onClick={() => queueAction(person,'move')}>Tempatkan</button>
            <button className="sm ghost" disabled={busy} onClick={() => queueAction(person,'remove_wait')}>Keluarkan</button>
          </>}</div>)}
          {detail.admissions.map((admission) => <Link href={`/pendaftaran?buka=${admission.id}`} key={admission.id}>{admission.name} · {registrationNumber(admission.number)}</Link>)}
        </EducationPanel>
      </>}
      {tab === 'schedule' && detail && <>
        <EducationPanel title="Jadwal Sesi" icon="/jadwal">
          {sessions.map((session) => <div className={styles.row} key={session.id}><Link href={`/catatan/sesi?buka=${session.id}&kelas=${item.id}`}><b>{session.name}</b><small>{dateText(session.start)}</small></Link>
            <Link href={`/catatan/absensi?baru=1&sesi=${session.id}&kelas=${item.id}`}>Catat absensi</Link></div>)}
          {!sessions.length && <p>Belum ada sesi yang dijadwalkan.</p>}
          {canEdit && item.status !== 'Selesai' && <Link href={`/catatan/sesi?baru=1&kelas=${item.id}`}>+ Buat satu sesi</Link>}
        </EducationPanel>
        {canEdit && item.status !== 'Selesai' && <EducationPanel title="Jadwal Rutin" icon="/jadwal"><p>{recurring(item)}</p>
          {item.days?.length > 0 && <form className={styles.screen} onSubmit={generate}><div className={styles.pair}>
            <Field label="Dari tanggal"><input required type="date" value={range.from} onChange={(e) => setRange({...range,from:e.target.value})}/></Field>
            <Field label="Sampai tanggal"><input required type="date" min={range.from} value={range.to} onChange={(e) => setRange({...range,to:e.target.value})}/></Field>
          </div><button type="submit" disabled={busy} className="primary">Buat sesi dari jadwal rutin</button></form>}
        </EducationPanel>}
      </>}
      {tab === 'evaluation' && detail && <EducationPanel title="Ringkasan Evaluasi" icon="/analisis">
        <EducationFacts items={[['Rata-rata progres',average == null ? null : `${average}%`],['Peserta dengan evaluasi',scored.length]]}/>
        {members.map((person) => <div className={styles.row} key={person.id}><span>{person.name}</span><Link href={`/catatan/evaluasi?peserta=${person.id}`}>{percent(person.progress) == null ? 'Lihat evaluasi' : `${person.progress}%`}</Link></div>)}
      </EducationPanel>}
    </Sheet>
    {editMember && <MemberForm item={item} member={editMember} catalog={catalog} onClose={() => setEditMember(null)} onSaved={() => {setEditMember(null);bump();}}/>}
  </>;
}

function MemberForm({item,member,catalog,onClose,onSaved}) {
  const {kosId} = useKos();
  const [participant,setParticipant] = useState(member.id || '');
  const [target,setTarget] = useState(member.id ? '' : item.id);
  const [action,setAction] = useState('move');
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const targets = catalog.classes.filter((c) => c.id !== item.id && c.status !== 'Selesai');
  const choices = catalog.participants.filter((p) => p.class_id !== item.id && p.status !== 'Selesai');
  const save = async (event) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);setError('');
    const {error} = await supabase.rpc('edu_class_action',{p_kos:kosId,p_class:target || null,p_participant:participant,p_action:action});
    setBusy(false);
    if (error) return setError(errMsg(error));
    onSaved();
  };
  return <Sheet screen title={member.id ? 'Pindahkan Peserta' : 'Tambah Peserta ke Kelas'} onClose={onClose}
    footer={<div className={styles.actions}><button type="submit" form="class-member-form" className="primary" disabled={busy}>Simpan penempatan</button></div>}>
    <form id="class-member-form" className={styles.screen} onSubmit={save}><EducationPanel title="Penempatan Peserta" icon="/penghuni">
      {member.id ? <b>{member.name}</b> : <Field label="Peserta"><select required value={participant} onChange={(e) => setParticipant(e.target.value)}>
        <option value="">Pilih peserta</option>{choices.map((person) => <option key={person.id} value={person.id}>{person.name} · {catalog.classes.find((c) => c.id === person.class_id)?.name || 'Tanpa kelas'}</option>)}
      </select></Field>}
      {member.id ? <Field label="Kelas tujuan"><select value={target} onChange={(e) => {setTarget(e.target.value);setAction('move');}}>
        <option value="">Tanpa kelas / individual</option>{targets.map((c) => <option key={c.id} value={c.id}>{c.name} · {c.occupied}/{c.capacity}</option>)}
      </select></Field> : <p>{item.name} · {item.occupied}/{item.capacity} peserta</p>}
      {target && <Field label="Tindakan"><select value={action} onChange={(e) => setAction(e.target.value)}><option value="move">Tempatkan di kelas</option><option value="wait">Masukkan ke daftar tunggu</option></select></Field>}
      {error && <div role="alert" className="notice bad">{error}</div>}
    </EducationPanel></form>
  </Sheet>;
}
