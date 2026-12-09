'use client';

import {useEffect,useState} from 'react';
import {supabase} from '@/lib/supabase';
import {errMsg,rp} from '@/lib/format';
import {logoUrl} from '@/lib/logo';
import NavIcon from '@/components/NavIcon';
import ParticipantMaterials from '@/components/ParticipantMaterials';
import ParticipantEvaluations from '@/components/ParticipantEvaluations';
import ParticipantCertificates from '@/components/ParticipantCertificates';
import ParticipantBills from '@/components/ParticipantBills';
import ParticipantCommunication from '@/components/chat/ParticipantCommunication';
import styles from './portal.module.css';

const zone={timeZone:'Asia/Jakarta'};
const weekday=new Intl.DateTimeFormat('id-ID',{...zone,weekday:'long'});
const dayOfMonth=new Intl.DateTimeFormat('id-ID',{...zone,day:'2-digit'});
const monthYear=new Intl.DateTimeFormat('id-ID',{...zone,month:'short',year:'numeric'});
const clock=new Intl.DateTimeFormat('id-ID',{...zone,hour:'2-digit',minute:'2-digit'});
const appearance={
  home:['edu-cap','Portal Peserta','Jadwal, perkembangan, dan layanan belajar Anda.'],
  learning:['edu-attendance','Aktivitas Pembelajaran','Kelola jadwal, absensi, materi, tugas, dan ujian pembelajaran Anda.'],
  progress:['edu-progress','Perkembangan Peserta','Pantau hasil evaluasi, capaian kompetensi, dan sertifikat Anda.'],
  services:['edu-bill','Tagihan & Layanan','Lihat tagihan, kuitansi, dan ajukan layanan kepada pengelola.'],
  profile:['/akun','Profil Peserta','Lihat identitas peserta, program, kelas, dan pengajar.'],
};
const validToken=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const sections=[
  ['home','Beranda','/beranda'],['learning','Aktivitas','/jadwal'],['progress','Perkembangan','/laporan'],
  ['services','Tagihan & Layanan','/tagihan'],['profile','Profil','/akun'],
];
const serviceMessages={
  'Perpanjang paket':'Halo, saya ingin meminta informasi perpanjangan paket.',
  'Booking sesi':'Halo, saya ingin mengajukan booking sesi. Waktu pilihan saya: ',
  'Ajukan sesi pengganti':'Halo, saya ingin mengajukan sesi pengganti. Sesi dan waktu yang saya usulkan: ',
};

