'use client';
import Link from 'next/link';
import { useState } from 'react';
import styles from './master.module.css';
import { LogoMark } from '@/components/Logo';
import { usePathname } from 'next/navigation';
import { useKos } from '@/components/KosProvider';
import { ROLE, can, canViewRegistration } from '@/lib/admin';
import MfaGate from '@/components/MfaGate';
import { supabase } from '@/lib/supabase';
import { notifSignOut } from '@/lib/notif';

const NAV = [
  ['/admin', 'Dashboard', 'dashboard.view'],
  ['/admin/pelanggan', 'Pelanggan & Bisnis', 'customers.view'],
  ['/admin/pendaftaran', 'Pendaftaran', 'customers.view'],
  ['/admin/tiket', 'Tiket', 'tickets.view'],
  ['/admin/langganan', 'Langganan & pembayaran', 'payments.view'],
  ['/admin/pendapatan', 'Pendapatan Langganan', 'finance.view'],
  ['/admin/paket', 'Paket & harga', 'payments.view'],
  ['/admin/pertumbuhan', 'Pertumbuhan', 'finance.view'],
  ['/admin/kampanye', 'Kampanye', 'finance.view'],
  ['/admin/kategori', 'Kategori bisnis', 'payments.view'],
  ['/admin/pengumuman', 'Pengumuman', 'announce.manage'],
  ['/admin/template', 'Template', 'templates.manage'],
  ['/admin/aktivitas', 'Catatan audit', 'audit.view'],
  ['/admin/staf', 'Staf & hak akses', 'staff.manage'],
  ['/admin/builder', 'Business Builder', 'system.view'],
  ['/admin/modul', 'Registry modul', 'system.view'],
  ['/admin/sistem', 'Status sistem', 'system.view'],
];

// Management Center: area terpisah dari aplikasi pelanggan, menu sesuai izin peran
export default function AdminLayout({ children }) {
  const { session, adminMe, list } = useKos();
  const path = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  if (session === undefined || (session && adminMe === undefined)) return <div className="adm"><main className="wrap" style={{ padding: 24 }}><p className="muted">Memeriksa hak akses…</p></main></div>;
  if (!session) return null;
  if (!adminMe) {
    return (
      <div className="adm"><main className="wrap" style={{ padding: '40px 16px' }}>
        <div className="empty"><h2>Khusus staf PRASARA</h2><p className="muted">Akun ini tidak punya akses ke Management Center.</p><Link href="/beranda"><button className="primary">Kembali ke aplikasi</button></Link></div>
      </main></div>
    );
  }
  if (adminMe.needs_code) return <div className="adm"><main className="wrap">{<MfaGate />}</main></div>;
  const nav = [...NAV.filter(([href, , perm]) => can(adminMe, perm) && (href !== '/admin/pendaftaran' || canViewRegistration(adminMe)) && (href !== '/admin/pendapatan' || can(adminMe, 'payments.view'))), ['/admin/keamanan', 'Keamanan akun']];
  const active = (href) => path === href || (href !== '/admin' && path.startsWith(href + '/'));
  const shortcuts = nav.filter(([href]) => ['/admin', '/admin/pelanggan', '/admin/tiket'].includes(href));
  const links = nav.map(([href, label]) => (
    <Link key={href} href={href} onClick={() => setMenuOpen(false)}
      className={active(href) ? styles.selected : undefined} aria-current={active(href) ? 'page' : undefined}>{label}</Link>
  ));
  return (
    <div className={`adm ${styles.shell}`}>
      <aside className={styles.sidebar}>
        <div className={styles.brand}><LogoMark size={30} /><div><b>PRASARA</b><small>MASTER ADMIN</small></div></div>
        <nav aria-label="Menu admin" className={styles.navigation}>{links}</nav>
      </aside>
      <div className={styles.workspace}>
        <header className={styles.header}>
          <div className={styles.mobileBrand}><LogoMark size={26} /><b>PRASARA Master Admin</b></div>
          <div className={styles.role}>{adminMe.platform_owner ? 'Owner Platform' : ROLE[adminMe.role] || adminMe.role}</div>
          {list?.length > 0 ? <Link href="/beranda">Aplikasi</Link>
            : <button className="ghost sm" onClick={async () => { await notifSignOut(); await supabase.auth.signOut(); }}>Keluar</button>}
        </header>
        <main className={styles.content}>{children}</main>
      </div>
      {menuOpen && <nav id="master-admin-mobile-menu" aria-label="Semua menu admin" className={`${styles.navigation} ${styles.mobileMenu}`}>{links}</nav>}
      <nav aria-label="Pintasan admin" className={styles.bottom}>
        {shortcuts.map(([href, label]) => <Link key={href} href={href} onClick={() => setMenuOpen(false)}
          className={active(href) ? styles.selected : undefined} aria-current={active(href) ? 'page' : undefined}>
          {href === '/admin/pelanggan' ? 'Pelanggan' : href === '/admin/tiket' ? 'Support' : label}
        </Link>)}
        <button aria-expanded={menuOpen} aria-controls={menuOpen ? 'master-admin-mobile-menu' : undefined}
          onClick={() => setMenuOpen(!menuOpen)}>{menuOpen ? 'Tutup menu' : 'Menu'}</button>
      </nav>
    </div>
  );
}
