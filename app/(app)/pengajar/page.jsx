'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useKos } from '@/components/KosProvider';
import NavIcon from '@/components/NavIcon';
import ProfilePhoto from '@/components/ProfilePhoto';
import { ModulePage, ModuleHero, ModuleActions, ModuleNote } from '@/components/ModulePage';
import { EducationPanel, EducationStats, EducationSteps, EducationTabs, EducationFacts, initials } from '@/components/Education';
import { Empty, Field, Loading, Sheet, toast } from '@/components/ui';
import { angka, errMsg, rp, tgl, today } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { canArea } from '@/lib/business';
import styles from './instructors.module.css';

const roles = ['Guru','Tutor','Pelatih','Instruktur','Mentor','Trainer'];
const days = ['Sen','Sel','Rab','Kam','Jum','Sab','Min'];
const directoryTabs = [['all','Semua'],['active','Aktif'],['inactive','Nonaktif'],['work','Kinerja & Honor']];
const profileTabs = [['overview','Ringkasan'],['assigned','Penugasan'],['schedule','Jadwal'],['work','Kinerja & Honor']];
const statusLabel = { Selesai:'good', Berlangsung:'info', Dibatalkan:'bad', 'Dijadwalkan Ulang':'gold' };
const monthToday = () => today().slice(0,7);
const monthName = (month) => new Date(month+'-01T12:00Z').toLocaleDateString('id-ID',{month:'long',year:'numeric',timeZone:'UTC'});
const sessionTime = (value) => new Date(value).toLocaleString('id-ID',{timeZone:'Asia/Jakarta',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
const payrollUrl = (month) => '/sdm?tab=gaji&periode='+month;
const lookup = (kos,month,id) => supabase.rpc('edu_instructor_directory',{p_kos:kos,p_period:month+'-01',p_staff:id ?? null});
const newProfile = {staff_id:'',name:'',phone:'',schedule_name:'',role:'Tutor',specialties:'',certificate:'',certificate_until:'',
  birth:'',gender:'',email:'',address:'',join_date:'',available_days:[],program_ids:[],class_id:'',
  monthly:'',hourly:'',per_session:'',commission:''};

function Avatar({name}) {
  return <span className={styles.avatar} aria-hidden="true">{initials(name)}</span>;
}
function Status({active}) {
  return <span className={'chip '+(active ? 'good' : 'void')}>{active ? 'Aktif' : 'Nonaktif'}</span>;
}

export default function Instructors() {
  const {kos,kosId,ver,bump} = useKos();
  const [catalog,setCatalog] = useState(null);
  const [error,setError] = useState('');
  const [q,setQ] = useState('');
  const [role,setRole] = useState('');
  const [tab,setTab] = useState('all');
  const [active,setActive] = useState(null);
  const [editing,setEditing] = useState(null);
  const canAssign = canArea(kos,'settings');
  useEffect(() => {
    let current = true;
    if (kosId) lookup(kosId,monthToday()).then(({data,error}) => {
      if (current) { setCatalog(data); setError(error ? errMsg(error) : ''); }
    });
    return () => { current=false; };
  },[kosId,ver]);
  const people = catalog?.people || [];
  const visible = people.filter((p) => (tab !== 'active' || p.active) && (tab !== 'inactive' || !p.active) &&
    (!role || p.role===role) && [p.name,p.schedule_name,p.specialties,p.role].some((v) => v.toLowerCase().includes(q.trim().toLowerCase())));
  return <ModulePage>
    <ModuleHero title={kos?.edu_settings?.instructor_label || 'Pengajar'} desc="Kelola kompetensi, jadwal mengajar, kinerja, dan honor tim pendidikan." art="sdm" help="pengajar"/>
    {error ? <div className="notice bad" role="alert">{error}</div> : !catalog ? <Loading/> : <>
      <ModuleActions items={[
        {key:'add',label:'Tambah Pengajar',icon:'plus',primary:true,onClick:()=>setEditing(newProfile)},
        {key:'staff',label:'Karyawan & Shift',icon:'/sdm',href:'/sdm?tab=karyawan'},
        canArea(kos,'ops') && {key:'free',label:'Cari Slot Kosong',icon:'/jadwal',href:'/catatan/sesi?tab=kosong'},
        {key:'pay',label:'Total Gaji & Honor',icon:'/kas',href:payrollUrl(monthToday())},
      ]}/>
      <EducationStats items={[
        ['Total',people.length,'/karyawan','blue'],['Aktif',people.filter((p)=>p.active).length,'/penghuni','green'],
        ['Hari kerja / shift',people.filter((p)=>p.available).length,'/jadwal','gold'],
        ['Sesi minggu ini',people.reduce((sum,p)=>sum+p.week_count,0),'/jadwal','purple'],
      ]}/>
      <EducationTabs tabs={directoryTabs} active={tab} onChange={setTab}/>
      <div className={styles.filters}>
        <input aria-label="Cari pengajar" type="search" placeholder="Cari nama atau spesialisasi…" value={q} onChange={(e)=>setQ(e.target.value)}/>
        <select aria-label="Saring peran" value={role} onChange={(e)=>setRole(e.target.value)}><option value="">Semua peran</option>{roles.map((item)=><option key={item}>{item}</option>)}</select>
      </div>
      <EducationPanel title={tab==='work' ? 'Kinerja & Honor Pengajar' : 'Daftar Pengajar'} icon="/karyawan">
        {!visible.length && <Empty title={people.length ? 'Pengajar tidak ditemukan' : 'Belum ada pengajar'}
          text={people.length ? 'Ubah filter atau kata pencarian.' : 'Tautkan karyawan yang sudah ada, atau buat karyawan baru saat menambahkan pengajar.'}/>}
        <div className={styles.list}>{visible.map((p)=><button type="button" key={p.staff_id} className={styles.person}
          onClick={()=>setActive({id:p.staff_id,tab:tab==='work'?'work':'overview'})}>
          <Avatar name={p.name}/><span className={styles.copy}><strong>{p.name}</strong><small>{[p.role,p.specialties].filter(Boolean).join(' · ')}</small>
            <small>{p.class_count} kelas · {p.week_count} sesi minggu ini</small></span>
          <span className={styles.end}><Status active={p.active}/>{p.available&&<small>Hari kerja / shift</small>}</span><NavIcon name="next" size={16}/>
        </button>)}</div>
      </EducationPanel>
    </>}
    {active&&!editing&&catalog&&<InstructorDetail key={active.id} id={active.id} initialTab={active.tab} programs={catalog.programs}
      onEdit={setEditing} onClose={()=>setActive(null)}/>}
    {editing&&catalog&&<InstructorForm initial={editing} catalog={catalog} canAssign={canAssign}
      onClose={()=>setEditing(null)} onSave={(id)=>{setEditing(null);setActive({id,tab:'overview'});bump();}}/>}
  </ModulePage>;
}

function InstructorForm({initial,catalog,canAssign,onClose,onSave}) {
  const {kosId,kos} = useKos();
  const settings=kos?.edu_settings;
  const editing = Boolean(initial.staff_id);
  const [data,setData] = useState(()=>({...newProfile,...initial,...(!editing&&roles.includes(settings?.instructor_label)?{role:settings.instructor_label}:{})}));
  const preferredPay={Bulanan:'monthly','Per Jam':'hourly','Per Sesi':'per_session',Komisi:'commission'}[settings?.instructor_pay];
  const payFields=[['monthly','Bulanan (Rp)'],['hourly','Per jam mengajar (Rp)'],['per_session','Per sesi selesai (Rp)'],['commission','Komisi (%)']];
  if(!editing&&preferredPay)payFields.sort(([a],[b])=>Number(b===preferredPay)-Number(a===preferredPay));
  const [source,setSource] = useState(catalog.staff.length ? 'existing' : 'new');
  const [step,setStep] = useState(0);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const change = (key,value) => setData((prev)=>({...prev,[key]:value}));
  const input = (key,label,opts={}) => <Field label={label}><input {...opts} value={data[key] ?? ''} onChange={(e)=>change(key,e.target.value)}/></Field>;
  const toggle = (key,value) => change(key,data[key].includes(value) ? data[key].filter((x)=>x!==value) : [...data[key],value]);
  const submit = async (e) => {
    e.preventDefault();
    if (step<2) {setStep(step+1);return;}
    if (busy) return;
    setBusy(true);setError('');
    const {data:id,error} = await supabase.rpc('edu_instructor_save',{p_kos:kosId,p:{...data,staff_id:!editing&&source==='new'?'':data.staff_id}});
    setBusy(false);
    if (error) return setError(errMsg(error));
    toast('Profil pengajar tersimpan');onSave(id);
  };
  return <Sheet screen title={editing?'Ubah Profil Pengajar':'Tambah Pengajar'} onClose={onClose}
    footer={<div className={styles.actions}>{step>0&&<button type="button" onClick={()=>setStep(step-1)} disabled={busy}>Kembali</button>}
      <button type="submit" form="instructor-form" className="primary" disabled={busy}>{busy?'Menyimpan…':step<2?'Lanjutkan →':'Simpan Pengajar'}</button></div>}>
    <form id="instructor-form" className={styles.screen} onSubmit={submit}>
      <EducationSteps labels={['Profil','Kompetensi','Penugasan & Honor']} step={step}/>
      {step===0&&<>
        <EducationPanel title="Data Pribadi" icon="/karyawan">
          {editing ? <p><strong>{initial.name}</strong> · <Link href="/sdm?tab=karyawan">Ubah nama, nomor HP, atau status di Karyawan</Link></p> : <>
            <EducationTabs tabs={[['existing','Karyawan yang ada'],['new','Karyawan baru']]} active={source} onChange={setSource}/>
            {source==='existing' ? <Field label="Pilih karyawan"><select required value={data.staff_id} onChange={(e)=>change('staff_id',e.target.value)}>
              <option value="">Pilih dari daftar Karyawan</option>{catalog.staff.map((p)=><option key={p.id} value={p.id}>{p.name}{p.position?' · '+p.position:''}{!p.active?' (Nonaktif)':''}</option>)}
            </select></Field> : <div className={styles.pair}>{input('name','Nama lengkap *',{required:true,minLength:2,maxLength:80})}
              {input('phone','No. HP / WhatsApp',{type:'tel',maxLength:20})}{input('join_date','Tanggal bergabung',{type:'date'})}</div>}
          </>}
          <div className={styles.pair}><Field label="Jenis kelamin"><select value={data.gender || ''} onChange={(e)=>change('gender',e.target.value)}>
            <option value="">Pilih</option><option>Laki-laki</option><option>Perempuan</option></select></Field>
            {input('birth','Tanggal lahir',{type:'date',max:today()})}</div>
        </EducationPanel>
        <EducationPanel title="Kontak & Alamat" icon="/kontak">
          {input('email','Email',{type:'email',maxLength:160})}
          <Field label="Alamat"><textarea rows={2} maxLength={500} value={data.address || ''} onChange={(e)=>change('address',e.target.value)}/></Field>
        </EducationPanel>
      </>}
      {step===1&&<>
        <EducationPanel title="Kompetensi & Sertifikasi" icon="/layanan">
          <Field label="Peran pengajar"><select value={data.role} onChange={(e)=>change('role',e.target.value)}>{roles.map((item)=><option key={item}>{item}</option>)}</select></Field>
          {input('specialties','Keahlian & spesialisasi',{maxLength:500,placeholder:'Contoh: Renang dasar dan pembinaan anak'})}
          {input('certificate','Sertifikasi / lisensi',{maxLength:500,placeholder:'Contoh: BNSP Level B'})}
          {input('certificate_until','Sertifikasi berlaku sampai',{type:'date'})}
        </EducationPanel>
        <EducationPanel title="Ketersediaan Mengajar" icon="/jadwal">
          <div className={styles.choices}>{days.map((day,i)=><label key={day}><input type="checkbox" checked={data.available_days.includes(i+1)} onChange={()=>toggle('available_days',i+1)}/>{day}</label>)}</div>
          <p className="small muted">Shift yang tercatat di SDM diutamakan untuk hari tersebut.</p>
        </EducationPanel>
      </>}
      {step===2&&<>
        <EducationPanel title="Penugasan Program" icon="/layanan">
          {input('schedule_name','Nama yang dipakai di jadwal',{maxLength:120,readOnly:editing,placeholder:'Kosongkan untuk memakai nama karyawan'})}
          {!editing&&<p className="small muted">Untuk menautkan jadwal lama, isi nama pengajar persis seperti yang sudah digunakan di Kelas & Jadwal.</p>}
          <div className={styles.choices}>{catalog.programs.map((p)=><label key={p.id}><input type="checkbox" checked={data.program_ids.includes(p.id)} onChange={()=>toggle('program_ids',p.id)}/>{p.name}</label>)}</div>
          {!catalog.programs.length&&<Link href="/program-paket">Buat program</Link>}
          {canAssign&&<Field label="Isi pengajar pada kelas yang belum memiliki pengajar atau sesi"><select value={data.class_id} onChange={(e)=>change('class_id',e.target.value)}>
            <option value="">Pilih nanti</option>{catalog.classes.map((c)=><option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>}
        </EducationPanel>
        <EducationPanel title="Skema Honor Mengajar" icon="/kas">
          <p className="small muted">Isi satu tarif atau kombinasikan beberapa. Honor ditinjau sebelum ditambahkan ke bonus pada draf gaji.</p>
          <div className={styles.pair}>{payFields.map(([key,label])=>
            input(key,label+(!editing&&key===preferredPay?' · acuan lembaga':''),{key,type:'number',min:0,step:'0.01',max:key==='commission'?100:9999999999}))}</div>
        </EducationPanel>
      </>}
      {error&&<div className="notice bad" role="alert">{error}</div>}
    </form>
  </Sheet>;
}

function InstructorDetail({id,initialTab,programs,onClose,onEdit}) {
  const {kosId,ver} = useKos();
  const [tab,setTab] = useState(initialTab);
  const [month,setMonth] = useState(monthToday);
  const [result,setResult] = useState(null);
  useEffect(() => {
    let current = true;
    lookup(kosId,month,id).then((item)=>{if(current)setResult({...item,month,ver});});
    return ()=>{current=false;};
  },[id,kosId,month,ver]);
  const fresh = result?.month===month && result?.ver===ver;
  const data = fresh ? result.data : null;
  const p = data?.person;
  const selectedPrograms = programs.filter((program)=>p?.program_ids.includes(program.id));
  return <Sheet screen title="Detail Pengajar" onClose={onClose}
    headerActions={p&&<button className="sm ghost" type="button" onClick={()=>onEdit(p)}>Ubah</button>}>
    <div className={styles.screen}>
      {result?.error && fresh ? <div role="alert" className="notice bad">{errMsg(result.error)}</div> : !data ? <Loading/> : <>
        <section className={styles.profile}>
          <div className={styles.profileTop}><ProfilePhoto key={p.staff_id} id={p.staff_id} name={p.name} entity="edu_instructor" avatarClass={styles.avatar} editable/><div><h2>{p.name}</h2><span>{p.role}</span> <Status active={p.active}/></div></div>
          <p>{[p.specialties,p.certificate].filter(Boolean).join(' · ') || 'Kompetensi belum diisi'}</p>
        </section>
        <EducationTabs tabs={profileTabs} active={tab} onChange={setTab}/>
        {['work','schedule'].includes(tab)&&<Field label="Periode"><input className={styles.month} type="month" value={month} onChange={(e)=>{if(e.target.value)setMonth(e.target.value);}}/></Field>}
        {tab==='overview'&&<>
          <EducationStats items={[
            ['Kelas',data.classes.length,'/kamar','green'],['Peserta binaan',data.people.length,'/penghuni','blue'],
            ['Sesi selesai · '+monthName(month),data.work.sessions,'/jadwal','green'],
            ['Evaluasi · '+monthName(month),data.review?.rating ? data.review.rating+'/5' : '—','/analisis','gold'],
          ]}/>
          <EducationPanel title="Profil & Kompetensi" icon="/karyawan"><EducationFacts items={[
            ['Nama di jadwal',p.schedule_name],['No. HP',p.phone && <a href={'tel:'+p.phone}>{p.phone}</a>],['Email',p.email],['Alamat',p.address],
            ['Tanggal lahir',p.birth && tgl(p.birth)],['Jenis kelamin',p.gender],['Bergabung',p.join_date&&tgl(p.join_date)],
            ['Keahlian',p.specialties || null],['Sertifikasi',p.certificate || null],['Berlaku sampai',p.certificate_until&&tgl(p.certificate_until)],
            ['Hari mengajar',p.available_days.map((i)=>days[i-1]).join(', ') || null],
          ]}/></EducationPanel>
        </>}
        {tab==='assigned'&&<>
          <EducationPanel title="Program & Kelas" icon="/layanan">
            <p>{selectedPrograms.map((program)=>program.name).join(', ') || 'Belum ada program yang dipilih.'}</p>
            <Link href={'/catatan/materi_tugas?pengajar='+encodeURIComponent(p.schedule_name)}>Materi Pengajar</Link>
            <Links items={data.classes} path={(item)=>'/catatan/kelas?buka='+item.id} empty="Belum ada kelas yang diampu."/>
            <Link href="/catatan/kelas">Atur penugasan di Kelas & Kelompok</Link>
          </EducationPanel>
          <EducationPanel title="Peserta Binaan" icon="/penghuni"><Links items={data.people} path={(item)=>'/catatan/'+item.object_key+'?buka='+item.id} empty="Belum ada peserta binaan." /></EducationPanel>
        </>}
        {tab==='schedule'&&<>
          <EducationPanel title={'Jadwal & Riwayat · '+monthName(month)} icon="/jadwal">
            <Links items={data.sessions} path={(item)=>'/catatan/sesi?buka='+item.id} subtitle={(s)=>[sessionTime(s.start_at),s.location].filter(Boolean).join(' · ')} empty="Tidak ada sesi pada periode ini."/>
            <Link href={'/catatan/sesi?pengajar='+encodeURIComponent(p.schedule_name)}>Buka kalender pengajar</Link>
          </EducationPanel>
          <EducationPanel title="Shift Minggu Ini" icon="/sdm">
            {data.shifts.length ? <EducationFacts items={data.shifts.map((s)=>[tgl(s.work_date),s.start_time ? s.start_time.slice(0,5)+'–'+s.end_time?.slice(0,5) : s.label || 'Libur'])}/> : <p>Belum ada shift tercatat.</p>}
            <Link href="/sdm?tab=jadwal">Buka Jadwal Shift</Link>
          </EducationPanel>
        </>}
        {tab==='work'&&<Performance key={month} data={data} month={month}/>}
      </>}
    </div>
  </Sheet>;
}

function Links({items,path,subtitle,empty}) {
  if (!items.length) return <p className="small muted">{empty}</p>;
  return <ul className={styles.links}>{items.map((item)=><li key={item.id}><Link href={path(item)}>
    <span className={styles.copy}><b>{item.name}</b>{subtitle&&<small>{subtitle(item)}</small>}</span>
    {item.status&&<span className={'chip '+(statusLabel[item.status] || 'void')}>{item.status}</span>}<NavIcon name="next" size={15}/>
  </Link></li>)}</ul>;
}

function Performance({data,month}) {
  const {kosId,bump} = useKos();
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const p = data.person;
  const w = data.work;
  const status = data.payroll;
  const run = async (rpc,payload,success) => {
    if (busy) return;
    setBusy(true);setError('');
    const {error} = await supabase.rpc(rpc,{p_kos:kosId,p_staff:p.staff_id,p_period:month+'-01',...payload});
    setBusy(false);
    if(error) return setError(errMsg(error));
    toast(success);bump();
  };
  const paid = status?.status==='dibayar';
  const recorded = status?.honor > 0;
  const draft = status?.status==='draf' && status.honor != null;
  const estimate = data.honor_estimate;
  return <>
    <EducationStats items={[
      ['Sesi selesai',w.sessions,'/jadwal','green'],['Jam mengajar',angka(Math.round(w.minutes/60*100)/100),'/jadwal','blue'],
      ['Kehadiran SDM',w.recorded ? Math.round(w.hadir/w.recorded*100)+'%' : '—','/persetujuan','green'],
      ['Estimasi honor',rp(estimate),'/kas','gold'],
    ]}/>
    <Link href="/sdm?tab=hari">Buka Absensi Karyawan</Link>
    <EducationPanel title="Evaluasi & Dasar Komisi" icon="/analisis">
      <form onSubmit={(e)=>{
        e.preventDefault();
        run('edu_instructor_review',{p:Object.fromEntries(new FormData(e.currentTarget))},'Evaluasi tersimpan');
      }}>
        <div className={styles.pair}>
          <Field label="Nilai evaluasi (1–5)"><input name="rating" type="number" step="0.1" min="1" max="5" defaultValue={data.review?.rating ?? ''}/></Field>
          <Field label="Pendapatan terverifikasi untuk komisi (Rp)"><input name="commission_basis" type="number" step="0.01" min="0" max="9999999999" defaultValue={data.review?.commission_basis ?? 0}/></Field>
        </div>
        <Field label="Catatan evaluasi"><textarea name="note" maxLength={1000} rows={3} defaultValue={data.review?.note || ''}/></Field>
        <button type="submit" disabled={busy}>Simpan Evaluasi</button>
      </form>
    </EducationPanel>
    <EducationPanel title="Honor & Pembayaran" icon="/kas">
      <EducationFacts items={[
        ['Bulanan',rp(p.monthly)],['Tarif per jam',rp(p.hourly)],['Tarif per sesi',rp(p.per_session)],['Komisi',p.commission+'%'],
        ['Status honor',recorded ? paid ? 'Dibayar · '+tgl(status.paid_date) : 'Di draf gaji' : 'Belum dicatat'],
        ['Honor tercatat',recorded ? rp(status.honor) : null],
      ]}/>
      <ModuleNote>Honor dihitung dari durasi dan jumlah sesi berstatus Selesai. Komisi memakai pendapatan terverifikasi yang dimasukkan untuk periode ini. Pembayaran melalui SDM & Gaji tercatat ke pengeluaran PRASARA.</ModuleNote>
      <div className={styles.actions}><Link href={payrollUrl(month)}>Buka Penggajian</Link>
        {draft&&estimate!==status.honor&&<button type="button" className="primary" disabled={busy}
          onClick={()=>run('edu_instructor_post_honor',{p_expected:estimate},'Honor diperbarui di draf gaji')}>{recorded?'Perbarui Honor Draf':'Masukkan Honor ke Draf'}</button>}
      </div>
    </EducationPanel>
    {error&&<div className="notice bad" role="alert">{error}</div>}
  </>;
}
