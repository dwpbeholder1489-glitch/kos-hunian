'use client';
import Link from 'next/link';
import { usePathname,useRouter } from 'next/navigation';
import { useEffect,useState,useRef } from 'react';
import { useKos } from '@/components/KosProvider';
import { LogoMark } from '@/components/Logo';
import NavIcon from '@/components/NavIcon';
import { Dropdown } from '@/components/AppShell';
import { TERMINAL, defaults,sections,hrefFor,isSection,availableWorkspace } from '@/lib/owner-terminal.mjs';
import styles from './owner-terminal.module.css';
import OwnerDashboardHost from './OwnerDashboardHost';

const ENDPOINT='/api/owner-terminal';
const descriptions={
  monitor:'Pemantauan operasional lintas bisnis akan dikembangkan pada fase berikutnya.',
  portfolio:'Portofolio aset dan investasi belum terhubung.',
  capital:'Analisis modal belum tersedia di Owner Terminal.',
  intelligence:'Insight dan indikator keputusan belum tersedia.',
};
const selection=[
  ['theme','Tema',[['light','Enterprise Light'],['dark','Forest Dark'],['system','Ikuti sistem']]],
  ['density','Kepadatan',[['compact','Ringkas'],['comfortable','Lapang']]],
  ['landing','Halaman awal',sections.map(([id,name])=>[id,name])],
  ['locale','Format angka',[['id-ID','Indonesia'],['en-US','Amerika Serikat']]],
  ['currency','Mata uang tampilan',[['IDR','IDR · Rupiah'],['USD','USD'],['SGD','SGD'],['EUR','EUR']]],
];
async function api(token,options={}) {
  const response=await fetch(ENDPOINT,{method:options.method??'GET',signal:options.signal,cache:'no-store',
    headers:{Authorization:'Bearer '+token,...(options.body?{'Content-Type':'application/json'}:{})},
    body:options.body?JSON.stringify(options.body):undefined});
  if(!response.ok) throw Object.assign(new Error('Owner Terminal'),{status:response.status});
  return response.json();
}

