'use client';

import ListThumb from '@/components/media/ListThumb';
import { rp } from '@/lib/format';
import css from './kasir-scan.module.css';

function Icon({ name }) {
  return <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    {name === 'box' ? <path d="m12 3 8 4.5v9L12 21l-8-4.5v-9Zm0 9 8-4.5m-8 4.5L4 7.5M12 12v9"/> : name === 'close' ? <path d="m6 6 12 12M18 6 6 18"/> : <path d="m9 5 7 7-7 7"/>}
  </svg>;
}

const similarityLabel = new Intl.NumberFormat('id-ID', { style:'percent', maximumFractionDigits:0 });
export default function KasirVisualChoices({ choices, thumbs, unitsFor, priceOf, onPick, onDismiss }) {
  const products = Array.isArray(choices) ? [...new Map(choices.filter(choice => choice?.product?.id).map(choice=>[choice.product.id,choice])).values()].slice(0,5) : [];
  if (!products.length) return null;
  return <section className={css.card + ' ' + css.visualChoices} aria-label="Saran produk Visual Scan">
    <header className={css.visualChoiceHead}>
      <div><h2>Apakah yang Anda maksud?</h2><p>Pilih kemasan yang sesuai. Belum ada barang yang ditambahkan.</p></div>
      {onDismiss && <button type="button" aria-label="Tutup saran hasil visual" onClick={onDismiss}><Icon name="close"/></button>}
    </header>
    <ul>{products.map(({ product, visualSimilarity }) => {
      const units = (unitsFor?.(product) || []).filter(unit => Number(priceOf?.(unit)) > 0);
      const unit = units.find(option => Number(option.qty) === 1) || units[0];
      const price = unit ? Number(priceOf?.(unit)) : null;
      return <li key={product.id}>
        <button type="button" onClick={() => onPick?.(product)}>
          <span className={css.visualChoiceThumb}>{thumbs?.[product.id] ? <ListThumb path={thumbs[product.id]} size={40} radius={8}/> : <Icon name="box"/>}</span>
          <span className={css.visualChoiceText}><strong>{product.name}</strong><small>{price > 0 ? rp(price) + ' / ' + unit.name : 'Harga satuan belum diisi'}</small>{Number.isFinite(visualSimilarity)&&<small>Kemiripan foto {similarityLabel.format(Math.min(1,Math.max(0,visualSimilarity)))}</small>}</span>
          <Icon name="next"/>
        </button>
      </li>;
    })}</ul>
  </section>;
}
