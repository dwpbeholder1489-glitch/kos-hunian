import { useRef, useState } from 'react';
import { ScanButton } from '@/components/BarcodeScan';
import { Field, Sheet, toast } from '@/components/ui';
import { angka, errMsg, tglTs } from '@/lib/format';
import { uid } from '@/lib/retail';
import { supabase } from '@/lib/supabase';
import styles from './belanja.module.css';

const roundStock = (value) => Math.round(value * 1000) / 1000;
const decimal = (value, places) => {
  const text = value.trim().replace(',', '.');
  if (!text) return null;
  return new RegExp(`^\\d+(?:\\.\\d{1,${places}})?$`).test(text) ? Number(text) : NaN;
};

function availableUnits(line, units) {
  const baseUnit = line.products?.base_unit;
  const result = new Map(units.filter((u) => u.product_id === line.product_id).map((u) => [u.name, Number(u.qty)]));
  if (baseUnit) result.set(baseUnit, 1);
  result.set(line.unit, Number(line.unit_qty));
  return result;
}

const remainingQty = (line) => Math.max(0, Number(line.qty) - Number(line.qty_received));
const remainingStock = (line) => roundStock(remainingQty(line) * Number(line.unit_qty));
const orderPrice = (line) => Number(line.order_price ?? line.price);

function emptyRow(line, unit = line.unit, id = line.id) {
  return { id, lineId: line.id, unit, good: '', damaged: '', price: '', expiry: line.expiry || '', lot: line.lot || '' };
}

function matchingRow(line) {
  const factor = Number(line.unit_qty);
  const remaining = remainingStock(line);
  const qty = roundStock(remainingQty(line));
  if (roundStock(qty * factor) === remaining) {
    return { ...emptyRow(line), good: String(qty), price: String(orderPrice(line)) };
  }
  // Sisa pecahan kemasan bisa melampaui 3 desimal. Pakai satuan stok agar kuantitas tepat.
  // Harga kosong meminta RPC memakai harga pesanan dengan rasio konversi penuh.
  return { ...emptyRow(line, line.products?.base_unit || line.unit), good: String(remaining) };
}

