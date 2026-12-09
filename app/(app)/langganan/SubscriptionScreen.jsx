'use client';
import { BackLink } from '@/components/NavigationBack';
import Link from 'next/link';
import NavIcon from '@/components/NavIcon';
import styles from './subscription.module.css';
import { ModulePage, ModuleHero, ModuleSection, ModuleNote } from '@/components/ModulePage';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useKos } from '@/components/KosProvider';
import { Field, Sheet, Loading, toast, run } from '@/components/ui';
import { rp, tgl, errMsg } from '@/lib/format';
import { planOf, PLANS, FEATURES, FEATURE_CODES, BUSINESS, waTo, featureCell, termOf, totalOf, savePct, CANCEL_REASONS as ALASAN } from '@/lib/plan';

const planKeys = ['dasar','bisnis','pro'];
const planIcons = { dasar:'/barang', bisnis:'/mutasi', pro:'trophy' };

function PlanFeatures({ plan, rows }) {
  const known = new Set(FEATURES.map(feature => feature.code).filter(Boolean));
  const extra = (plan.features || []).filter(code => !known.has(code) && FEATURE_CODES[code]);
  return <ul className={styles.features}>
    {rows.map(feature => {
      const value = featureCell(feature,plan);
      return value ? <li key={feature.label}><NavIcon name="done" size={16}/><span>{feature.label}{typeof value === 'string' && <small>{value}</small>}</span></li> : null;
    })}
    {extra.map(code => <li key={code}><NavIcon name="done" size={16}/><span>{FEATURE_CODES[code]}</span></li>)}
  </ul>;
}
const REQ_ST = { menunggu: ['Menunggu diperiksa', 'gold'], disetujui: ['Lunas', 'good'], ditolak: ['Ditolak', 'bad'], batal: ['Dibatalkan', 'void'], kedaluwarsa: ['Kedaluwarsa', 'void'] };
const st = (k) => REQ_ST[k] || [k, 'void'];
const TRX_ST = { pending: 'Menunggu pembayaran diperiksa', processing: 'Sedang diproses', paid: 'Pembayaran diterima', failed: 'Tidak diterima', expired: 'Kedaluwarsa', cancelled: 'Dibatalkan', refunded: 'Dikembalikan', draft: 'Draf' };
const KIND = { baru: 'Langganan baru', perpanjang: 'Perpanjangan', upgrade: 'Naik paket', downgrade: 'Turun paket' };

async function copy(text, label) {
  try { await navigator.clipboard.writeText(text); toast(label + ' disalin'); } catch { toast('Tidak bisa menyalin otomatis'); }
}

export function SubscriptionScreen({view='home'}) {
  const {kos} = useKos();
  return <Subscription key={kos.id} view={view}/>;
}

