'use client';
import {useEffect,useState} from 'react';
import Link from 'next/link';
import {useSearchParams} from 'next/navigation';
import {useKos} from '@/components/KosProvider';
import NavIcon from '@/components/NavIcon';
import {ModulePage,ModuleHero,ModuleActions,ModuleNote} from '@/components/ModulePage';
import {EducationPanel,EducationFacts,EducationStats,EducationTabs,EducationSteps} from '@/components/Education';
import {Empty,Field,Loading,Sheet,toast} from '@/components/ui';
import {supabase} from '@/lib/supabase';
import {angka,errMsg,tgl,today} from '@/lib/format';
import {ParticipantAvatar} from '../ParticipantViews';
import styles from './Evaluation.module.css';

const path='/catatan/evaluasi';
const methods=['Angka','Huruf','Persentase','Rubrik','Checklist','Lulus/Tidak Lulus'];
const kinds=['Teori','Praktik','Kombinasi','Tugas','Proyek'];
const grade={A:100,B:85,C:70,D:55,E:40};
const display=(v)=>v==null?'—':angka(v)+'%';
const tabs=[['summary','Ringkasan'],['results','Penilaian'],['progress','Progres'],['competency','Kompetensi']];
const indicator={label:'',aspect:'Umum',method:'Persentase',max:100,weight:100,target:75,value:'',descriptor:'',note:''};
const blank={program_id:'',participant_id:'',lesson_id:'',title:'',kind:'Kombinasi',assessment_on:'',assessor:'',objective:'',strengths:'',improvement:'',recommendation:'',target:75,published:false};
const mean=(list)=>list.length?Math.round(list.reduce((t,v)=>t+Number(v),0)/list.length*100)/100:null;
function normalized(i) {
  if(i.value==null||i.value==='')return null;
  if(i.method==='Huruf')return grade[i.value];
  if(i.method==='Checklist')return i.value==='Ya'?100:0;
  if(i.method==='Lulus/Tidak Lulus')return i.value==='Lulus'?100:0;
  return Number(i.value)*100/(i.method==='Persentase'?100:Number(i.max));
}
function Meter({value,label}) {
  return <div className={styles.meter}><progress value={Number(value)||0} max={100} aria-label={label}/><b>{display(value)}</b></div>;
}
function Trend({points}) {
  const data=points.filter((p)=>p.value!=null).slice(-12);
  if(!data.length)return <p className="muted">Belum ada hasil yang dapat digrafikkan.</p>;
  const width=420,height=150;
  const coords=data.map((p,i)=>({x:33+i*(width-48)/Math.max(1,data.length-1),y:height-18-Number(p.value)*1.16}));
  return <>
    <svg className={styles.chart} viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Grafik nilai evaluasi 0 sampai 100 persen">
      {[0,25,50,75,100].map((n)=><g key={n}><line x1="31" x2="408" y1={height-18-n*1.16} y2={height-18-n*1.16} stroke="currentColor" opacity=".15"/>
        <text x="25" y={height-14-n*1.16} textAnchor="end" fontSize="10" fill="currentColor">{n}</text></g>)}
      <polyline points={coords.map(({x,y})=>x+','+y).join(' ')} fill="none" stroke="#137c45" strokeWidth="3"/>
      {coords.map(({x,y},i)=><circle key={i} cx={x} cy={y} r="4" fill="#137c45"><title>{data[i].label} · {display(data[i].value)}</title></circle>)}
    </svg>
    <div className={styles.chartLabels}>{data.map((p,i)=><span key={i}>{p.label} <b>{display(p.value)}</b></span>)}</div>
  </>;
}
function PersonRow({person,value,onClick}) {
  return <button className={styles.person} type="button" onClick={onClick}><ParticipantAvatar id={person.id} name={person.name}/>
    <span><b>{person.name}</b><small>{person.number}</small></span><Meter value={value} label={'Progres '+person.name}/><NavIcon name="next" size={14}/></button>;
}
function AssessmentRows({rows,people,onOpen}) {
  return <>{rows.map((e)=><button className={styles.record} type="button" key={e.id} onClick={()=>onOpen(e.id)}>
    <span className={styles.icon}><NavIcon name="/analisis" size={20}/></span>
    <span><b>{e.title}</b><small>{[people.find((p)=>p.id===e.participant_id)?.name,tgl(e.assessment_on),e.kind].filter(Boolean).join(' · ')}</small></span>
    <span className={'chip '+(e.score==null?'gold':e.published?'good':'info')}>{e.score==null?'Tertunda':display(e.score)}</span><NavIcon name="next" size={14}/>
  </button>)}{!rows.length&&<Empty title="Belum ada penilaian yang sesuai"/>}</>;
}

