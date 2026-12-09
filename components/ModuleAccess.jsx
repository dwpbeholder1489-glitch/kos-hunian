'use client';
import { BackLink } from '@/components/NavigationBack';

import Link from 'next/link';
import NavIcon from '@/components/NavIcon';
import { useKos } from '@/components/KosProvider';
import { planOf } from '@/lib/plan';
import { roleOf, pathAllowed } from '@/lib/business';
import styles from './ModuleAccess.module.css';

const inPlan = (entry, plan) => (plan.features || []).includes(entry.feature);
export const moduleDetailsPath = (entry) => `/modul/${encodeURIComponent(entry.code)}`;
export const requiredPlan = (access, entry) => access.plans.find((plan) => inPlan(entry, plan));

export function lockedModuleForPath(access, path) {
  if (!access?.smart) return null;
  return access.modules.find((entry) => entry.locked && !['fitur_portal', 'p_portal'].includes(entry.code) &&
    (entry.paths.some((href) => path === href || path.startsWith(href + '/')) ||
      (entry.code === 'u_sdm' && path === '/pengajar') ||
      (entry.code === 'u_proyek' && ['/booking-event', '/jadwal'].some((href) => path === href || path.startsWith(href + '/')))));
}

export function ModuleCards({ access, kos }) {
  if (!access) return null;
  const cards = access.modules.filter((entry) => entry.locked || entry.featureOnly || entry.paths.length === 0);
  if (!cards.length) return null;
  return <section className="stack" aria-labelledby="module-access-heading">
    <h2 id="module-access-heading">Fitur & modul tambahan</h2>
    <div className={styles.grid}>
      {cards.map((entry) => {
        const need = requiredPlan(access, entry);
        const href = !entry.locked && entry.paths.find((path) => pathAllowed(kos, path.split('?')[0]));
        return <Link key={entry.code} className={styles.card} href={href || moduleDetailsPath(entry)}>
          <NavIcon name={entry.locked ? 'lock' : (entry.paths[0] || '/operasional')} size={20} />
          <b>{entry.name}</b>
          {entry.locked && <span className="chip gold">{need?.name || 'Terkunci'}</span>}
        </Link>;
      })}
    </div>
  </section>;
}

export function FeatureInfo({ access, entry, kos }) {
  const need = requiredPlan(access, entry);
  const plan = planOf(kos);
  const owner = roleOf(kos) === 'pemilik';
  const href = entry.paths.find((path) => pathAllowed(kos, path.split('?')[0]));
  const upgrade = `/langganan?paket=${encodeURIComponent(need?.key || '')}`;
  return <section className={styles.details}>
    <BackLink className="small" href="/operasional">‹ Modul Bisnis</BackLink>
    <header>
      <NavIcon name={entry.locked ? 'lock' : (entry.paths[0] || '/operasional')} />
      <h1>{entry.name}</h1>
      {entry.locked && <span className="chip gold">{need ? `Mulai Paket ${need.name}` : 'Terkunci'}</span>}
    </header>
    <p>{entry.description}</p>
    {entry.benefit && entry.benefit !== entry.description && <div><h2>Manfaat</h2><p>{entry.benefit}</p></div>}
    {entry.feature && <>
      <h2>Akses menurut paket</h2>
      <ul className={styles.plans}>
        {access.plans.map((item) => <li key={item.key}>
          <b>{item.name}{plan.plan === item.key && <small> · Paket saat ini</small>}</b>
          <span>{inPlan(entry, item) ? 'Termasuk' : 'Tidak termasuk'}</span>
        </li>)}
      </ul>
    </>}
    {entry.locked ? owner && need ? <Link className="button cta" href={upgrade}>Upgrade Paket</Link> :
      <p className="small muted">{owner ? 'Periksa paket yang tersedia di Langganan.' : 'Hubungi pemilik bisnis untuk mengubah paket.'}</p>
      : href && <Link className="button cta" href={href}>Buka {entry.name}</Link>}
    {entry.locked && entry.existingAccess && href && <Link href={href}>Buka data yang sudah ada</Link>}
    {entry.feature && owner && <Link href="/langganan/perbandingan">Lihat perbandingan paket lengkap</Link>}
  </section>;
}

export function ModuleInfoPage({ code }) {
  const { kos, moduleAccess } = useKos();
  if (!moduleAccess) return <p role="status" className="muted">Memuat informasi modul…</p>;
  const entry = moduleAccess.modules.find((module) => module.code === code);
  if (!entry) return <div className="empty"><h1>Modul tidak tersedia</h1><BackLink href="/operasional">Kembali ke Modul Bisnis</BackLink></div>;
  return <FeatureInfo access={moduleAccess} entry={entry} kos={kos} />;
}