export default function ParticipantPortal() {
  const [link,setLink]=useState(null);
  const [user,setUser]=useState(null);
  const [family,setFamily]=useState([]);
  const [familyToken,setFamilyToken]=useState('');
  const [email,setEmail]=useState('');
  const [emailSent,setEmailSent]=useState(false);
  const [accountError,setAccountError]=useState('');
  const [accountBusy,setAccountBusy]=useState(false);
  useEffect(()=>{
    const readLink=()=>{
      const hash=window.location.hash.slice(1);
      const invite=hash.startsWith('undangan=');
      const value=invite?hash.slice(9):hash;
      setLink({invite:invite&&validToken.test(value)?value:'',pass:!invite&&validToken.test(value)?value:''});
    };
    readLink();
    window.addEventListener('hashchange',readLink);
    const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,session)=>setUser(session?.user?.email_confirmed_at?session.user:null));
    return ()=>{window.removeEventListener('hashchange',readLink);subscription.unsubscribe();};
  },[]);
  useEffect(()=>{
    let current=true;
    if(!user){setFamily([]);setFamilyToken('');return;}
    supabase.rpc('edu_portal_family_access').then(({data,error})=>{
      if(!current)return;
      if(error){setAccountError(errMsg(error));return;}
      setFamily(data);setFamilyToken((previous)=>data.some((item)=>item.token===previous)?previous:data[0]?.token||'');
    });
    return ()=>{current=false;};
  },[user]);
  const signIn=async(event)=>{
    event.preventDefault();
    setAccountBusy(true);setAccountError('');
    const {error}=await supabase.auth.signInWithOtp({email:email.trim(),options:{emailRedirectTo:window.location.origin+window.location.pathname}});
    setAccountBusy(false);
    if(error)setAccountError(errMsg(error));
    else setEmailSent(true);
  };
  const claim=async()=>{
    setAccountBusy(true);setAccountError('');
    const {data,error}=await supabase.rpc('edu_portal_family_access',{p_invitation:link.invite});
    setAccountBusy(false);
    if(error){setAccountError(errMsg(error));return;}
    setFamily(data);setFamilyToken(data[0]?.token||'');
    window.history.replaceState(null,'',window.location.pathname);
    setLink({invite:'',pass:''});
  };
  const leave=async()=>{
    if(user)await supabase.auth.signOut({scope:'local'});
    setFamily([]);setFamilyToken('');setEmailSent(false);setAccountError('');
    window.history.replaceState(null,'',window.location.pathname);
    setLink({invite:'',pass:''});
  };
  const token=link?.pass||familyToken;
  const chooser=family.length>0&&<label className={styles.switcher}>Profil keluarga
    <select value={link?.pass?'':familyToken} onChange={(e)=>{
      if(!e.target.value)return;
      window.history.replaceState(null,'',window.location.pathname);
      setLink({invite:'',pass:''});setFamilyToken(e.target.value);
    }}>
      {link?.pass&&<option value="">Tautan pribadi</option>}
      {family.map((child)=><option key={child.token} value={child.token}>{child.name} · {child.business}</option>)}
    </select>
  </label>;
  if(token&&!link?.invite)return <PortalView key={token} token={token} chooser={chooser} onLeave={leave}/>;
  return <main className={styles.shell}>
    <div className={styles.frame}>
      <header className={styles.brand}><span className={styles.brandIcon}><NavIcon name="/halaman"/></span><h1>Portal Peserta</h1></header>
      <div className={styles.content}>
        <section className="panel stack">
          <h2>{link?.invite?'Undangan akses keluarga':'Akses Portal Peserta'}</h2>
          {!link?<p>Memuat portal…</p>:<>
            {!user&&<p>Buka tautan pribadi atau pindai QR dari lembaga. Untuk akun keluarga, masuk dengan email yang menerima undangan.</p>}
            {user&&link.invite&&<><p>Tautkan profil peserta ke akun <b>{user.email}</b>.</p><button className="primary" disabled={accountBusy} onClick={claim}>Tautkan profil</button></>}
            {user&&!link.invite&&<p>Buka undangan dari lembaga untuk menambahkan profil peserta ke akun ini.</p>}
            {!user&&(emailSent?<p role="status">Periksa email untuk tautan masuk. Setelah email terverifikasi, buka kembali undangan dari lembaga untuk menautkan profil.</p>:
              <form className="stack" onSubmit={signIn}><label>Email wali<input type="email" autoComplete="email" value={email} onChange={(e)=>setEmail(e.target.value)} required/></label>
                <button className="primary" disabled={accountBusy}>Kirim tautan masuk</button></form>)}
            {user&&<button onClick={leave}>Keluar dari akun</button>}
            {accountError&&<p role="alert" className="notice bad">{accountError}</p>}
          </>}
        </section>
      </div>
      <footer className={styles.footer}>Didukung oleh PRASARA</footer>
    </div>
  </main>;
}

