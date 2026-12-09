'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useKos } from '@/components/KosProvider';
import { educationDuration, educationQuota } from '@/lib/education-defaults.mjs';
import { canArea } from '@/lib/business';
import { angka, errMsg, rp, tgl } from '@/lib/format';
import { DataTable, FilterToolbar } from '@/components/Page';
import { ModulePage, ModuleHero, ModuleActions } from '@/components/ModulePage';
import EntityPhotos from '@/components/media/EntityPhotos';
import NavIcon from '@/components/NavIcon';
import { Empty, Field, Loading, Sheet } from '@/components/ui';
import { EducationFacts, EducationPanel, EducationStats, EducationSteps, EducationTabs } from '@/components/Education';
import styles from '@/components/Education.module.css';

const programDefaults = {name:'',description:'',level:'',sessions:12,minutes:60,capacity:10,requirements:'',outcome:'',evaluation:'',curriculum:'',active:true};
const packageDefaults = {name:'',kind:'Bulanan',price:'',sessions:12,valid_days:30,promo_price:'',promo_until:'',active:true};
const programmeTabs = [['info','Informasi'],['curriculum','Kurikulum'],['packages','Paket & Tarif']];
const activeChip = (active) => <span className={`chip ${active ? 'good' : 'void'}`}>{active ? 'Aktif' : 'Nonaktif'}</span>;
const lowest = (packages) => packages.length ? rp(Math.min(...packages.map((p) => Number(p.effective_price)))) : '—';

