'use client';
// Tab Manajemen Dana Bisnis selain Ringkasan. Semua tulis lewat RPC fund_* (izin, paket, dan batas dicek server).
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import NavIcon from '@/components/NavIcon';
import { Loading, Sheet, Field, toast } from '@/components/ui';
import { rp, angka, errMsg, bulan, thisMonth, addMonthsYm, tgl, today, parseRp } from '@/lib/format';
import { ROLES, ROLE_KEYS, MOVE, FLAG, SOURCE, SOURCE_HREF, colorOf, potName, targetInfo, freeCashLines, projection, recommendations } from '@/lib/fundEngine';
import { LineChart, monLabel } from './Charts';
import styles from './dana.module.css';

const n = (v) => Number(v || 0);
async function call(fn, args, ok) {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) { toast(errMsg(error)); return null; }
  if (ok) toast(ok);
  return data ?? true;
}
const flagsText = (f) => (f || []).map((k) => FLAG[k] || k).join(' · ');
const MoneyInput = ({ value, onChange, ...p }) => <input inputMode="numeric" value={value} onChange={(e) => onChange(e.target.value)} placeholder="Rp 0" {...p} />;

export function EmptyHint({ text, action }) {
  return <div className={styles.empty}><p>{text}</p>{action && <button className="primary sm" onClick={action[1]}>{action[0]}</button>}</div>;
}

// ---------- Pos Dana ----------
export function PosDana({ kosId, d, reload, setDetail }) {
  const [form, setForm] = useState(null);
  const [move, setMove] = useState(null);
  const pots = d.pots || [];
  const seed = async () => { if (await call('fund_pots_seed', { p_kos: kosId }, 'Pos usulan dibuat')) reload(); };
  return <div className={styles.stack}>
    <div className={styles.actions}>
      <button className={styles.primary} disabled={!d.fitur} onClick={() => setForm({})}><NavIcon name="plus" /><span>Pos Baru</span></button>
      <button disabled={!d.fitur || !pots.length} onClick={() => setMove({ kind: 'isi' })}><NavIcon name="upload" /><span>Isi dari Kas</span></button>
      <button disabled={!pots.length} onClick={() => setMove({ kind: 'lepas' })}><NavIcon name="return" /><span>Lepas ke Kas</span></button>
      <button disabled={!d.fitur || pots.length < 2} onClick={() => setMove({ kind: 'transfer' })}><NavIcon name="swap" /><span>Transfer</span></button>
    </div>
    <section className={styles.unalloc} data-neg={n(d.belum_dialokasikan) < 0 || undefined}>
      <div><span>Kas & bank aktual</span><b>{rp(d.kas)}</b></div>
      <div><span>Total di pos dana</span><b>{rp(d.total_pos)}</b></div>
      <div><span>Belum dialokasikan</span><b>{rp(d.belum_dialokasikan)}</b></div>
      <p>Pos dana hanyalah label di atas saldo kas & bank. Mengisi, melepas, atau memindah dana tidak membuat jurnal maupun catatan kas.</p>
    </section>
    {!pots.length ? <EmptyHint text="Belum ada pos dana. Mulai dari pos usulan (tanpa saldo & tanpa persen), lalu sesuaikan." action={d.fitur ? ['Buat pos usulan', seed] : null} />
      : <div className={styles.pots}>{pots.map((p) => { const t = targetInfo(p, d, today()); return (
        <button key={p.id} className={styles.pot} style={{ '--c': colorOf(p) }} onClick={() => setDetail({ type: 'pot', id: p.id })}>
          <span className={styles.ico}><NavIcon name={(ROLES[p.role] || ROLES.lainnya).icon} /></span>
          <div><b>{p.name}</b><small>{(ROLES[p.role] || ROLES.lainnya).label}{p.protected ? ' · terproteksi' : ''}</small></div>
          <strong className={n(p.balance) < 0 ? styles.red : undefined}>{rp(p.balance)}</strong>
          {t && <><progress max="100" value={t.pct} style={{ '--bar': colorOf(p) }} /><small>{Math.round(t.pct)}% dari target {rp(t.target)}</small></>}
          <small>Bulan ini: masuk {rp(p.in_month)} · dipakai {rp(p.used_month)}</small>
        </button>); })}</div>}
    {form && <PotForm kosId={kosId} pot={form} onClose={() => setForm(null)} onSaved={() => { setForm(null); reload(); }} />}
    {move && <MoveForm kosId={kosId} d={d} init={move} onClose={() => setMove(null)} onSaved={() => { setMove(null); reload(); }} />}
  </div>;
}

export function PotForm({ kosId, pot, onClose, onSaved }) {
  const [f, setF] = useState({ name: pot.name || '', role: pot.role || 'lainnya', color: pot.color || '', protected: !!pot.protected,
    min_balance: pot.min_balance ? angka(pot.min_balance) : '', target_amount: pot.target_amount ? angka(pot.target_amount) : '', target_date: pot.target_date || '', note: pot.note || '' });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e?.target ? (e.target.type === 'checkbox' ? e.target.checked : e.target.value) : e });
  const save = async () => {
    setBusy(true);
    const r = await call('fund_pot_save', { p_kos: kosId, p: { id: pot.id || null, name: f.name, role: f.role, color: f.color || null, protected: f.protected,
      min_balance: f.min_balance.trim() ? parseRp(f.min_balance) : null, target_amount: f.target_amount.trim() ? parseRp(f.target_amount) : null,
      target_date: f.target_date || null, note: f.note, sort: pot.sort } }, pot.id ? 'Pos disimpan' : 'Pos dibuat');
    setBusy(false); if (r) onSaved();
  };
  return <Sheet title={pot.id ? `Ubah ${pot.name}` : 'Pos Dana Baru'} onClose={() => !busy && onClose()}
    footer={<button className="primary" disabled={busy || !f.name.trim()} onClick={save}>{busy ? 'Menyimpan…' : 'Simpan'}</button>}>
    <Field label="Nama pos"><input value={f.name} maxLength={60} onChange={set('name')} placeholder="mis. Renovasi Toko" /></Field>
    <Field label="Peran" hint={(ROLES[f.role] || ROLES.lainnya).hint + '. Peran dipakai untuk saran sumber dana & perhitungan Kas Bebas.'}>
      <select value={f.role} onChange={set('role')}>{ROLE_KEYS.map((k) => <option key={k} value={k}>{ROLES[k].label}</option>)}</select></Field>
    <Field label="Warna"><input type="color" value={f.color || ROLES[f.role]?.color || '#15803D'} onChange={set('color')} /></Field>
    <label className={styles.check}><input type="checkbox" checked={f.protected} onChange={set('protected')} /> Terproteksi — dikurangkan dari Kas Bebas; memakai/memindah dananya wajib alasan</label>
    <div className={styles.two}>
      <Field label="Target dana (opsional)"><MoneyInput value={f.target_amount} onChange={set('target_amount')} /></Field>
      <Field label="Tanggal target (opsional)"><input type="date" value={f.target_date} onChange={set('target_date')} /></Field>
    </div>
    <Field label="Saldo minimum pos (opsional)" hint="Peringatan bila saldo pos turun di bawah angka ini."><MoneyInput value={f.min_balance} onChange={set('min_balance')} /></Field>
    <Field label="Catatan"><textarea rows={2} maxLength={300} value={f.note} onChange={set('note')} /></Field>
  </Sheet>;
}

