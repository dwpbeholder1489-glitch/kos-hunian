import Link from 'next/link';
import LandingNav from '@/components/LandingNav';
import { Register } from '@/components/KasirDemo';
import styles from '../guide.module.css';

export const metadata = {
  title: 'Kasir DEMO | Panduan PRASARA',
  description: 'Coba alur penjualan Kasir PRASARA tanpa akun dan tanpa mengubah data bisnis.',
};

export default function PublicKasirDemo() {
  return <div className={`lp ${styles.shell}`}>
    <LandingNav activeGuide />
    <main className={`${styles.wrap} ${styles.demoPage}`}>
      <Link href="/panduan">‹ Kembali ke Panduan PRASARA</Link>
      <h1>Kasir DEMO</h1>
      <p>Simulasi tanpa akun. Semua barang dan pembayaran di halaman ini adalah contoh; data toko tidak berubah.</p>
      <Register publicDemo />
    </main>
  </div>;
}