function Subscription({view}) {
  const { kos, user, loadKos } = useKos();
  const checkout = view === 'checkout';
  const home = view === 'home';
  const history = view === 'history';
  const status = planOf(kos);
  const p = {...status,name:status.name || PLANS[status.plan]?.name || status.plan};
  const [plans, setPlans] = useState(null);
  const [plan, setPlan] = useState(null);
  const [months, setMonths] = useState(1);
  const [method, setMethod] = useState('lynk');
  const [note, setNote] = useState('');
  const [invalidPackage,setInvalidPackage] = useState(false);
  const [catalogFailed,setCatalogFailed] = useState(false);
  const [moreMethods,setMoreMethods] = useState(false);
  const [reqs, setReqs] = useState(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(null);
  const [inv, setInv] = useState(null);
  const [gateway, setGateway] = useState(null);
  const [trig, setTrig] = useState(null);   // penawaran yang membawa pemilik ke sini (?trig=), untuk pencatatan checkout
  const [pendingUrl, setPendingUrl] = useState(null);

  // Tagihan + ID transaksi & status pembayaran dari server; cadangan: tabel tagihan saja
  const loadReqs = () => supabase.rpc('my_invoices', { p_kos: kos.id }).then(async ({ data, error }) => {
    if (!error && Array.isArray(data)) return setReqs(data);
    const r = await supabase.from('plan_requests').select('*').eq('kos_id', kos.id).order('created_at', { ascending: false }).limit(24);
    setReqs(r.data || []);
  });
  useEffect(() => {
    loadReqs(); loadKos();
    // Harga & fitur dari database (bisa berubah lewat Management Center); cadangan: daftar bawaan
    supabase.rpc('plan_quote', { p_kos: kos.id }).then(({ data, error }) => {
      if (error || !Array.isArray(data)) { setCatalogFailed(true); return; }
      const list = planKeys.map(key => data.find(entry => entry.key === key)).filter(Boolean);
      const query = new URLSearchParams(window.location.search);
      const requested = list.find(entry => entry.key === query.get('paket'));
      setInvalidPackage(checkout && !requested);
      const selected = requested ||
        list.find(entry => entry.key === kos.plan && !p.free) || list.find(entry => entry.key === 'pro') || list[0];
      setPlans(list);
      setPlan(selected?.key);
      setMonths(selected?.key === 'pro' && query.get('bulan') === '12' && termOf(selected,12) ? 12 : 1);
      setTrig(query.get('trig'));
    });
  }, [kos.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const pendingReq = reqs?.find((r) => r.status === 'menunggu');
  const gatewayKey = `${plan}:${months}`;
  useEffect(() => {
    if (!checkout || !plan || pendingReq) return;
    let live = true;
    supabase.rpc('plan_pay_link', {p_kos:kos.id,p_plan:plan,p_months:months})
      .then(({data}) => { if (live) setGateway({key:gatewayKey,url:data || null}); });
    return () => { live = false; };
  }, [checkout,kos.id,plan,months,gatewayKey,pendingReq]);
  const lynkUrl = gateway?.key === gatewayKey && gateway.url;
  const gatewayLoading = gateway?.key !== gatewayKey;
  useEffect(() => {
    if (pendingReq?.method !== 'gateway') return;
    supabase.rpc('plan_pay_link', { p_kos: kos.id, p_plan: pendingReq.plan, p_months: pendingReq.months }).then(({ data }) => setPendingUrl(data || null));
  }, [kos.id, pendingReq?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Kartu "Upgrade Berhasil!" ada di components/UpgradeSukses.jsx (dari server, sekali per aktivasi, di semua perangkat)
  // Alasan berhenti memperpanjang: ditanyakan SESUDAH pembatalan berhasil dan boleh dilewati (V2 §11, tanpa dark pattern)
  const [alasan, setAlasan] = useState(null);   // { reason, note, busy }

  if (p.owner) return (
    <ModulePage>
      <ModuleHero title="Langganan" art="langganan" help="langganan" desc="Paket aktif, perpanjangan, dan riwayat tagihan PRASARA untuk bisnis ini." />
      <ModuleSection icon="/langganan" title="Paket saat ini">
        <b style={{ fontSize: 20 }}>Pro · Pemilik aplikasi 👑</b>
        <p className="small muted" style={{ margin: 0 }}>Bisnis ini milik akun admin PRASARA, jadi semua fitur aktif selamanya tanpa langganan.</p>
      </ModuleSection>
      <ModuleNote>Konfirmasi pembayaran dari pelanggan bisa diperiksa di menu Admin.</ModuleNote>
    </ModulePage>
  );
  if (catalogFailed) return <div className="notice bad">Konfigurasi paket belum bisa dimuat. <button onClick={() => location.reload()}>Muat ulang</button></div>;
  if (!plans || !reqs) return <Loading />;

  if (invalidPackage || (!plans.length && checkout)) return <div className="notice">Paket belum tersedia. <BackLink href="/langganan">Kembali ke Langganan</BackLink></div>;

  const sel = plans.find((x) => x.key === plan) || plans[0];
  const total = totalOf(sel, months);
  const term = termOf(sel, months);
  const pending = reqs.find((r) => r.status === 'menunggu');
  const active = !p.free && !p.trial && p.until;
  const pname = (k) => plans.find((x) => x.key === k)?.name || PLANS[k]?.name || k;
  const change = active && sel && sel.key !== kos.plan ? (Number(sel.price) >= Number(plans.find((x) => x.key === kos.plan)?.price || 0) ? 'upgrade' : 'downgrade') : null;
  const typeRows = FEATURES.filter((f) => !f.soon && (f.group === 'umum' || f.group === (kos.business_type || 'properti')));

  async function confirm() {
    if (busy || pending || (method === 'lynk' && !lynkUrl)) return;
    setBusy(true);
    const metode = method === 'lynk' ? 'gateway' : method;
    const { data: id, error } = await supabase.rpc('request_plan', { p_kos: kos.id, p_plan: sel.key, p_months: months, p_method: metode, p_note: note });
    if (error) { setBusy(false); return toast(errMsg(error)); }
    if (trig) supabase.rpc('growth_track', { p_kos: kos.id, p_rule: trig, p_action: 'checkout', p_event: null }).then(() => {}, () => {});
    if (metode === 'gateway') {
      window.location.assign(lynkUrl);
      return;
    }
    const { data: r } = await supabase.from('plan_requests').select('number').eq('id', id).maybeSingle();
    const msg = `Halo, saya sudah membayar langganan PRASARA.\n\nInvoice: ${r?.number || '-'}\nBisnis: ${kos.name}\nAkun: ${user?.email}\nPaket: ${sel.name} ${months === 12 && term ? '1 tahun' : months + ' bulan'}\nTotal: ${rp(total)}\nMetode: ${method === 'qris' ? 'QRIS' : 'Transfer ' + BUSINESS.bank.name}${note ? `\nCatatan: ${note}` : ''}\n\n(Bukti pembayaran saya lampirkan)`;
    setSent(waTo(msg));
    await loadReqs();
    setBusy(false);
  }
  const cancelInv = async (r) => {
    if (!window.confirm(`Batalkan tagihan ${r.number || ''}? Lakukan ini hanya bila Anda BELUM membayar. Setelah dibatalkan Anda bisa memilih paket lain.`)) return;
    if (await run(() => supabase.rpc('plan_request_cancel', { p_request: r.id }), 'Tagihan dibatalkan', errMsg)) { setSent(null); loadReqs(); }
  };
  const cancel = async (on) => {
    if (on && !window.confirm(`Berhenti memperpanjang? Paket ${p.name} tetap aktif sampai ${tgl(p.until)}, lalu bisnis menjadi paket Gratis. Data tidak dihapus.`)) return;
    if (await run(() => supabase.rpc('plan_cancel', { p_kos: kos.id, p_cancel: on }), on ? 'Tidak akan diperpanjang' : 'Langganan dilanjutkan', errMsg)) {
      loadKos();
      if (on) setAlasan({ reason: '', note: '', busy: false });
    }
  };
  const kirimAlasan = async () => {
    setAlasan({ ...alasan, busy: true });
    const { error } = await supabase.rpc('plan_cancel_reason', { p_kos: kos.id, p_reason: alasan.reason, p_note: alasan.note || null });
    if (error) { setAlasan({ ...alasan, busy: false }); return toast(errMsg(error)); }
    setAlasan(null); toast('Terima kasih atas masukannya');
  };

  return (
    <ModulePage>
      {home ? <>
        <header className={styles.hero}>
          <div><h1>Langganan PRASARA</h1><p>Pilih paket sesuai kebutuhan bisnis Anda.</p><Link href="/panduan#langkah-18"><NavIcon name="/panduan" size={18}/>Panduan Langganan</Link></div>
          <img src="/modul/langganan.webp" width={130} height={105} alt=""/>
        </header>
        <div className={styles.metrics} aria-label="Ringkasan langganan">
          {[
            ['trophy','Paket saat ini',p.trial ? `Coba ${p.name}` : pname(p.plan) || p.name,p.trial ? 'Masa coba' : p.cancel ? 'Tidak diperpanjang' : ''],
            ['calendar',p.grace ? 'Masa tenggang s.d.' : 'Aktif s.d.',p.until ? tgl(p.until) : '—',''],
            ['clock','Tagihan menunggu',pending ? rp(pending.amount) : 'Tidak ada',pending?.number],
            ['/tagihan','Dibayar',reqs.filter(r=>r.status === 'disetujui').length,`dari ${reqs.length} tagihan`],
          ].map(([icon,label,value,caption])=><div key={label}><NavIcon name={icon}/><span>{label}<b>{value}</b>{caption && <small>{caption}</small>}</span></div>)}
        </div>
        <nav className={styles.links}><Link href="/langganan/perbandingan">Bandingkan paket</Link><Link href="/langganan/riwayat">Riwayat tagihan</Link></nav>
      </> : <header className={styles.subhead}>
        <BackLink href="/langganan" aria-label="Kembali ke Langganan"><NavIcon name="prev"/></BackLink>
        <h1>{checkout ? `Detail Paket ${sel?.name || ''}` : history ? 'Riwayat tagihan' : 'Perbandingan paket'}</h1>
        {checkout && sel?.key === 'pro' && <span className={styles.badge}>Direkomendasikan</span>}
      </header>}
      {view === 'compare' && <ModuleSection title="Fitur sesuai jenis bisnis" icon="/langganan">
        <div className={styles.compare}>{plans.map(entry=><section key={entry.key} className="panel">
          <h2>{entry.name}</h2><b>{rp(entry.price)} /bulan</b><PlanFeatures plan={entry} rows={typeRows}/>
        </section>)}</div>
      </ModuleSection>}

      {home && <details className={styles.manage}><summary>Kelola paket aktif</summary>
      <ModuleSection icon="/langganan" title="Paket saat ini" action={p.until && <span className={'chip ' + (p.grace ? 'bad' : 'info')}>{p.trial ? 'Coba' : p.grace ? 'Masa tenggang' : 'Aktif'} s.d. {tgl(p.until)}</span>}>
        <b style={{ fontSize: 20 }}>{p.trial ? `Masa coba (${p.name})` : p.name}</b>
        {p.grace && <div className="notice bad">Masa paket sudah habis. Fitur masih terbuka selama masa tenggang sampai {tgl(p.until)} — perpanjang agar tidak menjadi paket Gratis.</div>}
        {p.next && <div className="notice">Turun ke paket <b>{p.next.name}</b> setelah paket sekarang berakhir, berlaku s.d. {tgl(p.next.until)}.</div>}
        <p className="small muted" style={{ margin: 0 }}>
          {p.trial ? `Masa coba memakai fitur Paket ${p.name}. Setelah masa coba, bisnis otomatis menjadi paket Gratis kecuali Anda berlangganan. Data tidak hilang.`
            : p.free ? 'Paket Gratis. Pilih paket di bawah untuk membuka fitur lainnya.'
              : p.cancel ? `Anda memilih berhenti memperpanjang. Paket tetap aktif sampai ${tgl(p.until)}.` : 'Perpanjangan ditambahkan setelah masa aktif sekarang berakhir.'}
        </p>
        {active && !p.grace && (p.cancel
          ? <button className="sm" onClick={() => cancel(false)}>Lanjutkan langganan</button>
          : <button className="sm ghost" onClick={() => cancel(true)}>Berhenti memperpanjang</button>)}
      </ModuleSection></details>}

      {(checkout || history) && pending && !sent && (
        <div className="notice info">
          {pending.method === 'gateway' ? (
            <>Invoice {pending.number || ''} · {pname(pending.plan)} {pending.months} bulan ({rp(pending.amount)}) menunggu pembayaran di Lynk.id. Paket aktif <b>otomatis</b> begitu pembayaran diterima, asalkan email di halaman Lynk sama dengan <b>{user?.email}</b>.</>
          ) : (
            <>Invoice {pending.number || ''} · {pname(pending.plan)} {pending.months} bulan ({rp(pending.amount)}) sedang diperiksa. Paket aktif setelah disetujui, biasanya dalam 1×24 jam pada hari kerja.</>
          )}
          {pending.trx?.code && <div className="small" style={{ marginTop: 6 }}>ID transaksi: <b>{pending.trx.code}</b></div>}
          {pending.due_at && <div className="small" style={{ marginTop: 6 }}>Batas waktu bayar: <b>{tgl(String(pending.due_at).slice(0, 10))}</b>{new Date(pending.due_at) < new Date() && <span style={{ color: 'var(--att-fg)' }}> · sudah lewat. Belum membayar? Ketuk Belum bayar — batalkan, lalu pilih lagi.</span>}</div>}
          {pending.method === 'gateway' && pendingUrl && <a href={pendingUrl} target="_blank" rel="noreferrer" style={{ display: 'block', marginTop: 8 }}><button className="cta" style={{ width: '100%' }}>Buka halaman Lynk.id</button></a>}
          <div className="row" style={{ marginTop: 8 }}><a href={waTo(`Halo, saya ingin menanyakan konfirmasi langganan PRASARA ${pending.number || ''}${pending.trx?.code ? ` (${pending.trx.code})` : ''} untuk "${kos.name}" (${user?.email}).`)} target="_blank" rel="noreferrer">Tanya via WhatsApp →</a>
            <button className="sm ghost" onClick={() => cancelInv(pending)}>Belum bayar — batalkan</button></div>
        </div>
      )}

      {home && !sel && <p className="notice">Belum ada paket yang dapat dipilih.</p>}
      {home && sel && <section className={styles.planPanel}>
        <h2>Pilih Paket Langganan</h2>
        {plans.map(entry => <div key={entry.key} className={styles.plan} data-selected={entry.key===plan}>
          <label className={styles.planRow}>
            <span className={styles.planIcon}><NavIcon name={planIcons[entry.key]}/></span>
            <span><strong>{entry.name}</strong>{entry.key === 'pro' && <span className={styles.badge}>Direkomendasikan</span>}<small>{entry.tagline}</small></span>
            <span className={styles.price}><b>{rp(entry.price)}</b><small>/bulan</small>{Number(entry.price) < Number(entry.current_price) && <small>Harga perpanjangan Anda</small>}</span>
            <input name="paket" type="radio" checked={entry.key===plan} onChange={()=>{setPlan(entry.key);setMonths(1);}} />
          </label>
          <details><summary>Lihat fitur {entry.name}</summary><PlanFeatures plan={entry} rows={typeRows} /></details>
        </div>)}
        <Link className={styles.cta} href={pending ? '/langganan/riwayat' : `/langganan/pembayaran?${new URLSearchParams({paket:sel.key,bulan:String(months),...(trig ? {trig} : {})})}`}>
          {pending ? 'Buka tagihan menunggu' : 'Lanjutkan Pembayaran'} <NavIcon name="next" size={18}/>
        </Link>
      </section>}

      {checkout && (sent ? (
        <ModuleSection icon="done" title="Konfirmasi tercatat">
          <p className="small muted">Kirim bukti pembayaran lewat WhatsApp agar bisa diperiksa.</p>
          <a className={styles.cta} href={sent} target="_blank" rel="noreferrer">Kirim bukti via WhatsApp</a>
          <Link href="/langganan/riwayat">Lihat riwayat tagihan</Link>
        </ModuleSection>
      ) : !pending && sel && (
        <>
          <div className="notice">{sel.tagline}</div>
          <details className={styles.manage}><summary>Fitur yang didapatkan</summary><PlanFeatures plan={sel} rows={typeRows}/></details>
          {change === 'upgrade' && <div className="notice">Naik paket berlaku sejak disetujui. Sisa masa aktif paket {p.name} dihitung ulang dan ditambahkan.</div>}
          {change === 'downgrade' && <div className="notice">Turun paket berlaku setelah paket {p.name} berakhir ({tgl(p.until)}).</div>}

          <ModuleSection icon="calendar" title="Durasi langganan">
            <div className={styles.durations}>{(sel.key === 'pro' && termOf(sel,12) ? [1,12] : [1]).map(m => {
              const annual = m===12 ? termOf(sel,m) : null;
              return <label key={m} data-selected={months===m}>
                <span><input type="radio" name="durasi" checked={months===m} onChange={()=>setMonths(m)}/> {m===12 ? '1 Tahun' : '1 Bulan'}</span>
                <b>{rp(totalOf(sel,m))}</b>
                {annual && Number(annual.list_price)>Number(annual.price) && <><small className={styles.badge}>Hemat {savePct(annual.price,annual.list_price)}%</small><small><s>{rp(annual.list_price)}</s></small></>}
              </label>;
            })}</div>
          </ModuleSection>

          <ModuleSection icon="wallet" title="Metode pembayaran">
            <label className={styles.gateway} data-selected={method==='lynk'}>
              <input type="radio" name="metode" checked={method==='lynk'} onChange={()=>setMethod('lynk')}/>
              <span><strong>Lynk.id</strong> <span className={styles.badge}>Direkomendasikan</span><small>Verifikasi otomatis setelah pembayaran diterima.</small></span>
            </label>
            <button className="sm ghost" type="button" aria-expanded={moreMethods} onClick={()=>setMoreMethods(!moreMethods)}>Metode pembayaran lainnya</button>
            {moreMethods && <div className={styles.methods}>
              {[['qris','QRIS'],['transfer','Transfer bank']].map(([key,label])=><label key={key}><input name="metode" type="radio" checked={method===key} onChange={()=>setMethod(key)}/>{label}</label>)}
            </div>}
            {method === 'qris' ? (
              <>
                <img src={BUSINESS.qrisImage} alt="QRIS pembayaran PRASARA" className="qris" />
                <p className="small muted" style={{ margin: 0, textAlign: 'center' }}>Scan dengan aplikasi bank atau e-wallet, lalu masukkan nominal <b>{rp(total)}</b>.</p>
                <a href={BUSINESS.qrisImage} download="QRIS-PRASARA.jpg" className="small" style={{ textAlign: 'center' }}>Simpan gambar QRIS</a>
              </>
            ) : method === 'lynk' ? (
              gatewayLoading ? <p role="status">Memeriksa ketersediaan Lynk.id…</p> : lynkUrl ? (
                <p className="small muted" style={{ margin: 0 }}>Bayar di halaman Lynk.id (QRIS, e-wallet, atau virtual account sesuai pilihan di sana) dengan nominal <b>{rp(total)}</b>. Di halaman Lynk, isi email <b>{user?.email}</b> agar pembayaran otomatis cocok dengan akun Anda. Bayar Sekarang akan membuat tagihan dan membuka Lynk.id.</p>
              ) : (
                <p className="small" style={{ margin: 0, color: 'var(--att)' }}>Pembayaran Lynk.id belum tersedia untuk pilihan ini. Pilih QRIS atau transfer bank.</p>
              )
            ) : (
              <>
                <span className="small muted">{BUSINESS.bank.name} a.n. {BUSINESS.bank.holder}</span>
                <div className="copyrow"><span>{BUSINESS.bank.account}</span><button className="sm" onClick={() => copy(BUSINESS.bank.account, 'Nomor rekening')}>Salin</button></div>
                <div className="copyrow"><span>{rp(total)}</span><button className="sm" onClick={() => copy(String(total), 'Nominal')}>Salin</button></div>
              </>
            )}
          </ModuleSection>

          <ModuleSection icon="done" title="Ringkasan pembayaran">
            <div className="tile" style={{ marginBottom: 8 }}>
              <span className="label">Ringkasan pesanan</span>
              <span className="v">Paket {sel.name} · {months === 12 && term ? '1 tahun' : `${months} bulan`}</span>
              <span className="small">Total {rp(total)}{months > 1 ? ' (dibayar sekali)' : ''}</span>
              <span className="small muted">Invoice dibuat setelah Anda menekan tombol di bawah. Batas waktu bayar 3 hari.</span>
            </div>
            <Field label="Catatan (opsional)" hint="mis. nama pengirim di rekening atau aplikasi"><input value={note} onChange={(e) => setNote(e.target.value)} /></Field>
            {method === 'lynk' ? (
              <>
                <button className="cta" onClick={confirm} disabled={busy || !lynkUrl}>{busy ? 'Menyimpan…' : 'Bayar Sekarang via Lynk.id'}</button>
                <p className="small muted" style={{ margin: 0 }}>Paket aktif otomatis setelah pembayaran di Lynk.id diterima. Tidak perlu kirim bukti.</p>
              </>
            ) : (
              <>
                <button className="cta" onClick={confirm} disabled={busy}>{busy ? 'Menyimpan…' : 'Saya sudah bayar'}</button>
                <p className="small muted" style={{ margin: 0 }}>Paket aktif setelah pembayaran diperiksa, biasanya dalam 1×24 jam pada hari kerja.</p>
              </>
            )}
          </ModuleSection>
        </>
      ))}

      {history && (
        <ModuleSection icon="/tagihan" title="Riwayat tagihan">
          {!reqs.length && <p className="muted">Belum ada tagihan.</p>}
          <div className="list">{reqs.map((r) => (
            <button key={r.id} className="li click" onClick={() => setInv(r)} style={{ background: 'none', border: 0, borderTop: '1px solid var(--line)', borderRadius: 0, width: '100%', textAlign: 'left', font: 'inherit', color: 'inherit' }}>
              <div className="main"><b>{pname(r.plan)} · {r.months} bulan</b><span className="small muted">{r.number || '—'} · {tgl(r.created_at.slice(0, 10))}</span></div>
              <div style={{ textAlign: 'right' }}><div className="num">{rp(r.amount)}</div><span className={'chip ' + st(r.status)[1]}>{st(r.status)[0]}</span></div>
            </button>
          ))}</div>
        </ModuleSection>
      )}

      {inv && (
        <Sheet title={`Invoice ${inv.number || ''}`} onClose={() => setInv(null)}>
          <div className="panel" style={{ gap: 6 }}>
            <div className="row between"><b>PRASARA</b><span className={'chip ' + st(inv.status)[1]}>{st(inv.status)[0]}</span></div>
            <span className="small muted">Untuk: {kos.name} · {user?.email}</span>
            <div className="list">
              <div className="li"><span className="small">Nomor</span><b className="small">{inv.number || '—'}</b></div>
              <div className="li"><span className="small">Tanggal</span><b className="small">{tgl(inv.created_at.slice(0, 10))}</b></div>
              <div className="li"><span className="small">{KIND[inv.kind] || 'Langganan'}</span><b className="small">{pname(inv.plan)} × {inv.months} bulan</b></div>
              {inv.unit_price && inv.months === 1 && <div className="li"><span className="small">Harga per bulan</span><b className="small">{rp(inv.unit_price)}</b></div>}
              <div className="li"><span className="small">Metode</span><b className="small">{inv.method === 'qris' ? 'QRIS' : inv.method === 'transfer' ? 'Transfer bank' : inv.method === 'gateway' ? 'Lynk.id' : 'Pembayaran online'}</b></div>
              {inv.trx?.code && <div className="li"><span className="small">ID transaksi</span><b className="small" style={{ overflowWrap: 'anywhere' }}>{inv.trx.code}</b></div>}
              {inv.trx?.status && <div className="li"><span className="small">Status pembayaran</span><b className="small">{TRX_ST[inv.trx.status] || inv.trx.status}</b></div>}
              <div className="li"><b>Total</b><b>{rp(inv.amount)}</b></div>
              {inv.decided_at && <div className="li"><span className="small">{inv.status === 'disetujui' ? 'Dibayar & diaktifkan' : 'Diproses'}</span><b className="small">{tgl(inv.decided_at.slice(0, 10))}</b></div>}
              {inv.active_until && <div className="li"><span className="small">Paket aktif sampai</span><b className="small">{tgl(inv.active_until)}</b></div>}
            </div>
          </div>
          <button className="noprint" onClick={() => window.print()}>Cetak / simpan PDF</button>
        </Sheet>
      )}

      {alasan && (
        <Sheet title="Boleh tahu alasannya?" onClose={() => setAlasan(null)}>
          <div className="notice good" style={{ margin: 0 }}>Langganan sudah dihentikan. Paket tetap aktif sampai {tgl(p.until)}; data tidak dihapus.</div>
          <p className="small muted" style={{ margin: 0 }}>Jawaban ini <b>opsional</b> dan tidak mengubah apa pun. Kami memakainya untuk memperbaiki PRASARA.</p>
          <div className="chips" style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {Object.entries(ALASAN).map(([k, l]) => (
              <button key={k} type="button" className={'sm ' + (alasan.reason === k ? 'primary' : 'ghost')} aria-pressed={alasan.reason === k} onClick={() => setAlasan({ ...alasan, reason: k })}>{l}</button>
            ))}
          </div>
          <Field label="Catatan (opsional)"><textarea rows={3} maxLength={300} value={alasan.note} onChange={(e) => setAlasan({ ...alasan, note: e.target.value })} placeholder="Ceritakan bila ada yang bisa kami perbaiki" /></Field>
          <button className="primary" style={{ width: '100%' }} disabled={!alasan.reason || alasan.busy} onClick={kirimAlasan}>{alasan.busy ? 'Mengirim…' : 'Kirim'}</button>
          <button className="ghost" style={{ width: '100%' }} onClick={() => setAlasan(null)}>Lewati</button>
        </Sheet>
      )}
    </ModulePage>
  );
}
