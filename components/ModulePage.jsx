'use client';
// Kerangka halaman modul bergaya PRASARA baru (sama dengan Toko & Ritel / Manajemen Dana):
// hero hijau + ilustrasi, tombol aksi berupa kartu ikon, kartu ringkasan berwarna, tab ber-ikon, kartu bagian ber-ikon.
// Hanya TAMPILAN — data, izin, dan aksi tetap milik halaman pemanggil. Ilustrasi: public/modul/<art>.webp
// (dibuat dari SVG oleh scripts/module-art/gen.py). Hero/aksi/metrik memakai gaya EventPage agar identik di semua modul.
import NavIcon from '@/components/NavIcon';
import PageHelp from '@/components/PageHelp';
import { EventActions, EventMetrics, evStyles } from '@/components/EventPage';
import styles from './ModulePage.module.css';

export const ModuleActions = EventActions;
export const ModuleMetrics = EventMetrics;

export function ModulePage({ children, className }) {
  return <div className={`${evStyles.page} ${styles.page}${className ? ` ${className}` : ''}`}>{children}</div>;
}

// help = kunci PAGE_HELP (string) atau elemen; tombol panduan tampil sebagai chip putih di hero.
export function ModuleHero({ title, desc, art, help, guideLabel, children }) {
  const helpNode = typeof help === 'string'
    ? <PageHelp page={help} label={<><NavIcon name="/buku-besar" size={16} /> {guideLabel || `Panduan ${title}`} <NavIcon name="next" size={13} /></>} />
    : help;
  return (
    <section className={`${evStyles.hero} ${styles.hero}`}>
      <div>
        <h1>{title}</h1>
        {desc && <p>{desc}</p>}
        {helpNode}
        {children && <div className={evStyles.heroExtra}>{children}</div>}
      </div>
      {art && <span className={evStyles.heroArt}><img src={`/modul/${art}.webp`} alt="" /></span>}
    </section>
  );
}

// tabs: [[key, label, icon?, count?]] — item falsy dilewati. Bergeser ke samping di HP, tidak membungkus.
export function ModuleTabs({ tabs, value, onChange, label }) {
  const list = tabs.filter(Boolean);
  return (
    <div className={styles.tabs} role="tablist" aria-label={label}>
      {list.map(([k, l, icon, n]) => (
        <button key={k} type="button" role="tab" aria-selected={value === k} className={value === k ? styles.on : undefined} onClick={() => onChange(k)}>
          {icon && <NavIcon name={icon} size={17} />}<span>{l}</span>{n != null && <b className={styles.count}>{n}</b>}
        </button>
      ))}
    </div>
  );
}

// Kartu bagian dengan ikon di judul. action = tombol/tautan kecil di kanan judul.
export function ModuleSection({ icon, title, sub, action, children, id, className, tone }) {
  return (
    <section className={`${styles.section}${className ? ` ${className}` : ''}`} id={id} data-tone={tone}>
      {(title || action) && <div className={styles.sectionHead}>
        {icon && <span className={styles.sectionIcon}><NavIcon name={icon} size={20} /></span>}
        <div className={styles.sectionTitle}>{title && <h2>{title}</h2>}{sub && <p>{sub}</p>}</div>
        {action && <div className={styles.sectionAction}>{action}</div>}
      </div>}
      {children}
    </section>
  );
}

// Catatan kecil berikon (pengganti teks kecil abu-abu yang menggantung di bawah halaman).
export function ModuleNote({ icon = 'info', children, tone }) {
  return <aside className={styles.note} data-tone={tone}><NavIcon name={icon} size={17} /><div>{children}</div></aside>;
}

// Baris pilihan tanggal/periode/filter bergaya kartu (input tetap milik halaman).
export function ModuleFilter({ icon = 'calendar', label, children }) {
  return <div className={styles.filter}><NavIcon name={icon} size={18} />{label && <span className={styles.filterLabel}>{label}</span>}<div className={styles.filterBody}>{children}</div></div>;
}

export const moduleStyles = styles;