export default function ProgramPaket() {
  const {kos,kosId,ver,bump} = useKos();
  const params = useSearchParams();
  const newParam = params.get('baru');
  const initialTab = params.get('tab') === 'paket' ? 'packages' : 'programs';
  const [data,setData] = useState(null);
  const [error,setError] = useState('');
  const [tab,setTab] = useState(initialTab);
  const [q,setQ] = useState('');
  const [status,setStatus] = useState('');
  const [selected,setSelected] = useState(null);
  const [editing,setEditing] = useState(newParam ? {} : null);
  const [pack,setPack] = useState(null);
  const canEdit = canArea(kos,'settings');
  useEffect(() => {setEditing(newParam ? {} : null);},[newParam]);
  useEffect(() => {setTab(initialTab);},[initialTab]);
  useEffect(() => {
    if (!kosId) return;
    let active = true;
    supabase.rpc('edu_catalog',{p_kos:kosId}).then(({data,error}) => {
      if (!active) return;
      setError(error ? errMsg(error) : '');
      if (!error) setData(data);
    });
    return () => {active = false;};
  },[kosId,ver]);
  if (error) return <div className="notice bad">{error}</div>;
  if (!data) return <Loading/>;
  const findProgram = (id) => data.programs.find((p) => p.id === id);
  const packagesFor = (id) => data.packages.filter((p) => p.program_id === id);
  const matches = (item,description) => (!status || String(item.active) === status) &&
    [item.name,description].some((text) => text?.toLowerCase().includes(q.trim().toLowerCase()));
  const programs = data.programs.filter((p) => matches(p,p.description) && (tab !== 'curriculum' || p.curriculum.trim()));
  const packages = data.packages.filter((p) => matches(p,findProgram(p.program_id)?.name));
  const detail = selected ? findProgram(selected.id) : null;
  const capacity = data.classes.filter((c) => c.status !== 'Selesai' && findProgram(c.program_id)?.active).reduce((n,c) => n + Number(c.capacity ?? findProgram(c.program_id)?.capacity ?? 0),0);
  const occupied = data.programs.filter((p) => p.active).reduce((n,p) => n + p.occupied,0);
  return <ModulePage>
    <ModuleHero title="Program & Paket" desc="Kelola program, kurikulum, paket, dan tarif pelatihan." art="konfigurasi" help="program-paket"/>
    <ModuleActions items={[
      canEdit && {key:'program',label:'Tambah Program',icon:'plus',primary:tab !== 'packages',onClick:() => setEditing({})},
      canEdit && {key:'paket',label:'Tambah Paket',icon:'/tagihan',primary:tab === 'packages',disabled:!data.programs.length,onClick:() => setPack({})},
    ]}/>
    <EducationTabs tabs={[['programs',`Program (${data.programs.length})`],['packages',`Paket (${data.packages.length})`],['curriculum','Kurikulum']]} active={tab} onChange={setTab}/>
    <EducationStats items={[
      ['Program aktif',data.programs.filter((p) => p.active).length,'/layanan','green'],['Paket aktif',data.packages.filter((p) => p.active).length,'/tagihan','gold'],
      ['Peserta',data.participant_count,'/penghuni','blue'],['Kapasitas',capacity ? `${Math.round(100 * occupied / capacity)}%` : '—','/analisis','green'],
    ]}/>
    <FilterToolbar q={q} onQ={setQ} placeholder="Cari program atau paket…"/>
    <select aria-label="Saring status" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Semua status</option><option value="true">Aktif</option><option value="false">Nonaktif</option></select>
    {tab === 'packages' ? packages.length ? <div className="list">{packages.map((p) => <button type="button" className="li" key={p.id} onClick={() => canEdit ? setPack(p) : setSelected({id:p.program_id,tab:'packages'})}>
      <span className="main"><b>{p.name}</b><small>{findProgram(p.program_id)?.name} · {p.kind} · {p.valid_days} hari</small></span><span>{activeChip(p.active)} <b>{rp(p.effective_price)}</b></span>
    </button>)}</div> : <Empty title="Belum ada paket yang cocok" text="Buat beberapa paket untuk satu program dengan tarif dan masa berlaku masing-masing."/> :
    programs.length ? <DataTable rows={programs} caption="Daftar Program" rowLabel={(p) => p.name} onRow={(p) => setSelected({id:p.id,tab:tab === 'curriculum' ? 'curriculum' : 'info'})} pageSize={10}
      columns={[
        {key:'name',label:'Program',render:(p) => <b>{p.name}</b>},{key:'status',label:'Status',render:(p) => activeChip(p.active)},
        {key:'participants',label:'Peserta',render:(p) => angka(p.participants)},{key:'capacity',label:'Kapasitas kelas',render:(p) => angka(p.capacity)},
        {key:'price',label:'Tarif mulai',render:(p) => lowest(packagesFor(p.id).filter((v) => v.active))},
        ...(canArea(kos,'finance') ? [{key:'revenue',label:'Pendapatan pendaftaran',render:(p) => rp(p.revenue || 0)}] : []),
      ]}
      card={(p) => <div className={styles.row}><span className={styles.avatar}><NavIcon name="/layanan"/></span><span className="main"><b>{p.name}</b><small>{p.description || p.level}</small><small>{p.sessions} sesi · {p.minutes} menit · {p.participants} peserta</small></span>
        <span>{activeChip(p.active)}<small><b>{lowest(packagesFor(p.id).filter((v) => v.active))}</b></small></span></div>}/>
    : <Empty title="Belum ada program yang cocok" text="Tekan + Program untuk mengatur tingkatan, sesi, dan kurikulum."/>}
    {detail && <ProgramDetail key={detail.id} program={detail} tab={selected.tab} packages={packagesFor(detail.id)} classes={data.classes.filter((c) => c.program_id === detail.id)}
      onClose={() => setSelected(null)} canEdit={canEdit} canFinance={canArea(kos,'finance')}
      studentKey={kos.bb?.menu.some(([key]) => key === 'siswa') ? 'siswa' : 'peserta'}
      onEdit={() => {setSelected(null);setEditing(detail);}} onPackage={(value) => setPack(value)}/>}
    {editing && canEdit && <ProgramForm kosId={kosId} program={editing.id ? editing : null} onClose={() => setEditing(null)} onSaved={(id) => {setEditing(null);setSelected({id,tab:'info'});bump();}}/>}
    {pack && canEdit && <PackageForm kosId={kosId} item={pack} programs={data.programs} onClose={() => setPack(null)} onSaved={() => {setPack(null);bump();}}/>}
  </ModulePage>;
}

