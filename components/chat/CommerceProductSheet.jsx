'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Sheet } from '@/components/ui';
import NavIcon from '@/components/NavIcon';
import { supabase } from '@/lib/supabase';
import { angka, rp, errMsg } from '@/lib/format';
import { mediaUrl } from '@/lib/media';
import styles from './chat.module.css';

export default function CommerceProductSheet({ card, convId, busy, orders = [], onClose, onDraft, onShare }) {
  const [result, setResult] = useState(null);
  const [retry, setRetry] = useState(0);
  const [chooseOrder, setChooseOrder] = useState(false);
  const id = card.product_id;
  const [unitName, setUnitName] = useState(card.unit);
  useEffect(() => {
    let live = true;
    if (!id) return;
    const controller = new AbortController();
    supabase.rpc('cx_commerce_product', { p_conv: convId, p_product: id }).abortSignal(controller.signal)
      .then(({ data, error }) => { if (live) setResult({ product: data, error: error ? errMsg(error) : '' }); })
      .catch((error) => { if (live) setResult({ error: errMsg(error) }); });
    return () => { live = false; controller.abort(); };
  }, [convId, id, retry]);

  const product = result?.product;
  const units = product?.units || [];
  const unit = units.find((item) => item.name === unitName) || units[0];
  const photo = mediaUrl(product?.photo || card.photo);
  const line = unit && { id: product.id, name: product.name, unit: unit.name, price: unit.price };
  const canDraft = line && Number(unit.price) > 0 && product.can_order;
  const canShare = line && product.can_share;
  return <Sheet title={product?.name || card.name || 'Detail produk'} icon="/barang" onClose={onClose}
    footer={product && <div className={styles.commerceFooter}>
      <button type="button" className="primary" disabled={!canDraft || busy} onClick={() => orders.length ? setChooseOrder(true) : onDraft('add', line)}>
        <NavIcon name="cart" size={18} /> Tambah ke Pesanan
      </button>
      <button type="button" disabled={!canShare || busy} onClick={() => onShare(line)}>
        <NavIcon name="share" size={18} /> Bagikan Produk
      </button>
    </div>}>
    <div className={styles.commerce}>
      <div className={styles.commerceHero}>
        <span className={styles.commercePhoto}>{photo ? <img src={photo} alt="" /> : <NavIcon name="/barang" size={28} />}</span>
        <div>
          {product?.stock != null && <small className={styles.commerceStock}>Stok tersedia {angka(Math.max(0, Number(product.stock)))} {product.base_unit}</small>}
          {!product && card.price != null && <small>Harga pada kartu {rp(card.price)} / {card.unit}</small>}
        </div>
      </div>
      {result?.error ? <div role="alert" className="notice bad">
        {result.error} <button type="button" onClick={() => { setResult(null); setRetry((n) => n + 1); }}>Coba lagi</button>
      </div> : id && !result ? <span role="status">Memuat produk…</span>
        : !product ? <p>Produk tidak tersedia di katalog aktif.</p> : <>
          <div role="group" aria-label="Harga dan satuan" className={styles.commercePrices}>
            {units.map((item) => <button key={item.name} type="button" aria-pressed={unit === item} onClick={() => setUnitName(item.name)}>
              <span>{item.name}</span><b>{Number(item.price) > 0 ? rp(item.price) : 'Harga belum diisi'}</b>
              {Number(item.qty) !== 1 && <small>Isi {angka(item.qty)} {product.base_unit}</small>}
            </button>)}
          </div>
          {chooseOrder && canDraft && <section className={styles.commerceActions} aria-label="Tujuan pesanan">
            <button type="button" onClick={() => onDraft('add', line)}><NavIcon name="cart" size={20} /> Tambahkan ke draf pesanan</button>
            {orders.map((order) => <Link key={order.id}
              href={'/grosir?' + new URLSearchParams({ pesanan: order.id, tambah: product.id, satuan: unit.name, chat: convId })}>
              <NavIcon name="/grosir" size={20} /> <span><b>{order.number}</b><small>Tinjau dan simpan tambahan di pesanan ini</small></span>
            </Link>)}
          </section>}
          {!product.can_order && <span className="small muted">Pesanan dan penawaran memerlukan pelanggan tertaut serta akses Penawaran &amp; Pesanan.</span>}
          <div className={styles.commerceActions}>
            <button type="button" disabled={!canDraft || busy} onClick={() => onDraft('order', line)}>
              <NavIcon name="cart" size={20} /> <span><b>Buat Pesanan</b><small>Siapkan pesanan untuk pelanggan ini</small></span>
            </button>
            <button type="button" disabled={!canDraft || busy} onClick={() => onDraft('quote', line)}>
              <NavIcon name="/promo" size={20} /> <span><b>Ajukan Penawaran</b><small>Kirim penawaran ke percakapan ini</small></span>
            </button>
            {product.can_stock && <>
              <Link href={'/barang?produk=' + encodeURIComponent(id)}><NavIcon name="/barang" size={20} /> Detail Produk</Link>
              <Link href={'/barang?stok=' + encodeURIComponent(id)}><NavIcon name="/mutasi" size={20} /> Cek &amp; Atur Stok</Link>
            </>}
          </div>
        </>}
    </div>
  </Sheet>;
}