export function MoveForm({ kosId, d, init, onClose, onSaved }) {
  const pots = d.pots || [];
  const [f, setF] = useState({ kind: init.kind, from_pot: init.from_pot || '', to_pot: init.to_pot || '', amount: '', note: '' });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const from = pots.find((p) => p.id === f.from_pot);
  const save = async () => {
    setBusy(true);
    const r = await call('fund_move', { p_kos: kosId, p: { kind: f.kind, from_pot: f.kind === 'isi' ? null : f.from_pot || null,
      to_pot: f.kind === 'lepas' ? null : f.to_pot || null, amount: parseRp(f.amount), note: f.note } });
    setBusy(false);
    if (r) { toast(r.flags?.length ? `Tercatat · ${flagsText(r.flags)}` : 'Tercatat'); onSaved(); }
  };
  const title = { isi: 'Isi Pos dari Kas', lepas: 'Lepas Dana ke Kas', transfer: 'Transfer Antarpos' }[f.kind];
  return <Sheet title={title} onClose={() => !busy && onClose()}
    footer={<button className="primary" disabled={busy || !parseRp(f.amount) || (f.kind !== 'isi' && !f.from_pot) || (f.kind !== 'lepas' && !f.to_pot)} onClick={save}>{busy ? 'Menyimpan…' : 'Simpan'}</button>}>
    {f.kind !== 'isi' && <Field label="Dari pos"><select value={f.from_pot} onChange={set('from_pot')}><option value="">Pilih pos…</option>
      {pots.map((p) => <option key={p.id} value={p.id}>{p.name} · {rp(p.balance)}</option>)}</select></Field>}
    {f.kind === 'isi' && <p className={styles.note}>Kas yang belum dialokasikan: <b>{rp(d.belum_dialokasikan)}</b></p>}
    {f.kind !== 'lepas' && <Field label="Ke pos"><select value={f.to_pot} onChange={set('to_pot')}><option value="">Pilih pos…</option>
      {pots.filter((p) => p.id !== f.from_pot).map((p) => <option key={p.id} value={p.id}>{p.name} · {rp(p.balance)}</option>)}</select></Field>}
    <Field label="Nominal"><MoneyInput value={f.amount} onChange={(v) => setF({ ...f, amount: v })} /></Field>
    <Field label={from?.protected ? 'Alasan (wajib, pos terproteksi)' : 'Catatan'}><textarea rows={2} maxLength={300} value={f.note} onChange={set('note')} /></Field>
    <p className={styles.note}>Hanya memindah label pos. Saldo kas, jurnal, beban, dan pendapatan tidak berubah.</p>
  </Sheet>;
}

// Detail satu pos: ringkasan, target, tindakan, riwayat gerak 400 hari.
export function PotSheet({ kosId, d, potId, onClose }) {
  const p = (d.pots || []).find((x) => x.id === potId);
  const [rows, setRows] = useState(null);
  const [form, setForm] = useState(null);
  const [move, setMove] = useState(null);
  useEffect(() => { let on = true; supabase.rpc('fund_history', { p_kos: kosId, p_from: addDays(today(), -400), p_to: today(), p_pot: potId })
    .then(({ data, error }) => on && setRows(error ? { error } : data)); return () => { on = false; }; }, [kosId, potId]);
  if (!p) return <Sheet title="Pos dana" onClose={onClose}><p className="muted">Pos sudah diarsipkan.</p></Sheet>;
  const t = targetInfo(p, d, today());
  const archive = async () => { if (await call('fund_pot_archive', { p_kos: kosId, p_pot: p.id }, 'Pos diarsipkan')) { onClose(); location.reload(); } };
  return <Sheet title={p.name} subtitle={(ROLES[p.role] || ROLES.lainnya).label + (p.protected ? ' · terproteksi' : '')} onClose={onClose} wide>
    <div className={styles.potHead} style={{ '--c': colorOf(p) }}><span>Saldo pos</span><strong className={n(p.balance) < 0 ? styles.red : undefined}>{rp(p.balance)}</strong>
      {t && <><progress max="100" value={t.pct} style={{ '--bar': colorOf(p) }} /><small>{Math.round(t.pct)}% dari target {rp(t.target)}{p.target_date ? ` · ${tgl(p.target_date)}` : ''}</small></>}
      {n(p.min_balance) > 0 && <small>Saldo minimum {rp(p.min_balance)}</small>}</div>
    <div className={styles.chips}>
      {d.fitur && <button className="sm" onClick={() => setForm(p)}>Ubah</button>}
      {d.fitur && <button className="sm" onClick={() => setMove({ kind: 'isi', to_pot: p.id })}>Isi dari kas</button>}
      <button className="sm" onClick={() => setMove({ kind: 'lepas', from_pot: p.id })}>Lepas ke kas</button>
      {d.fitur && <button className="sm" onClick={() => setMove({ kind: 'transfer', from_pot: p.id })}>Transfer</button>}
      {n(p.balance) === 0 && <button className="sm" onClick={archive}>Arsipkan</button>}
    </div>
    <h3 className={styles.sh}>Riwayat pos</h3>
    {!rows ? <Loading /> : rows.error ? <p className="notice bad">{errMsg(rows.error)}</p> : !rows.length ? <p className="muted small">Belum ada gerak dana.</p>
      : <ul className={styles.list}>{rows.map((x) => { const inc = x.to_pot === p.id; return <li key={x.id} data-void={x.voided || undefined}>
        <div><b>{MOVE[x.kind]?.label}{x.kind === 'transfer' ? (inc ? ' dari ' + potName(d.pots, x.from_pot) : ' ke ' + potName(d.pots, x.to_pot)) : ''}</b>
          <small>{tgl(x.date)}{x.descr ? ' · ' + x.descr : ''}{x.note ? ' · ' + x.note : ''}{x.voided ? ' · dibatalkan' : ''}{x.src_ok === false ? ' · transaksi dihapus' : ''}{x.flags?.length ? ' · ' + flagsText(x.flags) : ''}</small></div>
        <b className={inc ? styles.green : styles.red}>{inc ? '+' : '−'}{rp(x.kind === 'pakai' ? x.eff : x.amount)}</b></li>; })}</ul>}
    {form && <PotForm kosId={kosId} pot={form} onClose={() => setForm(null)} onSaved={() => location.reload()} />}
    {move && <MoveForm kosId={kosId} d={d} init={move} onClose={() => setMove(null)} onSaved={() => location.reload()} />}
  </Sheet>;
}
function addDays(iso, k) { const t = new Date(iso + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + k); return t.toISOString().slice(0, 10); }

