import { BackLink } from '@/components/NavigationBack';
import Link from 'next/link';
import NavIcon from '@/components/NavIcon';
import {mediaUrl} from '@/lib/media';
import {logoUrl} from '@/lib/logo';
import {rp,waLink} from '@/lib/format';
import {PublicGallery} from '@/components/media/PublicPics';
import styles from './BusinessPortalPublic.module.css';

export function PortalHighlights({page,theme}) {
  return <>
    {theme?.show_about!==false&&page.about&&<section className={styles.card}><h2>Tentang Kami</h2><p>{page.about}</p></section>}
    {theme?.facilities&&<section className={styles.card}><h2>Fasilitas</h2><ul>{theme.facilities.split('\n').filter(Boolean).map((item,i)=><li key={i}>{item}</li>)}</ul></section>}
    {theme?.testimonials&&<section className={styles.card}><h2>Testimoni</h2>{theme.testimonials.split('\n').filter(Boolean).map((item,i)=><blockquote key={i}>{item}</blockquote>)}</section>}
    {theme?.show_gallery!==false&&<PublicGallery items={page.media?.gallery} title="Galeri"/>}
  </>;
}

const subjectArt={
  math:['Matematika','blue','/portal-program-matematika.webp'],
  language:['Bahasa','purple','/portal-program-bahasa.webp'],
  literacy:['Calistung','orange','/portal-program-calistung.webp'],
  private:['Privat','green','/portal-program-privat.webp'],
};
const category=(program)=>{
  const title=program.name;
  if(/privat|individual/i.test(title))return subjectArt.private;
  if(/calistung|baca|tulis/i.test(title))return subjectArt.literacy;
  if(/bahasa|inggris|english|jepang|mandarin/i.test(title))return subjectArt.language;
  if(/matematika|math/i.test(title))return subjectArt.math;
  if(/renang|swim/i.test(title))return ['Renang','blue','/peserta-renang.webp'];
  return [program.level||'Pembelajaran','green','/beranda-pendidikan.webp'];
};
const priceGroup=(pack)=>pack.kind==='Privat'?'Privat':pack.kind==='Bulanan'?'Bulanan':'Reguler';
const timeZone='Asia/Jakarta';
const dateFormat=(date,options)=>new Intl.DateTimeFormat('id-ID',{timeZone,...options}).format(date);
const priceText=(pack)=>rp(pack.effective_price)+(pack.kind==='Bulanan'?' / bulan':'');