function PortalView({token,chooser,onLeave}) {
  const [data,setData]=useState(null);
  const [page,setPage]=useState('home');
  const [activity,setActivity]=useState('schedule');
  const [chat,setChat]=useState(null);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    let current=true;
    supabase.rpc('edu_portal_home',{p_token:token}).then(({data,error})=>{
      if(current){setData(data);setError(error||!data?'Tautan tidak tersedia atau sudah kedaluwarsa. Hubungi pengelola.':'');}
    });
    return ()=>{current=false;};
  },[token]);
  const check=async(id)=>{
    setBusy(true);setError('');
    const {error}=await supabase.rpc('edu_att_portal',{p_token:token,p_session:id});
    if(error)setError(errMsg(error));
    else {
      setNotice('Kehadiran berhasil dicatat.');
      const response=await supabase.rpc('edu_portal_home',{p_token:token});
      if(response.data)setData(response.data);
    }
    setBusy(false);
  };
  const feature=(key)=>data?.features?.[key]!==false;
  const learningItems=[['schedule','Jadwal & Absensi','/jadwal','schedule'],['materials','Materi & Tugas','edu-book','materials'],['exams','Ujian','edu-registration','assignments']].filter(([, , ,key])=>feature(key));
  const activeActivity=learningItems.some(([id])=>id===activity)?activity:learningItems[0]?.[0];
  const showPage=(id)=>(id!=='learning'||learningItems.length>0)&&(id!=='progress'||feature('grades')||feature('certificates'));
  const go=(id)=>{if(!showPage(id))return;setPage(id);setChat(null);setNotice('');window.scrollTo(0,0);};
  const openChat=(mode,text)=>{go('services');setChat({mode,text});};
  const logo=logoUrl(data?.business?.logo);
  const profile=data?.profile;
  const [heroIcon,heroTitle,heroSubtitle]=appearance[page];
  const sessions=data?.sessions?.map((item)=>feature('attendance')?item:{...item,can_checkin:false})||[];
  const upcoming=sessions.filter((item)=>item.can_checkin||Date.parse(item.start_at)>=Date.now()&&!['Selesai','Dibatalkan'].includes(item.session_status)).sort((a,b)=>a.start_at.localeCompare(b.start_at));
  const history=sessions.filter((item)=>!upcoming.includes(item)).sort((a,b)=>b.start_at.localeCompare(a.start_at));
  return <main className={styles.shell}>
    <div className={styles.frame}>
      <header className={styles.hero} data-page={page}>
        <div className={styles.institution}>
          {logo&&<img src={logo} width="26" height="26" alt=""/>}
          <span>{data?.business?.name||'Portal Peserta'}</span>
          {data&&feature('communication')&&<button className={styles.iconButton} aria-label="Pesan" onClick={()=>openChat('thread')}><NavIcon name="/chat" size={20}/></button>}
        </div>
        <div className={styles.heroText}>
          <NavIcon name={heroIcon} size={31}/>
          <div><h1>{data&&page==='home'?'Halo, '+data.name:heroTitle}</h1><p>{heroSubtitle}</p></div>
        </div>
        <img className={styles.heroArt} src="/portal-belajar.webp" alt="" aria-hidden="true"/>
      </header>
      <div className={styles.content}>
        {chooser}
        {error&&<p className="notice bad" role="alert">{error}</p>}
        {notice&&<p className="notice" role="status">{notice}</p>}
        {!data&&!error&&<p>Memuat portal…</p>}
        {!data&&error&&<button onClick={onLeave}>Kembali ke akses portal</button>}
        {data&&page==='home'&&<>
          {(profile?.class||profile?.program)&&<ClassCard profile={profile}/>}
          <div className={styles.shortcuts}>
            {[['Jadwal','/jadwal',()=>{go('learning');setActivity('schedule');},'schedule'],['Materi & Tugas','edu-book',()=>{go('learning');setActivity('materials');},'materials'],
              ['Progres','/laporan',()=>go('progress'),'grades'],['Pesan','/chat',()=>openChat('thread'),'communication']].filter(([, , ,key])=>feature(key)).map(([label,icon,onClick])=>
              <button key={label} onClick={onClick}><NavIcon name={icon}/>{label}</button>)}
          </div>
          <div className={styles.columns}>
            {feature('schedule')&&<section className="panel stack"><h2 className={styles.cardTitle}><NavIcon name="/jadwal"/>Jadwal berikutnya</h2>
              {upcoming[0]?<Session item={upcoming[0]} check={check} busy={busy}/>:<p>Belum ada jadwal mendatang.</p>}
              <button onClick={()=>{go('learning');setActivity('schedule');}}>Lihat jadwal</button>
            </section>}
            {feature('billing')&&<section className="panel stack"><h2 className={styles.cardTitle}><NavIcon name="edu-bill"/>Tagihan saya</h2><strong className={styles.amount}>{rp(data.balance||0)}</strong><p>Sisa pembayaran</p>
              <button onClick={()=>go('services')}>Lihat tagihan</button>
            </section>}
            {feature('grades')&&<section className="panel stack"><h2 className={styles.cardTitle}><NavIcon name="edu-progress"/>Progres belajar</h2>
              {data.progress!=null?<Meter value={data.progress}/>:<p>Progres muncul setelah hasil evaluasi dipublikasikan.</p>}
              <button onClick={()=>go('progress')}>Lihat perkembangan</button>
            </section>}
            {feature('communication')&&<section className="panel stack"><h2 className={styles.cardTitle}><NavIcon name="/kampanye"/>Pengumuman</h2><p>{data.announcement||'Belum ada pengumuman.'}</p>
              <button onClick={()=>openChat('announce')}>Buka pengumuman</button>
            </section>}
          </div>
        </>}
        {data&&page==='learning'&&<>
          <div className={styles.learningTabs} aria-label="Aktivitas">
            {learningItems.map(([id,title,icon])=>
              <button key={id} aria-pressed={activeActivity===id} onClick={()=>setActivity(id)}><NavIcon name={icon} size={19}/>{title}</button>)}
          </div>
          {activeActivity==='materials'?<ParticipantMaterials token={token} examsOnly={false}/>:activeActivity==='exams'?<ParticipantMaterials key="exams" token={token} examsOnly/>:activeActivity==='schedule'&&<>
            <ClassCard profile={profile}/>
            <SessionList title="Jadwal Mendatang" icon="/jadwal" items={upcoming} empty="Belum ada jadwal mendatang." check={check} busy={busy}/>
            <SessionList title="Riwayat Pertemuan" icon="clock" items={history} empty="Belum ada riwayat pertemuan." check={check} busy={busy} compact/>
          </>}
        </>}
        {data&&page==='progress'&&<>
          {feature('grades')&&<><section className="panel stack"><h3 className={styles.cardTitle}><NavIcon name="edu-progress"/>Progres belajar</h3>{data.progress!=null?<Meter value={data.progress}/>:<p>Belum ada progres yang dipublikasikan.</p>}</section><ParticipantEvaluations token={token}/></>}
          {feature('certificates')&&<ParticipantCertificates token={token}/>}
        </>}
        {data&&page==='services'&&<>
          {feature('billing')&&<section className={styles.summaryCard}><NavIcon name="edu-bill" size={30}/><div><span>Sisa tagihan</span><strong>{rp(data.balance||0)}</strong></div></section>}
          {feature('communication')&&chat&&<ParticipantCommunication token={token} request={chat}/>}
          {feature('billing')&&<ParticipantBills token={token} onPaymentHelp={feature('communication')?(number)=>openChat('thread','Halo, saya ingin meminta instruksi atau mengirim bukti pembayaran untuk tagihan '+number+'.'):null}/>}
          <section className="panel stack"><h3 className={styles.cardTitle}><NavIcon name="edu-menu"/>Layanan Peserta</h3>
            {data.enrollment&&<p>{data.enrollment.package_name} · {data.enrollment.used} sesi terpakai{data.enrollment.remaining!=null?' · '+data.enrollment.remaining+' sesi tersisa':''}</p>}
            {feature('communication')&&<>
              <p>Ajukan permintaan melalui chat. Pengelola mengonfirmasi biaya dan ketersediaan.</p>
              <div className={styles.segment}>{Object.entries(serviceMessages).map(([label,text])=><button key={label} onClick={()=>openChat('thread',text)}>{label}</button>)}</div>
              <button onClick={()=>openChat('thread')}>Hubungi pengelola</button>
            </>}
          </section>
          {feature('communication')&&!chat&&<ParticipantCommunication token={token}/>}
        </>}
        {data&&page==='profile'&&<>
          <section className={styles.summaryCard}><NavIcon name="/akun" size={30}/>
            <div><strong>{profile?.name||data.name}</strong>{profile?.number&&<span>{profile.number}</span>}</div>
          </section>
          <section className="panel stack"><h3 className={styles.cardTitle}><NavIcon name="edu-cap"/>Program & Kelas</h3>
            <dl className="kv"><dt>Program</dt><dd>{profile?.program||'—'}</dd><dt>Kelas</dt><dd>{profile?.class||'—'}</dd><dt>Pengajar</dt><dd>{profile?.trainer||'—'}</dd></dl>
            {feature('certificates')&&<button onClick={()=>go('progress')}>Lihat sertifikat</button>}{feature('billing')&&<button onClick={()=>go('services')}>Riwayat pembayaran</button>}<button onClick={onLeave}>Keluar dari portal</button>
          </section>
        </>}
      </div>
      <footer className={styles.footer}>Didukung oleh PRASARA</footer>
      {data&&<nav className={styles.nav} aria-label="Navigasi portal">
        {sections.filter(([id])=>showPage(id)).map(([id,label,icon])=><button key={id} aria-current={page===id?'page':undefined} onClick={()=>go(id)}><NavIcon name={icon}/>{label}</button>)}
      </nav>}
    </div>
  </main>;
}