export default function Evaluation() {
  const {kosId,ver,bump}=useKos();
  const params=useSearchParams();
  const programQuery=params.get('program')||'';
  const personQuery=params.get('peserta')||'';
  const lessonQuery=params.get('materi')||'';
  const openQuery=params.get('buka');
  const newQuery=params.has('baru');
  const [result,setResult]=useState(null);
  const [program,setProgram]=useState(programQuery);
  const [filter,setFilter]=useState('all');
  const [q,setQ]=useState('');
  const [tab,setTab]=useState('summary');
  const [sheet,setSheet]=useState(null);
  useEffect(()=>{
    setProgram(programQuery);
    setTab(personQuery?'progress':'summary');
    setSheet(openQuery?{type:'detail',id:openQuery}:newQuery?{type:'edit',item:{program_id:programQuery,participant_id:personQuery,lesson_id:lessonQuery}}:null);
  },[programQuery,personQuery,openQuery,newQuery,lessonQuery]);
  useEffect(()=>{
    let current=true;
    if(kosId)supabase.rpc('edu_eval_catalog',{p_kos:kosId}).then((r)=>{if(current)setResult(r);});
    return ()=>{current=false;};
  },[kosId,ver]);
  if(result?.error)return <div className="notice bad" role="alert">{errMsg(result.error)}</div>;
  if(!result?.data)return <Loading/>;
  const data=result.data;
  const query=q.trim().toLowerCase();
  const people=data.people.filter((p)=>(!personQuery||p.id===personQuery)&&(!program||p.programs.includes(program)||data.evaluations.some((e)=>e.participant_id===p.id&&e.program_id===program))
    &&(!query||[p.name,p.number].some((v)=>v?.toLowerCase().includes(query))));
  const peopleIds=new Set(people.map((p)=>p.id));
  const evaluations=data.evaluations.filter((e)=>(!program||e.program_id===program)&&(!personQuery||e.participant_id===personQuery)
    &&(!query||peopleIds.has(e.participant_id)||e.title.toLowerCase().includes(query)));
  const progress=data.progress.filter((e)=>(!program||e.program_id===program)&&peopleIds.has(e.participant_id));
  const scored=evaluations.filter((e)=>e.score!=null);
  const completed=scored.filter((e)=>e.score>=e.target).length;
  const pending=evaluations.filter((e)=>e.score==null);
  const open=(id)=>setSheet({type:'detail',id});
  const add=(item={})=>setSheet({type:'edit',item:{program_id:program,participant_id:personQuery,lesson_id:lessonQuery,...item}});
  const openPerson=(person,preferred='')=>setSheet({type:'person',person,program:preferred||program||
    progress.find((r)=>r.participant_id===person.id)?.program_id||person.programs[0]||data.programs[0]?.id||''});
  const close=()=>setSheet(null);
  const daily=new Map();
  scored.forEach((e)=>daily.set(e.assessment_on,[...(daily.get(e.assessment_on)||[]),e.score]));
  return <ModulePage>
    <ModuleHero title="Evaluasi & Progres" desc="Ukur hasil belajar dan pencapaian kompetensi dari indikator penilaian." art="persetujuan" help="evaluasi-pendidikan"/>
    <ModuleActions items={[
      {key:'new',label:'Buat Evaluasi',icon:'plus',primary:true,onClick:()=>add()},
      {key:'pending',label:'Evaluasi Tertunda',icon:'clock',onClick:()=>{setTab('results');setFilter('pending');}},
      {key:'legacy',label:'Evaluasi Terdahulu',icon:'/catatan',href:path+'?lama=1'+(personQuery?'&peserta='+personQuery:'')},
    ]}/>
    <EducationStats items={[
      ['Evaluasi',evaluations.length,'/persetujuan','green'],['Peserta',people.length,'/penghuni','blue'],['Rata-rata nilai',display(mean(scored.map((e)=>e.score))),'/analisis','gold'],
      ['Progres kompetensi',display(mean(progress.map((e)=>e.metrics.progress))),'/analisis','green'],['Mencapai target',scored.length?completed+'/'+scored.length:'—','/layanan','purple'],
    ]}/>
    <EducationTabs tabs={tabs} active={tab} onChange={(t)=>{setTab(t);setFilter('all');}}/>
    <div className={styles.filters}>
      <Field label="Cari peserta atau evaluasi"><input type="search" value={q} onChange={(e)=>setQ(e.target.value)}/></Field>
      <Field label="Program"><select value={program} onChange={(e)=>setProgram(e.target.value)}><option value="">Semua program</option>{data.programs.map((p)=><option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
      {tab==='results'&&<Field label="Status"><select value={filter} onChange={(e)=>setFilter(e.target.value)}><option value="all">Semua status</option>
        <option value="pending">Tertunda</option><option value="scored">Sudah dinilai</option><option value="published">Terbit</option></select></Field>}
    </div>
    {tab==='summary'&&<div className={styles.grid}>
      <EducationPanel title="Progres Peserta per Program" icon="/analisis">
        {data.programs.filter((p)=>!program||p.id===program).map((p)=>{
          const rows=progress.filter((r)=>r.program_id===p.id);
          return <div className={styles.summaryRow} key={p.id}><button className="sm ghost" type="button" onClick={()=>{setProgram(p.id);setTab('progress');}}>
            <b>{p.name}</b><small>{rows.length} peserta dinilai</small></button><Meter value={mean(rows.map((r)=>r.metrics.progress))} label={p.name}/></div>;
        })}
      </EducationPanel>
      <EducationPanel title="Tren Rata-rata Nilai" icon="/analisis"><Trend points={[...daily].sort(([a],[b])=>a.localeCompare(b)).map(([date,values])=>({label:tgl(date),value:mean(values)}))}/></EducationPanel>
      <EducationPanel title={'Evaluasi Tertunda · '+pending.length} icon="/jadwal"><AssessmentRows rows={pending.slice(0,6)} people={data.people} onOpen={open}/></EducationPanel>
      <EducationPanel title="Peserta yang Membutuhkan Perhatian" icon="/penghuni">
        {progress.filter((p)=>p.metrics.achieved<p.metrics.total).slice(0,8).map((p)=>{
          const person=data.people.find((r)=>r.id===p.participant_id);
          return person&&<PersonRow key={person.id+p.program_id} person={person} value={p.metrics.progress} onClick={()=>openPerson(person,p.program_id)}/>;
        })}
        {!progress.some((p)=>p.metrics.achieved<p.metrics.total)&&<p>Belum ada indikator di bawah target.</p>}
      </EducationPanel>
    </div>}
    {tab==='results'&&<EducationPanel title="Daftar Penilaian" icon="/persetujuan"><AssessmentRows
      rows={evaluations.filter((e)=>filter==='all'||filter==='pending'&&e.score==null||filter==='scored'&&e.score!=null||filter==='published'&&e.published)}
      people={data.people} onOpen={open}/></EducationPanel>}
    {tab==='progress'&&<EducationPanel title="Progres Peserta" icon="/penghuni">
      {people.map((p)=><PersonRow key={p.id} person={p} value={mean(progress.filter((e)=>e.participant_id===p.id).map((e)=>e.metrics.progress))} onClick={()=>openPerson(p)}/>)}
      {!people.length&&<Empty title="Belum ada peserta yang sesuai"/>}
      <ModuleNote>Progres memakai nilai terbaru dari setiap indikator dalam program, dikalikan bobotnya. Kehadiran dan materi ditampilkan sebagai bukti belajar.</ModuleNote>
    </EducationPanel>}
    {tab==='competency'&&<EducationPanel title="Pencapaian Kompetensi" icon="/layanan">
      {progress.map((p)=>{
        const person=data.people.find((r)=>r.id===p.participant_id);
        return person&&<div key={p.participant_id+p.program_id} className={styles.summaryRow}>
          <button type="button" className="sm ghost" onClick={()=>openPerson(person,p.program_id)}>{person.name} · {data.programs.find((x)=>x.id===p.program_id)?.name}</button>
          <b>{p.metrics.achieved}/{p.metrics.total} indikator tercapai</b></div>;
      })}
      {!progress.length&&<p>Belum ada indikator yang dinilai.</p>}
    </EducationPanel>}
    {sheet?.type==='edit'&&<EvalForm key={sheet.item.id||'new'} initial={sheet.item} catalog={data} onClose={close} onSave={(id)=>{open(id);bump();}}/>}
    {sheet?.type==='detail'&&<EvalDetail key={sheet.id} id={sheet.id} catalog={data} onClose={close} onEdit={(item)=>setSheet({type:'edit',item})} onPerson={openPerson}/>}
    {sheet?.type==='person'&&<History key={sheet.person.id+sheet.program} person={sheet.person} initial={sheet.program} catalog={data} onOpen={open} onClose={close} onAdd={add}/>}
  </ModulePage>;
}

function EvalForm({initial,catalog,onClose,onSave}) {
  const {kosId}=useKos();
  const [data,setData]=useState({...blank,assessment_on:today(),...initial,lesson_id:initial.lesson_id||''});
  const [items,setItems]=useState(initial.indicators||[indicator]);
  const [klass,setKlass]=useState('');
  const [step,setStep]=useState(0);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const change=(k,v)=>{
    if(k==='program_id')setKlass('');
    setData((prev)=>({...prev,[k]:v,...(k==='program_id'?{lesson_id:''}:{})}));
  };
  const changeItem=(idx,k,v)=>setItems((prev)=>prev.map((item,i)=>idx===i?{...item,[k]:v,...(k==='method'?{value:'',max:v==='Rubrik'?4:100}:{})}:item));
  const input=(k,label,opts)=><Field label={label}><input {...opts} value={data[k]} onChange={(e)=>change(k,e.target.value)}/></Field>;
  const text=(k,label)=><Field label={label}><textarea rows={3} maxLength={2000} value={data[k]} onChange={(e)=>change(k,e.target.value)}/></Field>;
  const total=items.reduce((sum,i)=>sum+Number(i.weight),0);
  const preview=total===100&&items.every((i)=>normalized(i)!=null&&Number.isFinite(normalized(i))&&normalized(i)<=100)
    ? Math.round(items.reduce((sum,i)=>sum+normalized(i)*Number(i.weight),0))/100:null;
  const submit=async(e)=>{
    e.preventDefault();
    if(busy)return;
    if(step===1&&Math.abs(total-100)>0.000001)return setError('Jumlah bobot wajib 100%.');
    if(step<2){setError('');setStep(step+1);return;}
    setBusy(true);setError('');
    const {data:id,error}=await supabase.rpc('edu_eval_save',{p_kos:kosId,p_id:initial.id||null,p:{...data,indicators:items}});
    setBusy(false);if(error)return setError(errMsg(error));
    toast('Evaluasi tersimpan');onSave(id);
  };
  return <Sheet screen title={initial.id?'Ubah Evaluasi':'Buat Evaluasi'} onClose={onClose} footer={<div className={styles.actions}>
    {step>0&&<button type="button" disabled={busy} onClick={()=>setStep(step-1)}>Kembali</button>}
    <button type="submit" form="education-evaluation" className="primary" disabled={busy}>{busy?'Menyimpan…':step<2?'Lanjutkan →':'Simpan Evaluasi'}</button>
  </div>}>
    <form className={styles.screen} id="education-evaluation" onSubmit={submit}>
      <EducationSteps labels={['Informasi','Instrumen','Pengaturan']} step={step}/>
      {step===0&&<EducationPanel title="Informasi Evaluasi" icon="/persetujuan">
        {input('title','Judul evaluasi',{required:true,maxLength:120})}
        <Field label="Program"><select required disabled={Boolean(initial.id)} value={data.program_id} onChange={(e)=>change('program_id',e.target.value)}>
          <option value="">Pilih program</option>{catalog.programs.map((p)=><option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
        {!initial.id&&<Field label="Filter kelas (opsional)"><select value={klass} onChange={(e)=>{
          setKlass(e.target.value);
          if(e.target.value&&catalog.people.find((p)=>p.id===data.participant_id)?.class_id!==e.target.value)change('participant_id','');
        }}><option value="">Semua kelas dan peserta individual</option>{catalog.classes.filter((c)=>!data.program_id||c.program_id===data.program_id).map((c)=>
          <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>}
        <Field label="Peserta"><select required disabled={Boolean(initial.id)} value={data.participant_id} onChange={(e)=>change('participant_id',e.target.value)}>
          <option value="">Pilih peserta</option>{catalog.people.filter((p)=>!klass||p.class_id===klass).map((p)=><option key={p.id} value={p.id}>{p.name} · {p.number}</option>)}</select></Field>
        <div className={styles.filters}><Field label="Jenis evaluasi"><select value={data.kind} onChange={(e)=>change('kind',e.target.value)}>{kinds.map((k)=><option key={k}>{k}</option>)}</select></Field>
          {input('assessment_on','Tanggal evaluasi',{type:'date',required:true})}</div>
        {input('assessor','Pengajar / penilai',{required:true,maxLength:120,list:'eval-instructors'})}
        <datalist id="eval-instructors">{catalog.instructors.map((name)=><option key={name} value={name}/>)}</datalist>
        <Field label="Materi, tugas, atau ujian terkait"><select value={data.lesson_id} onChange={(e)=>change('lesson_id',e.target.value)}>
          <option value="">Tanpa materi khusus</option>{catalog.lessons.filter((l)=>l.program_id===data.program_id).map((l)=><option value={l.id} key={l.id}>{l.name}</option>)}</select></Field>
        {text('objective','Tujuan evaluasi')}
      </EducationPanel>}
      {step===1&&<>
        <ModuleNote>Gunakan nama yang sama untuk indikator yang ingin dibandingkan dari waktu ke waktu. Total bobot saat ini {angka(total)}%. Nilai boleh dikosongkan untuk evaluasi tertunda.</ModuleNote>
        {items.map((item,idx)=><IndicatorForm key={idx} item={item} index={idx} onChange={(k,v)=>changeItem(idx,k,v)}
          onRemove={items.length>1?()=>setItems(items.filter((_,i)=>i!==idx)):null}/>)}
        <button type="button" disabled={items.length>=30} onClick={()=>setItems([...items,{...indicator,weight:0}])}>+ Tambah Indikator</button>
      </>}
      {step===2&&<>
        <EducationPanel title="Hasil & Rekomendasi" icon="/analisis">
          <EducationFacts items={[[ 'Estimasi nilai terbobot',display(preview)],['Indikator',items.length]]}/>
          {input('target','Target nilai evaluasi (%)',{required:true,type:'number',min:1,max:100,step:'0.01'})}
          {text('strengths','Kelebihan')}{text('improvement','Aspek yang perlu ditingkatkan')}{text('recommendation','Rekomendasi pengajar')}
        </EducationPanel>
        <EducationPanel title="Publikasi Laporan" icon="/halaman">
          <label className="row"><input type="checkbox" checked={data.published} onChange={(e)=>change('published',e.target.checked)}/> Tampilkan untuk peserta dan wali di Portal Peserta</label>
          <p className="small muted">Publikasi memerlukan semua nilai indikator. Peserta dan wali membuka laporan dengan tautan portal pribadi.</p>
        </EducationPanel>
      </>}
      {error&&<div className="notice bad" role="alert">{error}</div>}
    </form>
  </Sheet>;
}

function IndicatorForm({item,index,onChange,onRemove}) {
  const select=(key,label,options,placeholder)=><Field label={label}><select value={item[key]??''} onChange={(e)=>onChange(key,e.target.value)}>
    {placeholder&&<option value="">{placeholder}</option>}{options.map((v)=><option key={v}>{v}</option>)}</select></Field>;
  const number=(k,label,min,max,step='1',required=true)=><Field label={label}><input type="number" min={min} max={max} step={step} required={required}
    value={item[k]??''} onChange={(e)=>onChange(k,e.target.value)}/></Field>;
  const fixed=item.method==='Huruf'?Object.keys(grade):item.method==='Checklist'?['Ya','Tidak']:item.method==='Lulus/Tidak Lulus'?['Lulus','Tidak Lulus']:null;
  return <EducationPanel title={'Indikator '+(index+1)} icon="/analisis">
    <Field label="Nama indikator"><input required maxLength={100} value={item.label} onChange={(e)=>onChange('label',e.target.value)}/></Field>
    <div className={styles.filters}>{select('aspect','Aspek',['Umum','Teori','Praktik'])}{select('method','Metode',methods)}</div>
    <div className={styles.filters}>{number('weight','Bobot (%)',0.01,100,'0.01')}{number('target','Target indikator (%)',1,100,'0.01')}</div>
    {['Angka','Rubrik'].includes(item.method)&&number('max',item.method==='Rubrik'?'Tingkat maksimum rubrik':'Skala maksimum',1,item.method==='Rubrik'?10:10000)}
    {item.method==='Rubrik'&&<Field label="Kriteria tingkat rubrik"><textarea rows={2} maxLength={1000} value={item.descriptor} placeholder="Contoh: 1 perlu bantuan, 4 mandiri"
      onChange={(e)=>onChange('descriptor',e.target.value)}/></Field>}
    {fixed?select('value','Hasil indikator',fixed,'Belum dinilai'):number('value','Hasil indikator',0,item.method==='Persentase'?100:item.max,item.method==='Rubrik'?'1':'0.01',false)}
    {item.method==='Huruf'&&<small>A = 100, B = 85, C = 70, D = 55, E = 40</small>}
    <Field label="Catatan indikator"><textarea rows={2} maxLength={1000} value={item.note} onChange={(e)=>onChange('note',e.target.value)}/></Field>
    {onRemove&&<button className="sm ghost" type="button" onClick={onRemove}>Hapus Indikator</button>}
  </EducationPanel>;
}

function IndicatorList({items}) {
  return <div className={styles.screen}>{items.map((i)=><div key={i.key} className={styles.indicator}>
    <div><b>{i.label}</b><small>{i.aspect} · {i.method} · bobot {i.weight}% · target {i.target}%</small></div>
    <Meter value={i.normalized} label={i.label}/>
    <span className={'chip '+(i.normalized==null?'void':i.normalized>=i.target?'good':'gold')}>{i.normalized==null?'Belum dinilai':i.normalized>=i.target?'Tercapai':'Perlu ditingkatkan'}</span>
    {(i.descriptor||i.note)&&<small>{[i.descriptor,i.note].filter(Boolean).join(' · ')}</small>}
  </div>)}</div>;
}

function EvalDetail({id,catalog,onClose,onEdit,onPerson}) {
  const {kosId,ver,bump}=useKos();
  const [result,setResult]=useState(null);
  const [tab,setTab]=useState('summary');
  const [busy,setBusy]=useState(false);
  const [err,setErr]=useState('');
  useEffect(()=>{
    let current=true;
    supabase.rpc('edu_eval_detail',{p_kos:kosId,p_id:id}).then((r)=>{if(current)setResult(r);});
    return ()=>{current=false;};
  },[kosId,id,ver]);
  const e=result?.data;
  const person=catalog.people.find((p)=>p.id===e?.participant_id);
  return <Sheet screen title="Detail Evaluasi" onClose={onClose} headerActions={e&&<button className="sm ghost" type="button" onClick={()=>onEdit(e)}>Ubah</button>}>
    <div className={styles.screen}>
      {!result?<Loading/>:result.error?<div role="alert" className="notice bad">{errMsg(result.error)}</div>:!e?
        <Empty title="Evaluasi terstruktur tidak ditemukan"><Link href={path+'?lama=1&buka='+id}>Buka Catatan Evaluasi Lama</Link></Empty>:<>
        <div className={styles.hero}><ParticipantAvatar id={e.participant_id} name={person?.name||'Peserta'}/>
          <div><h2>{person?.name||'Peserta'}</h2><small>{catalog.programs.find((p)=>p.id===e.program_id)?.name} · {person?.number}</small></div>
          <span className={'chip '+(e.published?'good':e.score==null?'gold':'void')}>{e.published?'Terbit':e.score==null?'Tertunda':'Internal'}</span>
        </div>
        <EducationTabs tabs={[[ 'summary','Ringkasan'],['rubric','Penilaian']]} active={tab} onChange={setTab}/>
        {tab==='summary'?<>
          <EducationPanel title={e.title} icon="/analisis"><EducationFacts items={[
            ['Tanggal',tgl(e.assessment_on)],['Jenis',e.kind],['Penilai',e.assessor],['Nilai terbobot',display(e.score)],['Target',display(e.target)],['Tujuan',e.objective||null],
            ['Kelebihan',e.strengths||null],['Perlu ditingkatkan',e.improvement||null],['Rekomendasi',e.recommendation||null],
          ]}/></EducationPanel>
          <div className={styles.actions}>
            {person&&<button type="button" onClick={()=>onPerson(person,e.program_id)}>Perkembangan Peserta</button>}
            {e.lesson_id&&<Link href={'/catatan/materi_tugas?buka='+e.lesson_id}>Materi / Tugas Terkait</Link>}
            {e.certificate_id?<Link href={'/catatan/sertifikat?buka='+e.certificate_id}>Buka Sertifikat</Link>:e.published&&e.score>=e.target&&
              <button type="button" disabled={busy} onClick={async()=>{
                if(!window.confirm('Buat catatan sertifikat berdasarkan evaluasi ini?'))return;
                setBusy(true);setErr('');
                const {error}=await supabase.rpc('edu_eval_certificate',{p_kos:kosId,p_id:e.id});setBusy(false);
                if(error)return setErr(errMsg(error));
                toast('Catatan sertifikat tersimpan');bump();
              }}>Buat Catatan Sertifikat</button>}
          </div>
          {err&&<div role="alert" className="notice bad">{err}</div>}
        </>:<EducationPanel title="Indikator Penilaian" icon="/persetujuan">
          <div className={styles.actions}>{['Teori','Praktik'].map((aspect)=>{
            const rows=e.indicators.filter((i)=>i.aspect===aspect&&i.normalized!=null);
            return <span className="chip info" key={aspect}>{aspect} · {display(mean(rows.length?[rows.reduce((s,i)=>s+i.normalized*i.weight,0)/rows.reduce((s,i)=>s+i.weight,0)]:[]))}</span>;
          })}</div>
          <IndicatorList items={e.indicators}/>
        </EducationPanel>}
      </>}
    </div>
  </Sheet>;
}

function History({person,initial,catalog,onClose,onOpen,onAdd}) {
  const {kosId,ver}=useKos();
  const [program,setProgram]=useState(initial);
  const [response,setResponse]=useState(null);
  useEffect(()=>{
    let current=true;
    if(program)supabase.rpc('edu_eval_history',{p_kos:kosId,p_person:person.id,p_program:program}).then((r)=>{if(current)setResponse({...r,program});});
    return ()=>{current=false;};
  },[kosId,person.id,program,ver]);
  const data=response?.program===program?response.data:null;
  return <Sheet screen title="Perkembangan Peserta" onClose={onClose}>
    <div className={styles.screen}>
      <div className={styles.hero}><ParticipantAvatar id={person.id} name={person.name}/><div><h2>{person.name}</h2><small>{person.number}</small></div></div>
      <Field label="Program"><select value={program} onChange={(e)=>setProgram(e.target.value)}><option value="">Pilih program</option>
        {catalog.programs.map((p)=><option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
      {program&&(response?.program===program&&response.error?<div role="alert" className="notice bad">{errMsg(response.error)}</div>:!data?<Loading/>:<>
        <EducationStats items={[
          ['Progres kompetensi',display(data.metrics.progress),'/analisis','green'],['Target indikator',data.metrics.achieved+'/'+data.metrics.total,'/layanan','green'],
          ['Kehadiran',data.attendance.present+'/'+data.attendance.total,'/jadwal','blue'],['Materi selesai',data.learning.materials,'/buku-besar','gold'],
          ['Tugas dikirim',data.learning.tasks,'/persetujuan','purple'],
        ]}/>
        <EducationPanel title="Grafik Perkembangan" icon="/analisis">
          <Trend points={[...data.history].reverse().map((e)=>({label:tgl(e.date),value:e.score}))}/>
        </EducationPanel>
        <EducationPanel title="Capaian Kompetensi" icon="/layanan">
          <IndicatorList items={data.metrics.indicators}/>
          {!data.metrics.indicators.length&&<p>Belum ada indikator yang dinilai untuk program ini.</p>}
        </EducationPanel>
        <EducationPanel title="Riwayat Penilaian" icon="/persetujuan">
          {data.history.map((e)=><div key={e.id} className={styles.progressRow}>
            <button type="button" className="sm ghost" onClick={()=>onOpen(e.id)}>{e.title} · {tgl(e.date)} · {display(e.score)}</button>
            {[e.strengths,e.improvement,e.recommendation].filter(Boolean).map((text,i)=><small key={i}>{text}</small>)}
          </div>)}
          {!!data.legacy.length&&<Link href={path+'?lama=1&peserta='+person.id}>Lihat evaluasi terdahulu dan nilai tugas ({data.legacy.length})</Link>}
          {!data.history.length&&<p>Belum ada penilaian terstruktur.</p>}
        </EducationPanel>
        <div className={styles.actions}>
          <button type="button" className="primary" onClick={()=>onAdd({program_id:program,participant_id:person.id})}>+ Evaluasi</button>
          <Link href={'/catatan/absensi?peserta='+person.id}>Buka Absensi & Portal</Link>
          <Link href={'/catatan/'+person.object_key+'?buka='+person.id}>Profil Peserta</Link>
          <Link href={'/catatan/materi_tugas?program='+program}>Materi, Tugas & Ujian</Link>
          <Link href={'/catatan/sertifikat?peserta='+person.id}>Sertifikat ({data.certificates.length})</Link>
        </div>
      </>)}
    </div>
  </Sheet>;
}
