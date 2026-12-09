'use client';
import { BackLink } from '@/components/NavigationBack';
// Detail Tindak Lanjut: alasan terdeteksi, ringkasan, data terdampak (tiap baris menuju halaman tujuan), rekomendasi,
// riwayat, tindakan langsung, dan status penyelesaian (proses / tunda / sudah ditangani). Data: followup_get.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useKos } from '@/components/KosProvider';
import NavIcon from '@/components/NavIcon';
import { Loading, Sheet, Field, run, toast } from '@/components/ui';
import { ModulePage, ModuleTabs } from '@/components/ModulePage';
import { PriorityChip, StatusChip, okNeed, fuErr, useFollowupRefresh, fuStyles as s } from '@/components/Followup';
import { followupDef, followupView, EVENT, STATUS, whenTxt } from '@/lib/followup';
import { canArea } from '@/lib/business';
import { ScanButton } from '@/components/BarcodeScan';
import ListThumb, { useThumbs } from '@/components/media/ListThumb';
import Lightbox from '@/components/media/Lightbox';
import { mediaUrl } from '@/lib/media';
import { errMsg, today } from '@/lib/format';

const addDays = (n) => { const d = new Date(today() + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

export default function DetailTindakLanjut() {
  const { kode } = useParams();
  const { kos, kosId, ver } = useKos();
  const def = followupDef(kode);
  const [d, setD] = useState(null);
  const [err, setErr] = useState(null);
  const [tab, setTab] = useState('detail');
  const [all, setAll] = useState(false);
  const [objectId, setObjectId] = useState(null);
  useEffect(() => { setObjectId(new URLSearchParams(window.location.search).get("objek")); }, [kode]);
  const [sheet, setSheet] = useState(null);
  const [tick, setTick] = useState(0);
  useFollowupRefresh(Boolean(kosId && def), setTick);
  useEffect(() => {
    if (!kosId || !def) return undefined;
    let alive = true;
    supabase.rpc('followup_get', { p_kos: kosId, p_code: kode }).then(({ data, error }) => {
      if (!alive) return;
      if (error) setErr(fuErr(errMsg(error))); else { setErr(null); setD(data); }
    });
    return () => { alive = false; };
  }, [kosId, kode, ver, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!def) return <div className="notice bad">Tindak lanjut tidak dikenal. <BackLink href="/tindak-lanjut">Kembali ke Pusat Tindak Lanjut</BackLink></div>;
  if (err) return <div className="notice bad">{err} <BackLink href="/tindak-lanjut">Kembali</BackLink></div>;
  if (!d || !kos) return <Loading />;

  const reload = () => setTick((t) => t + 1);
  const f = d.item;
  const v = f && followupView(f, okNeed(kos));
  const status = d.state?.status || (f ? 'baru' : 'selesai');
  const setStatus = async (st, extra = {}) => {
    const ok = await run(() => supabase.rpc('followup_set', { p_kos: kosId, p_code: kode, p_status: st, p_until: extra.until || null, p_note: extra.note || null, p_ref: null }),
      { proses: 'Ditandai sedang diproses', ditunda: 'Tindak lanjut ditunda', selesai: 'Ditandai sudah ditangani', baru: 'Diaktifkan kembali' }[st], errMsg);
    if (ok) { setSheet(null); reload(); }
  };
  const matching = v?.rows.filter((row) => !objectId || row.objectIds.includes(objectId)) || [];
  const rows = all ? matching : matching.slice(0, 5);

  return (
    <ModulePage>
      <BackLink href="/tindak-lanjut" className="small" style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>← Pusat Tindak Lanjut</BackLink>
      <section className={s.top}>
        <span className={`${s.ic} ${s['p_' + (f?.priority || 'rendah')]}`}><NavIcon name={def.icon} size={28} /></span>
        <div style={{ minWidth: 0 }}>
          <h2>{def.title}</h2>
          <div className={s.chips}>{f && <PriorityChip p={f.priority} />}<StatusChip s={status} /></div>
          <p>{v ? `${v.reason}. ${v.detail}` : 'Kondisi ini sudah tidak terdeteksi lagi.'}</p>
          {d.state?.status === 'ditunda' && d.state.snooze_until && <p>Ditunda sampai {d.state.snooze_until.split('-').reverse().join('-')}{d.state.note ? ` · ${d.state.note}` : ''}</p>}
        </div>
      </section>

      <ModuleTabs label="Bagian tindak lanjut" value={tab} onChange={setTab} tabs={[['detail', 'Detail', null], ['rekomendasi', 'Rekomendasi', null], ['riwayat', 'Riwayat', null, d.log?.length || null]]} />

      {tab === 'detail' && (v ? <div className={s.split}>
        <div className="stack">
          <section className={s.card}>
            <h3>Ringkasan</h3>
            <div className={s.kv}>{v.summary.map(([l, val]) => <div key={l}><span>{l}</span><b>{val}</b></div>)}</div>
          </section>
          {v.inlineBarcode && canArea(kos, 'stock')
            ? <BarcodeList items={f.items} kosId={kosId} count={f.count} onDone={reload} />
            : <section className={s.card}>
                <h3>Data terdampak ({f.count})</h3>
                <div className={s.rows}>{rows.map((r) => <Row key={r.key} r={r} />)}{objectId && !rows.length && <p className="small muted">Objek ini tidak ada dalam temuan aktif.</p>}</div>
                {objectId && <Link className={s.more} href={"/tindak-lanjut/" + kode} onClick={() => setObjectId(null)}>Tampilkan semua objek</Link>}
                {!all && matching.length > 5 && <button type="button" className={s.more} onClick={() => setAll(true)}>Lihat Semua ({matching.length})</button>}
                {all && !objectId && f.count > v.rows.length && <p className="small muted" style={{ margin: '8px 0 0' }}>Menampilkan {v.rows.length} pertama dari {f.count}. Selesaikan sebagian dulu, sisanya akan muncul.</p>}
              </section>}
        </div>
        <div className="stack">
          <Rec v={v} />
          <Actions v={v} status={status} onStatus={setStatus} onSheet={setSheet} />
        </div>
      </div> : <section className={s.card}><p style={{ margin: 0 }}>Tidak ada data yang perlu ditindaklanjuti untuk hal ini. Lihat tab Riwayat untuk catatan penyelesaian.</p></section>)}

      {tab === 'rekomendasi' && (v ? <><Rec v={v} /><Actions v={v} status={status} onStatus={setStatus} onSheet={setSheet} /></> : <p className="muted">Tidak ada rekomendasi — kondisi sudah selesai.</p>)}

      {tab === 'riwayat' && <section className={s.card}><Log log={d.log} /></section>}

      {sheet === 'tunda' && <TundaSheet onClose={() => setSheet(null)} onSave={(until, note) => setStatus('ditunda', { until, note })} />}
      {sheet === 'selesai' && <SelesaiSheet onClose={() => setSheet(null)} onSave={(note) => setStatus('selesai', { note })} />}
    </ModulePage>
  );
}

function Row({ r }) {
  const inner = <>
    <span className={s.rowMain}><b>{r.title}</b>{r.sub && <small>{r.sub}</small>}</span>
    <span className={s.rowSide}>{r.chip && <span className={`chip ${r.tone || ''}`}>{r.chip}</span>}{r.meta && <span>{r.meta}</span>}</span>
    {r.href && <NavIcon name="next" size={16} />}
  </>;
  return r.href ? <Link href={r.href} className={s.row}>{inner}</Link> : <div className={s.row}>{inner}</div>;
}

function Rec({ v }) {
  return (
    <section className={s.rec}>
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2z" /></svg>
      <div><b>Rekomendasi</b><ul>{v.rec.map((t) => <li key={t}>{t}</li>)}</ul></div>
    </section>
  );
}

function Actions({ v, status, onStatus, onSheet }) {
  return (
    <div className="stack">
      <div className={s.actions}>
        {v.action && <Link href={v.action.href} className={s.primary}><NavIcon name={v.action.icon} size={18} /> {v.action.label}</Link>}
        {v.second && <Link href={v.second.href} className={s.outline}>{v.second.label}</Link>}
      </div>
      <div className={s.statusRow}>
        {status === 'proses' ? <button type="button" onClick={() => onStatus('baru')}>Batal proses</button> : <button type="button" onClick={() => onStatus('proses')} disabled={status === 'proses'}>Sedang diproses</button>}
        {status === 'ditunda' ? <button type="button" onClick={() => onStatus('baru')}>Aktifkan lagi</button> : <button type="button" onClick={() => onSheet('tunda')}>Tunda…</button>}
        <button type="button" onClick={() => onSheet('selesai')}>Sudah ditangani</button>
      </div>
    </div>
  );
}

function Log({ log }) {
  if (!log?.length) return <p className="muted" style={{ margin: 0 }}>Belum ada riwayat.</p>;
  return (
    <div className={s.timeline}>
      {log.map((e) => {
        const st = STATUS[e.status];
        return (
          <div key={e.id} className={s.ev}>
            <span className={`${s.dot} ${st ? s['dot_' + st[1]] : ''}`} aria-hidden="true">{e.status === 'selesai' ? '✓' : e.status === 'ditunda' ? 'II' : '•'}</span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <b className="small">{EVENT[e.event] || e.event}</b>
              {e.note && <div className="small">{e.note}</div>}
              {e.ref?.type === 'purchase' && e.ref.id && <Link className="small" href={`/belanja?pesanan=${e.ref.id}`}>Buka pembelian {e.ref.number}</Link>}
              <div className="small muted">{whenTxt(e.at)}{e.actor ? ` · ${e.actor}` : e.event.endsWith('otomatis') || ['muncul', 'muncul_lagi', 'tunda_habis'].includes(e.event) ? ' · sistem' : ''}{e.count != null && e.event !== 'aksi' ? ` · ${e.count} data` : ''}</div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// Daftarkan barcode langsung (barcode_link = barcode tambahan, tidak mengganti barcode lain)
function BarcodeList({ items, kosId, count, onDone }) {
  const [codes, setCodes] = useState({});
  const [busy, setBusy] = useState(null);
  const [done, setDone] = useState([]);
  const [view, setView] = useState(null);
  // Foto utama produk (sama dengan Barang & Kasir) agar barang mudah dicocokkan saat memindai
  const thumbs = useThumbs(kosId, 'product');
  const save = async (i, scanned) => {
    const code = String(scanned ?? codes[i.id] ?? '').trim();
    if (!code) return toast('Pindai atau ketik barcode dulu');
    setBusy(i.id);
    const { error } = await supabase.rpc('barcode_link', { p_product: i.id, p_unit: i.unit, p_code: code });
    setBusy(null);
    if (error) return toast(errMsg(error));
    toast(`Barcode ${i.name} tersimpan`);
    supabase.rpc('followup_set', { p_kos: kosId, p_code: 'tanpa_barcode', p_status: null, p_until: null, p_note: `Barcode ditambahkan: ${i.name}`.slice(0, 300), p_ref: { type: 'barcode', id: i.id, name: i.name } }).then(() => {}, () => {});
    setDone((x) => [...x, i.id]);
  };
  const list = items.filter((i) => !done.includes(i.id));
  return (
    <section className={s.card}>
      <h3>Produk tanpa barcode ({Math.max(count - done.length, 0)})</h3>
      <p className="small muted" style={{ margin: '0 0 6px' }}>Tekan <b>Pindai</b> untuk memakai kamera HP (kode langsung disimpan), gunakan alat pemindai ke kotak, atau ketik angka di bawah kode batang. Disimpan sebagai barcode satuan yang tertulis.</p>
      <div className={s.rows}>
        {list.map((i) => (
          <div key={i.id} className={s.bcRow}>
            <div className={s.bcHead}>
              {thumbs[i.id]
                ? <button type="button" className={s.bcPhoto} aria-label={`Lihat foto ${i.name}`} onClick={() => setView({ path: thumbs[i.id], caption: i.name })}><ListThumb path={thumbs[i.id]} size={56} radius={10} /></button>
                : <span className={s.bcPhoto} aria-hidden="true"><NavIcon name="/barang" /></span>}
              <span className={s.rowMain}><b>{i.name}</b><small>Satuan {i.unit}{i.sku ? ` · Kode ${i.sku}` : ''}</small></span>
            </div>
            <div className={s.bcAct}>
              <input inputMode="numeric" autoComplete="off" placeholder="Barcode" value={codes[i.id] || ''} aria-label={`Barcode ${i.name}`}
                onChange={(e) => setCodes((c) => ({ ...c, [i.id]: e.target.value }))} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); save(i); } }} />
              {/* Kamera: kode hasil pindai langsung disimpan (gagal → kode tetap di kotak + pesan) */}
              <ScanButton className={s.bcScan} icon={<NavIcon name="barcode" size={18} />} label="Pindai" productUnit={i.unit}
                onCode={(code) => { setCodes((c) => ({ ...c, [i.id]: code })); save(i, code); }} />
              <button type="button" className="primary" disabled={busy === i.id} onClick={() => save(i)}>{busy === i.id ? 'Menyimpan…' : 'Simpan'}</button>
            </div>
          </div>
        ))}
      </div>
      {view && <Lightbox items={[view]} urlOf={mediaUrl} onClose={() => setView(null)} />}
      {done.length > 0 && <button type="button" className={s.more} onClick={onDone}>Perbarui daftar</button>}
      {count > items.length && <p className="small muted" style={{ margin: '8px 0 0' }}>Menampilkan {items.length} pertama dari {count}.</p>}
    </section>
  );
}

function TundaSheet({ onClose, onSave }) {
  const [until, setUntil] = useState(addDays(3));
  const [note, setNote] = useState('');
  return (
    <Sheet title="Tunda tindak lanjut" onClose={onClose}>
      <div className="stack">
        <p className="small muted" style={{ margin: 0 }}>Hal ini disembunyikan dari daftar aktif sampai tanggal dipilih, lalu muncul lagi bila kondisinya masih ada.</p>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>{[1, 3, 7, 14].map((n) => <button key={n} type="button" className={until === addDays(n) ? 'primary' : ''} onClick={() => setUntil(addDays(n))}>{n} hari</button>)}</div>
        <Field label="Sampai tanggal"><input type="date" value={until} min={addDays(1)} max={addDays(90)} onChange={(e) => setUntil(e.target.value)} /></Field>
        <Field label="Alasan (opsional)"><input value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder="Mis. menunggu supplier buka" /></Field>
        <button type="button" className="primary" onClick={() => onSave(until, note)}>Tunda</button>
      </div>
    </Sheet>
  );
}

function SelesaiSheet({ onClose, onSave }) {
  const [note, setNote] = useState('');
  return (
    <Sheet title="Tandai sudah ditangani" onClose={onClose}>
      <div className="stack">
        <p className="small muted" style={{ margin: 0 }}>Gunakan bila Anda sudah menanganinya atau sengaja membiarkannya. Bila nanti ada data BARU dengan kondisi yang sama, hal ini muncul lagi. Kondisi yang benar-benar sudah beres (mis. stok sudah ditambah) selesai otomatis.</p>
        <Field label="Catatan (opsional)"><input value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder="Mis. harga promo cuci gudang" /></Field>
        <button type="button" className="primary" onClick={() => onSave(note)}>Tandai sudah ditangani</button>
      </div>
    </Sheet>
  );
}