export default function OwnerTerminal({children}) {
  const path=usePathname();
  const section=(path.startsWith(TERMINAL+'/') ? path.slice(TERMINAL.length+1) : '').replace(/\/$/,'');
  const valid=isSection(section);
  const {session,user,pickKos}=useKos();
  const token=session?.access_token;
  const uid=user?.id;
  const router=useRouter();
  const [state,setState]=useState(null);
  const [retry,setRetry]=useState(0);
  const logged=useRef(null);
  const landing=useRef(null);
  const [prefs,setPrefs]=useState(defaults);
  const [workspace,setWorkspace]=useState(null);
  const [saving,setSaving]=useState(false);
  const [saveError,setSaveError]=useState('');
  const [search,setSearch]=useState(false);
  const [query,setQuery]=useState('');
  const dialog=useRef(null);
  const searchInput=useRef(null);
  const pending=useRef(false);
  const liveUid=useRef(uid);
  liveUid.current=uid;

  useEffect(()=>{
    if(!token||!uid||!valid) {
      if(!token||!uid){logged.current=null;setState(null);}
      return;
    }
    const ctrl=new AbortController();
    if(logged.current?.uid!==uid)logged.current=null;
    let busy=false;
    async function load(initial) {
      if(busy)return;
      busy=true;
      try {
        const entry=logged.current?.uid!==uid;
        const data=await api(token,{method:entry?'POST':'GET',signal:ctrl.signal});
        if(ctrl.signal.aborted||liveUid.current!==uid)return;
        if(entry)logged.current={uid};
        if(initial) {
          setPrefs(data.preferences);
          setWorkspace(current=>{
            if(current?.uid===uid)return current;
            let remembered;
            try{remembered=sessionStorage.getItem('prasara.owner-terminal.workspace:'+uid);}catch{}
            return {uid,key:availableWorkspace(remembered,data.businesses)?remembered:data.preferences.workspace};
          });
          setSaveError('');
        }
        setState({uid,businesses:data.businesses});
      } catch(e) {
        if(!ctrl.signal.aborted&&liveUid.current===uid)setState({uid,error:e.status===401||e.status===403?'denied':'unavailable'});
      } finally { busy=false; }
    }
    load(true);
    const refresh=()=>{if(!document.hidden)load(false);};
    const id=setInterval(refresh,60000);
    document.addEventListener('visibilitychange',refresh);
    return ()=>{ctrl.abort();clearInterval(id);document.removeEventListener('visibilitychange',refresh);};
  },[token,uid,retry,valid]);

  const ready=Boolean(valid&&uid&&token&&state?.uid===uid&&!state.error);
  useEffect(()=>{
    if(!ready||!user?.id||landing.current===user.id)return;
    landing.current=user.id;
    if(!section&&prefs.landing)router.replace(hrefFor(prefs.landing));
  },[ready,section,prefs.landing,router,user?.id]);

  useEffect(()=>{
    if(!ready)return;
    const key=(event)=>{
      if((event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==='k'){
        event.preventDefault();setSearch(previous=>!previous);
      }
    };
    window.addEventListener('keydown',key);
    return()=>window.removeEventListener('keydown',key);
  },[ready]);

  useEffect(()=>{
    const el=dialog.current;
    if(!el)return;
    if(search&&ready&&!el.open){el.showModal();searchInput.current?.focus();}
    else if((!search||!ready)&&el.open)el.close();
  },[search,ready]);

  async function save(change) {
    if(!ready||pending.current)return;
    const previous=prefs;
    const next={...prefs,...change};
    pending.current=true;
    setSaving(true);
    setSaveError('');
    setPrefs(next);
    try {
      const data=await api(token,{method:'PATCH',body:next});
      if(liveUid.current===uid)setPrefs(data.preferences);
    } catch(e) {
      if(liveUid.current!==uid)return;
      if(e.status===401||e.status===403){setState({uid,error:'denied'});return;}
      setPrefs(previous);
      setSaveError('Preferensi belum tersimpan. Coba ulangi perubahan.');
    } finally {pending.current=false;setSaving(false);}
  }

  if(!valid)return children;
  if(!ready) {
    const error=state?.uid===uid?state?.error:null;
    const denied=error==='denied'||session===null;
    return <main className={styles.gate}><LogoMark size={38}/>
      {denied?<><h1>Akses tidak tersedia</h1><p>Halaman ini tidak tersedia untuk sesi yang sedang digunakan.</p><Link className="btn" href={session?'/bisnis':'/masuk'}>{session?'Kembali ke PRASARA Business':'Masuk ke PRASARA'}</Link></>:
       error?<><h1>Halaman belum bisa dibuka</h1><p>Koneksi ke layanan akses belum berhasil.</p><button className="btn" onClick={()=>setRetry(v=>v+1)}>Coba lagi</button></>:
       <><div className={styles.skeleton} aria-hidden="true"/><p role="status">Memeriksa akses…</p></>}
    </main>;
  }

  const businesses=state.businesses;
  const choices=[['all','Semua Bisnis'],...businesses.map(b=>[b.id,b.name]),['personal','Keuangan Pribadi']];
  const selected=workspace?.uid===user?.id&&availableWorkspace(workspace.key,businesses)?workspace.key:'all';
  const workspaceName=choices.find(([id])=>id===selected)?.[1];
  const sectionName=sections.find(([id])=>id===section)?.[1];
  const isDashboard=!section||section==='monitor';
  const filtered=label=>label.toLowerCase().includes(query.trim().toLowerCase());
  function choose(key) {try{sessionStorage.setItem('prasara.owner-terminal.workspace:'+user?.id,key);}catch{} setWorkspace({uid:user?.id,key});setSearch(false);}
  function command(key){setSearch(true);setQuery(key??'');}
  const navLinks=sections.map(([id,name,icon])=><Link key={id} href={hrefFor(id)} title={name} aria-label={name} aria-current={section===id?'page':undefined}>
    <NavIcon name={icon} size={19}/><span>{name}</span>
  </Link>);

  return <div className={styles.root} data-theme={prefs.theme} data-density={prefs.density} data-collapsed={prefs.collapsed} data-private={prefs.hideValues}>
    <aside className={styles.sidebar}>
      <Link className={styles.brand} href="/bisnis"><LogoMark size={28}/><span>PRASARA</span></Link>
      <div className={styles.terminalLabel}>OWNER TERMINAL</div>
      <nav aria-label="Menu Owner Terminal">{navLinks}</nav>
      <button className={styles.railButton} type="button" onClick={()=>save({collapsed:!prefs.collapsed})} disabled={saving}
        aria-label={prefs.collapsed?'Lebarkan sidebar':'Ciutkan sidebar'}>{prefs.collapsed?'»':'«'}<span> Ciutkan</span></button>
    </aside>
    <header className={styles.header}>
      <Link className={styles.mobileBrand} href="/bisnis" aria-label="PRASARA Business"><LogoMark size={25}/><span className={styles.mobileWordmark}>PRASARA</span></Link>
      <select aria-label="Workspace aktif" value={selected} onChange={e=>choose(e.target.value)}>
        {choices.map(([k,label])=><option key={k} value={k}>{label}</option>)}
      </select>
      <div className={styles.actions}>
        <button className={styles.icon} onClick={()=>command()} aria-label="Pencarian perintah" title="Pencarian (Ctrl/⌘ + K)"><NavIcon name="/pencarian" size={19}/></button>
        <button className={styles.icon} onClick={()=>save({hideValues:!prefs.hideValues})} disabled={saving} aria-pressed={prefs.hideValues}
          aria-label={prefs.hideValues?'Tampilkan nominal':'Sembunyikan nominal'} title={prefs.hideValues?'Tampilkan nominal':'Sembunyikan nominal'}>
          <NavIcon name={prefs.hideValues?'lock':'/dana'} size={19}/></button>
        <Link className={styles.icon} href="/pusat-notifikasi" aria-label="Notifikasi PRASARA" title="Notifikasi PRASARA"><NavIcon name="bell" size={19}/></Link>
        <Dropdown label="Menu profil" className={styles.icon} button={<NavIcon name="/akun" size={19}/>}>
          <Link href="/akun" role="menuitem">Akun PRASARA</Link><Link href="/bisnis" role="menuitem">Kembali ke PRASARA Business</Link>
        </Dropdown>
      </div>
    </header>
    <main className={styles.main}>
      {isDashboard?<h1 className={styles.screenReaderTitle}>{sectionName}</h1>:<>
        <div className={styles.eyebrow}>OWNER TERMINAL <span>Privat</span></div>
        <h1>{sectionName}</h1><p className={styles.sub}>{workspaceName}</p>
      </>}
      {saveError&&<p className={styles.error} role="alert">{saveError}</p>}
      {section==='settings'?<section className={styles.panel} aria-label="Preferensi pribadi">
        <h2>Preferensi pribadi</h2><p>Hanya berlaku untuk akun Anda di Owner Terminal.</p>
        <div className={styles.form}>
          {selection.map(([key,label,values])=><label key={key}>{label}<select value={prefs[key]} disabled={saving} onChange={e=>save({[key]:e.target.value})}>
            {values.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>)}
          <label>Workspace awal<select value={availableWorkspace(prefs.workspace,businesses)?prefs.workspace:'all'} disabled={saving}
            onChange={e=>save({workspace:e.target.value})}>{choices.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
          <label className={styles.check}><input type="checkbox" checked={prefs.hideValues} disabled={saving} onChange={e=>save({hideValues:e.target.checked})}/> Sembunyikan nominal</label>
          <label className={styles.check}><input type="checkbox" checked={prefs.collapsed} disabled={saving} onChange={e=>save({collapsed:e.target.checked})}/> Ciutkan sidebar</label>
        </div>
      </section>:section&&section!=='monitor'?<section className={styles.panel}><span className={styles.badge}>Segera hadir</span><h2>{sectionName}</h2><p>{descriptions[section]}</p></section>:null}
      <OwnerDashboardHost key={uid} active={isDashboard} token={token} workspace={{key:selected,name:workspaceName,type:businesses.find(b=>b.id===selected)?.business_type}}
        privacy={prefs.hideValues} locale={prefs.locale} currency={prefs.currency} onShowFinancials={()=>save({hideValues:false})} privacySaving={saving} onChooseWorkspace={()=>command()}
        onLoss={()=>setState({uid,error:'denied'})}
        onNavigate={(business,href)=>{if(businesses.some(b=>b.id===business)){pickKos(business);router.push(href);}}}/>
    </main>
    <nav className={styles.bottom} aria-label="Navigasi cepat Owner Terminal">{navLinks}</nav>
    <dialog ref={dialog} className={styles.dialog} onClose={()=>{setSearch(false);setQuery('');}} onClick={e=>{if(e.target===e.currentTarget)e.currentTarget.close();}}>
      <div className={styles.command}>
        <div className={styles.commandTop}><h2>Command Center</h2><button className={styles.icon} type="button" onClick={()=>setSearch(false)} aria-label="Tutup pencarian">×</button></div>
        <input ref={searchInput} type="search" aria-label="Cari menu atau workspace" placeholder="Cari menu atau workspace…" value={query} onChange={e=>setQuery(e.target.value)}/>
        <div className={styles.results}>
          <h3>Menu</h3>{sections.filter(([,label])=>filtered(label)).map(([id,label])=><Link key={id} href={hrefFor(id)} onClick={()=>setSearch(false)}>{label}</Link>)}
          <h3>Workspace</h3>{choices.filter(([,label])=>filtered(label)).map(([key,label])=><button type="button" key={key} onClick={()=>choose(key)}>{label}</button>)}
          {!sections.some(([,label])=>filtered(label))&&!choices.some(([,label])=>filtered(label))&&<p>Tidak ditemukan.</p>}
        </div>
      </div>
    </dialog>
  </div>;
}
