'use client';
import { useNavigationState } from '@/components/NavigationBack';
import { BackLink } from '@/components/NavigationBack';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useKos } from '@/components/KosProvider';
import { PageHeader } from '@/components/Page';
import PageHelp from '@/components/PageHelp';
import NavIcon from '@/components/NavIcon';
import ListThumb, { useThumbs } from '@/components/media/ListThumb';
import { Empty, Loading } from '@/components/ui';
import { pathAllowed } from '@/lib/business';
import { angka, errMsg, rp, tgl } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { BUY } from '../../purchase-data';
import styles from './detail.module.css';

const TABS = [['overview', 'Ringkasan'], ['stock', 'Riwayat Stok'], ['price', 'Harga & HPP'], ['journal', 'Jurnal & Audit']];
const STATUS = { dipesan: 'Dipesan', sebagian: 'Diterima sebagian', selesai: 'Selesai', batal: 'Dibatalkan' };
const MOVE = {
  beli: 'Penerimaan belanja', jual: 'Penjualan', retur_jual: 'Retur penjualan', retur_beli: 'Retur ke supplier',
  awal: 'Stok awal', opname: 'Stock opname', rusak: 'Barang rusak', kedaluwarsa: 'Kedaluwarsa',
  koreksi: 'Koreksi stok', batal: 'Pembatalan', transfer: 'Transfer stok',
};
const time = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'medium', timeStyle: 'short' });
const amount = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });
const money = (v) => v == null ? '—' : 'Rp ' + amount.format(v);
const qty = (value, unit) => value == null ? '—' : `${angka(value)} ${unit || ''}`.trim();
const signed = (value) => Number(value) > 0 ? '+' + angka(value) : angka(value);
const stamp = (value) => value ? time.format(new Date(value)) : '—';

export default function PurchaseProductPage() {
  const { id } = useParams();
  const { kos, kosId, ver } = useKos();
  if (!kosId) return <Loading />;
  return <PurchaseProduct key={kosId + ':' + id} id={id} kos={kos} kosId={kosId} ver={ver} />;
}

function PurchaseProduct({ id, kos, kosId, ver }) {
  const [tab, setTab] = useNavigationState('belanja/produk/[id].tab', 'overview');
  const [state, setState] = useState(null);
  const [retry, setRetry] = useState(0);
  const thumbs = useThumbs(kosId, 'product', ver);
  useEffect(() => {
    if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) {
      setState({ data: null });
      return;
    }
    const controller = new AbortController();
    supabase.rpc('purchase_product_detail', { p_kos: kosId, p_line: id })
      .abortSignal(controller.signal).then(({ data, error }) => {
        if (!controller.signal.aborted) setState(error ? { error: errMsg(error) } : { data });
      });
    return () => controller.abort();
  }, [id, kosId, retry, ver]);

  const d = state?.data;
  const back = d ? `/belanja?pesanan=${d.purchase.id}` : '/belanja';
  return <div className={styles.page}>
    <BackLink className={styles.back} href={back}>‹ Kembali ke Belanja</BackLink>
    <PageHeader title="Detail Pembelian Produk" help={<PageHelp page="belanja" />} />
    {!state ? <Loading /> : state.error ? <div className="notice bad" role="alert">{state.error}{' '}
      <button type="button" className="sm" onClick={() => { setState(null); setRetry(retry + 1); }}>Coba lagi</button></div>
      : !d ? <Empty title="Baris pembelian tidak ditemukan" /> : <>
        <header className={styles.hero}>
          {thumbs[d.product.id] ? <ListThumb path={thumbs[d.product.id]} size={60} /> : <span className={styles.icon}><NavIcon name="/barang" /></span>}
          <div><h2>{d.line.name}</h2><p>{d.purchase.number} · {tgl(d.purchase.date)}</p>
            <p>{d.purchase.supplier || 'Tanpa supplier'}{d.purchase.branch && ' · ' + d.purchase.branch}</p>
          </div>
          <span className={styles.badge}>{STATUS[d.purchase.status] || d.purchase.status}{BUY[d.purchase.pay_method] && ' · ' + BUY[d.purchase.pay_method]}</span>
        </header>
        <div className={styles.tabs} role="group" aria-label="Bagian detail pembelian">{TABS.map(([key, label]) =>
          <button key={key} type="button" aria-pressed={tab === key} onClick={() => setTab(key)}>{label}</button>)}</div>
        {tab === 'overview' && <Overview d={d} showStock={() => setTab('stock')} />}
        {tab === 'stock' && <StockHistory d={d} kos={kos} />}
        {tab === 'price' && <PriceHistory d={d} />}
        {tab === 'journal' && <Journal d={d} />}
        {d.product.id && <Link className={styles.back} href={`/barang?produk=${d.product.id}`}>Buka detail produk ›</Link>}
      </>}
  </div>;
}