// ---------- Alokasi Laba ----------
export function Alokasi({ kosId, d, reload, go, lastYm }) {
  const months = Array.from({ length: 12 }, (_, i) => addMonthsYm(lastYm, -i));
  const [mo, setMo] = useState(lastYm);
  const [pv, setPv] = useState(null);
  const [manual, setManual] = useState(null);
  const [busy, setBusy] = useState(false);
  const [voidRun, setVoidRun] = useState(null);
  const load = async () => { setPv(null); setManual(null);
    const { data, error } = await supabase.rpc('fund_alloc_preview', { p_kos: kosId, p_period: mo + '-01' }); setPv(error ? { error } : data); };
  useEffect(() => { load(); }, [mo, kosId, d]); // eslint-disable-line react-hooks/exhaustive-deps
  const run = async () => {
    setBusy(true);
    const lines = manual ? Object.entries(manual).map(([pot_id, v]) => ({ pot_id, amount: parseRp(v) })) : null;
    const r = await call('fund_alloc_run', { p_kos: kosId, p_period: mo + '-01', p_lines: lines, p_note: null });
    setBusy(false); if (r) { toast(`Dialokasikan ${rp(r.total)}${r.capped ? ' (dibatasi kas)' : ''}`); reload(); }
  };
  if (!d.fitur) return null;
  const pots = d.pots || [];
  return <div className={styles.stack}>
    <section className={styles.card}>
      <h2>Alokasikan Laba Bulanan</h2>
      <Field label="Bulan laba"><select value={mo} onChange={(e) => setMo(e.target.value)}>{months.map((x) => <option key={x} value={x}>{bulan(x)}</option>)}</select></Field>
      {!pv ? <Loading /> : pv.error ? <p className="notice bad">{errMsg(pv.error)}</p> : <>
        <div className={styles.facts}>
          <div><span>Laba bersih {bulan(mo)}</span><b>{rp(pv.profit)}</b></div>
          <div><span>Kas belum dialokasikan</span><b>{rp(pv.available)}</b></div>
          <div><span>Akan dialokasikan</span><b className={styles.green}>{rp(manual ? Object.values(manual).reduce((t, v) => t + parseRp(v), 0) : pv.total)}</b></div>
        </div>
        {pv.sudah ? <p className="notice info">Laba bulan ini sudah dialokasikan {rp(pv.sudah.total)}. Batalkan di daftar bawah bila ingin mengulang.</p>
          : n(pv.profit) <= 0 ? <p className="notice">Laba bersih bulan ini tidak positif. Tidak ada yang dialokasikan.</p>
          : !pv.lines.length ? <EmptyHint text="Aturan alokasi belum diatur." action={['Atur aturan', () => go('aturan')]} /> : <>
            {pv.capped && <p className={styles.warn}>Sebagian laba belum menjadi kas (mis. masih piutang). Nominal dipotong sebanding agar total pos tidak melebihi kas nyata.</p>}
            <ul className={styles.rules}>{pv.lines.map((l) => { const p = pots.find((x) => x.id === l.pot_id); return <li key={l.pot_id}>
              <i style={{ background: colorOf(p) }} /><span>{p?.name}</span><em>{angka(l.pct)}%</em>
              {manual ? <MoneyInput className={styles.amt} value={manual[l.pot_id] ?? ''} onChange={(v) => setManual({ ...manual, [l.pot_id]: v })} aria-label={'Nominal ' + p?.name} />
                : <b>{rp(l.amount)}{l.usul != null && <small> dari {rp(l.usul)}</small>}</b>}</li>; })}</ul>
            <div className={styles.chips}>
              <button className="sm" onClick={() => setManual(manual ? null : Object.fromEntries(pv.lines.map((l) => [l.pot_id, angka(l.amount)])))}>{manual ? 'Pakai usulan aturan' : 'Ubah nominal manual'}</button>
              <button className="primary" disabled={busy} onClick={run}>{busy ? 'Menyimpan…' : 'Alokasikan Laba'}</button>
            </div>
            <p className={styles.note}>Alokasi hanya memberi label pada kas yang sudah ada. Tidak ada jurnal, beban, pendapatan, atau catatan kas baru.</p>
          </>}
      </>}
    </section>
    <section className={styles.card}>
      <h2>Riwayat Alokasi</h2>
      {!(d.runs || []).length ? <p className="muted small">Belum ada alokasi.</p> : <ul className={styles.list}>{d.runs.map((r) => <li key={r.id}>
        <div><b>{bulan(String(r.period).slice(0, 7))} · {rp(r.total)}</b><small>Laba {rp(r.profit)}{r.capped ? ' · dibatasi kas' : ''}{r.source === 'otomatis' ? ' · otomatis' : ''} · {(r.lines || []).filter((l) => n(l.amount) > 0).map((l) => `${potName(pots, l.pot_id)} ${rp(l.amount)}`).join(', ')}</small></div>
        <button className="sm" onClick={() => setVoidRun(r)}>Batalkan</button></li>)}</ul>}
    </section>
    {voidRun && <ReasonSheet title={`Batalkan alokasi ${bulan(String(voidRun.period).slice(0, 7))}`} text="Saldo pos kembali ke Belum dialokasikan. Bila dananya sudah dipindah/dipakai, kembalikan dulu."
      onClose={() => setVoidRun(null)} onOk={async (reason) => { if (await call('fund_alloc_void', { p_kos: kosId, p_run: voidRun.id, p_reason: reason }, 'Alokasi dibatalkan')) { setVoidRun(null); reload(); } }} />}
  </div>;
}