function ClassCard({profile}) {
  if(!profile?.class&&!profile?.program)return <section className="panel stack"><h2>Kelas Saya</h2><p>Belum ada kelas atau program aktif.</p></section>;
  return <details className={styles.classCard}>
    <summary>
      <span className={styles.classIcon}><NavIcon name="edu-cap" size={28}/></span>
      <span><small>Kelas Saya</small><strong>{profile.class||profile.program}</strong>
        <small>{[profile.trainer,profile.class&&profile.program].filter(Boolean).join(' · ')}</small></span>
      <NavIcon name="next" size={18}/>
    </summary>
    <dl className="kv"><dt>Program</dt><dd>{profile.program||'—'}</dd><dt>Pengajar</dt><dd>{profile.trainer||'—'}</dd></dl>
  </details>;
}

function SessionList({title,icon,items,empty,check,busy,compact=false}) {
  const [expanded,setExpanded]=useState(false);
  return <section className="panel stack">
    <div className={styles.sectionHead}><h2 className={styles.cardTitle}><NavIcon name={icon}/>{title}</h2>
      {items.length>1&&<button className={styles.seeAll} aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>
        {expanded?'Ringkas':'Lihat Semua'}<NavIcon name="next" size={15}/>
      </button>}
    </div>
    {items.length?(expanded?items:items.slice(0,1)).map((item)=>
      <Session key={item.id} item={item} busy={busy} check={check} compact={compact}/>):<p>{empty}</p>}
  </section>;
}

