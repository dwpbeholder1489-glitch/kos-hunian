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

const dateTime=new Intl.DateTimeFormat('id-ID',{timeZone:'Asia/Jakarta',dateStyle:'full',timeStyle:'short'});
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
  const go=(id)=>{setPage(id);setChat(null);setNotice('');};
  const openChat=(mode,text)=>{setPage('services');setChat({mode,text});};
  const logo=logoUrl(data?.business?.logo);
  const profile=data?.profile;
  const upcoming=data?.sessions.filter((item)=>item.can_checkin||Date.parse(item.start_at)>=Date.now()&&!['Selesai','Dibatalkan'].includes(item.session_status)).sort((a,b)=>a.start_at.localeCompare(b.start_at))||[];
  const history=data?.sessions.filter((item)=>!upcoming.includes(item)).sort((a,b)=>b.start_at.localeCompare(a.start_at))||[];
  return <main className={styles.shell}>
    <div className={styles.frame}>
      <header className={styles.brand}>
        {logo?<img src={logo} width="48" height="48" alt=""/>:<span className={styles.brandIcon}>{data?.business?.name?.slice(0,1)||'P'}</span>}
        <div><h1>{data?.business?.name||'Portal Peserta'}</h1>{data&&<p>Portal Peserta</p>}</div>
        {data&&<button className={styles.iconButton} aria-label="Pesan" onClick={()=>openChat('thread')}><NavIcon name="/chat"/></button>}
      </header>
      <div className={styles.content}>
        {chooser}
        {error&&<p className="notice bad" role="alert">{error}</p>}
        {notice&&<p className="notice" role="status">{notice}</p>}
        {!data&&!error&&<p>Memuat portal…</p>}
        {!data&&error&&<button onClick={onLeave}>Kembali ke akses portal</button>}
        {data&&page==='home'&&<>
          <section className={styles.hero} data-swimming={/\brenang\b/i.test(profile?.program||'')||undefined}>
            <div><p>Portal pembelajaran</p><h2>Halo, {data.name}</h2>
              <p>{[profile?.program,profile?.class].filter(Boolean).join(' · ')||'Jadwal, materi, dan layanan belajar Anda'}</p></div>
            <NavIcon name="edu-cap" size={86}/>
          </section>
          <div className={styles.shortcuts}>
            {[['Jadwal','/jadwal',()=>{go('learning');setActivity('schedule');}],['Materi & Tugas','edu-book',()=>{go('learning');setActivity('materials');}],
              ['Progres','/laporan',()=>go('progress')],['Pesan','/chat',()=>openChat('thread')]].map(([label,icon,onClick])=>
              <button key={label} onClick={onClick}><NavIcon name={icon}/>{label}</button>)}
          </div>
          <div className={styles.columns}>
            <section className="panel stack"><h2>Jadwal berikutnya</h2>
              {upcoming[0]?<Session item={upcoming[0]} check={check} busy={busy}/>:<p>Belum ada jadwal mendatang.</p>}
              <button onClick={()=>{go('learning');setActivity('schedule');}}>Lihat jadwal</button>
            </section>
            <section className="panel stack"><h2>Tagihan saya</h2><strong className={styles.amount}>{rp(data.balance||0)}</strong><p>Sisa pembayaran</p>
              <button onClick={()=>go('services')}>Lihat tagihan</button>
            </section>
            <section className="panel stack"><h2>Progres belajar</h2>
              {data.progress!=null?<Meter value={data.progress}/>:<p>Progres muncul setelah hasil evaluasi dipublikasikan.</p>}
              <button onClick={()=>go('progress')}>Lihat perkembangan</button>
            </section>
            <section className="panel stack"><h2>Pengumuman</h2><p>{data.announcement||'Belum ada pengumuman.'}</p>
              <button onClick={()=>openChat('announce')}>Buka pengumuman</button>
            </section>
          </div>
        </>}
        {data&&page==='learning'&&<>
          <h2>Aktivitas Pembelajaran</h2>
          <div className={styles.segment} aria-label="Aktivitas">
            <button aria-pressed={activity==='schedule'} onClick={()=>setActivity('schedule')}>Jadwal & Absensi</button>
            <button aria-pressed={activity==='materials'} onClick={()=>setActivity('materials')}>Materi & Tugas</button>
            <button aria-pressed={activity==='exams'} onClick={()=>setActivity('exams')}>Ujian</button>
          </div>
          {activity==='materials'?<ParticipantMaterials token={token} examsOnly={false}/>:activity==='exams'?<ParticipantMaterials key="exams" token={token} examsOnly/>:<>
            <section className="panel stack"><h3>Kelas Saya</h3><p>{[profile?.class,profile?.program,profile?.trainer].filter(Boolean).join(' · ')||'Belum ada kelas atau program aktif.'}</p></section>
            <section className="panel stack"><h3>Jadwal Mendatang</h3>{upcoming.length?upcoming.map((item)=><Session key={item.id} item={item} busy={busy} check={check}/>):<p>Belum ada jadwal mendatang.</p>}</section>
            <section className="panel stack"><h3>Riwayat Pertemuan</h3>{history.length?history.map((item)=><Session key={item.id} item={item} busy={busy} check={check}/>):<p>Belum ada riwayat pertemuan.</p>}</section>
          </>}
        </>}
        {data&&page==='progress'&&<>
          <h2>Perkembangan Peserta</h2>
          <section className="panel stack"><h3>Progres belajar</h3>{data.progress!=null?<Meter value={data.progress}/>:<p>Belum ada progres yang dipublikasikan.</p>}</section>
          <ParticipantEvaluations token={token}/><ParticipantCertificates token={token}/>
        </>}
        {data&&page==='services'&&<>
          <h2>Tagihan & Layanan</h2>
          {chat&&<ParticipantCommunication token={token} request={chat}/>}
          <ParticipantBills token={token} onPaymentHelp={(number)=>openChat('thread','Halo, saya ingin meminta instruksi atau mengirim bukti pembayaran untuk tagihan '+number+'.')}/>
          <section className="panel stack"><h3>Layanan Peserta</h3>
            {data.enrollment&&<p>{data.enrollment.package_name} · {data.enrollment.used} sesi terpakai{data.enrollment.remaining!=null?' · '+data.enrollment.remaining+' sesi tersisa':''}</p>}
            <p>Ajukan permintaan melalui chat. Pengelola mengonfirmasi biaya dan ketersediaan.</p>
            <div className={styles.segment}>{Object.entries(serviceMessages).map(([label,text])=><button key={label} onClick={()=>openChat('thread',text)}>{label}</button>)}</div>
            <button onClick={()=>openChat('thread')}>Hubungi pengelola</button>
          </section>
          {!chat&&<ParticipantCommunication token={token}/>}
        </>}
        {data&&page==='profile'&&<>
          <section className={styles.hero}><div><p>Profil peserta</p><h2>{profile?.name||data.name}</h2>{profile?.number&&<p>{profile.number}</p>}</div><NavIcon name="/akun" size={72}/></section>
          <section className="panel stack"><h3>Program & Kelas</h3>
            <dl className="kv"><dt>Program</dt><dd>{profile?.program||'—'}</dd><dt>Kelas</dt><dd>{profile?.class||'—'}</dd><dt>Pengajar</dt><dd>{profile?.trainer||'—'}</dd></dl>
            <button onClick={()=>go('progress')}>Lihat sertifikat</button><button onClick={()=>go('services')}>Riwayat pembayaran</button><button onClick={onLeave}>Keluar dari portal</button>
          </section>
        </>}
      </div>
      <footer className={styles.footer}>Didukung oleh PRASARA</footer>
      {data&&<nav className={styles.nav} aria-label="Navigasi portal">
        {sections.map(([id,label,icon])=><button key={id} aria-current={page===id?'page':undefined} onClick={()=>go(id)}><NavIcon name={icon}/>{label}</button>)}
      </nav>}
    </div>
  </main>;
}

function Session({item,busy,check}) {
  return <article className={styles.session}>
    <div><strong>{item.name}</strong><p>{dateTime.format(new Date(item.start_at))} WIB{item.minutes?' · '+item.minutes+' menit':''}</p>
      {[item.trainer,item.location].some(Boolean)&&<p>{[item.trainer,item.location].filter(Boolean).join(' · ')}</p>}
      {item.material&&<p>{item.material}</p>}</div>
    <span>{item.status||item.session_status}</span>
    {item.can_checkin&&<button className="primary" disabled={busy} onClick={()=>check(item.id)}>Check-in</button>}
  </article>;
}

function Meter({value}) {
  return <div className={styles.meter}><progress aria-label="Progres belajar" value={value} max="100"/><b>{value}%</b></div>;
}