function ReasonSheet({ title, text, onClose, onOk }) {
  const [v, setV] = useState(''); const [busy, setBusy] = useState(false);
  return <Sheet title={title} onClose={() => !busy && onClose()} footer={<button className="primary" disabled={busy || v.trim().length < 3}
    onClick={async () => { setBusy(true); await onOk(v.trim()); setBusy(false); }}>Konfirmasi</button>}>
    {text && <p className={styles.note}>{text}</p>}
    <Field label="Alasan (wajib)"><textarea rows={2} maxLength={300} value={v} onChange={(e) => setV(e.target.value)} /></Field>
  </Sheet>;
}

// ---------- Target Dana ----------
export function Target({ kosId, d, reload, td }) {
  const [form, setForm] = useState(null);
  if (!d.fitur) return null;
  const pots = d.pots || [];
  const withT = pots.filter((p) => n(p.target_amount) > 0);
  const noT = pots.filter((p) => !(n(p.target_amount) > 0));
  const op = n(d.rata?.beban_operasional);
  return <div className={styles.stack}>
    {!pots.length ? <EmptyHint text="Buat pos dana dulu di tab Pos Dana." /> : <>
      <div className={styles.pots}>{withT.map((p) => { const t = targetInfo(p, d, td); return (
        <button key={p.id} className={styles.pot} style={{ '--c': colorOf(p) }} onClick={() => setForm(p)}>
          <span className={styles.ico}><NavIcon name={(ROLES[p.role] || ROLES.lainnya).icon} /></span>
          <div><b>{p.name}</b><small>{rp(t.bal)} / {rp(t.target)}</small></div><strong>{Math.round(t.pct)}%</strong>
          <progress max="100" value={t.pct} style={{ '--bar': colorOf(p) }} />
          <small>{t.done ? 'Target tercapai ✓' : `Kurang ${rp(t.left)}`}{p.target_date ? ` · target ${tgl(p.target_date)}` : ''}</small>
          {!t.done && <small>{t.late ? 'Tanggal target sudah lewat' : t.perMonth ? `Perlu ${rp(t.perMonth)}/bulan agar tepat waktu` : 'Tanpa tanggal target'}
            {' · '}{t.eta ? `perkiraan tercapai ${bulan(t.eta)} (rata-rata alokasi ${rp(t.avg)}/bulan)` : 'belum ada alokasi rutin untuk memperkirakan'}</small>}
        </button>); })}</div>
      {noT.length > 0 && <section className={styles.card}><h2>Pos tanpa target</h2><ul className={styles.list}>{noT.map((p) => <li key={p.id}>
        <div><b>{p.name}</b><small>Saldo {rp(p.balance)}{p.role === 'darurat' && op > 0 ? ` · acuan umum 3× biaya operasional bulanan = ${rp(op * 3)}` : ''}</small></div>
        <button className="sm" onClick={() => setForm(p)}>Atur target</button></li>)}</ul></section>}
      <p className={styles.note}>Perkiraan tercapai = sisa target ÷ rata-rata alokasi laba ke pos itu (maks. 3 alokasi terakhir). Ini PROYEKSI, bukan janji.</p>
    </>}
    {form && <PotForm kosId={kosId} pot={form} onClose={() => setForm(null)} onSaved={() => { setForm(null); reload(); }} />}
  </div>;
}

// ---------- Transfer Antarpos ----------
export function Transfer({ kosId, d, reload }) {
  const [rows, setRows] = useState(null);
  const [voidM, setVoidM] = useState(null);
  const [f, setF] = useState({ from_pot: '', to_pot: '', amount: '', note: '' });
  const [busy, setBusy] = useState(false);
  const load = () => supabase.rpc('fund_history', { p_kos: kosId, p_from: addDays(today(), -180), p_to: today(), p_kind: 'transfer' }).then(({ data, error }) => setRows(error ? { error } : data));
  useEffect(() => { load(); }, [kosId, d]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!d.fitur) return null;
  const pots = d.pots || [];
  const from = pots.find((p) => p.id === f.from_pot);
  const save = async () => {
    setBusy(true);
    const r = await call('fund_move', { p_kos: kosId, p: { kind: 'transfer', from_pot: f.from_pot, to_pot: f.to_pot, amount: parseRp(f.amount), note: f.note } });
    setBusy(false); if (r) { toast(r.flags?.length ? `Dipindah · ${flagsText(r.flags)}` : 'Dana dipindah'); setF({ from_pot: '', to_pot: '', amount: '', note: '' }); reload(); }
  };
  return <div className={styles.stack}>
    <section className={styles.card}>
      <h2>Pindahkan Dana Antarpos</h2>
      {pots.length < 2 ? <p className="muted small">Butuh minimal dua pos dana.</p> : <>
        <div className={styles.two}>
          <Field label="Dari pos"><select value={f.from_pot} onChange={(e) => setF({ ...f, from_pot: e.target.value })}><option value="">Pilih…</option>
            {pots.map((p) => <option key={p.id} value={p.id}>{p.name} · {rp(p.balance)}</option>)}</select></Field>
          <Field label="Ke pos"><select value={f.to_pot} onChange={(e) => setF({ ...f, to_pot: e.target.value })}><option value="">Pilih…</option>
            {pots.filter((p) => p.id !== f.from_pot).map((p) => <option key={p.id} value={p.id}>{p.name} · {rp(p.balance)}</option>)}</select></Field>
        </div>
        <Field label="Nominal"><MoneyInput value={f.amount} onChange={(v) => setF({ ...f, amount: v })} /></Field>
        <Field label={from?.protected ? 'Alasan (wajib, pos terproteksi)' : 'Catatan'}><textarea rows={2} maxLength={300} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
        {from && parseRp(f.amount) > n(from.balance) && <p className={styles.warn}>Melebihi saldo {from.name} ({rp(from.balance)}). Server akan menolak.</p>}
        <button className="primary" disabled={busy || !f.from_pot || !f.to_pot || !parseRp(f.amount)} onClick={save}>{busy ? 'Memindah…' : 'Pindahkan'}</button>
        <p className={styles.note}>Transfer antarpos tidak memindahkan uang di bank dan tidak membuat jurnal.</p>
      </>}
    </section>
    <section className={styles.card}><h2>Transfer 180 hari terakhir</h2>
      {!rows ? <Loading /> : rows.error ? <p className="notice bad">{errMsg(rows.error)}</p> : !rows.length ? <p className="muted small">Belum ada transfer.</p>
        : <ul className={styles.list}>{rows.map((x) => <li key={x.id} data-void={x.voided || undefined}>
          <div><b>{potName(pots, x.from_pot)} → {potName(pots, x.to_pot)}</b><small>{tgl(x.date)}{x.note ? ' · ' + x.note : ''}{x.by ? ' · ' + x.by : ''}{x.voided ? ' · dibatalkan: ' + (x.void_reason || '') : ''}</small></div>
          <b>{rp(x.amount)}</b>{!x.voided && <button className="sm" onClick={() => setVoidM(x)}>Batal</button>}</li>)}</ul>}
    </section>
    {voidM && <ReasonSheet title="Batalkan transfer" onClose={() => setVoidM(null)}
      onOk={async (reason) => { if (await call('fund_move_void', { p_kos: kosId, p_move: voidM.id, p_reason: reason }, 'Transfer dibatalkan')) { setVoidM(null); reload(); } }} />}
  </div>;
}

