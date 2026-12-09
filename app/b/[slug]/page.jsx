// Halaman bisnis publik (blueprint 24, Phase 1): profil yang diterbitkan pemilik, katalog/kamar tersedia, formulir permintaan.
// Hanya data yang boleh dipublikasikan yang diambil (lewat fungsi public_page_view); tanpa harga modal, margin, atau stok persis.
import { CustomerGuide } from '@/components/InteractiveGuide';
import { CUSTOMER_HELP } from '@/lib/customerGuide';
import { notFound } from 'next/navigation';
import PublicForm from '@/components/PublicForm';
import PublicPay from '@/components/PublicPay';
import Linkify from '@/components/Linkify';
import { logoUrl } from '@/lib/logo';
import { PublicCover, PublicGallery, ItemThumb } from '@/components/media/PublicPics';
import { getPublicPage as getPage, getPublicShop, getPublicQuoteCatalog, getPublicCampaigns, getPublicEducation, getPublicPortalTheme } from '@/lib/publicPage';
import portalVisuals from '@/components/BusinessPortalPublic.module.css';
import {PortalHighlights} from '@/components/BusinessPortalPublic';
import EducationStorefront from '@/components/EducationStorefront';
import PortalVisit from '@/components/PortalVisit';
import PublicShop from '@/components/commerce/PublicShop';
import { linkBannerMetadata } from '@/lib/linkBannerServer';
import { isBannerId } from '@/lib/linkBanner';

export const revalidate = 60;


export async function generateMetadata({ params, searchParams }) {
  const { slug } = await params;
  const query = await searchParams;
  const p = await getPage(slug);
  if (!p) return { title: 'Halaman tidak ditemukan', robots: { index: false } };
  const view = query?.tampilan;
  const educationViews={jadwal:'Jadwal Kelas',biaya:'Paket & Biaya',hubungi:'Hubungi Kami',tentang:'Tentang Kami',program:'Detail Program'};
  if(p.type==='kustom'&&Object.hasOwn(educationViews,view)){
    const path='/b/'+encodeURIComponent(slug)+'?'+new URLSearchParams({
      tampilan:view,...(view==='program'&&isBannerId(query.id)?{id:query.id}:{}),
    });
    return {title:educationViews[view]+' · '+p.name,description:p.tagline||'Informasi '+p.name,alternates:{canonical:path}};
  }
  const item = view === 'produk' && isBannerId(query.id) ? query.id.toLowerCase() : null;
  const context = item && p.type === 'retail' ? 'produk'
    : view === 'katalog' ? 'katalog'
    : view === 'booking' && (p.type === 'properti' || p.order?.kuliner) ? 'booking'
    : ['bayar', 'checkout'].includes(view) ? 'bayar'
    : ['penawaran','permintaan','riwayat-penawaran'].includes(view) ? 'penawaran'
    : ['lacak','pesanan'].includes(view) ? 'lacak' : 'beranda';
  const path = `/b/${encodeURIComponent(slug)}` + (item && context === 'produk' ? `?tampilan=produk&id=${item}`
    : context === 'beranda' ? '' : `?tampilan=${view}`);
  return linkBannerMetadata('b', slug, context, {
    item: context === 'produk' ? item : undefined, path, fallbackTitle: p.name,
    fallbackDescription: p.tagline || (p.type === 'retail' ? `Katalog & pemesanan ${p.name}`
      : p.type === 'jasa' ? `Layanan & harga ${p.name}` : `Informasi ${p.name}`),
  });
}

const rp = (n) => 'Rp' + new Intl.NumberFormat('id-ID').format(Math.round(Number(n) || 0));
const ICON = (l) => (/maps|goo\.gl\/maps|maps\.app/i.test(l.url) ? '📍' : /instagram|tiktok|facebook|fb\.com/i.test(l.url) ? '📱' : /drive\.google|photos/i.test(l.url) ? '🖼️' : /youtu/i.test(l.url) ? '▶️' : '🔗');
const wa = (phone, text) => `https://wa.me/${String(phone || '').replace(/\D/g, '').replace(/^0/, '62')}?text=${encodeURIComponent(text)}`;

