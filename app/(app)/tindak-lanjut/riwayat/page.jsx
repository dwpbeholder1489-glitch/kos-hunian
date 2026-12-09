'use client';
import { useNavigationState } from '@/components/NavigationBack';
import { BackLink } from '@/components/NavigationBack';
// Riwayat Tindak Lanjut: kejadian (terdeteksi, diproses, ditunda, selesai, tindakan) + dampak 7/30 hari. Data: followup_history.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { useKos } from '@/components/KosProvider';
import NavIcon from '@/components/NavIcon';
import { Loading, Empty } from '@/components/ui';
import { ModulePage, ModuleHero, ModuleTabs } from '@/components/ModulePage';
import { StatusChip, fuErr, fuStyles as s } from '@/components/Followup';
import { historyLine, whenTxt } from '@/lib/followup';
import { errMsg } from '@/lib/format';

export default function RiwayatTindakLanjut() {
  const { kosId, ver } = useKos();
  const [tab, setTab] = useNavigationState('tindak-lanjut/riwayat.tab', 'semua');
  const [d, setD] = useState(null);
  const [err, setErr] = useState(null);
  useEffect(() => {
    if (!kosId) return undefined;
    let alive = true;
    setD(null);
    supabase.rpc('followup_history', { p_kos: kosId, p_status: tab === 'semua' ? null : tab }).then(({ data, error }) => {
      if (!alive) return;
      if (error) setErr(fuErr(errMsg(error))); else { setErr(null); setD(data); }
    });
    return () => { alive = false; };
  }, [kosId, ver, tab]);
  return (
    <ModulePage>
      <BackLink href="/tindak-lanjut" className="small">← Pusat Tindak Lanjut</BackLink>
      <ModuleHero title="Riwayat Tindak Lanjut" desc="Status, hasil, dan dampak setiap tindak lanjut." help="tindak-lanjut" />
      <ModuleTabs label="Saring riwayat" value={tab} onChange={setTab} tabs={[['semua', 'Semua'], ['selesai', 'Selesai'], ['proses', 'Proses'], ['ditunda', 'Ditunda']]} />
      {err ? <div className="notice bad">{err}</div> : !d ? <Loading /> : <>
        {d.log.length === 0 ? <Empty title="Belum ada riwayat" text="Riwayat muncul setelah Pusat Tindak Lanjut mendeteksi atau Anda menindaklanjuti sesuatu." />
          : <section className="panel"><div className={s.timeline}>
            {d.log.map((e) => {
              const h = historyLine(e);
              return (
                <Link key={e.id} href={`/tindak-lanjut/${e.code}`} className={s.ev}>
                  <span className={s.evIc}><NavIcon name={h.icon} size={20} /></span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span className={s.head}><b className="small">{h.title}</b>{e.status && <StatusChip s={e.status} />}</span>
                    <span className="small" style={{ display: 'block' }}>{h.event}{e.note ? ` — ${e.note}` : ''}{e.ref?.number ? ` (${e.ref.number})` : ''}</span>
                    <span className="small muted">{whenTxt(e.at)}{e.actor ? ` · ${e.actor}` : ''}</span>
                  </span>
                  <NavIcon name="next" size={16} />
                </Link>
              );
            })}
          </div></section>}
        <div className={s.impact}>
          <NavIcon name="/analisis" size={26} />
          <span><b>Dampak Tindak Lanjut</b><small>{d.selesai_7} masalah terselesaikan dalam 7 hari terakhir · {d.selesai_30} dalam 30 hari · {d.muncul_30} temuan baru dalam 30 hari.</small></span>
        </div>
      </>}
    </ModulePage>
  );
}
