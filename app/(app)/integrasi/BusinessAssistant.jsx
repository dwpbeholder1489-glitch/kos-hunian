'use client';

import Link from 'next/link';
import { pathAllowed } from '@/lib/business';
import { useEffect, useState } from 'react';
import { ModuleSection } from '@/components/ModulePage';
import { Empty, Field, Loading } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { errMsg, rp, today } from '@/lib/format';
import { tglJam } from '@/lib/workflow';

const REPORTS = { financials: 'Laba rugi dan neraca', cashflow: 'Arus kas' };
const OUTCOMES = { ok: 'Berhasil', invalid_period: 'Periode tidak valid', report_failed: 'Gagal mengambil laporan' };
const ERRORS = {
  ...OUTCOMES,
  rate_limited: 'Batas uji tercapai. Tunggu satu menit, lalu coba lagi.',
  access_denied: 'Akses baca untuk bisnis ini belum tersedia.',
  invalid_request: 'Periksa jenis laporan dan tanggal.',
  session_required: 'Masuk kembali ke PRASARA untuk melanjutkan.',
  invalid_session: 'Sesi berakhir. Masuk kembali ke PRASARA.',
};

export default function BusinessAssistant({ kos, session, version }) {
  const [status, setStatus] = useState(null);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [connected, setConnected] = useState(null);
  const [report, setReport] = useState('financials');
  const [from, setFrom] = useState(() => today().slice(0, 7) + '-01');
  const [to, setTo] = useState(today);
  const kosId = kos.id;

  useEffect(() => {
    const controller = new AbortController();
    supabase.rpc('assistant_read_status', { p_kos: kosId }).abortSignal(controller.signal).then(({ data, error }) => {
      if (controller.signal.aborted) return;
      if (error) setError(errMsg(error));
      else setStatus(data);
    });
    supabase.rpc('assistant_chatgpt_connection', { p_business: kosId }).abortSignal(controller.signal).then(({ data, error }) => {
      if (!controller.signal.aborted && !error) setConnected(data);
    });
    return () => controller.abort();
  }, [kosId, version]);

  async function perform(action) {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      await action();
      const { data, error } = await supabase.rpc('assistant_read_status', { p_kos: kosId });
      if (error) throw error;
      setStatus(data);
    } catch (error) {
      setError(errMsg(error));
    } finally {
      setBusy(false);
    }
  }

  function changeAccess(enabled) {
    return perform(async () => {
      const { error } = await supabase.rpc('assistant_read_set', { p_kos: kosId, p_enabled: enabled });
      if (error) throw error;
      if (!enabled) setConnected(false);
    });
  }

  function disconnect() {
    return perform(async () => {
      const { error } = await supabase.rpc('assistant_chatgpt_connection', { p_business: kosId, p_disconnect: true });
      if (error) throw error;
      setConnected(false);
    });
  }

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

  return <>
    <ModuleSection icon="/integrasi" title="Asisten Bisnis" sub="Uji akses laporan dengan akun pemilik PRASARA">
      <div className="stack">
        {error && <div className="notice bad" role="alert">{error}</div>}
        {!status && !error && <Loading />}
        {status && <>
          <dl>
            <dt>Bisnis</dt><dd>{kos.name}</dd>
            <dt>Mode</dt><dd>Baca saja</dd>
            <dt>Koneksi ChatGPT</dt><dd>{connected === null ? 'Belum diperiksa' : connected ? 'Terhubung' : 'Belum terhubung'}</dd>
            <dt>Status akses baca</dt><dd>{status.enabled && status.available ? 'Aktif' : 'Nonaktif'}</dd>
          </dl>
          {!status.available && <p className="small muted">Uji baca memerlukan bisnis aktif, Paket Pro, dan modul Pembukuan.</p>}
          <div>
            <button type="button" className={status.enabled ? 'sm' : 'sm primary'}
              disabled={busy || Boolean(kos.closed_at) || (!status.enabled && !status.available)}
              onClick={() => changeAccess(!status.enabled)}>
              {status.enabled ? 'Cabut akses baca' : 'Aktifkan akses baca'}
            </button>
          </div>
          {connected && <div><button type="button" className="sm" disabled={busy} onClick={disconnect}>Putuskan koneksi ChatGPT</button></div>}
          {status.enabled && status.available && <details>
            <summary>Hubungkan dari ChatGPT</summary>
            <ol>
              <li>Di ChatGPT web, buka Pengaturan → Apps dan aktifkan Developer mode jika tersedia.</li>
              <li>Buat app dengan autentikasi OAuth, lalu isi alamat MCP di bawah.</li>
              <li>Pilih Hubungkan, masuk ke PRASARA, pilih bisnis, lalu tekan Izinkan baca laporan.</li>
            </ol>
            <label className="f">Alamat MCP<input readOnly value="https://prasara-id.vercel.app/api/assistant/mcp" onFocus={(event) => event.target.select()} /></label>
          </details>}
        </>}
      </div>
    </ModuleSection>

    {(pathAllowed(kos, '/kas') || pathAllowed(kos, '/belanja/baru')) && <ModuleSection icon="/integrasi" title="Catat dari foto nota">
      <p className="small">Salin hasil baca foto dari ChatGPT ke formulir, periksa isian, lalu simpan di PRASARA.</p>
      <div className="row">
        {pathAllowed(kos, '/kas') && <Link className="btn" href="/kas?baru=1">Buka Kas</Link>}
        {pathAllowed(kos, '/belanja/baru') && <Link className="btn" href="/belanja/baru">Pembelian baru</Link>}
      </div>
    </ModuleSection>}

    {status?.enabled && status.available && <ModuleSection icon="/pembukuan" title="Uji laporan">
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

    {status && <ModuleSection icon="/aktivitas" title="Riwayat akses laporan" sub="Maksimal 30 aktivitas terbaru">
      {status.activity.length ? <ul className="stack">
        {status.activity.map((entry) => <li key={entry.id}>
          <b>{REPORTS[entry.action]} · {OUTCOMES[entry.outcome]}</b>
          <div className="small muted">{entry.source === 'chatgpt' ? 'ChatGPT' : 'Uji PRASARA'} · {tglJam(entry.occurred_at)} · {entry.period_from || '—'} hingga {entry.period_to || '—'}</div>
        </li>)}
      </ul> : <Empty title="Belum ada aktivitas uji" />}
    </ModuleSection>}
  </>;
}