export function ReceiptMatching({ purchase, lines, units, supplier, metadata, status, exportAction, onClose, onCancel, onSaved, children }) {
  const storageKey = `prasara:penerimaan:${purchase.kos_id}:${purchase.id}`;
  const [draft, setDraft] = useState(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(storageKey));
      if (saved?.id && saved.rows?.every((row) => lines.some((line) => line.id === row.lineId))) return saved;
    } catch { /* Penyimpanan per tab bersifat opsional. */ }
    return { id: uid(), rows: [], matching: false };
  });
  const [saving, setSaving] = useState(false);
  const submitting = useRef(false);
  const disclosures = useRef(new Map());
  const { rows, matching } = draft;
  const openLines = lines.filter((line) => remainingStock(line) > 0);
  const orderLines = new Map(lines.map((line) => [line.id, line]));
  const pending = new Map(lines.map((line) => [line.id, remainingStock(line)]));
  const grouped = new Map();
  for (const row of rows) {
    if (!grouped.has(row.lineId)) grouped.set(row.lineId, []);
    grouped.get(row.lineId).push(row);
  }

  function toggleMatching(checked) {
    setDraft((previous) => ({
      ...previous, matching: checked, rows: checked ? openLines.map(matchingRow) : [],
    }));
  }

  function edit(row, values) {
    setDraft((previous) => ({
      ...previous, matching: false,
      rows: previous.rows.some((item) => item.id === row.id)
        ? previous.rows.map((item) => item.id === row.id ? { ...item, ...values } : item)
        : [...previous.rows, { ...row, ...values }],
    }));
  }

  async function scan(code) {
    const { data, error } = await supabase.rpc('barcode_find', { p_kos: purchase.kos_id, p_code: code });
    if (error) throw error;
    const matches = lines.filter((line) => line.product_id === data?.product_id);
    if (!matches.length) { toast('Barcode ini tidak cocok dengan produk di pesanan.'); return null; }
    const sameUnit = matches.filter((line) => line.unit === data.unit);
    const choices = sameUnit.length ? sameUnit : matches;
    if (choices.length !== 1) { toast('Produk ada di beberapa baris. Buka penyesuaian pada baris yang sesuai.'); return null; }
    const line = choices[0];
    const unit = availableUnits(line, units).has(data.unit) ? data.unit : line.unit;
    const existing = grouped.get(line.id) || [];
    if (!existing.some((row) => row.unit === unit)) {
      if (existing.length && rows.length >= 100) {
        toast('Maksimal 100 rincian dalam satu penerimaan.');
        return null;
      }
      edit(emptyRow(line, unit, existing.length ? uid() : line.id), {});
    }
    requestAnimationFrame(() => {
      const details = disclosures.current.get(line.id);
      if (!details) return;
      details.open = true;
      details.scrollIntoView({ block: 'nearest' });
      details.querySelector('summary')?.focus({ preventScroll: true });
    });
    return true;
  }

  let acceptedAny = false;
  const items = rows.map((row) => {
    const good = decimal(row.good, 3) ?? 0;
    const damaged = decimal(row.damaged, 3) ?? 0;
    const price = decimal(row.price, 2);
    const factor = availableUnits(orderLines.get(row.lineId), units).get(row.unit);
    const available = pending.get(row.lineId);
    const accepted = Math.min(roundStock(good * factor), available);
    if (accepted > 0) {
      acceptedAny = true;
      pending.set(row.lineId, roundStock(available - accepted));
    }
    return {
      line_id: row.lineId, unit: row.unit, good, damaged, price,
      expiry: row.expiry || null, lot: row.lot || null,
    };
  }).filter((item) => item.good !== 0 || item.damaged !== 0);
  const nextStatus = acceptedAny
    ? [...pending.values()].some((qty) => qty > 0) ? 'Diterima sebagian' : 'Diterima lengkap'
    : purchase.status === 'sebagian' ? 'Diterima sebagian' : 'Belum diterima';

  async function confirm() {
    if (submitting.current) return;
    if (items.some((item) => !Number.isFinite(item.good) || !Number.isFinite(item.damaged)
      || (item.price !== null && !Number.isFinite(item.price)))) {
      toast('Periksa jumlah dan harga. Pakai maksimal 3 desimal untuk jumlah dan 2 untuk harga.');
      return;
    }
    if (!items.length || items.length > 100) {
      toast('Isi jumlah barang baik atau rusak untuk 1–100 baris penerimaan.');
      return;
    }
    submitting.current = true;
    setSaving(true);
    try {
      try { sessionStorage.setItem(storageKey, JSON.stringify(draft)); } catch { /* Tetap gunakan ID yang sama di formulir. */ }
      const { data, error } = await supabase.rpc('purchase_receive_matched', { p_purchase: purchase.id, p_receipt: draft.id, p_lines: items });
      if (error) throw error;
      try { sessionStorage.removeItem(storageKey); } catch { /* Penerimaan sudah tersimpan. */ }
      toast(data?.duplicate ? 'Penerimaan ini sudah tersimpan. Periksa riwayat penerimaan.' : 'Penerimaan tersimpan');
      onSaved();
    } catch (error) {
      toast(errMsg(error));
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }

  return <Sheet title="Penerimaan Pembelian" subtitle={purchase.number} icon="/grosir"
    onClose={() => { if (!submitting.current) onClose(); }}
    footer={<div className={styles.receiptFooter}>
      <span className="small" role="status">Status setelah konfirmasi <b>{nextStatus}</b></span>
      <button type="button" className="cta" onClick={confirm} disabled={saving || !items.length}>
        {saving ? 'Menyimpan…' : 'Konfirmasi Penerimaan'}
      </button>
    </div>}>
    <div className={styles.receiptSummary}>
      <div className="row between"><b>{supplier || 'Tanpa supplier'}</b>{status}</div>
      <span className="small muted">{metadata}</span>
      <div className="row between small"><span>Nilai pesanan</span><b>{receiptPrice.format(purchase.order_total)}</b></div>
      <div className="row between small"><span>Sudah diterima</span><b>{receiptPrice.format(purchase.total)}</b></div>
    </div>
    <label className={styles.receiptMatch}>
      <input type="checkbox" checked={Boolean(matching)} disabled={saving || !openLines.length}
        onChange={(event) => toggleMatching(event.target.checked)} />
      <span><b>Sudah Cocok Semua</b><small>Isi sisa jumlah, satuan, dan harga sesuai pesanan.</small></span>
    </label>
    <div className="row">
      {!saving && <ScanButton label="Pindai barcode" codes="product" onCode={scan} />}
      {exportAction}
    </div>
    <h3 className={styles.receiptHeading}>Produk dalam Pesanan ({lines.length})</h3>
    <div className={styles.receiptList}>{lines.map((line) => {
      const lineRows = grouped.get(line.id) || [emptyRow(line)];
      const remaining = remainingStock(line);
      const baseUnit = line.products?.base_unit || 'satuan stok';
      const options = availableUnits(line, units);
      const hasDraft = grouped.has(line.id);
      const enteredRows = lineRows.filter((row) => decimal(row.good, 3) > 0 || decimal(row.damaged, 3) > 0);
      return <article className={styles.receiptProduct} key={line.id}>
        <div className="row between"><b>{line.name}</b><b className="small">{receiptPrice.format(orderPrice(line))} / {line.unit}</b></div>
        <span className="small muted">Dipesan {angka(line.qty)} {line.unit} · Sudah diterima {angka(line.qty_received)} {line.unit}</span>
        <span className="small">{remaining > 0
          ? `Sisa ${angka(remainingQty(line))} ${line.unit}${line.unit === baseUnit ? '' : ` (${angka(remaining)} ${baseUnit})`}`
          : 'Sudah diterima lengkap'}</span>
        <details ref={(element) => {
          if (element) disclosures.current.set(line.id, element);
          else disclosures.current.delete(line.id);
        }}>
          <summary className={styles.receiptAdjust}>Sesuaikan produk</summary>
          {lineRows.map((row, index) => {
            const expected = orderPrice(line) * options.get(row.unit) / Number(line.unit_qty);
            const enteredPrice = decimal(row.price, 2);
            const difference = Number.isFinite(enteredPrice) ? Math.round(enteredPrice * 100) - Math.round(expected * 100) : 0;
            return <div className={styles.receiptFields} key={row.id}>
              <Field label="Satuan datang"><select disabled={saving} value={row.unit} onChange={(e) => edit(row, { unit: e.target.value, price: '' })}>
                {[...options.keys()].map((unit) => <option key={unit}>{unit}</option>)}
              </select></Field>
              <Field label="Jumlah baik"><input disabled={saving} inputMode="decimal" value={row.good} placeholder="0" onChange={(e) => edit(row, { good: e.target.value })} /></Field>
              <Field label="Jumlah rusak"><input disabled={saving} inputMode="decimal" value={row.damaged} placeholder="0" onChange={(e) => edit(row, { damaged: e.target.value })} /></Field>
              <Field label={`Harga datang per ${row.unit}`}><input disabled={saving} inputMode="decimal" value={row.price} placeholder={receiptPrice.format(expected)} onChange={(e) => edit(row, { price: e.target.value })} /></Field>
              {difference !== 0 && <span className="small">Selisih harga {receiptPrice.format(difference / 100)} per {row.unit}</span>}
              {line.products?.track_expiry && <>
                <Field label="Tanggal kedaluwarsa"><input disabled={saving} type="date" value={row.expiry} onChange={(e) => edit(row, { expiry: e.target.value })} /></Field>
                <Field label="No. batch (opsional)"><input disabled={saving} maxLength={40} value={row.lot} onChange={(e) => edit(row, { lot: e.target.value })} /></Field>
              </>}
              {index > 0 && <button type="button" className="sm ghost" disabled={saving} onClick={() => setDraft((previous) => ({
                ...previous, rows: previous.rows.filter((item) => item.id !== row.id),
              }))}>Hapus rincian</button>}
            </div>;
          })}
          <div className="small muted">Masuk stok {angka(roundStock(remaining - pending.get(line.id)))} {baseUnit} · Sisa setelah konfirmasi {angka(pending.get(line.id))} {baseUnit}</div>
          <button type="button" className="sm ghost" disabled={saving || rows.length >= 100} onClick={() => {
            setDraft((previous) => ({
              ...previous, matching: false,
              rows: [...previous.rows, ...(!hasDraft ? lineRows : []), emptyRow(line, line.unit, uid())],
            }));
          }}>Tambah rincian barang datang</button>
        </details>
        {enteredRows.map((row) => {
          const price = decimal(row.price, 2) ?? orderPrice(line) * options.get(row.unit) / Number(line.unit_qty);
          return <span key={row.id} className="small">
            {row.good || 0} {row.unit} baik{decimal(row.damaged, 3) > 0 ? ` · ${row.damaged} rusak` : ''}
            {Number.isFinite(price) ? ` · ${receiptPrice.format(price)} / ${row.unit}` : ''}
          </span>;
        })}
      </article>;
    })}</div>
    {children}
    <button type="button" className="ghost" disabled={saving} onClick={onCancel}>Kembali ke pesanan</button>
  </Sheet>;
}

