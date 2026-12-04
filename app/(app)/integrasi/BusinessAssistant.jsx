'use client';

import Link from 'next/link';
import { pathAllowed } from '@/lib/business';
import { Fragment, useEffect, useRef, useState } from 'react';
import { ModuleSection } from '@/components/ModulePage';
import { useKos } from '@/components/KosProvider';
import { Empty, Field, Loading, toast } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { errMsg, rp, tgl, today } from '@/lib/format';
import { tglJam } from '@/lib/workflow';
import { ASSISTANT_APPS, ASSISTANT_MCP_URL, SIMPLE_KINDS, activityLabel, draftKind, draftSourcePath, draftStatus, draftTitle, sourceLabel } from '@/lib/assistant';

const REPORTS = { financials: 'Laba rugi dan neraca', cashflow: 'Arus kas' };
const ERRORS = {
  invalid_period: 'Periode tidak valid', report_failed: 'Gagal mengambil laporan',
  rate_limited: 'Batas uji tercapai. Tunggu satu menit, lalu coba lagi.',
  access_denied: 'Akses baca untuk bisnis ini belum tersedia.',
  invalid_request: 'Periksa jenis laporan dan tanggal.',
  session_required: 'Masuk kembali ke PRASARA untuk melanjutkan.',
  invalid_session: 'Sesi berakhir. Masuk kembali ke PRASARA.',
};

// Halaman catatan asli transaksi yang disimpan dari draf asisten (null = menu tidak tersedia untuk peran/bisnis ini).
function sourceHref(kos, draft) {
  const path = draftSourcePath(draft);
  if (['expenses', 'cash_entries'].includes(draft.ref_table) && !pathAllowed(kos, '/kas')) {
    return '/pengeluaran?bulan=' + String(draft.tanggal).slice(0, 7);
  }
  return pathAllowed(kos, path.split('?')[0]) ? path : null;
}

// Kemampuan tahap 2 mengikuti jenis bisnis & modul aktif (daftar dari database).
const READ_CAPS = [['cari_produk', 'barang & stok'], ['kontak', 'kasbon & utang'], ['penjualan', 'laporan penjualan'],
  ['saran_belanja', 'saran belanja'], ['pendidikan', 'tagihan peserta']];
const DRAFT_CAPS = [['draf_pembelian', 'pembelian dari nota'], ['draf_penjualan', 'penjualan'], ['draf_bayar_kontak', 'terima kasbon / bayar utang'],
  ['draf_stok', 'penyesuaian stok'], ['draf_produk', 'barang baru / ubah harga'], ['draf_bayar_peserta', 'pembayaran tagihan peserta']];
const pick = (list, tools) => list.filter(([key]) => (tools || []).includes(key)).map(([, label]) => ', ' + label).join('');
const readCaps = (tools) => pick(READ_CAPS, tools);
const draftCaps = (tools) => pick(DRAFT_CAPS, tools);