// ---------- Cadangan & Proteksi ----------
export function Proteksi({ kosId, d, reload, td, setDetail }) {
  const [min, setMin] = useState(d.min_cash != null ? angka(d.min_cash) : '');
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState(null);
  const a = d.aman || {};
  const saveMin = async () => {
    setBusy(true);
    const ok = await call('fund_rules_save', { p_kos: kosId, p_mode: d.mode || 'manual', p_lines: d.rules || [], p_min_cash: min.trim() ? parseRp(min) : null }, 'Batas minimum kas disimpan');
    setBusy(false); if (ok) reload();
  };
  const warns = recommendations(d, { today: td }).filter((r) => r.tone === 'bad' || r.tone === 'warn');
  return <div className={styles.stack}>
    <section className={styles.card}>
      <h2>Kas Bebas (Available Free Cash)</h2>
      <ul className={styles.calc}>{freeCashLines(a).map((l) => <li key={l.key}><button onClick={() => setDetail({ type: l.key === 'kewajiban' ? 'kewajiban' : l.key === 'kas' ? 'kas' : 'bebas' })}>
        <span>{l.sign < 0 ? '—' : ''}</span><em>{l.label}{l.note && <small>{l.note}</small>}</em><b>{l.sign < 0 ? '− ' : ''}{rp(l.value)}</b></button></li>)}</ul>
      <button className={styles.free} onClick={() => setDetail({ type: 'bebas' })}><span>Kas Bebas</span><strong>{rp(a.kas_bebas)}</strong></button>
    </section>
    <section className={styles.card}>
      <h2>Batas Minimum Kas</h2>
      <p className={styles.note}>Saldo kas & bank terendah yang selalu ingin Anda sisakan. Tidak ada angka bawaan — kosong = 0.</p>
      <div className={styles.inline}><MoneyInput value={min} onChange={setMin} aria-label="Batas minimum kas" disabled={!d.fitur} />
        <button className="primary" disabled={busy || !d.fitur} onClick={saveMin}>Simpan</button></div>
    </section>
    <section className={styles.card}>
      <h2>Proteksi Pos</h2>
      {!(d.pots || []).length ? <p className="muted small">Belum ada pos dana.</p> : <ul className={styles.list}>{d.pots.map((p) => <li key={p.id}>
        <div><b>{p.name}</b><small>{p.protected ? 'Terproteksi · dikurangkan dari Kas Bebas, pakai/pindah wajib alasan' : 'Tidak terproteksi'}{n(p.min_balance) > 0 ? ` · minimum ${rp(p.min_balance)}` : ''}</small></div>
        <b className={n(p.balance) < n(p.min_balance) ? styles.red : undefined}>{rp(p.balance)}</b>{d.fitur && <button className="sm" onClick={() => setForm(p)}>Atur</button>}</li>)}</ul>}
    </section>
    {warns.length > 0 && <section className={styles.card}><h2>Peringatan</h2><ul className={styles.recs}>{warns.map((r) => <li key={r.key} data-tone={r.tone}>
      <div className={styles.recStatic}><span className={styles.ico}><NavIcon name={r.icon} /></span><div><b>{r.title}</b><small>{r.text}</small></div></div></li>)}</ul></section>}
    {form && <PotForm kosId={kosId} pot={form} onClose={() => setForm(null)} onSaved={() => { setForm(null); reload(); }} />}
  </div>;
}

