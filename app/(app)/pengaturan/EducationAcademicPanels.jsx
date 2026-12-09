'use client';
import { useEffect,useState } from 'react';
import Link from 'next/link';
import NavIcon from '@/components/NavIcon';
import { Field, Loading } from '@/components/ui';
import { useKos } from '@/components/KosProvider';
import { canArea,educationModuleOff,pathAllowed } from '@/lib/business';
import { errMsg,rp } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { EducationFacts } from '@/components/Education';
import { PackageForm,ProgramForm } from '../program-paket/ProgramForms';
import { ChapterForm,LessonForm } from '../catatan/[jenis]/Materials';
import { RuleForm } from '../catatan/[jenis]/Graduation';
import styles from './EducationAcademicPanels.module.css';

const routes={programs:'/program-paket',packages:'/program-paket',curriculum:'/catatan/materi_tugas',graduation:'/catatan/sertifikat'};
const rpc={programs:'edu_catalog',packages:'edu_catalog',curriculum:'edu_material_catalog',graduation:'edu_graduation_catalog'};
const title={programs:'Program Pendidikan',packages:'Paket & Tarif',curriculum:'Struktur Kurikulum',graduation:'Kriteria Kelulusan'};
const icon={programs:'/layanan',packages:'/tagihan',curriculum:'/buku-besar',graduation:'/persetujuan'};
const materialKinds=['Video','PDF','Gambar','Teks','Presentasi','Panduan Praktik'];
const byPosition=(a,b)=>Number(a.position)-Number(b.position)||a.title.localeCompare(b.title);

export function EducationAcademicPanel({view,kosId,kos,canEdit}) {
  return rpc[view]?<AcademicWorkspace key={kosId+':'+view} view={view} kosId={kosId} kos={kos} canEdit={canEdit}/>:null;
}