function ProgramDetail({program:p,tab,packages,classes,onClose,onEdit,canEdit,canFinance,studentKey,onPackage}) {
  const {kosId}=useKos();
  const [view,setView] = useState(tab);
  const lessons = p.curriculum.split('\n').map((line) => line.trim()).filter(Boolean);
  return <Sheet screen title={view === 'curriculum' ? 'Kurikulum Program' : 'Detail Program'} onClose={onClose}
    headerActions={canEdit && <button type="button" className="sm ghost" aria-label="Ubah program" onClick={onEdit}>✎</button>}
    footer={<div className={styles.actions}><Link href={`/catatan/${studentKey}?program=${p.id}`}>Lihat Peserta ({p.participants})</Link>
      {canEdit && <Link className="primary" href={`/catatan/kelas?baru=1&program=${p.id}`}>Buat Kelas</Link>}</div>}>
    <div className={styles.hero} data-swim={/renang|swim/i.test(p.name) || undefined}><span className={styles.avatar}><NavIcon name="/layanan" size={27}/></span>
      <div><h3>{p.name}</h3>{activeChip(p.active)} <small>{p.sessions} sesi · {p.minutes} menit/sesi</small></div>
    </div>
    <EducationTabs tabs={programmeTabs} active={view} onChange={setView}/>
    {view === 'info' && <>
      <EducationPanel title="Informasi Program" icon="/catatan"><EducationFacts items={[
        ['Durasi program',`${p.sessions} sesi`],['Durasi per sesi',`${p.minutes} menit`],['Kapasitas kelas',`${p.capacity} peserta`],['Level',p.level || null],
        ['Peserta aktif',p.participants],...(canFinance ? [['Pendapatan dari pendaftaran lunas',rp(p.revenue || 0)]] : []),
      ]}/></EducationPanel>
      <EntityPhotos kosId={kosId} entity="edu_program" entityId={p.id} category="layanan" title="Foto Katalog Publik" canEdit={canEdit} max={1} hint="Foto utama tampil di Portal Bisnis saat program ditayangkan."/>
      <EducationPanel title="Deskripsi Program"><p>{p.description || 'Belum ada deskripsi.'}</p></EducationPanel>
      <EducationPanel title="Persyaratan & Target Kompetensi"><EducationFacts items={[['Persyaratan',p.requirements || null],['Target hasil',p.outcome || null]]}/></EducationPanel>
      <EducationPanel title="Kelas & Pelatih" icon="/jadwal">{classes.length ? classes.map((c) => <Link key={c.id} href={`/catatan/kelas?buka=${c.id}`}>{c.name} · {c.trainer || 'Pelatih belum diisi'}</Link>) : <p>Belum ada kelas.</p>}</EducationPanel>
    </>}
    {view === 'curriculum' && <>
      <div className={styles.actions}><Link className="primary" href={`/catatan/materi_tugas?program=${p.id}`}>Kelola Kurikulum & Materi</Link>
        <Link href={`/catatan/materi_tugas?program=${p.id}&tab=tugas`}>Tugas & Ujian</Link></div>
      <EducationPanel title="Urutan Kurikulum"><ol className={styles.curriculum}>{lessons.map((lesson,i) => <li key={i}><b>{i+1}</b>{lesson}</li>)}</ol>{!lessons.length && <p>Belum ada kurikulum.</p>}</EducationPanel>
      <EducationPanel title="Target Hasil & Evaluasi" icon="/analisis"><Link href={`/catatan/evaluasi?program=${p.id}`}>Buka Evaluasi & Progres</Link> · <Link href={`/catatan/sertifikat?program=${p.id}`}>Kelulusan & Sertifikat</Link><EducationFacts items={[['Target hasil',p.outcome || null],['Sistem evaluasi',p.evaluation || null]]}/></EducationPanel>
    </>}
    {view === 'packages' && <EducationPanel title="Paket & Tarif" icon="/tagihan">
      {canFinance&&<Link href={`/catatan/tagihan?program=${p.id}`}>Tagihan Program</Link>}
      {packages.map((pack) => <div className={styles.row} key={pack.id}><span><b>{pack.name}</b><small>{pack.kind} · {pack.sessions} sesi · {pack.valid_days} hari</small>
        {Number(pack.effective_price) < Number(pack.price) && <small>Promosi s.d. {tgl(pack.promo_until)} · Normal {rp(pack.price)}</small>}</span>
        <span><b>{rp(pack.effective_price)}</b><small>{activeChip(pack.active)}</small></span>{canEdit && <button type="button" className="sm" onClick={() => onPackage(pack)}>Ubah</button>}</div>)}
      {!packages.length && <p>Belum ada paket untuk program ini.</p>}
      {canEdit && <button type="button" className="primary" onClick={() => onPackage({program_id:p.id})}>+ Paket</button>}
    </EducationPanel>}
  </Sheet>;
}