export default function BusinessPortalPublic({page,theme,catalog,view='beranda',programId,preview=false,payments,onNavigate}) {
  const url='/b/'+encodeURIComponent(page.slug||'');
  const screen=(id)=>id==='beranda'?url:url+'?tampilan='+id;
  const programs=(page.catalog_mode==='tidak'?[]:catalog?.programs||[]).filter((p)=>p.active!==false&&!theme?.hidden?.includes(p.id));
  const packages=(catalog?.packages||[]).filter((p)=>p.active!==false&&programs.some((program)=>program.id===p.program_id));
  const sessions=(catalog?.sessions||[]).filter((s)=>Date.parse(s.start_at)>=Date.now()&&programs.some((program)=>program.id===s.program_id));
  const selected=programs.find((p)=>p.id===programId);
  const cover=page.media?.cover;
  const coverUrl=typeof cover==='string'?cover:cover?.path?mediaUrl(cover.path):null;
  const contact=page.wa_phone?waLink(page.wa_phone,'Halo '+page.name+', saya ingin informasi program.'):null;
  const maps=page.links?.find((link)=>/^https?:\/\//i.test(link.url)&&/google\.[a-z.]+\/maps|maps\.app\.goo\.gl|goo\.gl\/maps/i.test(link.url))?.url
    ||(page.address?'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(page.address):null);
  const formReady=page.show_prices!==false&&catalog?.admissions_enabled!==false&&packages.length>0;
  const education=theme?.education!==false;
  const academic=/\b(bimbel|les|bimbingan belajar)\b/i.test(page.name)||programs.some((p)=>/matematika|calistung/i.test(p.name));
  const defaultCover=education?(academic?'/portal-bimbel.webp':/renang|swim/i.test(page.name)?'/peserta-renang.webp':'/beranda-pendidikan.webp'):'/modul/halaman.webp';
  const logo=logoUrl(page.logo);
  const home=view==='beranda'||!['katalog','jadwal','biaya','hubungi','tentang','program'].includes(view);
  const navigation=[
    ['katalog','Katalog Program','edu-book'],['jadwal','Jadwal Kelas','edu-calendar'],['biaya','Paket & Biaya','edu-layers'],
    ['pendaftaran','Pendaftaran Online','edu-registration'],['tentang','Tentang Kami','edu-students'],['hubungi','Hubungi Kami','phone'],
  ];
  const localNav=(section,id)=>(event)=>{
    if(!section||!onNavigate||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
    event.preventDefault();
    onNavigate(section,id);
  };
  function action(href,label,className=styles.link,section,id) {
    if(preview)return section&&onNavigate
      ?<button type="button" className={className} onClick={()=>onNavigate(section,id)}>{label}</button>
      :<span className={className}>{label}</span>;
    return <Link href={href} className={className} prefetch={section&&onNavigate?false:undefined}
      onClick={section&&onNavigate?localNav(section,id):undefined}>{label}</Link>;
  }
  const title=(label,icon,more)=>(
    <div className={styles.heading}><h2><NavIcon name={icon}/>{label}</h2>{more&&action(screen(more),'Lihat Semua →',styles.link,more)}</div>
  );
  const programCards=(items)=>items.length?<div className={styles.programs}>{items.map((p)=>{
    const [label,tone,art]=category(p);
    const offers=packages.filter((pack)=>pack.program_id===p.id&&pack.effective_price!=null)
      .sort((a,b)=>Number(a.effective_price)-Number(b.effective_price));
    return <article className={styles.program} data-tone={tone} key={p.id}>
      <div className={styles.photo}><img src={p.photo?mediaUrl(p.photo):art} alt="" loading="lazy"/><span>{label}</span></div>
      <div className={styles.programBody}><h3>{p.name}</h3>{p.level&&<small>{p.level}</small>}
        <div className={styles.meta}>
          {!!p.sessions&&<span><NavIcon name="edu-calendar" size={15}/>{p.sessions} pertemuan</span>}
          {!!p.minutes&&<span><NavIcon name="clock" size={15}/>{p.minutes} menit / sesi</span>}
        </div>
        {page.show_prices!==false&&offers[0]&&<strong>Mulai {priceText(offers[0])}</strong>}
        {action(screen('program')+'&id='+p.id,'Detail Program →',styles.outline,'program',p.id)}
      </div>
    </article>;
  })}</div>:<p className={styles.empty}>Program belum tersedia. Hubungi lembaga untuk informasi lebih lanjut.</p>;
  const sessionCards=(items)=>items.length?<div className={styles.agenda}>{items.map((s)=>{
    const date=new Date(s.start_at);
    const end=new Date(date.getTime()+Number(s.minutes||0)*60000);
    const hour=(d)=>dateFormat(d,{hour:'2-digit',minute:'2-digit'});
    const pack=packages.find((item)=>item.program_id===s.program_id);
    const program=programs.find((item)=>item.id===s.program_id);
    return <article className={styles.session} data-tone={category(program)[1]} key={s.id}>
      <time className={styles.date} dateTime={s.start_at}><span>{dateFormat(date,{weekday:'short'})}</span><b>{dateFormat(date,{day:'2-digit'})}</b><small>{dateFormat(date,{month:'short'})}</small></time>
      <div><h3>{s.name}</h3><p><NavIcon name="clock" size={15}/>{hour(date)}{s.minutes?' – '+hour(end):''} WIB</p>
        {s.trainer&&<p><NavIcon name="/akun" size={15}/>{s.trainer}</p>}
        {s.available!=null&&<span className={styles.quota} data-full={s.available===0||undefined}>{s.available>0?'Tersedia · '+s.available+' kuota':'Kuota penuh'}</span>}
      </div>
      {formReady&&pack&&s.available>0&&action(url+'/pendaftaran?'+new URLSearchParams({paket:pack.id,sesi:s.id}),'Booking',styles.outline)}
    </article>;
  })}</div>:<p className={styles.empty}>Belum ada jadwal kelas yang akan datang.</p>;
  const packageCards=(items)=>(
    <div className={styles.packageGrid}>{items.map((pack)=><article key={pack.id} className={styles.card}>
      <small>{programs.find((p)=>p.id===pack.program_id)?.name}</small><h3>{pack.name}</h3>
      {page.show_prices!==false&&<strong>{priceText(pack)}</strong>}
      <p>{pack.sessions} pertemuan · {pack.valid_days} hari</p>
      {formReady&&action(url+'/pendaftaran?paket='+pack.id,'Pilih Paket',styles.outline)}
    </article>)}</div>
  );
  return <main className={styles.shell} data-theme={theme?.color||'hijau'} data-preview={preview||undefined} data-bottom-nav={education&&!preview||undefined}>
    <header className={styles.brand}>
      {logo?<img src={logo} alt="" width="44" height="44"/>:<span className={styles.brandIcon}><NavIcon name={education?'edu-book':'/halaman'} size={28}/></span>}
      <div>{action(url,page.name,styles.brandName,'beranda')}<small>{education?'Pendidikan & Pelatihan':page.tagline}</small></div>
      {education&&<div className={styles.brandActions}>{action(screen('katalog'),<><NavIcon name="search"/><span className={styles.sr}>Katalog</span></>,styles.iconButton,'katalog')}
        {contact&&action(contact,<><NavIcon name="phone"/><span className={styles.sr}>WhatsApp</span></>,styles.iconButton)}</div>}
    </header>
    {(home||view==='program'&&selected||!education)&&<section className={styles.hero}>
      <img src={selected?(selected.photo?mediaUrl(selected.photo):category(selected)[2]):coverUrl||defaultCover} alt=""/>
      <div><h1>{selected?.name||page.name}</h1>{(selected?.description||page.tagline)&&<p>{selected?.description||page.tagline}</p>}
        {home&&formReady&&action(url+'/pendaftaran','Daftar Sekarang →',styles.cta)}</div>
    </section>}
    {education&&<nav className={home?styles.shortcuts:styles.subnav} aria-label="Layanan portal">
      {navigation.filter(([id])=>home?(id!=='pendaftaran'||formReady):['katalog','jadwal','biaya','hubungi'].includes(id)).map(([id,label,icon])=><div key={id}>
        {action(id==='pendaftaran'?url+'/pendaftaran':screen(id),<><NavIcon name={icon}/><span>{label}</span></>,styles.shortcut,id==='pendaftaran'?null:id)}
      </div>)}
    </nav>}
    {education&&home&&<>
      <section className={styles.section}>{title('Program Unggulan','edu-certificate','katalog')}{programCards(programs.slice(0,4))}</section>
      <section className={styles.section}>{title('Jadwal Kelas Terdekat','edu-calendar','jadwal')}{sessionCards(sessions.slice(0,3))}</section>
      {(theme?.facilities||theme?.testimonials)&&<div className={styles.highlights}><PortalHighlights page={{}} theme={{...theme,show_gallery:false}}/></div>}
      {formReady&&<aside className={styles.invite}><NavIcon name="edu-registration" size={28}/><b>Mulai perjalanan belajar bersama {page.name}</b>{action(url+'/pendaftaran','Daftar Online',styles.cta)}</aside>}
    </>}
    {education&&view==='katalog'&&<section className={styles.section}>{title('Katalog Program','edu-book')}{programCards(programs)}</section>}
    {education&&view==='jadwal'&&<section className={styles.section}>{title('Jadwal Kelas','edu-calendar')}{sessionCards(sessions)}{sessions.length>0&&<p>Booking diajukan melalui pendaftaran dan ditinjau oleh pengelola.</p>}</section>}
    {education&&view==='biaya'&&<section className={styles.section}>{title('Paket & Biaya','edu-bill')}
      {['Reguler','Privat','Bulanan'].map((group)=>{
        const items=packages.filter((p)=>priceGroup(p)===group);
        return <section className={styles.packageSection} key={group}><h3>Paket {group}</h3>{items.length?packageCards(items):<p>Belum ada paket {group.toLowerCase()} yang tayang.</p>}</section>;
      })}{payments}
    </section>}
    {education&&view==='program'&&<section className={styles.section}>
      {selected?<>{title('Paket '+selected.name,'edu-layers')}{selected.level&&<p>{selected.level} · {selected.sessions} pertemuan · {selected.minutes} menit per sesi</p>}
        {selected.outcome&&<section className={styles.card}><h3>Target belajar</h3><p>{selected.outcome}</p></section>}
        {packageCards(packages.filter((p)=>p.program_id===selected.id))}</>:<p>Program ini tidak tersedia.</p>}
      <BackLink href={screen('katalog')} className={styles.link}>← Kembali</BackLink>
    </section>}
    {(view==='hubungi'||!education)&&<section className={styles.section}>{title('Hubungi Kami','phone')}
      <div className={styles.contact}>
        {contact&&<section className={styles.card}><h3>WhatsApp</h3><p>{page.wa_phone}</p>{action(contact,'Chat WhatsApp',styles.outline)}</section>}
        {page.address&&<section className={styles.card}><h3>Alamat</h3><p>{page.address}</p>{maps&&action(maps,'Buka lokasi di Google Maps ↗',styles.outline)}</section>}
        {!page.address&&maps&&<section className={styles.card}><h3>Lokasi</h3>{action(maps,'Buka lokasi di Google Maps ↗',styles.outline)}</section>}
        {page.hours&&<section className={styles.card}><h3>Jam Operasional</h3><p>{page.hours}</p></section>}
      </div>
      {!contact&&!maps&&!page.hours&&<p>Informasi kontak belum tersedia.</p>}
      {page.links?.some((link)=>/^https?:\/\//i.test(link.url)&&link.url!==maps)&&<section className={styles.card}><h3>Tautan lainnya</h3>
        {page.links.filter((link)=>/^https?:\/\//i.test(link.url)&&link.url!==maps).map((link,i)=><p key={i}>{action(link.url,link.label)}</p>)}</section>}
    </section>}
    {(view==='tentang'||!education)&&<><PortalHighlights page={page} theme={theme}/>
      {page.policy&&<section className={styles.card}><h2>Ketentuan</h2><p>{page.policy}</p></section>}
    </>}
    <footer className={styles.footer}>Didukung oleh PRASARA</footer>
    {education&&!preview&&<nav className={styles.bottom} aria-label="Navigasi portal">
      {[['beranda','Beranda','/beranda'],['katalog','Program','edu-book'],['pendaftaran','Daftar','plus'],['jadwal','Jadwal','/jadwal'],['akun','Akun','/akun']].map(([id,label,icon])=>{
        if(id==='pendaftaran'&&!formReady)return null;
        return <Link key={id} href={id==='akun'?'/c/peserta':id==='pendaftaran'?url+'/pendaftaran':screen(id)}
          prefetch={onNavigate&&id!=='akun'&&id!=='pendaftaran'?false:undefined}
          onClick={onNavigate&&id!=='akun'&&id!=='pendaftaran'?localNav(id):undefined}
          aria-current={(home&&id==='beranda')||view===id||view==='program'&&id==='katalog'?'page':undefined} data-register={id==='pendaftaran'||undefined}>
          <NavIcon name={icon}/>{label}
        </Link>;
      })}
    </nav>}
  </main>;
}
