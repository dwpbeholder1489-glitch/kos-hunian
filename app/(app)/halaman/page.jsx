'use client';
import { SharePanel } from '@/components/Bagikan';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { useKos } from '@/components/KosProvider';
import { ModulePage, ModuleHero, ModuleMetrics, ModuleSection, ModuleNote } from '@/components/ModulePage';
import LogoUpload from '@/components/LogoUpload';
import EntityPhotos from '@/components/media/EntityPhotos';
import { Field, Loading, toast } from '@/components/ui';
import { errMsg, angka, rp, tglTs } from '@/lib/format';
import { canArea, isEducation, tabsFor } from '@/lib/business';
import { hasFeature } from '@/lib/plan';
import FiturUpgrade from '@/components/FiturUpgrade';
import CaraBayarToggle from '@/components/CaraBayarToggle';
import BusinessPortalPublic from '@/components/BusinessPortalPublic';
import NavIcon from '@/components/NavIcon';
import styles from './portal.module.css';

const LINK_PRESETS = [['📍 Lokasi (Google Maps)', 'Lokasi (Google Maps)'], ['📷 Instagram', 'Instagram'], ['🖼️ Foto (Google Drive/Photos)', 'Foto'], ['🎵 TikTok', 'TikTok']];
const slugify = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

// Halaman bisnis publik (blueprint 24, Phase 1): pemilik mengisi & menerbitkan profil, katalog, formulir; permintaan masuk ke Prospek
export default function Halaman() {
  const {kosId}=useKos();
  return kosId?<PortalManager key={kosId}/>:<Loading/>;
}