export default function BusinessAssistant({ kos, session, version }) {
  const [status, setStatus] = useState(null);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState('financials');
  const [from, setFrom] = useState(() => today().slice(0, 7) + '-01');
  const [to, setTo] = useState(today);
  const [draftId, setDraftId] = useState(null);
  const [reload, setReload] = useState(0);
  const kosId = kos.id;

  useEffect(() => {
    try { setDraftId(new URLSearchParams(window.location.search).get('draf')); } catch {}
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    supabase.rpc('assistant_read_status', { p_kos: kosId }).abortSignal(controller.signal).then(({ data, error }) => {
      if (controller.signal.aborted) return;
      if (error) setError(errMsg(error));
      else setStatus(data);
    });
    return () => controller.abort();
  }, [kosId, version, reload]);

  async function perform(action) {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      await action();
      setReload((n) => n + 1);
    } catch (problem) {
      setError(errMsg(problem));
    } finally {
      setBusy(false);
    }
  }

  const changeAccess = (enabled) => perform(async () => {
    if (!enabled && !window.confirm('Cabut akses Asisten Bisnis?\nSemua koneksi ChatGPT/Claude langsung terputus dan draf yang belum disimpan tidak bisa disimpan lagi.')) return;
    const { error } = await supabase.rpc('assistant_read_set', { p_kos: kosId, p_enabled: enabled });
    if (error) throw error;
  });
  const changeMode = (drafts) => perform(async () => {
    const { error } = await supabase.rpc('assistant_mode_set', { p_kos: kosId, p_drafts: drafts });
    if (error) throw error;
  });
  const disconnect = (client) => perform(async () => {
    if (!window.confirm(`Putuskan koneksi ${ASSISTANT_APPS[client]?.name || client}?`)) return;
    const { error } = await supabase.rpc('assistant_disconnect', { p_business: kosId, p_client: client });
    if (error) throw error;
  });

  function testReport(event) {
    event.preventDefault();
    return perform(async () => {
      const query = new URLSearchParams({ business_id: kosId, report, from, to });
      const response = await fetch(`/api/business-assistant/report?${query}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${session?.access_token || ''}` },
      });
      const payload = await response.json();
      if (!response.ok || !payload.ok) {
        setError(ERRORS[payload.code] || 'Laporan belum dapat diambil. Coba lagi.');
        return;
      }
      setResult(payload);
    });
  }

  const ready = status?.enabled && status.available;
  const doneReview = () => { setDraftId(null); setReload((n) => n + 1); };
  const pending = (status?.drafts || []).filter((d) => d.status === 'menunggu' && !d.kedaluwarsa);
  return <>
    {draftId && !(status?.drafts || []).some((d) => d.id === draftId) && <DraftReview id={draftId} kos={kos} onDone={doneReview} />}

    <ModuleSection icon="/integrasi" title="Asisten Bisnis" sub="Kelola bisnis lewat percakapan di ChatGPT atau Claude">
      <div className="stack">
        {error && <div className="notice bad" role="alert">{error}</div>}
        {!status && !error && <Loading />}
        {status && <>
          <dl>
            <dt>Bisnis</dt><dd>{kos.name}</dd>
            <dt>Status akses</dt><dd>{ready ? 'Aktif' : 'Nonaktif'}</dd>
            <dt>Mode</dt><dd>{status.allow_drafts ? 'Baca + Pratinjau draf' : 'Baca saja'}</dd>
            {Object.entries(ASSISTANT_APPS).map(([key, app]) => <Fragment key={key}>
              <dt>{app.name}</dt><dd>{status.connections?.[key]?.active ? 'Terhubung' : 'Belum terhubung'}</dd>
            </Fragment>)}
          </dl>
          {!status.available && <p className="small muted">Asisten Bisnis memerlukan bisnis aktif, Paket Pro, dan modul Pembukuan.</p>}
          <div className="row">
            <button type="button" className={status.enabled ? 'sm' : 'sm primary'}
              disabled={busy || Boolean(kos.closed_at) || (!status.enabled && !status.available)}
              onClick={() => changeAccess(!status.enabled)}>
              {status.enabled ? 'Cabut akses' : 'Aktifkan akses'}
            </button>
            {Object.entries(ASSISTANT_APPS).filter(([key]) => status.connections?.[key]).map(([key, app]) =>
              <button key={key} type="button" className="sm" disabled={busy} onClick={() => disconnect(key)}>Putuskan {app.name}</button>)}
          </div>
        </>}
      </div>
    </ModuleSection>

    {ready && <ModuleSection icon="/persetujuan" title="Apa yang boleh dilakukan asisten" sub="Anda tetap memegang tombol Simpan">
      <div className="stack">
        <div className="seg" role="radiogroup" aria-label="Mode Asisten Bisnis">
          <button type="button" className={!status.allow_drafts ? 'on' : ''} aria-checked={!status.allow_drafts} role="radio"
            disabled={busy} onClick={() => status.allow_drafts && changeMode(false)}>Baca saja</button>
          <button type="button" className={status.allow_drafts ? 'on' : ''} aria-checked={status.allow_drafts} role="radio"
            disabled={busy} onClick={() => !status.allow_drafts && changeMode(true)}>Baca + Pratinjau</button>
        </div>
        <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
          <li><b>Baca</b>: laba rugi, neraca, arus kas, catatan biaya & kas{readCaps(status.tools)}.</li>
          <li><b>Pratinjau</b>: asisten menyiapkan draf (biaya, prive, pendapatan lain, setoran modal, kas ↔ bank{draftCaps(status.tools)}) lengkap dengan jurnal dan peringatan dobel. Draf diuji ke aturan PRASARA yang sama dengan menu aslinya.</li>
          <li>Draf <b>belum tercatat</b>. Transaksi baru masuk Kas, Pembukuan, dan laporan setelah Anda membuka tautan draf dan menekan <b>Simpan</b> di sini.</li>
        </ul>
      </div>
    </ModuleSection>}

    {ready && <ModuleSection icon="/integrasi" title="Cara menghubungkan" sub="Satu alamat untuk ChatGPT dan Claude">
      <div className="stack">
        <label className="f">Alamat server (MCP)<input readOnly value={ASSISTANT_MCP_URL} onFocus={(event) => event.target.select()} /></label>
        <details>
          <summary>Claude (claude.ai, aplikasi HP & desktop)</summary>
          <ol className="small">
            <li>Buka claude.ai di browser, masuk ke Settings → Connectors, lalu pilih Add custom connector.</li>
            <li>Isi nama <b>PRASARA</b> dan tempel alamat server di atas. Biarkan pengaturan OAuth kosong.</li>
            <li>Tekan Connect, masuk ke PRASARA, pilih bisnis, lalu tekan Izinkan akses.</li>
            <li>Setelah terhubung, konektor juga bisa dipakai dari aplikasi Claude di HP. Memerlukan paket Claude yang mendukung konektor khusus.</li>
          </ol>
        </details>
        <details>
          <summary>ChatGPT</summary>
          <ol className="small">
            <li>Di ChatGPT web, buka Settings → Apps dan aktifkan Developer mode bila tersedia untuk paket Anda.</li>
            <li>Buat app baru dengan autentikasi OAuth, lalu tempel alamat server di atas.</li>
            <li>Tekan Connect, masuk ke PRASARA, pilih bisnis, lalu tekan Izinkan akses.</li>
          </ol>
        </details>
        <p className="small muted" style={{ margin: 0 }}>Gemini: menambah server khusus saat ini hanya untuk akun pribadi di Amerika Serikat, jadi belum bisa dipakai dari Indonesia. Tidak ada biaya API: AI dibayar lewat langganan chat Anda sendiri.</p>
        <p className="small muted" style={{ margin: 0 }}>Contoh perintah: “Siapkan pratinjau biaya listrik Rp200.000 hari ini dibayar tunai.” atau kirim foto nota supplier lalu tulis “Buat draf pembelian dari nota ini, barang sudah datang, bayar tunai.”</p>
      </div>
    </ModuleSection>}

    {status && (status.drafts.length > 0 || status.allow_drafts) && <ModuleSection icon="/persetujuan" title="Draf dari asisten"
      sub={pending.length ? `${pending.length} menunggu keputusan Anda` : 'Maksimal 30 draf terbaru'}>
      {status.drafts.length ? <ul className="stack" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
        {status.drafts.map((d) => <li key={d.id} className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
          <div style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
            <b>{draftTitle(d)}{d.jumlah ? ' · ' + rp(d.jumlah) : ''}</b>
            <div className="small muted">{tgl(d.tanggal)}{d.akun ? ' · ' + (d.akun === 'bank' ? 'Bank' : 'Kas') : ''}{d.kategori ? ' · ' + d.kategori : ''}{d.ref_label ? ' · ' + d.ref_label : ''}{d.keterangan ? ' · ' + d.keterangan : ''}</div>
            <div className="small muted">{sourceLabel(d.client)} · {draftStatus(d)}</div>
          </div>
          {d.status === 'menunggu' && !d.kedaluwarsa && draftId !== d.id && <button type="button" className="sm primary" onClick={() => setDraftId(d.id)}>Periksa</button>}
          {d.status === 'disimpan' && sourceHref(kos, d) && <Link className="btn sm" href={sourceHref(kos, d)}>Lihat catatan</Link>}
          {/* Pemeriksaan tampil tepat di bawah draf yang diketuk (sebelumnya di atas halaman, tidak terlihat di HP). */}
          {draftId === d.id && <div style={{ flexBasis: '100%', minWidth: 0 }}><DraftReview id={d.id} kos={kos} onDone={doneReview} /></div>}
        </li>)}
      </ul> : <Empty title="Belum ada draf" text="Minta asisten menyiapkan pratinjau transaksi, lalu periksa di sini." />}
    </ModuleSection>}

    {(pathAllowed(kos, '/kas') || pathAllowed(kos, '/belanja/baru')) && <ModuleSection icon="/integrasi" title="Catat dari foto nota">
      <p className="small">Salin hasil baca foto dari ChatGPT ke formulir, periksa isian, lalu simpan di PRASARA.</p>
      <div className="row">
        {pathAllowed(kos, '/kas') && <Link className="btn" href="/kas?baru=1">Buka Kas</Link>}
        {pathAllowed(kos, '/belanja/baru') && <Link className="btn" href="/belanja/baru">Pembelian baru</Link>}
      </div>
    </ModuleSection>}

    {ready && <ModuleSection icon="/pembukuan" title="Uji laporan">
      <form className="stack" onSubmit={testReport}>
        <Field label="Laporan"><select value={report} onChange={(event) => setReport(event.target.value)}>
          {Object.entries(REPORTS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select></Field>
        <Field label="Tanggal awal"><input type="date" required max={today()} value={from} onChange={(event) => setFrom(event.target.value)} /></Field>
        <Field label="Tanggal akhir"><input type="date" required min={from} max={today()} value={to} onChange={(event) => setTo(event.target.value)} /></Field>
        <div><button className="sm primary" disabled={busy || !session?.access_token}>Uji akses laporan</button></div>
        {result && <div className="notice small" role="status">
          {REPORTS[result.report]} berhasil dibaca untuk {result.data.from} hingga {result.data.to}.
          {result.income_statement && <> Laba bersih {rp(result.income_statement.netIncome)}.</>}
          {result.report === 'cashflow' && <> Saldo akhir {rp(result.data.saldo_akhir)}.</>}
        </div>}
      </form>
    </ModuleSection>}

    {status && <ModuleSection icon="/aktivitas" title="Riwayat aktivitas asisten" sub="Maksimal 30 aktivitas terbaru">
      {status.activity.length ? <ul className="stack" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
        {status.activity.map((entry) => <li key={entry.id} style={{ overflowWrap: 'anywhere' }}>
          <b>{activityLabel(entry)}</b>
          <div className="small muted">{sourceLabel(entry.source)} · {tglJam(entry.occurred_at)}{entry.period_from ? ` · ${entry.period_from} hingga ${entry.period_to || '—'}` : ''}</div>
        </li>)}
      </ul> : <Empty title="Belum ada aktivitas" />}
    </ModuleSection>}
  </>;
}

// Kartu keputusan: pemilik memeriksa draf dari asisten lalu menyimpan lewat jalur resmi PRASARA.
// Pembungkus: selalu menggulir ke kartu pemeriksaan agar terlihat setelah tombol Periksa / tautan draf diketuk.
function DraftReview(props) {
  const box = useRef(null);
  useEffect(() => {
    const el = box.current;
    if (el) requestAnimationFrame(() => el.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }, [props.id]);
  return <div ref={box} style={{ scrollMarginTop: 88 }}><DraftReviewBody {...props} /></div>;
}

function DraftReviewBody({ id, kos, onDone }) {
  const { pickKos, list } = useKos();
  const [draft, setDraft] = useState(null);
  const [error, setError] = useState(null);
  const [category, setCategory] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(null);

  useEffect(() => {
    let live = true;
    supabase.rpc('assistant_draft_get', { p_id: id }).then(({ data, error }) => {
      if (!live) return;
      if (error) setError(errMsg(error));
      else { setDraft(data); setCategory(data.kategori_id || ''); }
    });
    return () => { live = false; };
  }, [id]);

  async function decide(action) {
    if (action === 'tolak' && !window.confirm('Tolak draf ini? Asisten perlu membuat pratinjau baru bila ternyata diperlukan.')) return;
    setBusy(true);
    try {
      const { data, error } = await supabase.rpc('assistant_draft_decide', {
        p_id: id, p_action: action, p_category: draft.jenis === 'biaya' && category ? category : null,
      });
      if (error) return toast(errMsg(error));
      if (action === 'tolak') { toast('Draf ditolak'); onDone(); return; }
      setSaved(data);
    } finally {
      setBusy(false);
    }
  }

  const close = () => {
    try { const url = new URL(window.location.href); url.searchParams.delete('draf'); window.history.replaceState(null, '', url.pathname + url.search); } catch {}
    onDone();
  };
  const head = <ModuleSection icon="/persetujuan" title="Periksa draf dari asisten" sub="Belum tercatat sampai Anda menekan Simpan" />;
  if (error) return <>{head}<div className="notice bad" role="alert">{error} <button type="button" className="sm" onClick={close}>Tutup</button></div></>;
  if (!draft) return <>{head}<Loading /></>;
  if (draft.business_id !== kos.id) {
    const other = (list || []).find((entry) => entry.id === draft.business_id);
    return <>{head}<div className="notice">Draf ini untuk bisnis <b>{draft.business_name}</b>.{' '}
      {other && <button type="button" className="sm primary" onClick={() => pickKos(other.id)}>Pindah ke bisnis itu</button>}</div></>;
  }
  if (saved) {
    const href = sourceHref(kos, { ...draft, ref_table: saved.ref_table, ref_id: saved.ref_id, ref_label: saved.hasil?.number || saved.hasil?.nama });
    const amount = saved.hasil?.total ?? draft.jumlah;
    return <>{head}<div className="notice" role="status">
      ✓ {draftTitle(draft)}{amount ? ' ' + rp(amount) : ''} tercatat{saved.jurnal_seimbang ? ' dan jurnal seimbang' : ''}.{' '}
      {href && <Link href={href} style={{ textDecoration: 'underline' }}>Lihat catatan</Link>}
      {' · '}<button type="button" className="sm" onClick={close}>Selesai</button>
    </div></>;
  }

  const check = draft.check || {};
  if (!SIMPLE_KINDS.has(draft.jenis)) return <>{head}<DraftCheck draft={draft} check={check} busy={busy} decide={decide} close={close} /></>;
  const open = draft.status === 'menunggu' && !draft.kedaluwarsa;
  return <>
    {head}
    <div className="stack">
      {!open && <div className="notice small">Draf ini {draftStatus(draft).toLowerCase()}.</div>}
      <dl>
        <dt>Bisnis</dt><dd>{draft.business_name}</dd>
        <dt>Jenis</dt><dd>{draftKind(draft.jenis)}</dd>
        <dt>Jumlah</dt><dd><b>{rp(draft.jumlah)}</b></dd>
        <dt>Tanggal</dt><dd>{tgl(draft.tanggal)}</dd>
        <dt>{draft.jenis === 'pendapatan_lain' ? 'Masuk ke' : 'Dibayar dari'}</dt><dd>{draft.akun === 'bank' ? 'Bank' : 'Kas (laci/tunai)'}</dd>
        {draft.keterangan && <><dt>Keterangan</dt><dd style={{ overflowWrap: 'anywhere' }}>{draft.keterangan}</dd></>}
        <dt>Dari</dt><dd>{sourceLabel(draft.client)}</dd>
      </dl>
      {draft.jenis === 'biaya' && open && <Field label="Kategori biaya">
        <select value={category} onChange={(event) => setCategory(event.target.value)}>
          <option value="">Pilih kategori</option>
          {(draft.categories || []).map((c) => <option key={c.id} value={c.id}>{c.name}{c.kind === 'modal' ? ' (modal)' : ''}</option>)}
        </select>
      </Field>}
      {check.effect && <p className="small" style={{ margin: 0 }}><b>Dampak:</b> {check.effect}</p>}
      {check.journal?.length > 0 && <table className="small">
        <thead><tr><th>Akun jurnal</th><th style={{ textAlign: 'right' }}>Debit</th><th style={{ textAlign: 'right' }}>Kredit</th></tr></thead>
        <tbody>{check.journal.map((line) => <tr key={line.akun}>
          <td>{line.akun}</td><td style={{ textAlign: 'right' }}>{line.debit ? rp(line.debit) : ''}</td><td style={{ textAlign: 'right' }}>{line.kredit ? rp(line.kredit) : ''}</td>
        </tr>)}</tbody>
      </table>}
      {(check.problems || []).map((p) => <div key={p.field + p.message} className="notice bad small">{p.message}</div>)}
      {(check.warnings || []).map((w) => <div key={w.code} className="notice small">{w.message}</div>)}
      {check.duplicates?.length > 0 && <ul className="small muted" style={{ margin: 0 }}>
        {check.duplicates.map((x, index) => <li key={index}>{x.sumber}: {tgl(x.tanggal)} · {rp(x.jumlah)}{x.kategori ? ' · ' + x.kategori : ''}{x.keterangan ? ' · ' + x.keterangan : ''}</li>)}
      </ul>}
      {open && <div className="row">
        <button type="button" className="primary" disabled={busy || (draft.jenis === 'biaya' && !category)} onClick={() => decide('simpan')}>{busy ? 'Menyimpan…' : 'Simpan transaksi'}</button>
        <button type="button" disabled={busy} onClick={() => decide('tolak')}>Tolak</button>
      </div>}
      {!open && <div><button type="button" className="sm" onClick={close}>Tutup</button></div>}
    </div>
  </>;
}

// Kartu pemeriksaan umum untuk draf tahap 2 (pembelian, penjualan, stok, barang, kasbon/utang, tagihan peserta).
// Angka & jurnal berasal dari uji coba fungsi resmi PRASARA di server (dibatalkan), jadi sama dengan saat disimpan.
function DraftCheck({ draft, check, busy, decide, close }) {
  const open = draft.status === 'menunggu' && !draft.kedaluwarsa;
  const blocked = open && check.ok === false;
  return <div className="stack">
    {!open && <div className="notice small">Draf ini {draftStatus(draft).toLowerCase()}.</div>}
    <dl>
      <dt>Bisnis</dt><dd>{draft.business_name}</dd>
      <dt>Jenis</dt><dd>{draftKind(draft.jenis)}</dd>
      <dt>Ringkasan</dt><dd style={{ overflowWrap: 'anywhere' }}><b>{check.title || draftTitle(draft)}</b></dd>
      {(check.rows || []).map((row) => <Fragment key={row.label}>
        <dt>{row.label}</dt><dd style={{ overflowWrap: 'anywhere' }}>{row.rp ? rp(row.value) : String(row.value ?? '-')}</dd>
      </Fragment>)}
      {!check.rows?.length && draft.jumlah ? <><dt>Jumlah</dt><dd><b>{rp(draft.jumlah)}</b></dd></> : null}
      <dt>Tanggal</dt><dd>{tgl(draft.tanggal)}</dd>
      {draft.keterangan && <><dt>Keterangan</dt><dd style={{ overflowWrap: 'anywhere' }}>{draft.keterangan}</dd></>}
      <dt>Dari</dt><dd>{sourceLabel(draft.client)}</dd>
    </dl>
    {check.items?.length > 0 && <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
      {check.items.map((item, index) => <li key={index} style={{ overflowWrap: 'anywhere' }}>
        <b>{item.nama || item.satuan}</b>
        {item.jumlah != null && <> · {Number(item.jumlah).toLocaleString('id-ID')} {item.satuan}{item.harga != null ? ' × ' + rp(item.harga) : ''}{item.subtotal != null ? ' = ' + rp(item.subtotal) : ''}</>}
        {item.jumlah == null && item.nama && item.isi != null && <> · isi {Number(item.isi).toLocaleString('id-ID')}</>}
        {item.harga_ecer != null && item.jumlah == null && <> · jual {rp(item.harga_ecer)}{Number(item.harga_grosir) > 0 ? ' · grosir ' + rp(item.harga_grosir) : ''}</>}
        {item.modal_lama != null && <div className="muted">Modal sebelumnya {rp(item.modal_lama)}{item.perubahan_modal_pct ? ` (${item.perubahan_modal_pct > 0 ? '+' : ''}${item.perubahan_modal_pct}%)` : ''}{item.harga_jual ? ` · harga jual ${rp(item.harga_jual)}` : ''}{item.margin_pct != null ? ` · margin ${item.margin_pct}%` : ''}</div>}
        {item.harga_manual && <span className="muted"> · harga manual</span>}
      </li>)}
    </ul>}
    {check.effect && <p className="small" style={{ margin: 0 }}><b>Dampak:</b> {check.effect}</p>}
    {check.journal?.length > 0 && <table className="small">
      <thead><tr><th>Akun jurnal</th><th style={{ textAlign: 'right' }}>Debit</th><th style={{ textAlign: 'right' }}>Kredit</th></tr></thead>
      <tbody>{check.journal.map((line) => <tr key={line.akun}>
        <td>{line.akun}</td><td style={{ textAlign: 'right' }}>{Number(line.debit) ? rp(line.debit) : ''}</td><td style={{ textAlign: 'right' }}>{Number(line.kredit) ? rp(line.kredit) : ''}</td>
      </tr>)}</tbody>
    </table>}
    {(check.problems || []).map((p, index) => <div key={index} className="notice bad small">{p.message}</div>)}
    {(check.warnings || []).map((w, index) => <div key={index} className="notice small">{w.message}</div>)}
    {check.duplicates?.length > 0 && <ul className="small muted" style={{ margin: 0 }}>
      {check.duplicates.map((x, index) => <li key={index}>{x.sumber}{x.tanggal ? ': ' + tgl(x.tanggal) : ''}{x.jumlah ? ' · ' + rp(x.jumlah) : ''}{x.keterangan ? ' · ' + x.keterangan : ''}</li>)}
    </ul>}
    {open && <div className="row">
      <button type="button" className="primary" disabled={busy || blocked} onClick={() => decide('simpan')}>{busy ? 'Menyimpan…' : 'Simpan transaksi'}</button>
      <button type="button" disabled={busy} onClick={() => decide('tolak')}>Tolak</button>
    </div>}
    {blocked && <p className="small muted" style={{ margin: 0 }}>Data berubah sejak draf dibuat. Perbaiki di menu terkait atau minta asisten membuat draf baru.</p>}
    {!open && <div><button type="button" className="sm" onClick={close}>Tutup</button></div>}
  </div>;
}
