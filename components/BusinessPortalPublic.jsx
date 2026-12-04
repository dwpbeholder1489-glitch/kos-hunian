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

export default function BusinessPortalPublic({page,theme,catalog,view,programId,preview=false,payments}) {
  const url='/b/'+encodeURIComponent(page.slug||'');
  const programs=(page.catalog_mode==='tidak'?[]:catalog?.programs||[]).filter((p)=>p.active!==false&&!theme?.hidden?.includes(p.id));
  const packages=(catalog?.packages||[]).filter((p)=>p.active!==false);
  const selected=programs.find((p)=>p.id===programId);
  const cover=page.media?.cover;
  const coverUrl=typeof cover==='string'?cover:cover?.path?mediaUrl(cover.path):null;
  const contact=page.wa_phone?waLink(page.wa_phone,'Halo '+page.name+', saya ingin informasi program.'):null;
  const formReady=page.show_prices!==false&&packages.some((item)=>programs.some((p)=>p.id===item.program_id));
  const education=theme?.education!==false;
  const catalogUrl=url+'?tampilan=katalog';
  const logo=logoUrl(page.logo);
  const action=(href,label,primary=false)=>preview
    ?<span className={primary?styles.cta:styles.link}>{label}</span>
    :<Link href={href} className={primary?styles.cta:styles.link}>{label}</Link>;
  return <main className={styles.shell} data-theme={theme?.color||'hijau'}>
    <header className={styles.brand}>{logo?<img src={logo} alt="" width="35" height="35"/>:<NavIcon name={education?'edu-cap':'/halaman'}/>}<b>{page.name}</b>
      {education&&!preview&&<Link href="/c/peserta">Portal Peserta</Link>}
    </header>
    <section className={styles.hero}>
      <div><h1>{selected?.name||page.name}</h1>{(selected?.description||page.tagline)&&<p>{selected?.description||page.tagline}</p>}
        {formReady&&action(url+'/pendaftaran', 'Daftar Sekarang',true)}</div>
      <img src={coverUrl||(education?'/beranda-pendidikan.webp':'/modul/halaman.webp')} alt=""/>
    </section>
    {education&&<nav className={styles.shortcuts} aria-label="Layanan portal">
      {[['Katalog','edu-book',catalogUrl],['Jadwal','/jadwal',catalogUrl+'#jadwal'],['Biaya','edu-bill',catalogUrl+'#katalog']].map(([label,icon,href])=><div key={label}><NavIcon name={icon}/>{action(href,label)}</div>)}
      {contact&&<div><NavIcon name="phone"/>{action(contact,'Hubungi')}</div>}
    </nav>}
    {education&&(view==='program'&&selected?<section className={styles.card}>
      <h2>Paket {selected.name}</h2>
      {selected.outcome&&<p>{selected.outcome}</p>}
      {packages.filter((p)=>p.program_id===selected.id).map((p)=><div className={styles.item} key={p.id}>
        <div><b>{p.name}</b><small>{p.sessions} sesi · {p.valid_days} hari</small>{page.show_prices!==false&&<strong>{rp(p.effective_price)}</strong>}</div>
        {formReady&&action(url+'/pendaftaran?paket='+p.id,'Pilih Paket')}
      </div>)}
      {action(catalogUrl,'Kembali ke katalog')}
    </section>:<section className={styles.card} id="katalog">
      <div className={styles.heading}><h2>{view==='katalog'?'Katalog Program':'Program Unggulan'}</h2>{!preview&&view!=='katalog'&&action(catalogUrl,'Lihat semua')}</div>
      {!programs.length&&<p>Hubungi lembaga untuk informasi program.</p>}
      {programs.slice(0,view==='katalog'?programs.length:4).map((p)=>{
        const prices=packages.filter((pkg)=>pkg.program_id===p.id&&pkg.effective_price!=null).map((pkg)=>Number(pkg.effective_price));
        return <article className={styles.item} key={p.id}><span className={styles.itemIcon}><NavIcon name="edu-cap"/></span>
          <div><b>{p.name}</b>{p.level&&<small>{p.level}</small>}{page.show_prices!==false&&prices.length>0&&<strong>Mulai {rp(Math.min(...prices))}</strong>}</div>
          {action(url+'?tampilan=program&id='+p.id,'Detail')}
        </article>;
      })}
    </section>)}
    {education&&view==='katalog'&&<section className={styles.card} id="jadwal"><h2>Jadwal</h2>
      {(catalog?.sessions||[]).filter((s)=>Date.parse(s.start_at)>=Date.now()).slice(0,8).map((s)=><div className={styles.item} key={s.id}><div><b>{s.name}</b>
        <small>{new Date(s.start_at).toLocaleString('id-ID',{timeZone:'Asia/Jakarta',dateStyle:'medium',timeStyle:'short'})} WIB</small></div></div>)}
      <p>Pilihan kelas dan sesi tersedia pada formulir pendaftaran.</p>
    </section>}
    <PortalHighlights page={page} theme={theme}/>
    {[page.address,page.hours,contact].some(Boolean)&&<section className={styles.card}><h2>Kontak</h2>
      {page.address&&<p>{page.address}</p>}{page.hours&&<p>{page.hours}</p>}{contact&&action(contact,'Chat WhatsApp')}
    </section>}
    {payments}
    {page.links?.some((link)=>/^https?:\/\//i.test(link.url))&&<section className={styles.card}><h2>Tautan</h2>{page.links.filter((link)=>/^https?:\/\//i.test(link.url)).map((link,i)=><p key={i}>{action(link.url,link.label)}</p>)}</section>}
    {page.policy&&<section className={styles.card}><h2>Ketentuan</h2><p>{page.policy}</p></section>}
    <footer className={styles.footer}>Didukung oleh PRASARA</footer>
  </main>;
}