export default async function PublicPage({ params, searchParams }) {
  const { slug } = await params;
  const p = await getPage(slug);
  if (!p) notFound();
  const query = await searchParams;
  const view = query?.tampilan;
  const [theme,education]=await Promise.all([getPublicPortalTheme(slug),p.type==='kustom'?getPublicEducation(slug):null]);
  const visit=<PortalVisit slug={slug}/>;
  if(theme?.education||education)return <>{visit}<EducationStorefront page={p} catalog={education} theme={theme} view={view} programId={query?.id} payments={<PublicPay slug={p.slug} panel/>}/></>;
  const retail = p.type === 'retail';
  const [shop, quoteCatalog] = retail ? await Promise.all([getPublicShop(slug), getPublicQuoteCatalog(slug)]) : [null, null];
  const quoteViews = ['layanan', 'penawaran', 'permintaan', 'riwayat-penawaran', 'lacak', 'katalog', 'keranjang', 'produk', 'favorit', 'chat', 'chat-produk', 'info', 'pesanan'];
  const initialScreen = [typeof view === 'string' ? view : 'beranda', typeof query?.id === 'string' ? query.id : null, typeof query?.satuan === 'string' ? query.satuan : null];
  const help = CUSTOMER_HELP[p.type] || CUSTOMER_HELP.jasa;
  const promos = p.type === 'properti' ? await getPublicCampaigns(slug) : [];
  const refCode = typeof query?.ref === 'string' ? query.ref.replace(/[^A-Za-z0-9]/g, '').slice(0, 20).toUpperCase() : '';
  if (shop) {
    const media = p.media && {
      ...p.media,
      gallery:theme?.show_gallery===false?[]:p.media.gallery,
      items: Object.fromEntries(p.items.map(({ id }) => [id, p.media.items?.[id] || []])),
    };
    return <CustomerGuide business={slug} kind={p.type} help={help}>{visit}<PublicShop key={p.slug} page={{ ...p, media, theme, about:theme?.show_about===false?null:p.about }} shop={shop} quoteCatalog={quoteCatalog} initialScreen={initialScreen} /></CustomerGuide>;
  }
  if (quoteCatalog && quoteViews.includes(view)) {
    return <CustomerGuide business={slug} kind={p.type} help={help}>{visit}<PublicShop key={p.slug} page={{...p,theme,about:theme?.show_about===false?null:p.about,media:{...p.media,gallery:theme?.show_gallery===false?[]:p.media?.gallery}}} shop={{ items: [], pay: null }} quoteCatalog={quoteCatalog} initialScreen={initialScreen} quoteOnly /></CustomerGuide>;
  }
  return (
    <CustomerGuide business={slug} kind={p.type} help={help}>{visit}<main className={'wrap stack '+portalVisuals.generic} data-theme={theme?.color} style={{ maxWidth: 640, paddingTop: 20, paddingBottom: 40 }}>
      <PublicCover cover={p.media?.cover} name={p.name} />
      <header className="stack" style={{ gap: 6 }}>
        <div className="row" style={{ flexWrap: 'nowrap', gap: 12 }}>
          {logoUrl(p.logo) && <img src={logoUrl(p.logo)} alt={`Logo ${p.name}`} width={56} height={56} style={{ borderRadius: 12, objectFit: 'cover', flex: 'none', border: '1px solid var(--line)' }} />}
          <h1 style={{ margin: 0, fontSize: 26 }}>{p.name}</h1>
        </div>
        {p.tagline && <p style={{ margin: 0, fontSize: 16 }}>{p.tagline}</p>}
        <span className="small muted">{[p.address, p.hours].filter(Boolean).join(' · ')}</span>
        {p.wa_phone && <a href={wa(p.wa_phone, `Halo ${p.name}, saya lihat halaman Anda.`)} target="_blank" rel="noreferrer" style={{ alignSelf: 'flex-start' }}><button className="primary">Chat WhatsApp</button></a>}
        {p.links?.length > 0 && <div className="row" style={{ flexWrap: 'wrap' }}>{p.links.filter((l) => /^https?:\/\//i.test(l.url)).map((l) => (
          <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer nofollow"><button className="sm">{ICON(l)} {l.label}</button></a>
        ))}</div>}
      </header>
      {theme?.show_about!==false&&p.about && <section className="panel"><h3>Tentang kami</h3><p style={{ margin: 0, whiteSpace: 'pre-line' }}><Linkify text={p.about} /></p></section>}
      {promos.length > 0 && <section className="panel" id="promo"><h3>Promo</h3>
        <div className="list">{promos.map((c) => <div className="li" key={c.name} style={{ alignItems: 'flex-start' }}><div className="main"><b>{c.name}</b>
          {c.text && <span className="small">{c.text}</span>}
          <span className="small muted">{c.kind !== 'pengumuman' && `Potongan ${c.discount_kind === 'persen' ? `${Number(c.discount_value)}%` : rp(c.discount_value)}${c.months > 1 ? ` untuk ${c.months} bulan pertama` : ''}`}{c.code ? ` · kode ${c.code}` : ''}{c.end_date ? ` · sampai ${new Date(c.end_date + 'T00:00:00').toLocaleDateString('id-ID', { dateStyle: 'medium' })}` : ''}</span></div></div>)}</div>
        <span className="small muted">Sebutkan kode/promo saat mendaftar. Potongan dikonfirmasi oleh {p.name}.</span></section>}
      {theme&&(theme.facilities||theme.testimonials)&&<PortalHighlights page={{}} theme={theme}/>}
      {theme?.show_gallery!==false&&<PublicGallery items={p.media?.gallery} title={p.type === 'properti' ? 'Foto kos & fasilitas' : 'Galeri'} />}
      {p.items?.length > 0 && (
        <section className="panel" id="katalog">
          <h3>{retail ? 'Barang' : p.type === 'jasa' ? 'Layanan' : 'Kamar tersedia'}</h3>
          <div className="list">{p.items.map((it) => (
            <div className="li" key={it.id} style={{ alignItems: 'flex-start', justifyContent: 'flex-start', gap: 10 }}>
              <ItemThumb pics={p.media?.items?.[it.id]} name={it.name} />
              <div className="main" style={{ flex: 1 }}><b className="small">{it.name}</b>
                {!retail && it.facilities?.length > 0 && <span className="small muted">{it.facilities.join(', ')}</span>}
                {it.note && <span className="small muted">{it.note}</span>}
                {p.show_prices && <span className="small">{it.units.filter((u) => u.price != null).map((u) => `${rp(u.price)}/${u.name}`).join(' · ')}</span>}</div>
              {retail && <span className={'chip ' + (it.available ? 'good' : 'void')}>{it.available ? 'Tersedia' : 'Habis'}</span>}
            </div>
          ))}</div>
          {p.show_prices && <span className="small muted">Harga dapat berubah; harga final dikonfirmasi oleh {p.name}.</span>}
        </section>
      )}
      <div id="booking">{education?.admissions_enabled!==false&&education?.packages?.length ? <a href={`/b/${p.slug}/pendaftaran`} className="primary">Daftar program →</a> : quoteCatalog
        ? <a href={`/b/${p.slug}?tampilan=layanan`} className="primary">Layanan Toko</a>
        : <PublicForm page={p} initialReservation={view === 'booking'} refCode={refCode} />}</div>
      {p.type === 'jasa' && p.order && <a href={`/b/${p.slug}/cek`} className="small" style={{ textAlign: 'center' }}>Sudah memesan? Cek status pesanan →</a>}
      {p.type !== 'properti' && <div id="bayar"><PublicPay slug={p.slug} panel /></div>}
      {p.policy && <section className="panel"><h3>Ketentuan</h3><p className="small" style={{ margin: 0, whiteSpace: 'pre-line' }}><Linkify text={p.policy} /></p></section>}
      <footer className="small muted" style={{ textAlign: 'center' }}>Halaman ini dikelola {p.name} dengan <a href="/">PRASARA</a></footer>
    </main></CustomerGuide>
  );
}