function PackageFields({ value, onChange }) {
  const set = (field) => (event) => onChange({...value,[field]:event.target.value});
  return <>
    <Field label="Nama paket *"><input required value={value.name} minLength={2} maxLength={100} onChange={set('name')}/></Field>
    <div className={styles.pair}><Field label="Jenis paket"><select value={value.kind} onChange={set('kind')}>{['Bulanan','Per sesi','Privat','Kelompok'].map((item) => <option key={item}>{item}</option>)}</select></Field>
      <Field label="Tarif (Rp) *"><input required type="number" min="0" max="999999999" step="1" value={value.price} onChange={set('price')}/></Field></div>
    <div className={styles.pair}><Field label="Jumlah sesi *"><input required type="number" min="1" max="500" value={value.sessions} onChange={set('sessions')}/></Field>
      <Field label="Masa berlaku (hari) *"><input required type="number" min="1" max="3650" value={value.valid_days} onChange={set('valid_days')}/></Field></div>
    <div className={styles.pair}><Field label="Harga promosi"><input type="number" min="0" max={value.price || undefined} value={value.promo_price ?? ''} onChange={set('promo_price')}/></Field>
      <Field label="Promosi sampai"><input type="date" value={value.promo_until || ''} onChange={set('promo_until')} required={value.promo_price != null && value.promo_price !== ''}/></Field></div>
    <label className="row"><input type="checkbox" checked={value.active} onChange={(e) => onChange({...value,active:e.target.checked})}/> Paket aktif</label>
  </>;
}

function PackageForm({kosId,item,programs,onClose,onSaved}) {
  const {kos}=useKos();
  const [value,setValue] = useState(()=>({...packageDefaults,sessions:educationQuota(kos?.edu_settings,packageDefaults.sessions),...item,program_id:item.program_id || ''}));
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const save = async (event) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setError('');
    const {error} = await supabase.rpc('edu_package_save',{p_kos:kosId,p_id:item.id || null,p:value});
    setBusy(false);
    if (error) return setError(errMsg(error));
    onSaved();
  };
  return <Sheet screen title={item.id ? 'Ubah Paket & Tarif' : 'Tambah Paket'} onClose={onClose}
    footer={<div className={styles.actions}><button className="primary" type="submit" form="package-form" disabled={busy}>{busy ? 'Menyimpan…' : 'Simpan paket'}</button></div>}>
    <form id="package-form" onSubmit={save} className={styles.screen}><EducationPanel title="Paket & Tarif" icon="/tagihan">
      <Field label="Program *"><select required disabled={Boolean(item.id || item.program_id)} value={value.program_id} onChange={(e) => setValue({...value,program_id:e.target.value})}>
        <option value="">Pilih program</option>{programs.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
      <PackageFields value={value} onChange={setValue}/>
    </EducationPanel>{error && <div role="alert" className="notice bad">{error}</div>}</form>
  </Sheet>;
}