function PortalManager() {
  const { kos, kosId, ver } = useKos();
  const portal = hasFeature(kos, 'portal_bisnis');   // Portal bisnis: Paket Pro (bisnis lama tetap); dicek juga di database
  const owner = canArea(kos, 'team');
  const education=isEducation(kos);
  const available=new Set(tabsFor(kos).map(([path])=>path));
  const [tab,setTab]=useState('home');
  const [dashboard,setDashboard]=useState(null);
  const [catalog,setCatalog]=useState(null);
  const [admissions,setAdmissions]=useState([]);
  const [theme,setTheme]=useState({});
  const [media,setMedia]=useState({});
  const previewLoaded=useRef(null);
  const [previewCatalog,setPreviewCatalog]=useState(null);
  const [previewView,setPreviewView]=useState({view:'beranda',id:null});
  const [themeError,setThemeError]=useState('');
  const retail = kos?.business_type === 'retail';
  const jasa = kos?.business_type === 'jasa';
  const [f, setF] = useState(null);
  const [saved, setSaved] = useState(null);
  const [stats, setStats] = useState(null);
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const [origin, setOrigin] = useState('');
  useEffect(() => { setOrigin(window.location.origin); }, []);
  const load = async () => {
    const [p,s,overview,programs,registrations] = await Promise.all([
      supabase.from('public_pages').select('*').eq('kos_id', kosId).maybeSingle(),
      supabase.rpc('public_page_stats', { p_kos: kosId }),
      supabase.rpc('business_portal_manage',{p_kos:kosId}),
      education?supabase.rpc('edu_catalog',{p_kos:kosId}):null,
      education?supabase.rpc('edu_admission_list',{p_kos:kosId}):null,
    ]);
    if (p.error) return setErr(errMsg(p.error));
    const d = p.data ? { ...p.data, links: p.data.links || [] } : { links: [], slug: slugify(kos.name), enabled: false, catalog_mode: retail ? 'favorit' : 'semua', show_prices: true, email_notify: true, wa_phone: kos.contact_phone || '', address: kos.address || '' };
    setSaved(p.data); setF(d); setStats(s.data);
    setDashboard(overview.data);setTheme(overview.data?.theme||{});setThemeError(overview.error?errMsg(overview.error):'');
    setCatalog(programs?.data||null);setAdmissions((registrations?.data?.rows||[]).filter((row)=>row.source==='Portal online'));
  };
  useEffect(() => { load(); }, [kosId, ver]);
  useEffect(()=>{
    const revision=JSON.stringify([kosId,ver,education]);
    if(tab!=='preview'||previewLoaded.current===revision)return;
    let current=true;
    Promise.all([
      ...['kos_cover','kos_gallery'].map((entity)=>supabase.rpc('media_for',{p_kos:kosId,p_entity:entity,p_entity_id:null})),
      education?supabase.rpc('edu_storefront_preview',{p_kos:kosId}):null,
    ]).then(([cover,gallery,preview])=>{
      if(current){
        setMedia({cover:cover.data?.[0],gallery:gallery.data||[]});
        setPreviewCatalog(preview?.data||null);
        if(!cover.error&&!gallery.error&&!preview?.error)previewLoaded.current=revision;
      }
    });
    return ()=>{current=false;};
  },[tab,kosId,education,ver]);
  if (err) return <div className="notice bad">{/public_pages/.test(err) ? 'Database sedang diperbarui. Coba lagi beberapa menit lagi.' : err}</div>;
  if (!f) return <Loading />;
  const set = (k, v) => setF({ ...f, [k]: v });
  const url = `${origin}/b/${saved?.slug || f.slug}`;
  const save = async (enabled) => {
    if (enabled && !saved?.enabled && !window.confirm(`Terbitkan halaman ${kos.name}?\n\nYang terlihat oleh siapa saja yang membuka tautan:\n• nama, keterangan, alamat, jam buka, WhatsApp\n• ${f.catalog_mode === 'tidak' ? 'tanpa daftar' : education ? 'daftar program yang tayang' : retail ? `daftar barang (${f.catalog_mode === 'semua' ? 'semua barang aktif' : 'barang cepat/favorit'}) dan status tersedia/habis` : jasa ? 'daftar layanan aktif' : 'kamar yang tersedia'}${f.show_prices ? ' beserta harga' : ', tanpa harga'}\n\nHarga modal, laba, stok persis, dan data pelanggan TIDAK pernah ditampilkan.`)) return;
    setBusy(true);
    const { error } = await supabase.rpc('public_page_save', { p_kos: kosId, p: { ...f, enabled, links: (f.links || []).filter((l) => l.url.trim()) } });
    setBusy(false);
    if (error) return toast(errMsg(error));
    toast(enabled ? (saved?.enabled ? 'Perubahan diterbitkan' : 'Halaman diterbitkan') : saved?.enabled ? 'Halaman disembunyikan' : 'Disimpan (belum diterbitkan)');
    load();
  };

  const settings = canArea(kos, 'settings');
  const days=dashboard?.visit_days||[];
  const visitors=days.reduce((sum,d)=>sum+Number(d.visits),0);
  const forms=days.reduce((sum,d)=>sum+Number(d.forms),0);
  const current=admissions.filter((r)=>Date.parse(r.created_at)>=Date.now()-30*86400000);
  const accepted=current.filter((r)=>r.status==='Diterima').length;
  const potential=current.filter((r)=>r.status!=='Ditolak').reduce((sum,r)=>sum+Number(r.quoted_price||0),0);
  const programs=(catalog?.programs||[]).filter((p)=>p.active!==false&&catalog.packages.some((offer)=>offer.program_id===p.id&&offer.active!==false));
  const saveTheme=async(next)=>{
    setBusy(true);
    const result=await supabase.rpc('business_portal_manage',{p_kos:kosId,p_theme:next});
    setBusy(false);
    if(result.error){toast(errMsg(result.error));return;}
    setDashboard(result.data);setTheme(result.data.theme);toast('Pengaturan tampilan disimpan');
  };
  const links=education?[
    ['Pendaftaran Online','edu-registration','/pendaftaran?asal=portal'],
    ['Booking & Jadwal','/jadwal','/catatan/sesi'],
    ['Tagihan & Pembayaran','edu-bill','/catatan/tagihan'],
    ['Akun Siswa & Wali','edu-students','/catatan/absensi'],
    ['Chat & Komunikasi','/chat','/chat'],
    ['Promosi','/kampanye','/kampanye'],
  ]:[
    ['Permintaan Online','/crm','/crm'],
    ['Booking & Jadwal','/jadwal', available.has('/booking')?'/booking':available.has('/meja')?'/meja':''],
    ['Tagihan & Pembayaran','/tagihan',available.has('/tagihan')?'/tagihan':available.has('/nota')?'/nota':''],
    ['Chat & Komunikasi','/chat','/chat'],
    ['Promosi','/kampanye','/kampanye'],
  ];
  const controls=[
    ['home','Ringkasan Portal'],['branding','Tampilan & Branding'],
    ['catalog',education?'Katalog Program & Paket':'Katalog'],
    ['preview','Pratinjau'],['analytics','Analitik Portal'],['settings','Pengaturan Portal'],
  ];
  return (
    <ModulePage>
      <ModuleHero title="Portal Bisnis" art="halaman" help="halaman" desc="Kelola layanan bisnis online, dari tampilan publik sampai permintaan pelanggan." />
      <nav className={styles.tabs} aria-label="Pengelolaan portal">
        {controls.map(([key,label])=><button key={key} aria-pressed={tab===key} onClick={()=>{if(key==='branding')previewLoaded.current=null;setTab(key);}}>{label}</button>)}
      </nav>
      {tab==='home'&&<>
        <div className={styles.overview}>
          <section className={styles.hero} data-education={education||undefined}>
            <div><span>{education?'Pendidikan & Pelatihan':'Portal Bisnis'}</span><h2>{kos.name}</h2><p>{saved?.tagline||f.tagline}</p>
              <button onClick={()=>setTab('preview')}>Pratinjau Portal</button></div>
          </section>
          <ModuleSection icon="share" title="Tautan & Akses Portal" action={<span className={'chip '+(saved?.enabled?'good':'gold')}>{saved?.enabled?'Online':'Belum terbit'}</span>}>
            <code className={styles.url}>{url}</code>
            {saved?.enabled?<><Link href={url} target="_blank" rel="noreferrer">Buka Portal ↗</Link><SharePanel key={saved.slug} kosId={kosId} compact/></>:
              <button onClick={()=>setTab('settings')}>Atur publikasi</button>}
          </ModuleSection>
        </div>
        <ModuleMetrics label="Aktivitas 30 hari" items={[
          {key:'visits',tone:'green',icon:'/halaman',label:'Kunjungan',value:dashboard?angka(visitors):'—',caption:'30 hari'},
          {key:'forms',tone:'blue',icon:'edu-registration',label:education?'Formulir dibuka':'Permintaan',value:education?dashboard?angka(forms):'—':stats?angka(stats.d30):'—',caption:'30 hari'},
          {key:'leads',tone:'green',icon:'edu-cap',label:education?'Pendaftaran online':'Permintaan jadi',value:education?angka(current.length):stats?angka(stats.jadi30):'—',caption:'30 hari'},
          education&&{key:'quoted',tone:'gold',icon:'edu-bill',label:'Potensi pendapatan',value:rp(potential),caption:'Nilai pendaftaran 30 hari'},
        ]}/>
        {themeError&&<ModuleNote tone="att">Analitik dan pengaturan tampilan belum dapat dimuat.</ModuleNote>}
        {education&&<div className={styles.overview}>
          <ModuleSection icon="edu-registration" title="Pendaftaran dari Portal" action={<Link href="/pendaftaran?asal=portal">Lihat semua</Link>}>
            {admissions.slice(0,5).map((row)=><Link className={styles.entry} href={'/pendaftaran?asal=portal&buka='+row.id} key={row.id}>
              <span><b>{row.identity_data?.name}</b><small>{row.package_name} · {tglTs(row.created_at)}</small></span><span className="chip">{row.status}</span>
            </Link>)}
            {!admissions.length&&<p>Belum ada pendaftaran dari portal.</p>}
          </ModuleSection>
          <ModuleSection icon="edu-book" title="Program di Portal" action={<button onClick={()=>setTab('catalog')}>Kelola katalog</button>}>
            {programs.slice(0,5).map((program)=><div className={styles.entry} key={program.id}>
              <b>{program.name}</b><span className={'chip '+(theme.hidden?.includes(program.id)||!saved?.enabled||!saved?.show_prices||saved?.catalog_mode==='tidak'?'gold':'good')}>{theme.hidden?.includes(program.id)?'Disembunyikan':saved?.enabled&&saved?.show_prices&&saved?.catalog_mode!=='tidak'?'Tayang':'Siap tayang'}</span>
            </div>)}
            {!programs.length&&<p>Tambahkan paket aktif melalui Program & Paket.</p>}
          </ModuleSection>
        </div>}
        <ModuleSection icon="edu-menu" title="Layanan dan Pengaturan">
          <div className={styles.services}>{links.filter(([, , href])=>href&&available.has(href.split('?')[0])).map(([label,icon,href])=><Link key={label} href={href}><NavIcon name={icon}/>{label}</Link>)}
            <Link href="/pengaturan/tampilan-link"><NavIcon name="share"/>Promosi & Publikasi</Link>
          </div>
        </ModuleSection>
      </>}
      {tab==='analytics'&&<ModuleSection icon="/analisis" title="Analitik Portal · 30 Hari">
        {themeError?<ModuleNote tone="att">Analitik belum dapat dimuat.</ModuleNote>:<>
          <p>{angka(visitors)} kunjungan harian unik yang tercatat{education?' · '+angka(forms)+' pembukaan formulir':''}.</p>
          {education&&<p>{angka(accepted)} dari {angka(current.length)} pendaftaran online diterima{current.length?' ('+angka(Math.round(accepted/current.length*100))+'%)':''}.</p>}
          {days.length>0&&<div className={styles.trend}>{days.map((day)=><div key={day.day}><span>{day.day}</span><meter aria-label={'Kunjungan '+day.day} max={Math.max(1,...days.map((d)=>d.visits))} value={day.visits}/><b>{angka(day.visits)}</b></div>)}</div>}
          {!days.length&&<p>Belum ada kunjungan yang tercatat.</p>}
        </>}
      </ModuleSection>}
      {tab==='preview'&&<section className={styles.preview}>
        <ModuleSection icon="/halaman" title="Pratinjau Portal" sub="Pratinjau dari pengaturan saat ini. Simpan atau terbitkan untuk memperbarui alamat publik.">
          {saved?.enabled&&<Link href={url} target="_blank" rel="noreferrer">Buka portal yang tayang ↗</Link>}
        </ModuleSection>
        <BusinessPortalPublic page={{...f,name:kos.name,logo:kos.profile?.logo_path,media}} theme={{...theme,education}} catalog={previewCatalog||catalog} preview
          view={previewView.view} programId={previewView.id} onNavigate={(view,id)=>setPreviewView({view,id})}/>
      </section>}
      {tab==='catalog'&&<ModuleSection icon="edu-book" title={education?'Katalog Program & Paket':'Katalog Portal'}
        action={education?<Link href="/program-paket">Kelola Program & Paket</Link>:null}>
        {education?<>
          <p>Pilih program aktif yang ditampilkan pada katalog dan pendaftaran online.</p>
          {programs.map((program)=>{
            const hidden=theme.hidden||[];
            const visible=!hidden.includes(program.id);
            return <label className={styles.entry} key={program.id}><span><b>{program.name}</b><small>{catalog.packages.filter((p)=>p.program_id===program.id&&p.active!==false).map((p)=>p.name+' · '+rp(p.effective_price)).join(' • ')}</small></span>
              <input type="checkbox" aria-label={'Tayangkan '+program.name} checked={visible} disabled={!owner||busy||!!themeError} onChange={()=>saveTheme({...theme,hidden:visible?[...hidden,program.id]:hidden.filter((id)=>id!==program.id)})}/>
            </label>;
          })}
          {!programs.length&&<p>Belum ada program dengan paket aktif.</p>}
        </>:<><p>Portal menampilkan katalog dari bisnis Anda sesuai pengaturan publikasi.</p><button onClick={()=>setTab('settings')}>Atur katalog dan harga</button></>}
      </ModuleSection>}
      {tab==='branding'&&<ModuleSection icon="photo" title="Tampilan & Branding">
        <Field label="Warna portal"><select disabled={!owner||!!themeError} value={theme.color||'hijau'} onChange={(e)=>setTheme({...theme,color:e.target.value})}>
          <option value="hijau">Hijau</option><option value="biru">Biru</option><option value="ungu">Ungu</option><option value="gelap">Hijau gelap</option>
        </select></Field>
        <Field label="Fasilitas" hint="Satu fasilitas per baris"><textarea disabled={!owner} rows={3} maxLength={1800} value={theme.facilities||''} onChange={(e)=>setTheme({...theme,facilities:e.target.value})}/></Field>
        <Field label="Testimoni" hint="Satu testimoni per baris"><textarea disabled={!owner} rows={3} maxLength={1800} value={theme.testimonials||''} onChange={(e)=>setTheme({...theme,testimonials:e.target.value})}/></Field>
        {[['show_about','Tampilkan profil bisnis'],['show_gallery','Tampilkan galeri']].map(([key,label])=><label className={styles.entry} key={key}>{label}<input type="checkbox" disabled={!owner} checked={theme[key]!==false} onChange={(e)=>setTheme({...theme,[key]:e.target.checked})}/></label>)}
        <button className="primary" disabled={!owner||busy||!!themeError} onClick={()=>saveTheme(theme)}>Simpan tampilan</button>
        <button onClick={()=>setTab('settings')}>Edit profil bisnis</button>
      </ModuleSection>}
      {tab==='branding'&&settings && <ModuleSection icon="photo" title="Logo & foto" sub="Tampil di halaman bisnis dan di aplikasi">
        <span className="label">Logo</span><LogoUpload /><span className="small muted">Tampil di halaman bisnis dan di aplikasi (pojok kiri atas). Gambar persegi paling bagus.</span>
        <EntityPhotos kosId={kosId} entity="kos_cover" category="cover" title="Cover (opsional)" max={1} hint="Satu foto lebar (16:9) di bagian atas halaman, mis. tampak depan." />
        <EntityPhotos kosId={kosId} entity="kos_gallery" category="galeri" title="Galeri" max={12} hint={retail ? 'Mis. tampak depan, rak barang, area parkir.' : jasa ? 'Mis. tempat usaha, peralatan, hasil kerja.' : 'Mis. tampak depan, dapur bersama, parkir, kamar mandi.'} />
        <span className="small muted">Semua foto juga ada di <Link href="/media">Foto & media</Link>; foto yang sama bisa dipakai di beberapa tempat tanpa diunggah ulang.</span>
      </ModuleSection>}

      {tab==='settings'&&<ModuleSection icon="/halaman" title="Pengaturan Portal" id="isi-halaman" sub="Yang dilihat pengunjung saat membuka tautan">
        <Field label="Alamat halaman" hint={`${origin}/b/${f.slug || '…'}`}><input value={f.slug} onChange={(e) => set('slug', slugify(e.target.value))} disabled={!owner} autoCapitalize="none" /></Field>
        <Field label="Kalimat singkat (tagline)"><input value={f.tagline || ''} maxLength={120} onChange={(e) => set('tagline', e.target.value)} disabled={!owner} placeholder={retail ? 'mis. Sembako lengkap, harga grosir, bisa antar' : jasa ? 'mis. Laundry kiloan 2 hari, bisa antar-jemput' : 'mis. Kos putri dekat kampus, WiFi & AC'} /></Field>
        <Field label="Tentang"><textarea rows={3} maxLength={1000} value={f.about || ''} onChange={(e) => set('about', e.target.value)} disabled={!owner} /></Field>
        <Field label="Alamat"><input value={f.address || ''} maxLength={200} onChange={(e) => set('address', e.target.value)} disabled={!owner} /></Field>
        <Field label="Jam buka"><input value={f.hours || ''} maxLength={200} onChange={(e) => set('hours', e.target.value)} disabled={!owner} placeholder="mis. Setiap hari 06.00–21.00" /></Field>
        <Field label="No. WhatsApp untuk pelanggan"><input inputMode="tel" value={f.wa_phone || ''} maxLength={20} onChange={(e) => set('wa_phone', e.target.value)} disabled={!owner} /></Field>
        <Field label={retail ? 'Barang yang ditampilkan' : jasa ? 'Daftar layanan' : education?'Katalog program':'Daftar kamar'}><select value={f.catalog_mode} onChange={(e) => set('catalog_mode', e.target.value)} disabled={!owner}>
          {retail ? <><option value="favorit">Hanya barang cepat (★ di Barang)</option><option value="semua">Semua barang aktif</option></> : <option value="semua">{jasa ? 'Semua layanan aktif' : education?'Program yang tayang':'Kamar yang tersedia'}</option>}
          <option value="tidak">Jangan tampilkan daftar</option>
        </select></Field>
        <label className="row small" style={{ flexWrap: 'nowrap' }}><input type="checkbox" style={{ width: 22, minHeight: 22, flex: 'none' }} checked={f.show_prices} onChange={(e) => set('show_prices', e.target.checked)} disabled={!owner} />Tampilkan harga {retail ? 'jual (eceran)' : jasa ? 'layanan' : education?'paket':'sewa (per bulan)'}</label>
        <CaraBayarToggle kos={kos} owner={owner} page={saved} onDone={load} ver={ver} />
        <div className="stack" style={{ gap: 6 }}>
          <span className="label">Tautan (opsional)</span>
          <span className="small muted">Mis. lokasi Google Maps, Instagram, atau album foto {retail ? 'toko' : jasa ? 'hasil kerja' : 'kamar'}. Tampil sebagai tombol di halaman. Cara salin di iPhone: buka aplikasinya › <b>Bagikan</b> › <b>Salin tautan</b>, lalu tempel di kolom alamat.</span>
          {(f.links || []).map((l, i) => (
            <div key={i} className="row" style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}>
              <div className="stack" style={{ gap: 4, flex: 1, minWidth: 0 }}>
                <input value={l.label} maxLength={40} placeholder="Nama tombol, mis. Lokasi" onChange={(e) => set('links', f.links.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} disabled={!owner} aria-label={`Nama tautan ${i + 1}`} />
                <input value={l.url} maxLength={300} inputMode="url" type="url" autoCapitalize="none" autoCorrect="off" placeholder="https://…" onChange={(e) => set('links', f.links.map((x, j) => (j === i ? { ...x, url: e.target.value.trim() } : x)))} disabled={!owner} aria-label={`Alamat tautan ${i + 1}`} />
              </div>
              {owner && <button className="sm ghost" aria-label={`Hapus tautan ${i + 1}`} onClick={() => set('links', f.links.filter((_, j) => j !== i))}>✕</button>}
            </div>
          ))}
          {owner && (f.links || []).length < 6 && <div className="row" style={{ flexWrap: 'wrap' }}>
            {LINK_PRESETS.filter(([, lb]) => !(f.links || []).some((x) => x.label === lb)).map(([t, lb]) => <button key={lb} className="sm ghost" onClick={() => set('links', [...(f.links || []), { label: lb, url: '' }])}>+ {t}</button>)}
            <button className="sm ghost" onClick={() => set('links', [...(f.links || []), { label: '', url: '' }])}>+ Tautan lain</button>
          </div>}
          <span className="small muted">Alamat https:// di kolom Tentang, Kalimat di atas formulir, dan Ketentuan juga bisa diketuk pengunjung.</span>
        </div>
        <Field label="Kalimat di atas formulir (opsional)"><input value={f.form_intro || ''} maxLength={300} onChange={(e) => set('form_intro', e.target.value)} disabled={!owner} placeholder={retail ? 'mis. Pesan sebelum jam 10, diantar siang' : jasa ? 'mis. Jemput gratis radius 2 km' : 'mis. Survei kamar bisa setiap hari'} /></Field>
        <Field label="Ketentuan (opsional)"><textarea rows={2} maxLength={1000} value={f.policy || ''} onChange={(e) => set('policy', e.target.value)} disabled={!owner} placeholder={retail ? 'mis. Ongkir gratis radius 2 km' : jasa ? 'mis. Minimal 3 kg; cucian tidak diambil 30 hari di luar tanggung jawab' : 'mis. Deposit 1 bulan, khusus putri'} /></Field>
        <label className="row small" style={{ flexWrap: 'nowrap' }}><input type="checkbox" style={{ width: 22, minHeight: 22, flex: 'none' }} checked={f.email_notify} onChange={(e) => set('email_notify', e.target.checked)} disabled={!owner} />Kirim email ke saya setiap ada permintaan baru</label>
        {owner && !portal && !saved?.enabled && <FiturUpgrade kosId={kosId} event="PORTAL.PUBLIC_PAGE.REQUESTED" plan="pro" title="Menerbitkan halaman bisnis tersedia di Paket Pro" text="Anda tetap bisa menyiapkan dan menyimpan isinya sekarang. Setelah naik ke Paket Pro, halaman langsung bisa diterbitkan dengan tautan & QR." />}
        {owner ? <div className="row">
          <button className="primary" disabled={busy || (!portal && !saved?.enabled)} onClick={() => save(true)}>{saved?.enabled ? 'Simpan & terbitkan' : 'Terbitkan'}</button>
          {saved?.enabled ? <button className="ghost danger" disabled={busy} onClick={() => save(false)}>Sembunyikan halaman</button> : <button className="ghost" disabled={busy} onClick={() => save(false)}>Simpan saja</button>}
        </div> : <span className="small muted">Hanya pemilik yang bisa mengubah dan menerbitkan halaman.</span>}
      </ModuleSection>}
      {tab==='settings'&&!education&&<ModuleNote>Pengunjung tidak perlu memasang aplikasi. Kiriman formulir dilindungi dari spam (dibatasi per perangkat) dan wajib persetujuan pengunjung. Pembayaran online dan pesanan langsung jadi belum tersedia — setiap permintaan Anda tindak lanjuti lewat WhatsApp.</ModuleNote>}
    </ModulePage>
  );
}

// Kos: tampilkan rekening/QRIS (dari Pengaturan › Info untuk penghuni) di formulir pendaftaran calon penghuni