const receiptPrice = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 2, minimumFractionDigits: 0 });

export function ReceiptHistory({ receipts }) {
  if (!receipts.length) return null;
  return <div className="stack">
    <span className="label">Riwayat penerimaan</span>
    {receipts.map((receipt) => <details className="notice" key={receipt.id}>
      <summary>{tglTs(receipt.created_at)} · {new Date(receipt.created_at).toLocaleTimeString('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit' })} WIB · {receipt.lines.length} baris</summary>
      <ul>{receipt.lines.map((line, index) => <li key={index}>
        <b>{line.name}</b>{' · '}{angka(line.good)} {line.unit} baik
        {line.damaged > 0 && ` · Rusak ${angka(line.damaged)} ${line.unit} (${angka(line.damaged_base)} ${line.stock_unit})`}
        {' · Masuk stok '}{angka(line.accepted_base)} {line.stock_unit}
        {line.excess_base > 0 && ` · Berlebih ${angka(line.excess_base)} ${line.stock_unit}`}
        {' · Belum Diterima '}{angka(line.remaining_base)} {line.stock_unit}
        {Number(line.price_difference) !== 0 && <div>Selisih harga {receiptPrice.format(line.price_difference)} per {line.unit} · Pesanan {receiptPrice.format(line.expected_price)} · Datang {receiptPrice.format(line.received_price)}</div>}
        {(line.expiry || line.lot) && <div>{line.expiry ? `Kedaluwarsa ${line.expiry}` : ''}{line.expiry && line.lot ? ' · ' : ''}{line.lot ? `Batch ${line.lot}` : ''}</div>}
      </li>)}</ul>
    </details>)}
  </div>;
}
