'use client';
import { useNavigationState } from '@/components/NavigationBack';
// Pusat Tindak Lanjut: kondisi bisnis yang membutuhkan TINDAKAN (bukan sekadar notifikasi).
// Data: followup_list (deteksi + status di server, disaring sesuai akses). Aturan tampilan: lib/followup.js.
import { useState } from 'react';
import Link from 'next/link';
import { useKos } from '@/components/KosProvider';
import NavIcon from '@/components/NavIcon';
import { Loading, Empty } from '@/components/ui';
import { ModulePage, ModuleHero, ModuleTabs, ModuleNote } from '@/components/ModulePage';
import { useFollowups, FollowupItem, fuStyles as s } from '@/components/Followup';
import { canArea } from '@/lib/business';
import { filterFollowups, sortFollowups } from '@/lib/followup';

export default function PusatTindakLanjut() {
  const { kos } = useKos();
  const { d, err } = useFollowups();
  const [tab, setTab] = useNavigationState('follow-up.tab', 'semua');
  if (err) return <div className="notice bad">{err}</div>;
  if (!d || !kos) return <Loading />;
  const all = sortFollowups(d.items);
  const n = (t) => filterFollowups(all, t).length;
  const list = filterFollowups(all, tab);
  return (
    <ModulePage>
      <ModuleHero title="Pusat Tindak Lanjut" desc="Rekomendasi otomatis dari data bisnis Anda untuk segera ditindaklanjuti." help="tindak-lanjut">
        {canArea(kos,'finance')&&<Link href="/tindak-lanjut/keuangan" className="chip" style={{background:'#fff',color:'var(--brand)',textDecoration:'none'}}><NavIcon name="/finance" size={15}/> Tugas Keuangan</Link>}
        <Link href="/tindak-lanjut/riwayat" className="chip" style={{ background: '#fff', color: 'var(--brand)', textDecoration: 'none' }}><NavIcon name="/aktivitas" size={15} /> Riwayat tindak lanjut</Link>
      </ModuleHero>
      <ModuleTabs label="Saring tindak lanjut" value={tab} onChange={setTab}
        tabs={[['semua', 'Semua', null, n('semua')], ['prioritas', 'Prioritas', null, n('prioritas')], ['lainnya', 'Lainnya', null, n('lainnya')], n('ditunda') > 0 && ['ditunda', 'Ditunda', null, n('ditunda')]]} />
      {list.length === 0
        ? <Empty title={tab === 'semua' ? 'Semua aman' : 'Tidak ada di kelompok ini'}
            text={tab === 'semua' ? 'Tidak ada kondisi bisnis yang perlu ditindaklanjuti saat ini. Daftar ini diperbarui setiap kali dibuka.' : 'Coba kelompok lain.'} />
        : <div className={s.list}>{list.map((f) => <FollowupItem key={f.code} f={f} kos={kos} />)}</div>}
      {d.selesai_7 > 0 && <Link href="/tindak-lanjut/riwayat" className={s.impact} style={{ textDecoration: 'none' }}>
        <NavIcon name="/analisis" size={24} /><span style={{ flex: 1 }}><b>Dampak Tindak Lanjut</b><small>{d.selesai_7} hal terselesaikan dalam 7 hari terakhir.</small></span><NavIcon name="next" size={16} />
      </Link>}
      <ModuleNote>Daftar hanya menampilkan hal yang boleh Anda tangani sesuai akses. Hal yang sudah tidak terdeteksi (mis. stok sudah ditambah, piutang sudah dibayar) otomatis pindah ke Riwayat sebagai Selesai.</ModuleNote>
    </ModulePage>
  );
}