// ---------- Proyeksi Dana ----------
export function Proyeksi({ d }) {
  const [o, setO] = useState({ months: 6, revPct: '0', costPct: '0', prive: '' });
  if (!d.fitur) return null;
  const pr = projection(d, { months: o.months, revPct: Number(o.revPct) || 0, costPct: Number(o.costPct) || 0, prive: parseRp(o.prive) });
  const pots = d.pots || [];
  return <div className={styles.stack}>
    <p className={styles.badge}>PROYEKSI · bukan data aktual</p>
    {!pr.data ? <p className="notice">Belum ada bulan penuh yang bertransaksi. Proyeksi butuh minimal satu bulan data jurnal.</p> : <>
      <section className={styles.card}>
        <h2>Asumsi</h2>
        <div className={styles.four}>
          <Field label="Jangka"><select value={o.months} onChange={(e) => setO({ ...o, months: +e.target.value })}><option value={3}>3 bulan</option><option value={6}>6 bulan</option><option value={12}>12 bulan</option></select></Field>
          <Field label="Pendapatan naik/turun %/bln"><input inputMode="decimal" value={o.revPct} onChange={(e) => setO({ ...o, revPct: e.target.value })} /></Field>
          <Field label="Biaya naik/turun %/bln"><input inputMode="decimal" value={o.costPct} onChange={(e) => setO({ ...o, costPct: e.target.value })} /></Field>
          <Field label="Prive per bulan"><MoneyInput value={o.prive} onChange={(v) => setO({ ...o, prive: v })} /></Field>
        </div>
        <p className={styles.note}>Titik awal = rata-rata {pr.data} bulan penuh terakhir dari jurnal: pendapatan {rp(pr.base.pend)}, HPP {rp(pr.base.hpp)}, beban operasional {rp(pr.base.op)}, pokok pinjaman {rp(pr.base.pokok)}/bulan. Waktu piutang & utang tidak dimodelkan.</p>
      </section>
      <section className={styles.card}>
        <h2>Kas & Bank Proyeksi</h2>
        <LineChart color="#2563EB" points={[{ key: 'now', label: 'Kini', value: n(d.kas) }, ...pr.rows.map((r) => ({ key: r.month, label: monLabel(r.month + '-01'), value: r.cash }))]} />
        {pr.minCash < n(d.min_cash) && <p className={styles.warn}>Kas proyeksi turun di bawah batas minimum kas ({rp(d.min_cash)}).</p>}
        {pr.minCash < 0 && <p className={styles.warn}>Kas proyeksi minus. Tinjau biaya atau prive.</p>}
        <div className={styles.tableWrap}><table className={styles.table + ' ' + styles.proj}><thead><tr><th>Bulan</th><th className={styles.r}>Pendapatan</th><th className={styles.r}>Biaya</th><th className={styles.r}>Laba</th><th className={styles.r}>Kas akhir</th></tr></thead>
          <tbody>{pr.rows.map((r) => <tr key={r.month}><td>{bulan(r.month)}</td><td className={styles.r} data-l="Pendapatan">{rp(r.pend)}</td><td className={styles.r} data-l="Biaya">{rp(r.cost)}</td>
            <td className={styles.r} data-l="Laba">{rp(r.laba)}</td><td className={styles.r} data-l="Kas akhir">{rp(r.cash)}</td></tr>)}</tbody></table></div>
      </section>
      <section className={styles.card}>
        <h2>Pos & Target</h2>
        {!(d.rules || []).length ? <p className="muted small">Atur aturan alokasi untuk memproyeksikan saldo pos.</p> : <ul className={styles.list}>{pots.map((p) => { const last = pr.rows[pr.rows.length - 1]?.pots[p.id] ?? n(p.balance); return <li key={p.id}>
          <div><b>{p.name}</b><small>Kini {rp(p.balance)} → {rp(last)} dalam {o.months} bulan{n(p.target_amount) > 0 ? ` · target ${rp(p.target_amount)}: ${pr.reached[p.id] ? 'tercapai ' + bulan(pr.reached[p.id]) : n(p.balance) >= n(p.target_amount) ? 'sudah tercapai' : 'belum tercapai dalam jangka ini'}` : ''}</small></div></li>; })}</ul>}
      </section>
    </>}
  </div>;
}