function Session({item,busy,check,compact=false}) {
  const start=new Date(item.start_at);
  const end=new Date(start.getTime()+Number(item.minutes||0)*60000);
  const status=item.status||item.session_status;
  return <article className={styles.session} data-compact={compact||undefined}>
    <time className={styles.dateTile} dateTime={item.start_at}><small>{weekday.format(start)}</small><strong>{dayOfMonth.format(start)}</strong><small>{monthYear.format(start)}</small></time>
    <div className={styles.sessionInfo}><strong>{item.name}</strong>
      <p><NavIcon name="clock" size={16}/>{clock.format(start)}{item.minutes?' – '+clock.format(end):''} WIB{item.minutes?' ('+item.minutes+' menit)':''}</p>
      {item.trainer&&<p><NavIcon name="/akun" size={16}/>{item.trainer}</p>}
      {item.location&&<p><NavIcon name="/properti" size={16}/>{item.location}</p>}
    </div>
    {item.material&&<div className={styles.material}><NavIcon name="edu-book" size={20}/><div><b>Materi</b><br/>{item.material}</div></div>}
    <div className={styles.sessionFoot}>
      {status&&<span><NavIcon name="edu-attendance" size={16}/>{status}</span>}
      {item.can_checkin&&<button className="primary" disabled={busy} onClick={()=>check(item.id)}>Check-in</button>}
    </div>
  </article>;
}

function Meter({value}) {
  return <div className={styles.meter}><progress aria-label="Progres belajar" value={value} max="100"/><b>{value}%</b></div>;
}
