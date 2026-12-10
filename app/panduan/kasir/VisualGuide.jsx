import styles from '../guide.module.css';

const visualSteps = [
  { title: 'Periksa isi keranjang', file: 'keranjang-demo.webp', height: 522, alt: 'Keranjang Kasir DEMO menampilkan barang, jumlah, total bayar, dan tombol Bayar DEMO.', caption: 'Cek barang, jumlah, dan total sebelum ketuk Bayar DEMO.' },
  { title: 'Isi pembayaran', file: 'bayar-demo.webp', height: 994, alt: 'Form pembayaran Kasir DEMO dengan cara bayar, nominal, dan tombol Isi uang pas.', caption: 'Pilih cara bayar, masukkan nominal yang diterima, lalu periksa transaksi.' },
  { title: 'Lihat bukti transaksi', file: 'bukti-demo.webp', height: 654, alt: 'Bukti Kasir DEMO menampilkan rincian barang, total, pembayaran, dan kembalian.', caption: 'Cocokkan barang, pembayaran, dan kembalian pada bukti latihan.' },
];

export default function VisualGuide() {
  return <section className={`${styles.wrap} ${styles.visual}`} aria-labelledby="contoh-kasir">
    <p className={styles.eyebrow}>Panduan visual · Ritel &amp; Grosir</p>
    <h2 id="contoh-kasir">Lihat cara kerja Kasir PRASARA</h2>
    <p className={styles.lead}>Tangkapan layar asli dari Kasir DEMO. Barang, pelanggan, dan nominalnya hanya contoh.</p>
    <div className={styles.visualGrid}>
      {visualSteps.map(({ title, file, alt, caption, height }, i) => <figure className={styles.visualCard} key={file}>
        <figcaption><span className={styles.number}>{i + 1}</span><div><h3>{title}</h3><p>{caption}</p></div></figcaption>
        <div className={styles.visualScreen}><img src={`/panduan-media/${file}`} alt={alt} width={728} height={height} loading="lazy" decoding="async" /></div>
      </figure>)}
    </div>
  </section>;
}