// ---------- Pengambilan Pemilik ----------
export function Pemilik({ kosId, d, reload }) {
  const [st, setSt] = useState(null);
  const [f, setF] = useState({ amount: '', date: today(), account: 'kas', pot_id: '', note: '' });
  const [busy, setBusy] = useState(false);
  const from = addMonthsYm(thisMonth(), -11) + '-01';
  const load = () => supabase.rpc('fund_owner_draws', { p_kos: kosId, p_from: from, p_to: today() }).then(({ data, error }) => setSt(error ? { error } : data));
  useEffect(() => { load(); }, [kosId, d]); // eslint-disable-line react-hooks/exhaustive-deps
  const pots = d.pots || [];
  const ownerPot = pots.find((p) => p.role === 'pemilik');
  useEffect(() => { if (ownerPot && !f.pot_id) setF((x) => ({ ...x, pot_id: ownerPot.id })); }, [ownerPot?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const amt = parseRp(f.amount);
  const aman = n(st?.aman?.aman ?? d.aman?.aman);
  const over = amt > aman;
  const save = async () => {
    setBusy(true);
    const r = await call('fund_owner_draw', { p_kos: kosId, p: { amount: amt, date: f.date, account: f.account, pot_id: f.pot_id || null, note: f.note } });
    setBusy(false);
    if (r) { toast(r.flags?.length ? `Tercatat · ${flagsText(r.flags)}` : 'Pengambilan pemilik tercatat'); setF({ ...f, amount: '', note: '' }); reload(); }
  };
  return <div className={styles.stack}>
    <section className={styles.card}>
      <div className={styles.facts}>
        <div><span>Keuntungan Aman Dibagikan</span><b className={styles.green}>{rp(aman)}</b></div>
        <div><span>Kas Bebas</span><b>{rp(d.aman?.kas_bebas)}</b></div>
        <div><span>Laba belum diambil</span><b>{rp(d.aman?.laba_tersedia)}</b></div>
      </div>
      <h2>Catat Pengambilan Pemilik (Prive)</h2>
      <div className={styles.two}>
        <Field label="Nominal"><MoneyInput value={f.amount} onChange={(v) => setF({ ...f, amount: v })} /></Field>
        <Field label="Tanggal"><input type="date" max={today()} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
        <Field label="Dari"><select value={f.account} onChange={(e) => setF({ ...f, account: e.target.value })}><option value="kas">Kas</option><option value="bank">Bank</option></select></Field>
        <Field label="Sumber pos dana"><select value={f.pot_id} onChange={(e) => setF({ ...f, pot_id: e.target.value })}><option value="">Tanpa pos (dari Belum dialokasikan)</option>
          {pots.map((p) => <option key={p.id} value={p.id}>{p.name} · {rp(p.balance)}</option>)}</select></Field>
      </div>
      {over && amt > 0 && <p className={styles.warn}>Melebihi batas aman {rp(aman)}. Tetap bisa dicatat dengan alasan, dan akan ditandai di riwayat.</p>}
      <Field label={over ? 'Alasan (wajib, di atas batas aman)' : 'Catatan'}><textarea rows={2} maxLength={300} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
      <button className="primary" disabled={busy || !amt || (over && f.note.trim().length < 3)} onClick={save}>{busy ? 'Menyimpan…' : 'Catat Pengambilan'}</button>
      <p className={styles.note}>Dicatat sebagai Prive di Kas (jurnal Prive ↔ Kas/Bank dibuat otomatis seperti biasa). Bukan beban, tidak mengurangi laba.</p>
    </section>
    <section className={styles.card}><h2>Riwayat 12 Bulan</h2>
      {!st ? <Loading /> : st.error ? <p className="notice bad">{errMsg(st.error)}</p> : <>
        {st.per_bulan?.length > 0 && <ul className={styles.list}>{st.per_bulan.map((x) => <li key={x.month}><div><b>{bulan(String(x.month).slice(0, 7))}</b>
          <small>Laba {rp(x.laba)}{n(x.laba) > 0 ? ` · ${Math.round((n(x.prive) * 100) / n(x.laba))}% diambil` : ''}</small></div><b>{rp(x.prive)}</b></li>)}</ul>}
        {!st.rows.length ? <p className="muted small">Belum ada pengambilan pemilik.</p> : <ul className={styles.list}>{st.rows.map((x) => <li key={x.id}>
          <div><b>{x.description || 'Pengambilan pemilik'}</b><small>{tgl(x.date)} · {x.account === 'bank' ? 'Bank' : 'Kas'}{x.tags.length ? ' · dari ' + x.tags.map((t) => t.name).join(', ') : ' · belum ditandai pos'}{x.tags.some((t) => t.flags?.length) ? ' · ' + flagsText(x.tags.flatMap((t) => t.flags)) : ''}</small></div>
          <b>{rp(x.amount)}</b></li>)}</ul>}
      </>}
    </section>
  </div>;
}

// ---------- Riwayat Penggunaan ----------
export function Riwayat({ kosId, d, reload }) {
  const [sub, setSub] = useState('keluar');
  const [onlyOpen, setOnlyOpen] = useState(true);
  const [days, setDays] = useState(60);
  const [rows, setRows] = useState(null);
  const [tag, setTag] = useState(null);
  const [voidM, setVoidM] = useState(null);
  const [potF, setPotF] = useState('');
  const load = () => {
    setRows(null);
    const from = addDays(today(), -days);
    const q = sub === 'keluar' ? supabase.rpc('fund_outflows', { p_kos: kosId, p_from: from, p_to: today(), p_only_open: onlyOpen })
      : sub === 'gerak' ? supabase.rpc('fund_history', { p_kos: kosId, p_from: from, p_to: today(), p_pot: potF || null })
      : supabase.rpc('fund_config_history', { p_kos: kosId });
    q.then(({ data, error }) => setRows(error ? { error } : data));
  };
  useEffect(() => { load(); }, [sub, onlyOpen, days, potF, kosId, d]); // eslint-disable-line react-hooks/exhaustive-deps
  const pots = d.pots || [];
  const removeTag = async (id) => { if (await call('fund_use_remove', { p_kos: kosId, p_move: id }, 'Tanda dilepas')) reload(); };
  return <div className={styles.stack}>
    <div className={styles.seg}>{[['keluar', 'Uang keluar'], ['gerak', 'Gerak dana'], ['aturan', 'Perubahan aturan']].map(([k, l]) =>
      <button key={k} aria-pressed={sub === k} onClick={() => setSub(k)}>{l}</button>)}</div>
    {sub !== 'aturan' && <div className={styles.inline}>
      <select value={days} onChange={(e) => setDays(+e.target.value)} aria-label="Periode"><option value={30}>30 hari</option><option value={60}>60 hari</option><option value={180}>180 hari</option><option value={365}>365 hari</option></select>
      {sub === 'keluar' && <label className={styles.check}><input type="checkbox" checked={onlyOpen} onChange={(e) => setOnlyOpen(e.target.checked)} /> Hanya yang belum ditandai</label>}
      {sub === 'gerak' && <select value={potF} onChange={(e) => setPotF(e.target.value)} aria-label="Pos"><option value="">Semua pos</option>{pots.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>}
    </div>}
    {!rows ? <Loading /> : rows.error ? <p className="notice bad">{errMsg(rows.error)}</p> : !rows.length ? <p className="muted small">{sub === 'keluar' && onlyOpen ? 'Semua uang keluar pada periode ini sudah ditandai pos.' : 'Belum ada data.'}</p>
      : sub === 'keluar' ? <ul className={styles.list}>{rows.map((x) => <li key={x.source_type + x.source_id}>
        <div><b>{x.descr}</b><small>{tgl(x.date)} · {SOURCE[x.source_type]} · {x.impact} · {x.account === 'bank' ? 'Bank' : 'Kas'}
          {x.tags.length ? ' · ' + x.tags.map((t) => `${t.name} ${rp(t.amount)}`).join(', ') : ''}{n(x.open) > 0 && x.saran ? ` · saran: ${x.saran.name}` : ''}</small>
          <small><Link href={SOURCE_HREF[x.source_type]}>Buka {SOURCE[x.source_type].toLowerCase()}</Link>
            {x.tags.map((t) => <button key={t.id} className={styles.link} onClick={() => removeTag(t.id)}>Lepas tanda {t.name}</button>)}</small></div>
        <b>{rp(x.value)}</b>{n(x.open) > 0 && pots.length > 0 && <button className="sm" onClick={() => setTag(x)}>Tandai</button>}</li>)}</ul>
      : sub === 'gerak' ? <ul className={styles.list}>{rows.map((x) => <li key={x.id} data-void={x.voided || undefined}>
        <div><b>{MOVE[x.kind]?.label} · {x.kind === 'alokasi' || x.kind === 'isi' ? potName(pots, x.to_pot) : x.kind === 'transfer' ? `${potName(pots, x.from_pot)} → ${potName(pots, x.to_pot)}` : potName(pots, x.from_pot)}</b>
          <small>{tgl(x.date)}{x.descr ? ' · ' + x.descr : ''}{x.note ? ' · ' + x.note : ''}{x.by ? ' · ' + x.by : ''}{x.flags?.length ? ' · ' + flagsText(x.flags) : ''}{x.src_ok === false ? ' · transaksi sumber dihapus' : ''}{x.voided ? ' · dibatalkan' + (x.void_reason ? ': ' + x.void_reason : '') : ''}</small></div>
        <b>{rp(x.amount)}</b>{!x.voided && ['isi', 'lepas', 'transfer'].includes(x.kind) && <button className="sm" onClick={() => setVoidM(x)}>Batal</button>}</li>)}</ul>
      : <ul className={styles.list}>{rows.map((x, i) => <li key={i}><div><b>{x.summary}</b><small>{tgl(String(x.at).slice(0, 10))} · {CFG[x.action] || x.action}{x.by ? ' · ' + x.by : ''}</small></div></li>)}</ul>}
    {tag && <TagSheet kosId={kosId} d={d} row={tag} onClose={() => setTag(null)} onSaved={() => { setTag(null); reload(); }} />}
    {voidM && <ReasonSheet title="Batalkan gerak dana" onClose={() => setVoidM(null)}
      onOk={async (reason) => { if (await call('fund_move_void', { p_kos: kosId, p_move: voidM.id, p_reason: reason }, 'Dibatalkan')) { setVoidM(null); reload(); } }} />}
  </div>;
}
const CFG = { buat_pos_dana: 'Pos dibuat', ubah_pos_dana: 'Pos diubah', arsip_pos_dana: 'Pos diarsipkan', ubah_aturan_dana: 'Aturan diubah' };

function TagSheet({ kosId, d, row, onClose, onSaved }) {
  const pots = d.pots || [];
  const [pot, setPot] = useState(row.saran?.pot_id || '');
  const [amount, setAmount] = useState(angka(row.open));
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const p = pots.find((x) => x.id === pot);
  const amt = parseRp(amount);
  const save = async () => {
    setBusy(true);
    const r = await call('fund_use', { p_kos: kosId, p_source_type: row.source_type, p_source_id: row.source_id, p_pot: pot, p_amount: amt, p_note: note });
    setBusy(false); if (r) { toast(r.flags?.length ? `Ditandai · ${flagsText(r.flags)}` : 'Ditandai'); onSaved(); }
  };
  return <Sheet title="Tandai Sumber Dana" subtitle={row.descr} onClose={() => !busy && onClose()}
    footer={<button className="primary" disabled={busy || !pot || !amt || (p?.protected && note.trim().length < 3)} onClick={save}>{busy ? 'Menyimpan…' : 'Tandai'}</button>}>
    <p className={styles.note}>{tgl(row.date)} · {SOURCE[row.source_type]} · {row.impact} · {rp(row.value)} (belum ditandai {rp(row.open)})</p>
    {row.saran && <p className="notice info">Saran: <b>{row.saran.name}</b> ({rp(row.saran.balance)}) — {row.saran.alasan === 'sesuai_peran' ? 'sesuai jenis transaksi' : 'pos tidak terproteksi dengan saldo cukup'}{row.saran.cukup === false ? ', tetapi saldonya kurang' : ''}.</p>}
    <Field label="Pos sumber"><select value={pot} onChange={(e) => setPot(e.target.value)}><option value="">Pilih pos…</option>
      {pots.map((x) => <option key={x.id} value={x.id}>{x.name} · {rp(x.balance)}{x.protected ? ' · terproteksi' : ''}</option>)}</select></Field>
    <Field label="Nominal"><MoneyInput value={amount} onChange={setAmount} /></Field>
    {p && amt > n(p.balance) && <p className={styles.warn}>Melebihi saldo {p.name} ({rp(p.balance)}). Tetap boleh (kenyataan), saldo pos akan minus dan ditandai.</p>}
    <Field label={p?.protected ? 'Alasan (wajib, pos terproteksi)' : 'Catatan'}><textarea rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
    <p className={styles.note}>Menandai tidak mengubah transaksi, kas, atau jurnal — hanya mengurangi saldo pos.</p>
  </Sheet>;
}

// ---------- Aturan Alokasi ----------
export function Aturan({ kosId, d, reload, go }) {
  const pots = d.pots || [];
  const [mode, setMode] = useState(d.mode || 'manual');
  const [pct, setPct] = useState(() => Object.fromEntries(pots.map((p) => [p.id, String((d.rules || []).find((r) => r.pot_id === p.id)?.pct ?? '')])));
  const [busy, setBusy] = useState(false);
  if (!d.fitur) return null;
  const total = Object.values(pct).reduce((t, v) => t + (Number(String(v).replace(',', '.')) || 0), 0);
  const base = n(d.laba_bulan_lalu);
  const save = async () => {
    setBusy(true);
    const lines = Object.entries(pct).map(([pot_id, v]) => ({ pot_id, pct: Number(String(v).replace(',', '.')) || 0 })).filter((l) => l.pct > 0);
    const ok = await call('fund_rules_save', { p_kos: kosId, p_mode: mode, p_lines: lines, p_min_cash: d.min_cash ?? null }, 'Aturan disimpan');
    setBusy(false); if (ok) reload();
  };
  if (!pots.length) return <EmptyHint text="Buat pos dana dulu, lalu atur persentase laba untuk tiap pos." action={['Ke Pos Dana', () => go('pos')]} />;
  return <div className={styles.stack}>
    <section className={styles.card}>
      <h2>Cara Alokasi</h2>
      <div className={styles.seg}>{[['manual', 'Manual'], ['otomatis', 'Otomatis tiap awal bulan']].map(([k, l]) => <button key={k} aria-pressed={mode === k} onClick={() => setMode(k)}>{l}</button>)}</div>
      <p className={styles.note}>{mode === 'otomatis' ? 'Setiap awal bulan sistem mengalokasikan laba bulan lalu dengan persentase ini (hanya bila laba positif; dibatasi kas yang belum dialokasikan). Bisa dibatalkan.' : 'Anda menjalankan alokasi sendiri di tab Alokasi Laba dan boleh mengubah nominalnya.'}</p>
    </section>
    <section className={styles.card}>
      <h2>Persentase Laba per Pos</h2>
      <ul className={styles.rules}>{pots.map((p) => <li key={p.id}><i style={{ background: colorOf(p) }} /><span>{p.name}</span>
        <input className={styles.pct} inputMode="decimal" value={pct[p.id] ?? ''} onChange={(e) => setPct({ ...pct, [p.id]: e.target.value })} aria-label={'Persen ' + p.name} placeholder="0" />%
        <b>{rp(Math.floor(Math.max(base, 0) * (Number(String(pct[p.id] || '').replace(',', '.')) || 0) / 100))}</b></li>)}</ul>
      <div className={styles.total}><span>Total</span><em data-bad={total > 100 || undefined}>{angka(Math.round(total * 100) / 100)}%</em></div>
      <p className={styles.note}>Contoh nominal memakai laba bersih bulan lalu {rp(base)}. Sisa di bawah 100% tetap di Belum dialokasikan (bisa diambil sebagai keuntungan bila aman).</p>
      {total > 100 && <p className={styles.warn}>Total melebihi 100%.</p>}
      <button className="primary" disabled={busy || total > 100} onClick={save}>{busy ? 'Menyimpan…' : 'Simpan Aturan'}</button>
    </section>
  </div>;
}
