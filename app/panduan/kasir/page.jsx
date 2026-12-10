import Link from 'next/link';
import LandingNav from '@/components/LandingNav';
import HitungKunjungan from '@/components/HitungKunjungan';
import { kasirPath, quickGuides } from '../guide-data.mjs';
import styles from '../guide.module.css';
import VisualGuide from './VisualGuide';
import { kasirReference } from './reference';

export const metadata = {
  title: 'Panduan Kasir | PRASARA',
  description: 'Panduan khusus Kasir Ritel & Grosir PRASARA: keranjang, harga transaksi, barcode, pembayaran, ekspor dan struk. Lihat tangkapan layar dan coba demo.',
};
const kasirArticles = quickGuides.filter(({id}) => kasirPath(id));
const [referenceTitle, , items, note] = kasirReference;

export default function PanduanKasir() {
  return <div className={`lp ${styles.shell}`}>
    <LandingNav activeGuide />
    <HitungKunjungan path="/panduan/kasir" />
    <main>
      <section className={styles.hero} aria-labelledby="judul-panduan-kasir">
        <div className={styles.wrap}>
          <Link href="/panduan">‹ Kembali ke Pusat Panduan</Link>
          <p className={styles.eyebrow} style={{marginTop:14}}>Ritel &amp; Grosir · Kasir</p>
          <h1 id="judul-panduan-kasir">Panduan Kasir PRASARA</h1>
          <p className={styles.lead}>Khusus penggunaan Kasir: pilih produk, periksa keranjang, terima pembayaran, dan buka struk.</p>
          <Link className={styles.primary} href="/panduan/demo-kasir">Coba Kasir DEMO</Link>
        </div>
      </section>
      <VisualGuide />
      <div className={`${styles.wrap} ${styles.ref}`}>
        <section className={styles.card} aria-label="Panduan singkat Kasir">
          <h2>Panduan singkat Kasir</h2>
          {kasirArticles.map(item => <article id={item.id} className={styles.shortArticle} key={item.id}>
            <h3>{item.title}</h3>
            <p>Menu: <b>{item.menu}</b></p>
            <ol>{item.steps.map(s => <li key={s}>{s}</li>)}</ol>
          </article>)}
        </section>
        <section id="panduan-kasir-lengkap" className={`${styles.card} ${styles.shortArticle}`} style={{marginTop:16}}>
          <h2>{referenceTitle}</h2>
          <ol>{items.map((item,i) => <li key={i}>{item}</li>)}</ol>
          <div>{note}</div>
        </section>
      </div>
    </main>
  </div>;
}
