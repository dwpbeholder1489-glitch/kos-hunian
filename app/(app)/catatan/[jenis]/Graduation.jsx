'use client';

import {useEffect,useState} from 'react';
import Link from 'next/link';
import {useSearchParams} from 'next/navigation';
import {useKos} from '@/components/KosProvider';
import {canArea} from '@/lib/business';
import NavIcon from '@/components/NavIcon';
import {ModulePage,ModuleHero,ModuleActions,ModuleNote} from '@/components/ModulePage';
import {EducationPanel,EducationFacts,EducationTabs,EducationStats,EducationSteps} from '@/components/Education';
import {CertificatePreview,CertificateActions} from '@/components/EducationCertificate';
import {Empty,Field,Loading,Sheet,toast} from '@/components/ui';
import {supabase} from '@/lib/supabase';
import {angka,errMsg,tgl,today} from '@/lib/format';
import {ParticipantAvatar} from '../ParticipantViews';
import styles from './Graduation.module.css';

const route='/catatan/sertifikat';
const kinds=['Penyelesaian Kursus','Kenaikan Tingkat','Penghargaan','Kelulusan Akademik','Partisipasi Workshop','Kompetensi Internal'];
const criteria=[
  ['minimum_attendance','attendance','Kehadiran',100,'%'],
  ['minimum_score','score','Nilai kompetensi',100,'%'],
  ['minimum_materials','materials','Materi selesai',500,''],
  ['minimum_tasks','tasks','Tugas / ujian dikirim',500,''],
  ['minimum_competency','competency','Indikator tercapai',100,'%'],
];
const blank={minimum_attendance:0,minimum_score:0,minimum_materials:0,minimum_tasks:0,minimum_competency:0,
  certificate_enabled:false,kind:kinds[0],theme:'green',signer:'',signer_role:'',show_logo:true};
const tabs=[['all','Semua'],['graduated','Lulus'],['ready','Memenuhi Syarat'],['hold','Belum Memenuhi']];
const fmt=(value,suffix='')=>value==null?'—':angka(value)+suffix;
const state=(p)=>p.graduated_on?'graduated':p.evidence.eligible?'ready':'hold';
const label={graduated:'Lulus',ready:'Memenuhi syarat',hold:'Belum memenuhi'};
const tone={graduated:'good',ready:'info',hold:'gold'};
function State({item}) { const key=state(item);return <span className={'chip '+tone[key]}>{label[key]}</span>; }

