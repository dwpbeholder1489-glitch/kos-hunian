'use client';
import { BackLink } from '@/components/NavigationBack';
import {useEffect,useState} from 'react';
import Link from 'next/link';
import {useSearchParams} from 'next/navigation';
import {useKos} from '@/components/KosProvider';
import {educationFeatureEnabled} from '@/lib/education-settings.mjs';
import NavIcon from '@/components/NavIcon';
import Lampiran from '@/components/Lampiran';
import {ModulePage,ModuleHero,ModuleActions} from '@/components/ModulePage';
import {EducationPanel,EducationTabs,EducationSteps,EducationFacts,EducationStats} from '@/components/Education';
import {Empty,Field,Loading,Sheet,toast} from '@/components/ui';
import {errMsg,tglTs} from '@/lib/format';
import {supabase} from '@/lib/supabase';
import {LearningContent} from '@/components/ParticipantMaterials';
import styles from './Materials.module.css';

const base='/catatan/materi_tugas';
const kinds=['Video','PDF','Gambar','Teks','Presentasi','Panduan Praktik','Tugas','Ujian'];
const iconOf={Video:'play',PDF:'/dokumen',Gambar:'/media',Teks:'/buku-besar',Presentasi:'/catatan','Panduan Praktik':'/layanan',Tugas:'/persetujuan',Ujian:'/persetujuan'};
const modes=[['all','Semua'],['program','Kurikulum'],['lesson','Materi'],['tasks','Tugas & Ujian'],['draft','Draf']];
const local=(v)=>v?new Date(Date.parse(v)+7*3600000).toISOString().slice(0,16):'';
const assessment=(lesson)=>['Tugas','Ujian'].includes(lesson.kind);
const blank={program_id:'',chapter_id:'',session_id:'',package_id:'',class_id:'',title:'',kind:'Teks',description:'',body:'',resource_url:'',instructor:'',position:1,access:'Peserta',published_at:''};
const line=(id)=>base+'?buka='+encodeURIComponent(id);

function State({state}) {
  return <span className={'chip '+(state==='Terbit'?'good':state==='Terjadwal'?'info':'void')}>{state}</span>;
}
function LessonRow({item,onOpen}) {
  return <button type="button" className={styles.item} onClick={()=>onOpen(item.id)}>
    <span className={styles.icon}><NavIcon name={iconOf[item.kind]} size={21}/></span>
    <span><b>{item.position}. {item.title}</b><small>{item.kind}{item.instructor?' · '+item.instructor:''} · {item.completed} {assessment(item)?'dikirim':'selesai'}</small></span>
    <State state={item.state}/><NavIcon name="next" size={14}/>
  </button>;
}