function AcademicWorkspace({view,kosId,kos,canEdit}) {
  const {kos:activeKos,ver,bump}=useKos();
  const tenant=kos||activeKos;
  const route=routes[view];
  const unit=(tenant?.edu_settings?.learning_unit||'Sesi').toLowerCase();
  const visible=Boolean(tenant&&kosId&&tenant.id===kosId&&activeKos?.id===kosId&&pathAllowed(tenant,route));
  const blocked=view==='curriculum'&&tenant?.edu_settings?.modules?.materials===false;
  const writable=Boolean(canEdit!==false&&canArea(tenant,'settings')&&tenant&&!tenant.closed_at&&!tenant.suspended_at);
  const [result,setResult]=useState(null);
  const [chosen,setChosen]=useState('');
  const [sheet,setSheet]=useState(null);
  const [error,setError]=useState('');
  const [retry,setRetry]=useState(0);
  useEffect(()=>{
    if(!visible||blocked)return;
    let live=true;
    const args={p_kos:kosId,...(view==='graduation'?{p_program:null}:{})};
    supabase.rpc(rpc[view],args).then((r)=>{if(live)setResult(r);},()=>{if(live)setResult({error:new Error('Koneksi ke PRASARA belum tersedia.')});});
    return ()=>{live=false;};
  },[kosId,view,ver,retry,visible,blocked]);
  const saved=()=>{setSheet(null);setError('');bump();};
  const reload=()=>{setResult(null);setRetry((n)=>n+1);};
  const edit=(type,item)=>{setError('');setSheet({type,item});};
  const showRule=()=>edit('rule',rule);
  const data=result?.data;
  const programs=data?.programs||[];
  const program=programs.find((p)=>p.id===chosen)||programs[0];
  const rule=data?.rules?.find((r)=>r.program_id===program?.id);
  const packages=data?.packages||[];
  const selectedPackages=packages.filter((p)=>!chosen||p.program_id===chosen);
  const chapters=(data?.chapters||[]).filter((p)=>p.program_id===program?.id).sort(byPosition);
  const lessons=(data?.lessons||[]).filter((l)=>l.program_id===program?.id&&materialKinds.includes(l.kind)).sort(byPosition);
  const openLesson=(lesson)=>{
    if(!writable)return;
    edit('loading',lesson);
    supabase.rpc('edu_lesson_detail',{p_kos:kosId,p_id:lesson.id}).then(({data:record,error:failure})=>{
      if(!record||failure){setError(failure?errMsg(failure):'Materi tidak ditemukan.');setSheet((s)=>s?.type==='loading'&&s.item.id===lesson.id?null:s);return;}
      setSheet((s)=>s?.type==='loading'&&s.item.id===lesson.id?{type:'lesson',item:record}:s);
    },()=>{setError('Materi belum dapat dimuat.');setSheet((s)=>s?.type==='loading'&&s.item.id===lesson.id?null:s);});
  };
  const nextPosition=(rows)=>Math.min(999,1+Math.max(0,...rows.map((r)=>Number(r.position)||0)));
  const addLesson=(chapter_id='')=>edit('lesson',{program_id:program.id,chapter_id,position:nextPosition(lessons.filter((l)=>(l.chapter_id||'')===chapter_id))});
  const lessonRow=(lesson)=><li key={lesson.id} className={styles.lesson}>
    <NavIcon name="/dokumen" size={16}/><div><b>{lesson.position}. {lesson.title}</b><small>{lesson.kind} · {lesson.state}</small></div>
    {writable&&<button className="sm" type="button" disabled={sheet?.type==='loading'} onClick={()=>openLesson(lesson)} aria-label={'Ubah materi '+lesson.title}>Ubah</button>}
  </li>;
  return <section className={styles.panel} aria-label={title[view]}>
    <header className={styles.header}><div><NavIcon name={icon[view]} size={21}/><h3>{title[view]}</h3></div>
      {visible&&!blocked&&<Link href={view==='packages'?route+'?tab=paket':route}>Buka halaman lengkap <NavIcon name="next" size={13}/></Link>}
    </header>
    {(!visible||blocked)?<p className="muted">{educationModuleOff(tenant,route)||blocked?'Modul terkait sedang nonaktif. Data tetap tersimpan.':'Anda tidak memiliki akses ke bagian ini.'}</p>
      :!result?<Loading rows={2}/>
      :result.error?<div className="notice bad" role="alert">{errMsg(result.error)} <button className="sm" type="button" onClick={reload}>Coba lagi</button></div>
      :<>
        {error&&<p className="notice bad" role="alert">{error}</p>}
        {view==='programs'&&<>
          {programs.length?<ul className={styles.rows}>{programs.map((p)=><li key={p.id}>
            <div><b>{p.name}</b><small>{[p.level,p.sessions+' '+unit,p.minutes+' menit/'+unit].filter(Boolean).join(' · ')}</small></div>
            <span className={styles.status} data-on={p.active}>{p.active?'Aktif':'Nonaktif'}</span>
            {writable&&<button className="sm" type="button" onClick={()=>edit('program',p)} aria-label={'Ubah program '+p.name}>Ubah</button>}
          </li>)}</ul>:<p className="muted">Belum ada program pendidikan.</p>}
          {writable&&<button type="button" className={styles.add} onClick={()=>edit('program',null)}>+ Tambah Program</button>}
        </>}
        {view!=='programs'&&!programs.length&&<p className="muted">Buat program terlebih dahulu dari tab Program.</p>}
        {view!=='programs'&&!!programs.length&&<Field label="Program"><select value={view==='packages'?chosen:program?.id||''} onChange={(e)=>setChosen(e.target.value)}>
          {view==='packages'&&<option value="">Semua program</option>}{programs.map((p)=><option value={p.id} key={p.id}>{p.name}</option>)}
        </select></Field>}
        {view==='packages'&&programs.length>0&&<>
          {selectedPackages.length?<ul className={styles.rows}>{selectedPackages.map((p)=><li key={p.id}>
            <div><b>{p.name}</b><small>{programs.find((x)=>x.id===p.program_id)?.name} · {p.sessions} {unit} · {p.valid_days} hari</small></div>
            <span><b>{rp(p.effective_price??p.price)}</b><small className={styles.status} data-on={p.active}>{p.active?'Aktif':'Nonaktif'}</small></span>
            {writable&&<button className="sm" type="button" onClick={()=>edit('package',p)} aria-label={'Ubah paket '+p.name}>Ubah</button>}
          </li>)}</ul>:<p className="muted">Belum ada paket untuk pilihan ini.</p>}
          {writable&&<button type="button" className={styles.add} onClick={()=>edit('package',chosen?{program_id:chosen}:{})}>+ Tambah Paket</button>}
        </>}
        {view==='curriculum'&&program&&<>
          {chapters.map((ch,index)=><details key={ch.id} className={styles.chapter} open={index===0?true:undefined}>
            <summary><NavIcon name="/buku-besar" size={17}/><b>{ch.position}. {ch.title}</b>{ch.level&&<small>{ch.level}</small>}<span>⌄</span></summary>
            <div className={styles.chapterBody}>
              {ch.outcome&&<p className="muted">{ch.outcome}</p>}
              {lessons.some((l)=>l.chapter_id===ch.id)?<ul>{lessons.filter((l)=>l.chapter_id===ch.id).map(lessonRow)}</ul>:<p className="muted">Belum ada materi di bab ini.</p>}
              {writable&&<div className={styles.actions}>
                <button type="button" className="sm" onClick={()=>edit('chapter',ch)}>Ubah bab</button>
                <button type="button" className="sm" onClick={()=>addLesson(ch.id)}>+ Materi</button>
              </div>}
            </div>
          </details>)}
          {lessons.some((l)=>!l.chapter_id)&&<details className={styles.chapter}><summary><NavIcon name="/dokumen" size={17}/><b>Materi tanpa bab</b><span>⌄</span></summary>
            <div className={styles.chapterBody}><ul>{lessons.filter((l)=>!l.chapter_id).map(lessonRow)}</ul></div></details>}
          {!chapters.length&&!lessons.length&&<p className="muted">Kurikulum program ini belum memiliki bab atau materi.</p>}
          {writable&&<div className={styles.actions}>
            <button type="button" className={styles.add} onClick={()=>edit('chapter',{program_id:program.id,position:nextPosition(chapters)})}>+ Tambah Level / Bab</button>
            <button type="button" className={styles.add} onClick={()=>addLesson()}>+ Tambah Materi</button>
          </div>}
        </>}
        {view==='graduation'&&program&&<>
          {rule?<EducationFacts items={[
            ['Kehadiran minimum',rule.minimum_attendance+'%'],['Nilai minimum',rule.minimum_score+'%'],
            ['Materi selesai minimum',rule.minimum_materials],['Tugas dikirim minimum',rule.minimum_tasks],
            ['Indikator tercapai minimum',rule.minimum_competency+'%'],['Sertifikat',rule.certificate_enabled?'Aktif':'Nonaktif'],
            ['Jenis sertifikat',rule.kind],['Penandatangan',rule.signer||null],
          ]}/>:<p className="muted">Belum ada kriteria kelulusan untuk program ini.</p>}
          {writable&&<button type="button" className={styles.add} onClick={showRule}>{rule?'Ubah Template & Kriteria':'+ Atur Template & Kriteria'}</button>}
        </>}
        {sheet?.type==='loading'&&<p className="muted" role="status">Memuat isi materi…</p>}
        {writable&&sheet?.type==='program'&&<ProgramForm kosId={kosId} program={sheet.item} onClose={()=>setSheet(null)} onSaved={saved}/>}
        {writable&&sheet?.type==='package'&&<PackageForm kosId={kosId} item={sheet.item} programs={programs} onClose={()=>setSheet(null)} onSaved={saved}/>}
        {writable&&sheet?.type==='chapter'&&<ChapterForm initial={sheet.item} programs={programs} onClose={()=>setSheet(null)} onSave={saved}/>}
        {writable&&sheet?.type==='lesson'&&<LessonForm initial={sheet.item} catalog={data} permittedKinds={materialKinds} onClose={()=>setSheet(null)} onSave={saved}/>}
        {writable&&sheet?.type==='rule'&&program&&<RuleForm program={program} initial={sheet.item} onClose={()=>setSheet(null)} onSave={saved}/>}
      </>}
  </section>;
}