export default function Graduation() {
  const {kos,kosId,ver,bump}=useKos();
  const params=useSearchParams();
  const queryProgram=params.get('program')||'', queryPerson=params.get('peserta')||'', queryCert=params.get('buka');
  const canEdit=canArea(kos,'settings');
  const [meta,setMeta]=useState(null);
  const [response,setResponse]=useState(null);
  const [program,setProgram]=useState(queryProgram);
  const [tab,setTab]=useState('all');
  const [q,setQ]=useState('');
  const [klass,setKlass]=useState('');
  const [sheet,setSheet]=useState(null);
  useEffect(()=>{
    setProgram(queryProgram);setKlass('');
    setSheet(queryCert?{type:'certificate',id:queryCert}:null);
  },[queryProgram,queryCert]);
  useEffect(()=>{
    let active=true;
    if(kosId)supabase.rpc('edu_graduation_catalog',{p_kos:kosId,p_program:null}).then((r)=>{
      if(active){setMeta(r);if(r.data&&!queryProgram)setProgram((prev)=>prev||r.data.programs[0]?.id||'');}
    });
    return ()=>{active=false;};
  },[kosId,ver,queryProgram]);
  useEffect(()=>{
    let active=true;
    if(kosId&&program)supabase.rpc('edu_graduation_catalog',{p_kos:kosId,p_program:program}).then((r)=>{
      if(active)setResponse({...r,program});
    });
    return ()=>{active=false;};
  },[kosId,program,ver]);
  if(meta?.error)return <div className="notice bad" role="alert">{errMsg(meta.error)}</div>;
  if(!meta)return <Loading/>;
  const data=response?.program===program?response.data:null;
  const info=data||meta.data;
  const current=info.programs.find((p)=>p.id===program);
  const rule=info.rules.find((r)=>r.program_id===program);
  const classes=info.classes.filter((c)=>c.program_id===program);
  const candidates=(data?.rows||[]).filter((p)=>(!queryPerson||p.id===queryPerson)&&(!klass||p.class_id===klass));
  const needle=q.trim().toLowerCase();
  const rows=candidates.filter((p)=>(tab==='all'||state(p)===tab)&&[p.name,p.number,classes.find((c)=>c.id===p.class_id)?.name].some((v)=>v?.toLowerCase().includes(needle)));
  const toIssue=(people=[],issue=rule?.certificate_enabled||false)=>setSheet({type:'issue',people,issue});
  const close=()=>setSheet(null);
  return <ModulePage>
    <ModuleHero title="Sertifikat & Kelulusan" desc="Periksa syarat belajar, tetapkan kelulusan, dan terbitkan sertifikat digital yang bisa diverifikasi." art="persetujuan" help="sertifikat-pendidikan"/>
    <ModuleActions items={[
      canEdit&&{key:'issue',label:'Terbitkan Sertifikat',icon:'plus',primary:true,disabled:!rule?.certificate_enabled||!data,onClick:()=>toIssue([],true)},
      canEdit&&{key:'confirm',label:'Tetapkan Kelulusan',icon:'/persetujuan',disabled:!rule||!data,onClick:()=>toIssue([],false)},
      canEdit&&{key:'setup',label:'Template & Kriteria',icon:'/pengaturan',disabled:!current,onClick:()=>setSheet({type:'rule'})},
      {key:'old',label:'Catatan Sertifikat Lama',icon:'/dokumen',href:route+'?lama=1'+(queryPerson?'&peserta='+queryPerson:'')},
    ]}/>
    <EducationStats items={[
      ['Lulus',candidates.filter((p)=>p.graduated_on).length,'/persetujuan','green'],
      ['Memenuhi syarat',candidates.filter((p)=>state(p)==='ready').length,'/layanan','blue'],
      ['Belum memenuhi',candidates.filter((p)=>state(p)==='hold').length,'/jadwal','gold'],
      ['Sertifikat terbit',candidates.filter((p)=>p.certificate_no).length,'/dokumen','purple'],
    ]}/>
    <EducationTabs tabs={tabs} active={tab} onChange={setTab}/>
    <div className={styles.filters}>
      <Field label="Program"><select value={program} onChange={(e)=>{setProgram(e.target.value);setKlass('');}}>
        <option value="">Pilih program</option>{info.programs.map((p)=><option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
      <Field label="Kelas / Batch"><select value={klass} onChange={(e)=>setKlass(e.target.value)}><option value="">Semua kelas & individual</option>
        {classes.map((c)=><option value={c.id} key={c.id}>{c.name}</option>)}</select></Field>
      <Field label="Cari peserta"><input type="search" value={q} onChange={(e)=>setQ(e.target.value)} placeholder="Nama atau nomor peserta"/></Field>
    </div>
    {current&&!rule&&<ModuleNote tone="att">Kriteria kelulusan belum ditetapkan untuk program ini. Pemilik atau pengelola dapat mengaturnya di Template & Kriteria.</ModuleNote>}
    {rule&&!rule.certificate_enabled&&<ModuleNote>Sertifikat untuk program ini dinonaktifkan. Kelulusan tetap dapat dicatat.</ModuleNote>}
    {response?.program===program&&response.error?<div role="alert" className="notice bad">{errMsg(response.error)}</div>:current&&!data?<Loading/>:
      <EducationPanel title={'Daftar Kelulusan'+(current?' · '+current.name:'')} icon="/penghuni">
        {current&&<div className={styles.ribbon} data-swim={/renang|swim/i.test(current.name)||undefined}><b>{current.name}</b><small>{candidates.length} peserta</small>
          <Link href={'/program-paket?buka='+program}>Buka Program</Link></div>}
        {rows.map((p)=><button type="button" className={styles.person} key={p.id} onClick={()=>setSheet({type:'detail',person:p})}>
          <ParticipantAvatar id={p.id} name={p.name}/><span><b>{p.name}</b><small>{p.number} · Nilai {fmt(p.evidence.measurements.score,'%')}</small></span>
          <State item={p}/><NavIcon name="next" size={14}/>
        </button>)}
        {!rows.length&&<Empty title="Belum ada peserta yang sesuai" text="Pilih program atau ubah filter untuk melihat peserta."/>}
      </EducationPanel>}
    <EducationPanel title="Arsip Kelulusan per Program" icon="/analisis">
      {info.programs.map((p)=>{
        const summary=info.summary.find((x)=>x.program_id===p.id);
        return <div className={styles.line} key={p.id}><button type="button" className="sm ghost" onClick={()=>{setProgram(p.id);setKlass('');}}>{p.name}</button>
          <small>{summary?.graduated||0} lulus · {summary?.issued||0} sertifikat</small></div>;
      })}
    </EducationPanel>
    {!!info.trend?.length&&<EducationPanel title="Tren Kelulusan · 4 Bulan" icon="/jadwal">
      {info.trend.map((m)=><div className={styles.line} key={m.month}>
        <b>{new Date(m.month+'T12:00:00Z').toLocaleDateString('id-ID',{month:'short',year:'numeric',timeZone:'UTC'})}</b>
        <progress value={m.total} max={Math.max(1,...info.trend.map((entry)=>entry.total))} aria-label={m.total+' peserta lulus'}/>
        <span>{m.total} lulus</span>
      </div>)}
    </EducationPanel>}
    {sheet?.type==='rule'&&current&&canEdit&&<RuleForm key={program} program={current} initial={rule} onClose={close} onSave={()=>{close();bump();}}/>}
    {sheet?.type==='detail'&&current&&<Detail key={sheet.person.id} p={sheet.person} program={current} canEdit={canEdit} onClose={close}
      onConfirm={(issue)=>toIssue([sheet.person.id],issue)} onCertificate={(id)=>setSheet({type:'certificate',id})}/>}
    {sheet?.type==='issue'&&data&&rule&&canEdit&&<IssueForm program={current} rule={rule} people={candidates} initial={sheet} onClose={close}
      onSave={()=>{close();bump();}}/>}
    {sheet?.type==='certificate'&&<CertificateDetail key={sheet.id} id={sheet.id} onClose={close}/>}
  </ModulePage>;
}

export function RuleForm({program,initial,onClose,onSave}) {
  const {kos,kosId}=useKos();
  const [data,setData]=useState({...blank,...initial});
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const update=(key,value)=>setData((p)=>({...p,[key]:value}));
  const check=(k,label)=><label className="row"><input type="checkbox" checked={data[k]} onChange={(e)=>update(k,e.target.checked)}/>{label}</label>;
  return <Sheet screen title="Template & Kriteria" subtitle={program.name} onClose={onClose}>
    <form className={styles.screen} onSubmit={async(e)=>{
      e.preventDefault();if(busy)return;setBusy(true);setError('');
      const {error}=await supabase.rpc('edu_graduation_save_rule',{p_kos:kosId,p_program:program.id,p:data});
      setBusy(false);if(error)return setError(errMsg(error));
      toast('Template dan kriteria tersimpan');onSave();
    }}>
      <EducationPanel title="Kriteria Kelulusan" icon="/persetujuan">
        <p className="small muted">Isi 0 untuk menonaktifkan syarat. Kehadiran dihitung dari sesi yang telah berakhir dan terkait peserta. Nilai memakai progres kompetensi berbobot.</p>
        <div className={styles.filters}>{criteria.map(([k,_key,label,max,suffix])=><Field key={k} label={label+' minimum'+(suffix?' (%)':'')}>
          <input type="number" required min={0} max={max} value={data[k]} onChange={(e)=>update(k,e.target.value)}/></Field>)}</div>
      </EducationPanel>
      <EducationPanel title="Desain Sertifikat" icon="/dokumen">
        {check('certificate_enabled','Aktifkan sertifikat untuk program ini')}
        <Field label="Jenis sertifikat"><select value={data.kind} onChange={(e)=>update('kind',e.target.value)}>{kinds.map((k)=><option key={k}>{k}</option>)}</select></Field>
        <Field label="Template"><select value={data.theme} onChange={(e)=>update('theme',e.target.value)}>
          <option value="green">Hijau PRASARA</option><option value="gold">Emas</option><option value="navy">Biru</option></select></Field>
        {check('show_logo','Gunakan logo dari profil bisnis')}
        <Field label="Nama penandatangan"><input required={data.certificate_enabled} maxLength={120} value={data.signer} onChange={(e)=>update('signer',e.target.value)}/></Field>
        <Field label="Jabatan penandatangan"><input maxLength={100} value={data.signer_role} onChange={(e)=>update('signer_role',e.target.value)}/></Field>
        <CertificatePreview item={{...data,name:'Nama peserta',business:kos?.name,program:program.name,logo_path:data.show_logo?kos?.profile?.logo_path:null}}/>
      </EducationPanel>
      {error&&<div className="notice bad" role="alert">{error}</div>}
      <button type="submit" className="primary" disabled={busy}>Simpan Template & Kriteria</button>
    </form>
  </Sheet>;
}

function Detail({p,program,canEdit,onClose,onConfirm,onCertificate}) {
  const {kosId,ver}=useKos();
  const [result,setResult]=useState(null);
  const [tab,setTab]=useState('review');
  useEffect(()=>{
    let current=true;
    supabase.rpc('edu_graduation_detail',{p_kos:kosId,p_program:program.id,p_person:p.id}).then((r)=>{if(current)setResult(r);});
    return ()=>{current=false;};
  },[kosId,program.id,p.id,ver]);
  const g=result?.data?.graduation;
  const evidence=result?.data?.evidence;
  const proof=tab==='history'&&g?g.evidence:evidence;
  return <Sheet screen title="Detail Kelulusan" onClose={onClose}
    footer={evidence&&<div className={styles.actions}>
      {g?.certificate_id?<button className="primary" type="button" onClick={()=>onCertificate(g.certificate_id)}>Lihat Sertifikat</button>:
        canEdit&&<>{!g&&evidence.eligible&&<button type="button" onClick={()=>onConfirm(false)}>Tetapkan Lulus</button>}
          {(g||evidence.eligible)&&evidence.criteria.certificate_enabled&&<button type="button" className="primary" onClick={()=>onConfirm(true)}>Terbitkan Sertifikat</button>}</>}
    </div>}>
    <div className={styles.screen}>
      <div className={styles.ribbon} data-swim={/renang|swim/i.test(program.name)||undefined}><ParticipantAvatar id={p.id} name={p.name}/>
        <div><h2>{p.name}</h2><small>{p.number} · {program.name}</small></div><State item={p}/></div>
      {result?.error?<div className="notice bad" role="alert">{errMsg(result.error)}</div>:!proof?<Loading/>:<>
        <EducationTabs tabs={[[ 'review','Verifikasi'],['competency','Kompetensi'],['history','Riwayat']]} active={tab} onChange={setTab}/>
        {tab==='competency'?<EducationPanel title="Capaian Kompetensi" icon="/analisis">
          {evidence.measurements.indicators.map((i)=><div className={styles.line} key={i.key}><b>{i.label}</b>
            <progress value={i.normalized} max={100}/><span>{fmt(i.normalized,'%')} / {i.target}%</span></div>)}
          {!evidence.measurements.indicators.length&&<p>Belum ada indikator yang dinilai.</p>}
        </EducationPanel>:<EducationPanel title={tab==='history'?'Syarat Saat Kelulusan':'Pemeriksaan Kelulusan'} icon="/persetujuan">
          {!Object.keys(proof.criteria).length&&<p>Template dan kriteria program belum disimpan.</p>}
          {criteria.map(([key,metric,name,_max,suffix])=>{
            const minimum=proof.criteria[key],value=proof.measurements[metric];
            const check=value!=null&&value>=minimum;
            return <div className={styles.line} key={key}><b>{name}</b><span>{fmt(value,suffix)}{minimum>0?' / '+minimum+suffix:''}</span>
              <span className={'chip '+(!minimum?'void':check?'good':'gold')}>{!minimum?'Opsional':check?'Memenuhi':'Belum'}</span></div>;
          })}
          <EducationFacts items={[
            ['Hadir / sesi yang dihitung',proof.measurements.present+' / '+proof.measurements.total],
            ['Tanggal kelulusan',g?.graduated_on&&tgl(g.graduated_on)],['No. sertifikat',g?.certificate_no],
          ]}/>
        </EducationPanel>}
        <div className={styles.actions}>
          <Link href={'/catatan/'+p.object_key+'?buka='+p.id}>Profil Peserta</Link>
          <Link href={'/catatan/absensi?peserta='+p.id}>Absensi & Portal</Link>
          <Link href={'/catatan/materi_tugas?program='+program.id}>Materi & Tugas</Link>
          <Link href={'/catatan/evaluasi?program='+program.id+'&peserta='+p.id}>Evaluasi & Progres</Link>
        </div>
      </>}
    </div>
  </Sheet>;
}

function IssueForm({program,rule,people,initial,onClose,onSave}) {
  const {kos,kosId}=useKos();
  const [step,setStep]=useState(0);
  const [selected,setSelected]=useState(initial.people);
  const [date,setDate]=useState(today);
  const [portal,setPortal]=useState(true);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const candidates=people.filter((p)=>initial.issue?!p.certificate_no&&(p.graduated_on||p.evidence.eligible):!p.graduated_on&&p.evidence.eligible);
  const sample=candidates.find((p)=>selected.includes(p.id));
  const submit=async(e)=>{
    e.preventDefault();if(busy)return;setError('');
    if(!selected.length)return setError('Pilih peserta yang memenuhi syarat.');
    if(step<2){setStep(step+1);return;}
    setBusy(true);
    const {data,error}=await supabase.rpc('edu_graduation_issue',{p_kos:kosId,p_program:program.id,p_people:selected,p_date:date,p_issue:initial.issue,p_portal:portal});
    setBusy(false);if(error)return setError(errMsg(error));
    toast(initial.issue?data.issued+' sertifikat diterbitkan':data.graduated+' kelulusan dicatat');onSave();
  };
  return <Sheet screen title={initial.issue?'Terbitkan Sertifikat':'Tetapkan Kelulusan'} onClose={onClose} footer={<div className={styles.actions}>
    {step>0&&<button type="button" disabled={busy} onClick={()=>{setStep(step-1);setError('');}}>Kembali</button>}
    <button type="submit" form="graduation-issue" className="primary" disabled={busy}>{busy?'Menyimpan…':step<2?'Lanjutkan →':initial.issue?'Terbitkan Sertifikat':'Simpan Kelulusan'}</button>
  </div>}>
    <form id="graduation-issue" className={styles.screen} onSubmit={submit}>
      <EducationSteps labels={['Data',initial.issue?'Desain':'Verifikasi','Konfirmasi']} step={step}/>
      {step===0&&<EducationPanel title="Data Kelulusan" icon="/penghuni">
        <b>{program.name}</b><Field label="Tanggal kelulusan"><input required type="date" value={date} max={today()} onChange={(e)=>setDate(e.target.value)}/></Field>
        <div className={styles.actions}><button type="button" disabled={!candidates.length} onClick={()=>setSelected(candidates.slice(0,50).map((p)=>p.id))}>Pilih hingga 50 Peserta</button>
          {selected.length>0&&<button type="button" className="sm ghost" onClick={()=>setSelected([])}>Hapus pilihan</button>}</div>
        <p>{selected.length} dipilih · {candidates.length} tersedia</p>
        <div className={styles.choices}>{candidates.map((p)=><label className="row" key={p.id}><input type="checkbox"
          disabled={!selected.includes(p.id)&&selected.length>=50} checked={selected.includes(p.id)}
          onChange={(e)=>setSelected(e.target.checked?[...selected,p.id]:selected.filter((id)=>id!==p.id))}/>{p.name} · {p.number}</label>)}</div>
        {!candidates.length&&<Empty title="Belum ada peserta yang dapat diproses"/>}
      </EducationPanel>}
      {step===1&&(initial.issue?<EducationPanel title="Pratinjau Template" icon="/dokumen">
        <CertificatePreview item={{...rule,name:sample?.name,business:kos?.name,program:program.name,date,logo_path:rule.show_logo?kos?.profile?.logo_path:null}}/>
        <small className="muted">Nomor unik dibuat otomatis untuk setiap peserta.</small>
      </EducationPanel>:<EducationPanel title="Kelulusan Program" icon="/persetujuan"><p>{selected.length} peserta dipilih. Syarat diperiksa kembali saat penyimpanan.</p></EducationPanel>)}
      {step===2&&<EducationPanel title="Konfirmasi" icon="/persetujuan">
        <EducationFacts items={[[ 'Program',program.name],['Jumlah peserta',selected.length],['Tanggal kelulusan',tgl(date)],['Jenis sertifikat',initial.issue?rule.kind:null]]}/>
        {initial.issue&&<label className="row"><input type="checkbox" checked={portal} onChange={(e)=>setPortal(e.target.checked)}/> Tampilkan sertifikat di Portal Peserta</label>}
        <p className="small muted">Sistem menolak seluruh pilihan jika ada peserta baru yang tidak memenuhi syarat. Catatan disimpan di arsip program.</p>
      </EducationPanel>}
      {error&&<div className="notice bad" role="alert">{error}</div>}
    </form>
  </Sheet>;
}

function CertificateDetail({id,onClose}) {
  const {kosId}=useKos();
  const [result,setResult]=useState(null);
  useEffect(()=>{
    let current=true;
    supabase.rpc('edu_graduation_certificate',{p_kos:kosId,p_id:id}).then((r)=>{if(current)setResult(r);});
    return ()=>{current=false;};
  },[kosId,id]);
  return <Sheet screen wide title="Detail Sertifikat" onClose={onClose}>
    {!result?<Loading/>:result.error?<div className="notice bad" role="alert">{errMsg(result.error)}</div>:!result.data?
      <Empty title="Belum ada sertifikat digital"><Link href={route+'?lama=1&buka='+id}>Lihat Catatan Sertifikat Lama</Link></Empty>:<>
        <CertificatePreview item={result.data.document}/>
        <p className="small muted">{result.data.portal?'Tersedia di Portal Peserta':'Akses dari arsip tim'}</p>
        <CertificateActions item={result.data.document}/>
      </>}
  </Sheet>;
}