function Card({ title, children }) {
  return <section className={styles.card}><h3>{title}</h3>{children}</section>;
}

function Rows({ rows }) {
  return <dl className={styles.rows}>{rows.map(([label, value]) =>
    <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
}

function Overview({ d, showStock }) {
  const { line: l, product: p, receipts } = d;
  const first = d.ordered_receipts ? receipts[0] : null;
  const last = d.ordered_receipts ? receipts[receipts.length - 1] : null;
  const received = Number(l.qty_received);
  const baseUnit = first?.receipt_detail?.base_unit || p.base_unit || 'satuan dasar';
  return <div className={styles.columns}>
    <Card title="Stok pada saat penerimaan">
      <p className={styles.sub}>Saldo seluruh lokasi. Untuk penerimaan bertahap, saldo dicatat sebelum penerimaan pertama dan setelah penerimaan terakhir.</p>
      <div className={styles.metrics}>
        <div><span>Stok sebelum</span><strong>{qty(first ? first.stock_after - first.delta : null, baseUnit)}</strong></div>
        <div><span>Barang diterima</span><strong>{qty(received * l.unit_qty, baseUnit)}</strong></div>
        <div><span>Stok setelah</span><strong>{qty(last?.stock_after, baseUnit)}</strong></div>
      </div>
      {received > 0 && !first && <p className={styles.sub}>Mutasi lama belum dapat dipasangkan atau diurutkan dengan pasti untuk baris ini.</p>}
      <button className={styles.current} type="button" onClick={showStock}><span>Stok terkini</span><b>{qty(p.stock, p.base_unit)} ›</b></button>
    </Card>
    <Card title="Informasi Pembelian">
      <Rows rows={[
        ['Jumlah dipesan', qty(l.qty, l.unit)],
        ['Jumlah diterima', qty(received, l.unit)],
        ['Konversi saat pembelian', `1 ${l.unit} = ${qty(l.unit_qty, baseUnit)}`],
        ['Harga pesanan per ' + l.unit, money(l.order_price)],
        ['Harga beli rata-rata diterima', received > 0 ? money(l.line_total / received) : '—'],
        ['Total barang diterima', money(l.line_total)],
      ]} />
      {d.returns.length > 0 && <Rows rows={d.returns.map((r) => [`Retur ${r.number}`, `${qty(r.qty, l.unit)} · ${money(r.amount)}`])} />}
    </Card>
    <Cost d={d} />
    <Card title="Harga Jual & Margin Terkini">
      <p className={styles.sub}>Estimasi per satuan pembelian, dihitung dari harga jual eceran katalog dan HPP sekarang.</p>
      {(() => {
        const cost = p.cost == null ? null : p.cost * l.unit_qty;
        const gross = p.price == null || cost == null ? null : p.price - cost;
        return <Rows rows={[
          ['Harga jual / ' + l.unit, money(p.price)], ['Estimasi laba kotor / ' + l.unit, money(gross)],
          ['Margin kotor', gross != null && Number(p.price) > 0 ? amount.format(gross / p.price * 100) + '%' : '—'],
          ['Nilai persediaan terkini', money(p.value)],
        ]} />;
      })()}
    </Card>
  </div>;
}

function Cost({ d }) {
  const { receipts, ordered_receipts: ordered, line } = d;
  const first = ordered ? receipts[0]?.receipt_detail : null;
  const last = ordered ? receipts[receipts.length - 1]?.receipt_detail : null;
  const conversion = Number(line.unit_qty);
  const hasCost = first?.cost_before != null && last?.cost_after != null &&
    receipts.every((r) => r.receipt_detail?.base_unit === first.base_unit);
  const pct = hasCost && Number(first.cost_before) > 0 ? (last.cost_after / first.cost_before - 1) * 100 : null;
  return <Card title="Perubahan HPP">
    <p className={styles.sub}>Metode penerimaan PRASARA menggunakan rata-rata tertimbang. Nilai berikut disajikan per {line.unit} sesuai konversi pembelian.</p>
    <Rows rows={[
      ['HPP sebelum penerimaan pertama', first?.cost_before == null ? '—' : money(first.cost_before * conversion)],
      ['HPP sesudah penerimaan terakhir', last?.cost_after == null ? '—' : money(last.cost_after * conversion)],
      ['Perubahan HPP', pct == null ? '—' : `${pct > 0 ? '+' : ''}${amount.format(pct)}%`],
      ['HPP terkini per ' + (d.product.base_unit || 'satuan dasar'), money(d.product.cost)],
    ]} />
    {Number(line.qty_received) > 0 && !hasCost && <p className={styles.sub}>Sebagian catatan lama belum menyimpan HPP historis saat penerimaan.</p>}
    {receipts.map((r) => <details className={styles.detail} key={r.id}><summary>{stamp(r.recorded_at)} · {qty(r.qty, line.unit)}</summary>
      <Rows rows={[
        ['Stok sebelum penerimaan', qty(r.stock_after - r.delta, r.receipt_detail?.base_unit || d.product.base_unit)],
        ['Stok sesudah penerimaan', qty(r.stock_after, r.receipt_detail?.base_unit || d.product.base_unit)],
        ['Nilai penerimaan', money(r.value)], ['Harga beli per ' + line.unit, money(r.price)],
        ['HPP sebelum', r.receipt_detail?.cost_before == null ? '—' : money(r.receipt_detail.cost_before * conversion)],
        ['HPP sesudah', r.receipt_detail?.cost_after == null ? '—' : money(r.receipt_detail.cost_after * conversion)],
      ]} />
    </details>)}
  </Card>;
}

function StockHistory({ d, kos }) {
  const [selected, setSelected] = useState(null);
  const baseUnit = d.product.base_unit || 'satuan dasar';
  const { moves } = d;
  const points = moves.filter((m) => Date.parse(m.recorded_at) >= Date.now() - 30 * 86400000).slice(0, 12).reverse();
  const maxStock = Math.max(1, ...points.map((m) => Math.abs(Number(m.stock_after))));
  const receiptIds = new Set(d.receipts.map((r) => r.id));
  const canSale = pathAllowed(kos, '/struk');
  return <div className={styles.columns}>
    <Card title="Riwayat Pergerakan Stok">
      <p className={styles.sub}>Hingga 100 mutasi terakhir di seluruh lokasi. Saldo di setiap baris berasal dari catatan mutasi saat itu.</p>
      {moves.length === 0 && <p className={styles.sub}>Belum ada mutasi stok.</p>}
      <ul className={styles.entries}>{moves.map((m) => {
        const href = m.related_purchase ? `/belanja?pesanan=${m.related_purchase}` : m.related_sale && canSale ? `/struk/${m.related_sale}` : null;
        return <li key={m.id} id={'mutasi-' + m.id} className={selected === m.id ? styles.selected : undefined}>
          <div><b>{MOVE[m.kind] || m.kind}{receiptIds.has(m.id) && ' · Baris ini'}</b><small>{stamp(m.recorded_at)}{m.note && ' · ' + m.note}</small>
            {href && <Link href={href}>Buka transaksi ›</Link>}</div>
          <div className={styles.end}><b>{signed(m.delta)} {baseUnit}</b><small>{angka(m.stock_after - m.delta)} → {angka(m.stock_after)}</small></div>
        </li>;
      })}</ul>
    </Card>
    <Card title="Grafik Stok · 30 Hari Terakhir">
      <p className={styles.sub}>Hingga 12 titik dari mutasi terakhir dalam periode. Pilih titik untuk membuka baris sumber.</p>
      {points.length ? <div className={styles.chart}>{points.map((m) =>
        <a key={m.id} href={'#mutasi-' + m.id} onClick={() => setSelected(m.id)} aria-label={`${stamp(m.recorded_at)}: ${qty(m.stock_after, baseUnit)}`}
          title={qty(m.stock_after, baseUnit)}><span data-negative={Number(m.stock_after) < 0} style={{ '--height': Math.abs(Number(m.stock_after)) / maxStock * 100 + '%' }} />
          <small>{angka(m.stock_after)}</small></a>)}</div> : <p className={styles.sub}>Belum ada mutasi dalam 30 hari terakhir.</p>}
    </Card>
  </div>;
}

function PriceHistory({ d }) {
  return <div className={styles.columns}>
    <Cost d={d} />
    <Card title="Riwayat Harga Supplier">
      <p className={styles.sub}>Maksimal 50 harga penerimaan terakhir per satuan dasar. Untuk harga neto dari faktur yang sudah diposting, buka Riwayat Harga Belanja.</p>
      {d.supplier_prices.length === 0 && <p className={styles.sub}>Belum ada penerimaan dari supplier.</p>}
      <ul className={styles.entries}>{d.supplier_prices.map((r) => <li key={r.id}>
        <div><b>{r.supplier || 'Tanpa supplier'}</b><small>{stamp(r.recorded_at)}</small><Link href={`/belanja?pesanan=${r.purchase_id}`}>{r.number} ›</Link></div>
        <b className={styles.end}>{money(r.value / r.delta)} / {d.product.base_unit || 'satuan dasar'}</b>
      </li>)}</ul>
      {d.can_finance && <Link className={styles.back} href="/belanja?tab=harga">Buka riwayat harga faktur ›</Link>}
    </Card>
  </div>;
}

function Journal({ d }) {
  return <div className={styles.columns}>
    <Card title="Jurnal Akuntansi">
      <p className={styles.sub}>Jurnal ditampilkan untuk dokumen pembelian, retur, atau faktur supplier. Nilainya mencakup dokumen sumber secara utuh.</p>
      {!d.can_finance ? <p className={styles.sub}>Akses keuangan diperlukan untuk melihat jurnal.</p>
        : !d.journals.length ? <p className={styles.sub}>Belum ada jurnal terkait yang diposting.</p>
        : d.journals.map((j) => <details key={j.id} className={styles.detail}><summary>{j.number} · {tgl(j.entry_date)} · {j.description}</summary>
          <ul className={styles.entries}>{j.lines.map((line) => <li key={line.id}><b>{line.code} · {line.name}</b>
            <span className={styles.end}>{line.debit > 0 ? 'Debit ' + rp(line.debit) : 'Kredit ' + rp(line.credit)}</span></li>)}</ul>
        </details>)}
    </Card>
    <Card title="Audit Aktivitas">
      <p className={styles.sub}>Peristiwa yang tercatat untuk transaksi induk dan barang ini.</p>
      {!d.audit.length && !d.receipt_checks.length && <p className={styles.sub}>Belum ada aktivitas terkait yang tercatat.</p>}
      {d.receipt_checks.map((check) => <details key={check.id} className={styles.detail}>
        <summary>Pencocokan barang masuk · {stamp(check.at)}</summary>
        {check.actor && <p className={styles.sub}>{check.actor}</p>}
        <Rows rows={[
          ['Diterima', qty(check.accepted, check.unit)], ['Rusak', qty(check.damaged, check.unit)],
          ['Lebih', qty(check.excess, check.unit)], ['Sisa pesanan', qty(check.remaining, check.unit)],
        ]} />
      </details>)}
      <ul className={styles.entries}>{d.audit.map((event) => <li key={event.id}><div><b>{event.summary}</b>
        <small>{stamp(event.occurred_at)}{event.actor && ' · ' + event.actor}</small></div></li>)}</ul>
    </Card>
  </div>;
}