export default function Materials() {
  const {kosId,kos,ver,bump}=useKos();
  const materialsOn=educationFeatureEnabled(kos?.edu_settings,'materials');
  const assignmentsOn=educationFeatureEnabled(kos?.edu_settings,'assignments');
  const allowedModes=modes.filter(([key])=>(key!=='tasks'||assignmentsOn)&&(!['program','lesson'].includes(key)||materialsOn));
  const availableKind=(kind)=>assessment({kind})?assignmentsOn:materialsOn;
  const search=useSearchParams();
  const qp=search.get('program')||'', ql=search.get('buka'), qs=search.get('sesi')||'', qi=search.get('pengajar')||'';
  const qn=search.get('baru'), qt=search.get('tab');
  const [program,setProgram]=useState(qp);
  const [mode,setMode]=useState(qt==='tugas'?'tasks':qp?'program':'all');
  const [sheet,setSheet]=useState(null);
  const [result,setResult]=useState(null);
  const [q,setQ]=useState('');
  const [author,setAuthor]=useState(qi);
  useEffect(()=>{
    setProgram(qp);setAuthor(qi);setMode(qt==='tugas'&&assignmentsOn?'tasks':qp&&!qs&&materialsOn?'program':'all');
    setSheet(ql?{type:'detail',id:ql}:qn?{type:'edit',item:{program_id:qp,session_id:qs,kind:(!materialsOn||qt==='tugas'&&assignmentsOn)?'Tugas':'Teks'}}:null);
  },[qp,ql,qn,qt,qs,qi,materialsOn,assignmentsOn]);
  useEffect(()=>{
    let current=true;
    if(kosId) supabase.rpc('edu_material_catalog',{p_kos:kosId}).then((r)=>{if(current)setResult(r);});
    return ()=>{current=false;};
  },[kosId,ver]);
  if(result?.error) return <div className="notice bad" role="alert">{errMsg(result.error)}</div>;
  if(!result?.data)return <Loading/>;
  const data=result.data;
  const needle=q.trim().toLowerCase();
  const tally=data.lessons.filter((l)=>availableKind(l.kind));
  const includes=(...list)=>list.some((v)=>String(v||'').toLowerCase().includes(needle));
  const filtered=tally.filter((l)=>(!program||l.program_id===program)&&(!qs||l.session_id===qs)&&(!author||l.instructor===author)
    &&(mode!=='draft'||l.state==='Draf')&&(mode!=='tasks'||assessment(l))&&(mode!=='lesson'||!assessment(l))
    &&includes(l.title,l.description,data.programs.find((p)=>p.id===l.program_id)?.name,data.chapters.find((c)=>c.id===l.chapter_id)?.title));
  const programs=data.programs.filter((p)=>(!program||p.id===program)&&(!needle||includes(p.name)||filtered.some((l)=>l.program_id===p.id)
    ||data.chapters.some((c)=>c.program_id===p.id&&includes(c.title))));
  const open=(id)=>setSheet({type:'detail',id});
  const add=(p=program,c='')=>setSheet({type:'edit',item:{program_id:p,chapter_id:c,session_id:qs,instructor:author,kind:(!materialsOn||mode==='tasks')?'Tugas':'Teks'}});
  const close=()=>setSheet(null);
  const selectProgram=(id)=>{setProgram(id);setMode('program');};
  return <ModulePage>
    <ModuleHero title="Materi Pelatihan" desc="Kelola kurikulum, panduan praktik, tugas, dan sumber belajar peserta." art="media" help="materi-pendidikan"/>
    <ModuleActions items={[
      {key:'add',label:(!materialsOn||mode==='tasks')?'Tambah Tugas / Ujian':'Tambah Materi',icon:'plus',primary:true,onClick:()=>add()},
      materialsOn&&{key:'chapter',label:'Tambah Bab',icon:'/buku-besar',onClick:()=>setSheet({type:'chapter',item:{program_id:program}})},
      materialsOn&&assignmentsOn&&{key:'old',label:'Catatan Materi Lama',icon:'/catatan',href:base+'?lama=1'},
    ]}/>
    <EducationStats items={[
      ['Program',data.programs.length,'/layanan','green'],['Materi',tally.length,'/buku-besar','blue'],['Video',tally.filter((a)=>a.kind==='Video').length,'play','purple'],
      ['Terbit',tally.filter((a)=>a.state==='Terbit').length,'/persetujuan','green'],['Draf',tally.filter((a)=>a.state==='Draf').length,'/catatan','gold'],
    ]}/>
    <EducationTabs tabs={allowedModes} active={mode} onChange={setMode}/>
    <div className={styles.filters}>
      <Field label="Cari materi atau bab"><input type="search" value={q} onChange={(e)=>setQ(e.target.value)}/></Field>
      <Field label="Program"><select value={program} onChange={(e)=>setProgram(e.target.value)}><option value="">Semua program</option>
        {data.programs.map((p)=><option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
      <Field label="Pengajar"><select value={author} onChange={(e)=>setAuthor(e.target.value)}><option value="">Semua pengajar</option>
        {[...new Set([...data.instructors,...tally.map((l)=>l.instructor),author])].filter(Boolean).sort().map((name)=><option key={name}>{name}</option>)}</select></Field>
    </div>
    {qs&&<BackLink href={'/catatan/sesi?buka='+qs}>← Kembali ke sesi</BackLink>}
    {materialsOn&&(mode==='program'||(mode==='all'&&!program&&!qs&&!needle&&!author))?<div className={styles.grid}>
      {!programs.length&&<Empty title="Belum ada program yang sesuai"><Link href="/program-paket">Buka Program & Paket</Link></Empty>}
      {programs.map((p)=>{
        const lessons=filtered.filter((l)=>l.program_id===p.id);
        const chapters=data.chapters.filter((c)=>c.program_id===p.id);
        return <EducationPanel key={p.id} title={p.name} icon="/layanan">
          <div className={styles.ribbon} data-swim={/renang|swim/i.test(p.name)||undefined}>
            <span>{p.sessions||'—'} sesi · {chapters.length} bab · {lessons.length} materi</span>
            <Link href={'/program-paket?buka='+p.id}>Detail Program & Paket</Link>
          </div>
          {mode==='all'?<button type="button" onClick={()=>selectProgram(p.id)}>Buka Kurikulum</button>:<>
            {p.outcome&&<p>{p.outcome}</p>}
            {chapters.map((c)=><details className={styles.chapter} key={c.id} open={Boolean(program||needle)||undefined}>
              <summary><b>{c.position}. {c.title}</b><small>{c.level?c.level+' · ':''}{lessons.filter((l)=>l.chapter_id===c.id).length} materi</small></summary>
              <EducationFacts items={[[ 'Target kompetensi',c.outcome||null],['Prasyarat',c.prerequisite||null]]}/>
              {lessons.filter((l)=>l.chapter_id===c.id).map((l)=><LessonRow key={l.id} item={l} onOpen={open}/>)}
              <div className={styles.actions}><button className="sm" type="button" onClick={()=>setSheet({type:'chapter',item:c})}>Ubah Bab</button>
                <button className="sm" type="button" onClick={()=>add(p.id,c.id)}>+ Materi</button></div>
            </details>)}
            {lessons.filter((l)=>!l.chapter_id).map((l)=><LessonRow key={l.id} item={l} onOpen={open}/>)}
            {!chapters.length&&<p className="muted">Belum ada bab terstruktur.</p>}
            <div className={styles.actions}><button type="button" onClick={()=>setSheet({type:'chapter',item:{program_id:p.id}})}>+ Bab</button>
              <button type="button" onClick={()=>add(p.id)}>+ Materi</button></div>
          </>}
        </EducationPanel>;
      })}
    </div>:<EducationPanel title={mode==='tasks'?'Tugas & Ujian':'Daftar Materi'} icon="/buku-besar">
      {filtered.map((l)=><LessonRow key={l.id} item={l} onOpen={open}/>)}
      {!filtered.length&&<Empty title="Belum ada materi yang cocok" text="Ubah filter pencarian atau tambahkan materi untuk program ini."/>}
    </EducationPanel>}
    {materialsOn&&sheet?.type==='chapter'&&<ChapterForm key={sheet.item.id||'new'} initial={sheet.item} programs={data.programs} onClose={close}
      onSave={(id)=>{selectProgram(id);close();bump();}}/>}
    {sheet?.type==='edit'&&availableKind(sheet.item.kind)&&<LessonForm permittedKinds={kinds.filter(availableKind)} key={sheet.item.id||'new'} initial={sheet.item} catalog={data} onClose={close} onSave={(id)=>{open(id);bump();}}/>}
    {sheet?.type==='detail'&&!tally.some((l)=>l.id===sheet.id)&&<div className="notice" role="status">Materi tidak tersedia atau modulnya dinonaktifkan.</div>}
    {sheet?.type==='detail'&&tally.some((l)=>l.id===sheet.id)&&<LessonDetail key={sheet.id} id={sheet.id} catalog={data} initialTab={search.has('progres')?'progress':'content'} onClose={close} onEdit={(item)=>setSheet({type:'edit',item})}/>}
  </ModulePage>;
}

export function ChapterForm({initial,programs,onClose,onSave}) {
  const {kosId}=useKos();
  const [data,setData]=useState({program_id:'',title:'',level:'',position:1,outcome:'',prerequisite:'',...initial});
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const change=(name,value)=>setData((p)=>({...p,[name]:value}));
  const input=(k,label,props)=><Field label={label}><input {...props} value={data[k]} onChange={(e)=>change(k,e.target.value)}/></Field>;
  return <Sheet screen title={initial.id?'Ubah Bab Kurikulum':'Tambah Bab Kurikulum'} onClose={onClose}>
    <form className={styles.screen} onSubmit={async(e)=>{
      e.preventDefault();if(busy)return;setBusy(true);setError('');
      const {error}=await supabase.rpc('edu_chapter_save',{p_kos:kosId,p_id:initial.id||null,p:data});
      setBusy(false);if(error)return setError(errMsg(error));onSave(data.program_id);
    }}>
      <Field label="Program"><select value={data.program_id} disabled={Boolean(initial.id)} required onChange={(e)=>change('program_id',e.target.value)}>
        <option value="">Pilih program</option>{programs.map((p)=><option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
      {input('title','Judul bab',{required:true,maxLength:120})}
      <div className={styles.filters}>{input('level','Tingkatan',{maxLength:80})}{input('position','Urutan bab',{required:true,type:'number',min:1,max:999})}</div>
      {[['outcome','Target kompetensi'],['prerequisite','Prasyarat']].map(([k,label])=><Field key={k} label={label}>
        <textarea rows={3} maxLength={2000} value={data[k]} onChange={(e)=>change(k,e.target.value)}/></Field>)}
      {error&&<div className="notice bad" role="alert">{error}</div>}
      <button type="submit" className="primary" disabled={busy}>Simpan Bab</button>
    </form>
  </Sheet>;
}

export function LessonForm({initial,catalog,onClose,onSave,permittedKinds=kinds}) {
  const {kosId,bump}=useKos();
  const [id,setId]=useState(initial.id||null);
  const [data,setData]=useState({...blank,...Object.fromEntries(Object.entries(initial).filter(([,v])=>v!=null))});
  const [mode,setMode]=useState(initial.published_at?Date.parse(initial.published_at)>Date.now()?'scheduled':'now':'draft');
  const [release,setRelease]=useState(local(initial.published_at));
  const [step,setStep]=useState(0);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const update=(key,value)=>setData((prev)=>({...prev,[key]:value,...(key==='program_id'?{chapter_id:'',session_id:'',package_id:'',class_id:''}:key==='class_id'?{session_id:''}:{})}));
  const input=(key,label,props)=><Field label={label}><input {...props} value={data[key]} onChange={(e)=>update(key,e.target.value)}/></Field>;
  const select=(key,label,items,placeholder,required=false)=><Field label={label}><select required={required} value={data[key]} onChange={(e)=>update(key,e.target.value)}>
    <option value="">{placeholder}</option>{items.map((p)=><option value={p.id} key={p.id}>{p.name||p.title}</option>)}</select></Field>;
  const save=async(draftOnly)=>{
    if(busy)return;
    if(!data.title.trim())return setError('Isi judul materi.');
    if(!permittedKinds.includes(data.kind))return setError('Jenis materi ini dinonaktifkan.');
    setBusy(true);setError('');
    const publish=mode==='draft'||draftOnly?'':mode==='scheduled'?release+':00+07:00':initial.published_at&&Date.parse(initial.published_at)<=Date.now()?initial.published_at:new Date().toISOString();
    const {data:saved,error}=await supabase.rpc('edu_lesson_save',{p_kos:kosId,p_id:id,p:{...data,published_at:publish}});
    setBusy(false);
    if(error)return setError(errMsg(error));
    setId(saved);
    if(draftOnly){bump();toast('Draf disimpan. Lampiran bisa diunggah.');}
    else {toast('Materi tersimpan');onSave(saved);}
  };
  const forProgram=(items)=>items.filter((x)=>x.program_id===data.program_id);
  return <Sheet screen title={initial.id?'Ubah Materi':'Tambah Materi'} onClose={onClose} footer={<div className={styles.actions}>
    {step>0&&<button type="button" disabled={busy} onClick={()=>setStep(step-1)}>Kembali</button>}
    <button className="primary" type="submit" form="education-lesson" disabled={busy}>{busy?'Menyimpan…':step<2?'Lanjutkan →':'Simpan Materi'}</button>
  </div>}>
    <form id="education-lesson" className={styles.screen} onSubmit={(e)=>{e.preventDefault();if(step<2)setStep(step+1);else save(false);}}>
      <EducationSteps labels={['Informasi','Konten','Pengaturan']} step={step}/>
      {step===0&&<EducationPanel title="Informasi Materi" icon="/buku-besar">
        {select('program_id','Program',catalog.programs,'Pilih program',true)}
        {select('chapter_id','Bab / Modul',forProgram(catalog.chapters),'Tanpa bab')}
        {input('title','Judul materi',{required:true,maxLength:120})}
        <Field label="Jenis materi"><select value={data.kind} onChange={(e)=>update('kind',e.target.value)}>{permittedKinds.map((k)=><option key={k}>{k}</option>)}</select></Field>
        <Field label="Deskripsi singkat"><textarea rows={3} maxLength={1000} value={data.description} onChange={(e)=>update('description',e.target.value)}/></Field>
      </EducationPanel>}
      {step===1&&<EducationPanel title="Konten & Sumber Belajar" icon="/media">
        <Field label={assessment(data)?'Instruksi dan soal':'Isi materi / langkah praktik'}><textarea rows={8} maxLength={20000} value={data.body} onChange={(e)=>update('body',e.target.value)}/></Field>
        {input('resource_url','Tautan HTTPS (video, presentasi, atau sumber lain)',{type:'url',pattern:'https://.+',maxLength:2000,placeholder:'https://…'})}
        {!id&&<button className="sm" type="button" disabled={busy} onClick={()=>save(true)}>Simpan Draf untuk Unggah</button>}
      </EducationPanel>}
      {step===2&&<>
        <EducationPanel title="Pengaturan Akses" icon="/pengaturan">
          <Field label="Akses"><select value={data.access} onChange={(e)=>update('access',e.target.value)}><option value="Peserta">Tim & peserta yang berhak</option><option value="Tim">Tim saja</option></select></Field>
          {select('package_id','Pembatasan paket',forProgram(catalog.packages),'Semua paket program')}
          {select('class_id','Pembatasan kelas',forProgram(catalog.classes),'Semua kelas program')}
          {select('session_id','Sesi terkait',forProgram(catalog.sessions).filter((s)=>!data.class_id||s.class_id===data.class_id).map((s)=>({...s,name:s.name+' · '+tglTs(s.start_at)})),'Tanpa sesi khusus')}
          {input('instructor','Pengajar',{list:'material-instructors',maxLength:120})}
          <datalist id="material-instructors">{catalog.instructors.map((name)=><option key={name} value={name}/>)}</datalist>
          {input('position','Urutan materi',{type:'number',min:1,max:999,required:true})}
        </EducationPanel>
        <EducationPanel title="Publikasi" icon="/jadwal">
          <Field label="Waktu publikasi"><select value={mode} onChange={(e)=>setMode(e.target.value)}><option value="draft">Simpan sebagai draf</option><option value="now">Terbit sekarang</option><option value="scheduled">Jadwalkan</option></select></Field>
          {mode==='scheduled'&&<Field label="Tanggal & jam terbit (WIB)"><input type="datetime-local" required value={release} onChange={(e)=>setRelease(e.target.value)}/></Field>}
        </EducationPanel>
      </>}
      {error&&<div className="notice bad" role="alert">{error}</div>}
    </form>
    {step===1&&id&&<Lampiran entity="edu_lesson" id={id} title="Dokumen & Gambar Materi"/>}
  </Sheet>;
}

function LessonDetail({id,catalog,initialTab,onClose,onEdit}) {
  const {kosId,ver,bump}=useKos();
  const [response,setResponse]=useState(null);
  const [tab,setTab]=useState(initialTab);
  useEffect(()=>{
    let current=true;
    supabase.rpc('edu_lesson_detail',{p_kos:kosId,p_id:id}).then((r)=>{if(current)setResponse(r);});
    return ()=>{current=false;};
  },[kosId,id,ver]);
  const l=response?.data;
  const program=catalog.programs.find((p)=>p.id===l?.program_id);
  const chapter=catalog.chapters.find((c)=>c.id===l?.chapter_id);
  const session=catalog.sessions.find((s)=>s.id===l?.session_id);
  return <Sheet screen title="Detail Materi" onClose={onClose}
    headerActions={l&&<button type="button" className="sm ghost" onClick={()=>onEdit(l)}>Ubah</button>}>
    <div className={styles.screen}>
      {!response?<Loading/>:response.error?<div className="notice bad" role="alert">{errMsg(response.error)}</div>:!l?
        <Empty title="Materi tidak ditemukan"><Link href={base+'?lama=1&buka='+encodeURIComponent(id)}>Cari di Catatan Materi Lama</Link></Empty>:<>
        <div className={styles.ribbon} data-swim={/renang|swim/i.test(program?.name||'')||undefined}>
          <span className={styles.icon}><NavIcon name={iconOf[l.kind]} size={24}/></span><div><h2>{l.title}</h2><small>{[program?.name,chapter?.title,l.kind].filter(Boolean).join(' · ')}</small></div>
        </div>
        <EducationTabs tabs={[[ 'content','Konten'],['progress','Progres Peserta']]} active={tab} onChange={setTab}/>
        {tab==='content'?<>
          <EducationPanel title="Materi & Panduan" icon="/buku-besar"><LearningContent item={l}/></EducationPanel>
          <Lampiran entity="edu_lesson" id={id} title="Dokumen & Gambar Materi"/>
          <EducationPanel title="Akses & Publikasi" icon="/jadwal"><EducationFacts items={[
            ['Akses',l.access],['Publikasi',l.published_at?tglTs(l.published_at):'Draf'],['Pengajar',l.instructor||null],
            ['Sesi terkait',l.session_id&&<Link href={'/catatan/sesi?buka='+l.session_id}>{session?.name||'Buka sesi'}</Link>],
            ['Paket',catalog.packages.find((p)=>p.id===l.package_id)?.name],['Kelas',catalog.classes.find((p)=>p.id===l.class_id)?.name],
          ]}/></EducationPanel>
        </>:<EducationPanel title={assessment(l)?'Jawaban & Penilaian':'Materi Diselesaikan Peserta'} icon="/analisis">
          {l.progress.map((p)=><ProgressRow key={p.participant_id} item={p} lesson={l} onSave={bump}/>)}
          {!l.progress.length&&<p className="muted">Belum ada progres tercatat dari Portal Peserta.</p>}
        </EducationPanel>}
      </>}
    </div>
  </Sheet>;
}

function ProgressRow({item,lesson,onSave}) {
  const {kosId}=useKos();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  return <div className={styles.progress}>
    <div className={styles.actions}><b>{item.name}</b><span className="small muted">{tglTs(item.completed_at)}</span>
      <Link href={'/catatan/evaluasi?peserta='+item.participant_id}>Evaluasi & Progres</Link>
      <Link href={'/catatan/evaluasi?'+new URLSearchParams({baru:'1',peserta:item.participant_id,program:lesson.program_id,materi:lesson.id})}>Buat Evaluasi Kompetensi</Link></div>
    {item.answer&&<><p className={styles.text}>{item.answer}</p>
      <form className={styles.screen} onSubmit={async(e)=>{
        e.preventDefault();if(busy)return;
        const data=new FormData(e.currentTarget);
        setBusy(true);setError('');
        const {error}=await supabase.rpc('edu_material_review',{p_kos:kosId,p_lesson:lesson.id,p_person:item.participant_id,
          p_score:Number(data.get('score')),p_feedback:data.get('feedback'),p_record_evaluation:data.has('evaluation')});
        setBusy(false);
        if(error)return setError(errMsg(error));
        toast('Nilai tersimpan');onSave();
      }}>
        <Field label={'Nilai '+item.name}><input name="score" required type="number" min="0" max="100" defaultValue={item.score??''}/></Field>
        <Field label="Umpan balik"><textarea name="feedback" rows={2} maxLength={2000} defaultValue={item.feedback||''}/></Field>
        <label className="row"><input type="checkbox" name="evaluation" defaultChecked={!!item.evaluation_id} disabled={!!item.evaluation_id}/> Catat nilai ke Evaluasi & Progres</label>
        {error&&<div className="notice bad" role="alert">{error}</div>}
        <button className="sm primary" type="submit" disabled={busy}>Simpan Nilai</button>
      </form></>}
  </div>;
}