function ProgramForm({kosId,program,onClose,onSaved}) {
  const {kos}=useKos();
  const settings=kos?.edu_settings;
  const unit=String(settings?.learning_unit || 'Sesi').toLowerCase();
  const [value,setValue] = useState(()=>({...programDefaults,sessions:educationQuota(settings,programDefaults.sessions),minutes:educationDuration(settings,programDefaults.minutes),...program}));
  const [packageData,setPackage] = useState(()=>({...packageDefaults,sessions:educationQuota(settings,packageDefaults.sessions)}));
  const [addPackage,setAddPackage] = useState(false);
  const [step,setStep] = useState(0);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const input = (key,label,props = {}) => <Field label={label}><input {...props} value={value[key]} onChange={(e) => setValue({...value,[key]:e.target.value})}/></Field>;
  const text = (key,label,props = {}) => <Field label={label}><textarea {...props} value={value[key]} onChange={(e) => setValue({...value,[key]:e.target.value})}/></Field>;
  const advance = async (event) => {
    event.preventDefault();
    if (busy) return;
    if (step < 2) {setStep(step+1);return;}
    setError('');
    setBusy(true);
    const {data,error} = await supabase.rpc('edu_program_save',{p_kos:kosId,p_id:program?.id || null,p:{...value,initial_package:addPackage ? packageData : null}});
    setBusy(false);
    if (error) return setError(errMsg(error));
    onSaved(data);
  };
  return <Sheet screen title={program ? 'Ubah Program' : 'Tambah Program'} onClose={onClose}
    footer={<div className={styles.actions}>{step > 0 && <button type="button" disabled={busy} onClick={() => setStep(step-1)}>Kembali</button>}
      <button className="primary" type="submit" form="program-form" disabled={busy}>{busy ? 'Menyimpan…' : step < 2 ? 'Lanjutkan →' : 'Simpan program'}</button></div>}>
    <form id="program-form" onSubmit={advance} className={styles.screen}>
      <EducationSteps labels={['Informasi','Kurikulum','Tarif & Paket']} step={step}/>
      {step === 0 && <>
        <EducationPanel title="Informasi Program" icon="/layanan">{input('name','Nama program *',{required:true,maxLength:120})}{input('level','Level / tingkatan',{maxLength:80})}{text('description','Deskripsi program *',{required:true,rows:3,maxLength:3000})}</EducationPanel>
        <EducationPanel title="Pengaturan Program">
          <div className={styles.pair}>{input('sessions','Jumlah '+unit+' *',{required:true,type:'number',min:1,max:500})}{input('minutes','Durasi per '+unit+' (menit) *',{required:true,type:'number',min:1,max:720})}</div>
          {input('capacity','Kapasitas per kelas *',{required:true,type:'number',min:1,max:10000})}
          {text('requirements','Target usia & persyaratan',{rows:2,maxLength:2000})}
          <label className="row"><input type="checkbox" checked={value.active} onChange={(e) => setValue({...value,active:e.target.checked})}/> Status program aktif</label>
        </EducationPanel>
      </>}
      {step === 1 && <EducationPanel title="Kurikulum & Evaluasi" icon="/analisis">
        {text('outcome','Target kompetensi',{rows:2,maxLength:2000})}
        {text('curriculum','Kurikulum (satu materi per baris)',{rows:7,maxLength:12000,placeholder:'Pengenalan air\nPernapasan dasar\nLatihan mengapung'})}
        {text('evaluation','Sistem evaluasi',{rows:3,maxLength:2000})}
      </EducationPanel>}
      {step === 2 && <EducationPanel title="Tarif & Paket" icon="/tagihan">
        <p>Satu program dapat memiliki beberapa paket. Tambahkan paket pertama sekarang atau atur tarif setelah program disimpan.</p>
        <label className="row"><input type="checkbox" checked={addPackage} onChange={(e) => setAddPackage(e.target.checked)}/> Tambahkan paket sekarang</label>
        {addPackage && <PackageFields value={packageData} onChange={setPackage}/>}
      </EducationPanel>}
      {error && <div role="alert" className="notice bad">{error}</div>}
    </form>
  </Sheet>;
}
