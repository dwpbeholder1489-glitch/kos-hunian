'use client';
import { BackLink } from '@/components/NavigationBack';
import {useCallback,useEffect,useState} from 'react';
import Link from 'next/link';
import {useRouter,useSearchParams} from 'next/navigation';
import {useKos} from '@/components/KosProvider';
import {useMedia} from '@/components/Page';
import {ModulePage,ModuleHero,ModuleActions} from '@/components/ModulePage';
import {EducationPanel,EducationFacts,EducationSteps,EducationTabs,EducationStats} from '@/components/Education';
import NavIcon from '@/components/NavIcon';
import Lampiran from '@/components/Lampiran';
import {Empty,Field,Loading,toast} from '@/components/ui';
import StaffChat from './StaffChat';
import {supabase} from '@/lib/supabase';
import {errMsg,tglTs} from '@/lib/format';
import styles from './EducationCommunication.module.css';

const types=['Umum','Perubahan Jadwal','Ujian','Pembayaran','Kelulusan','Internal'];
const tabs=[['chat','Percakapan'],['announcements','Pengumuman'],['notifications','Notifikasi']];
const fromWib=(date)=>date?new Date(Date.parse(date)+7*3600000).toISOString().slice(0,16):'';

export default function EducationCommunication() {
  const {kosId,kos,loadKos}=useKos();
  const router=useRouter();
  const params=useSearchParams();
  const conv=params.get('c'), announcement=params.get('a'), compose=params.has('buat');
  const initialPerson=params.get('peserta')||'';
  const wide=useMedia('(min-width: 1024px)');
  const [view,setView]=useState(announcement?'announcements':'chat');
  const [result,setResult]=useState(null);
  const [q,setQ]=useState('');
  const [program,setProgram]=useState('');
  const [klass,setKlass]=useState('');
  const [unread,setUnread]=useState(false);
  const [recipient,setRecipient]=useState(initialPerson);
  const [opening,setOpening]=useState(false);
  const [notices,setNotices]=useState(null);
  const [noticeError,setNoticeError]=useState('');
  const [error,setError]=useState('');
  const [settingsBusy,setSettingsBusy]=useState(false);
  const go=(query)=>router.push('/chat'+(query?'?'+query:''));
  const load=useCallback(async()=>{
    if(!kosId)return;
    const {data,error}=await supabase.rpc('edu_comm_list',{p_kos:kosId});
    setResult({data,error});
  },[kosId]);
  useEffect(()=>{
    if(announcement)setView('announcements');
    else if(conv)setView('chat');
  },[announcement,conv]);
  useEffect(()=>{
    if(initialPerson)setRecipient(initialPerson);
  },[initialPerson]);
  useEffect(()=>{
    load();
    const timer=setInterval(()=>{if(!document.hidden)load();},10000);
    return ()=>clearInterval(timer);
  },[load]);
  useEffect(()=>{
    if(!kosId||view!=='notifications')return;
    let current=true;
    supabase.rpc('notif_list',{p_kos:kosId,p_limit:30}).then(({data,error})=>{
      if(current){setNotices(data||[]);setNoticeError(error?errMsg(error):'');}
    });
    return ()=>{current=false;};
  },[kosId,view]);
  const data=result?.data;
  const open=async(id)=>{
    if(!id||opening)return;
    setOpening(true);setError('');
    const {data,error}=await supabase.rpc('edu_comm_open',{p_kos:kosId,p_person:id});
    setOpening(false);
    if(error)return setError(errMsg(error));
    go('c='+data);
    load();
  };
  if(result?.error&&!data)return <div className="notice bad" role="alert">{errMsg(result.error)}</div>;
  if(!data)return <Loading/>;
  if(compose&&data.manager)return <Compose key={params.get('draf')||'new'} catalog={data}
    initial={data.announcements.find((a)=>a.id===params.get('draf'))} onClose={()=>go('a='+ (params.get('draf')||'list'))}
    onSent={(id)=>{go('a='+id);load();}}/>;
  if(conv&&!wide)return <StaffChat key={conv} convId={conv} kosId={kosId} fullscreen onBack={()=>go('')} onChanged={load}/>;
  const qLow=q.trim().toLowerCase();
  const filteredRooms=data.rooms.filter((r)=>(!unread||r.unread>0)&&(!program||r.programs?.includes(program))&&(!klass||r.class_id===klass)
    &&(!qLow||[r.name,r.preview].some((v)=>v?.toLowerCase().includes(qLow))));
  const selected=data.announcements.find((a)=>a.id===announcement);
  const recentAnnouncements=data.announcements.filter((a)=>a.announce_at&&Date.parse(a.announce_at)<=Date.now()).slice(0,3);
  return <ModulePage>
    <ModuleHero title="Komunikasi & Notifikasi" desc="Percakapan pribadi, pengumuman, dan pemberitahuan untuk kegiatan belajar." art="aktivitas" help="komunikasi-pendidikan"/>
    <ModuleActions items={[
      {key:'chat',label:'Percakapan',icon:'message',primary:true,onClick:()=>{go('');setView('chat');}},
      {key:'announce',label:'Pengumuman',icon:'/kampanye',onClick:()=>{go('a=list');setView('announcements');}},
      {key:'notices',label:'Pusat Notifikasi',icon:'bell',href:'/pusat-notifikasi'},
      data.manager&&{key:'compose',label:'Buat Pengumuman',icon:'plus',href:'/chat?buat=1'},
    ]}/>
    <EducationStats items={[
      ['Percakapan',data.rooms.length,'message','green'],['Belum dibaca',data.rooms.filter((c)=>c.unread>0).length,'bell','blue'],
      ['Pengumuman',data.announcements.filter((a)=>a.announce_at).length,'/kampanye','gold'],
    ]}/>
    <EducationTabs tabs={tabs} active={view} onChange={(t)=>{setView(t);if(t==='announcements')go('a=list');else go('');}}/>
    {view==='chat'&&<div className={styles.grid} data-room={Boolean(conv)||undefined}>
      <div className={styles.screen}>
        <EducationPanel title="Percakapan" icon="message">
          <div className={styles.filters}>
            <Field label="Cari percakapan"><input type="search" value={q} onChange={(e)=>setQ(e.target.value)} placeholder="Nama peserta atau isi terakhir"/></Field>
            <Field label="Program"><select value={program} onChange={(e)=>{setProgram(e.target.value);setKlass('');}}><option value="">Semua program</option>
              {data.programs.map((p)=><option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
            <Field label="Kelas"><select value={klass} onChange={(e)=>setKlass(e.target.value)}><option value="">Semua kelas</option>
              {data.classes.filter((c)=>!program||c.program_id===program).map((c)=><option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
          </div>
          <label className="row"><input type="checkbox" checked={unread} onChange={(e)=>setUnread(e.target.checked)}/> Belum dibaca</label>
          <div className={styles.list}>{filteredRooms.map((c)=><Link className={styles.row} href={'/chat?c='+c.id} key={c.id} aria-current={conv===c.id?'page':undefined}>
            <span className={styles.avatar}>{c.name?.[0]?.toUpperCase()||'P'}</span><span><b>{c.name}</b><small>{c.preview||'Belum ada pesan'}</small></span>
            <span><small>{c.last_at&&tglTs(c.last_at)}</small>{c.unread>0&&<span className="chip good">{c.unread}</span>}</span>
          </Link>)}</div>
          {!filteredRooms.length&&<Empty title="Belum ada percakapan yang sesuai"/>}
        </EducationPanel>
        <EducationPanel title="Mulai Percakapan Pribadi" icon="/penghuni">
          {data.enabled===false&&<p className="notice warn">Pengiriman dari Portal Peserta sedang dijeda.</p>}
          {data.manager&&<label className="row"><input type="checkbox" checked={data.enabled!==false} disabled={settingsBusy} onChange={async(e)=>{
            setSettingsBusy(true);setError('');
            const {error}=await supabase.rpc('cx_settings_set',{p_kos:kosId,p_active:e.target.checked,p_replies:kos?.profile?.chat?.balasan||[]});
            if(error)setError(errMsg(error));else{loadKos?.();await load();}
            setSettingsBusy(false);
          }}/> Izinkan chat dua arah dan pengiriman pengumuman portal</label>}
          <div className={styles.filters}>
            <Field label="Peserta"><select value={recipient} onChange={(e)=>setRecipient(e.target.value)}><option value="">Pilih peserta</option>
              {data.people.map((p)=><option key={p.id} value={p.id}>{p.name} · {p.number}</option>)}</select></Field>
            <button className="primary" type="button" disabled={!recipient||opening} onClick={()=>open(recipient)}>Buka Percakapan</button>
          </div>
          <p className="small muted">Peserta dan wali membalas dari tautan pribadi Portal Peserta.</p>
          {error&&<div className="notice bad" role="alert">{error}</div>}
        </EducationPanel>
        {!conv&&!!recentAnnouncements.length&&<EducationPanel title="Pengumuman Terbaru" icon="/kampanye">{recentAnnouncements.map((a)=>
          <Link className={styles.feed} href={'/chat?a='+a.id} key={a.id}><b>{a.title}</b><small>{a.category} · {tglTs(a.announce_at)}</small></Link>)}</EducationPanel>}
      </div>
      {conv&&<StaffChat key={conv} convId={conv} kosId={kosId} onChanged={load}/>}
    </div>}
    {view==='announcements'&&(selected?<Announcement data={selected} canEdit={data.manager}/>:
      <EducationPanel title="Pengumuman & Pesan Massal" icon="/kampanye">
        {data.announcements.map((a)=><Link className={styles.feed} key={a.id} href={'/chat?a='+a.id}><b>{a.title}</b>
          <small>{a.category} · {a.announce_at?Date.parse(a.announce_at)>Date.now()?'Terjadwal':tglTs(a.announce_at):'Draf'}</small>
          {a.delivery&&<small>{a.delivery.sent} terkirim · {a.delivery.read} dibaca · {a.delivery.queued} antre</small>}</Link>)}
        {!data.announcements.length&&<Empty title="Belum ada pengumuman"/>}
      </EducationPanel>)}
    {view==='notifications'&&<EducationPanel title="Notifikasi Aktivitas" icon="bell">
      {noticeError?<div className="notice bad" role="alert">{noticeError}</div>:!notices?<Loading/>:notices.map((n)=><Link key={n.id} className={styles.feed}
        href={n.link||'/pusat-notifikasi'}><b>{n.title}</b><small>{n.body}</small></Link>)}
      <Link href="/pusat-notifikasi">Buka Pusat Notifikasi</Link>
    </EducationPanel>}
  </ModulePage>;
}

function Announcement({data,canEdit}) {
  const a=data;
  return <>
    <BackLink href="/chat?a=list">← Semua pengumuman</BackLink>
    <EducationPanel title={a.title} icon="/kampanye">
      <EducationFacts items={[
        ['Kategori',a.category],['Jadwal',a.announce_at?tglTs(a.announce_at):'Draf'],['Saluran',[a.portal?'Portal Peserta':null,a.team?'Notifikasi tim':null].filter(Boolean).join(' · ')],
        ...(a.delivery?[['Terkirim ke portal',a.delivery.sent],['Dibaca',a.delivery.read],['Dalam antrean',a.delivery.queued],['Gagal / dilewati',a.delivery.skipped]]:[]),
        ...(a.team&&canEdit?[['Notifikasi diterbitkan',a.team_sent_at?a.team_delivered:'Menunggu']]:[]),
      ]}/>
      <p className={styles.text}>{a.body}</p>
      {canEdit&&!a.announce_at&&<Link className="primary" href={'/chat?buat=1&draf='+a.id}>Lanjutkan Draf</Link>}
    </EducationPanel>
    <Lampiran title="Lampiran Pengumuman" entity="edu_announcement" id={a.id}/>
  </>;
}

function Compose({catalog,initial,onClose,onSent}) {
  const {kosId}=useKos();
  const [data,setData]=useState({title:'',category:'Umum',body:'',program_id:'',class_id:'',person:'',portal:true,team:false,
    ...initial,...(initial?{program_id:initial.program_id||'',class_id:initial.class_id||'',person:initial.person||''}:{})});
  const [id,setId]=useState(initial?.id||null);
  const [step,setStep]=useState(0);
  const [when,setWhen]=useState(fromWib(initial?.announce_at));
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const change=(key,value)=>setData((old)=>({...old,[key]:value,...(key==='program_id'?{class_id:'',person:''}:key==='class_id'?{person:''}:key==='category'&&value==='Internal'?{portal:false,team:true}:{})}));
  const save=async(queue)=>{
    if(busy)return;
    if(!data.title.trim()||!data.body.trim())return setError('Isi judul dan pesan.');
    setBusy(true);setError('');
    const {data:saved,error}=await supabase.rpc('edu_comm_save',{p_kos:kosId,p_id:id,p:{...data,announce_at:queue?(when?when+':00+07:00':new Date().toISOString()):null}});
    setBusy(false);
    if(error)return setError(errMsg(error));
    if(queue){toast(when?'Pengiriman dijadwalkan':'Pengumuman masuk antrean');onSent(saved);}
    else{setId(saved);toast('Draf disimpan');}
  };
  const people=catalog.people.filter((p)=>(!data.program_id||p.programs.includes(data.program_id))&&(!data.class_id||p.class_id===data.class_id));
  return <ModulePage>
    <button className="sm ghost" type="button" onClick={onClose}>← Pengumuman</button>
    <ModuleHero title="Buat Pengumuman" desc="Pilih penerima, lampiran, dan waktu pengiriman." art="aktivitas"/>
    <form className={styles.screen} onSubmit={(e)=>{e.preventDefault();if(step<2){setError('');setStep(step+1);}else save(true);}}>
      <EducationSteps labels={['Pesan','Penerima','Pengiriman']} step={step}/>
      {step===0&&<EducationPanel title="Isi Pengumuman" icon="/kampanye">
        <Field label="Judul"><input required maxLength={120} value={data.title} onChange={(e)=>change('title',e.target.value)}/></Field>
        <Field label="Kategori"><select value={data.category} onChange={(e)=>change('category',e.target.value)}>{types.map((t)=><option key={t}>{t}</option>)}</select></Field>
        <Field label="Pesan"><textarea required maxLength={1750} rows={7} value={data.body} onChange={(e)=>change('body',e.target.value)}/></Field>
        {!id&&<button type="button" className="sm" disabled={busy} onClick={()=>save(false)}>Simpan Draf untuk Unggah</button>}
      </EducationPanel>}
      {step===1&&<EducationPanel title="Pilih Penerima" icon="/penghuni">
        <Field label="Program"><select value={data.program_id} onChange={(e)=>change('program_id',e.target.value)}><option value="">Semua program</option>
          {catalog.programs.map((p)=><option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
        <Field label="Kelas"><select value={data.class_id} onChange={(e)=>change('class_id',e.target.value)}><option value="">Semua kelas</option>
          {catalog.classes.filter((p)=>!data.program_id||p.program_id===data.program_id).map((p)=><option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
        <Field label="Peserta tertentu"><select value={data.person} onChange={(e)=>change('person',e.target.value)}><option value="">Seluruh penerima sesuai filter</option>
          {people.map((p)=><option key={p.id} value={p.id}>{p.name} · {p.number}</option>)}</select></Field>
        <p className="small muted">{data.person?1:people.length} peserta dalam lingkup ini. Pengiriman portal dilakukan melalui percakapan pribadi masing-masing.</p>
      </EducationPanel>}
      {step===2&&<EducationPanel title="Saluran & Jadwal" icon="/jadwal">
        <label className="row"><input type="checkbox" checked={data.portal} disabled={data.category==='Internal'} onChange={(e)=>change('portal',e.target.checked)}/> Chat dan pengumuman di Portal Peserta</label>
        <label className="row"><input type="checkbox" checked={data.team} onChange={(e)=>change('team',e.target.checked)}/> Pusat Notifikasi tim</label>
        <Field label="Jadwalkan (WIB, kosongkan untuk kirim sekarang)"><input type="datetime-local" value={when} onChange={(e)=>setWhen(e.target.value)}/></Field>
        <p className="small muted">Notifikasi tim mengikuti preferensi penerima. Jika penerima disaring, notifikasi tim hanya ditujukan kepada staf yang ditugaskan.</p>
      </EducationPanel>}
      {error&&<div className="notice bad" role="alert">{error}</div>}
      <div className={styles.actions}>
        {step>0&&<button type="button" disabled={busy} onClick={()=>setStep(step-1)}>Kembali</button>}
        <button type="button" disabled={busy} onClick={()=>save(false)}>Simpan Draf</button>
        <button type="submit" className="primary" disabled={busy}>{busy?'Menyimpan…':step<2?'Lanjutkan →':when?'Jadwalkan Pengiriman':'Masukkan ke Antrean'}</button>
      </div>
    </form>
    {step===0&&id&&<Lampiran title="Dokumen & Foto" entity="edu_announcement" id={id}/>}
  </ModulePage>;
}
