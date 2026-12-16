import { periods, shiftDay } from '@/lib/product-intelligence.mjs';

export const DEMO_END = '2025-01-31';
export const demoProducts = [
  { id: 'kopi-moka', name: 'Kopi Moka Original', sku: 'KM-MOC-001', category: 'Kopi instan', category_id: 'kopi', cost: 2450, price: 3500, stock: 240, min_stock: 100, base_unit: 'sachet', active: true, photo: '/product-intelligence/kopi-moka.webp' },
  { id: 'kopi-latte', name: 'Kopi Latte Susu', sku: 'KM-LAT-002', category: 'Kopi instan', category_id: 'kopi', cost: 2600, price: 4000, stock: 410, min_stock: 60, base_unit: 'sachet', active: true },
  { id: 'kopi-hitam', name: 'Kopi Hitam Original', sku: 'KM-BLK-003', category: 'Kopi instan', category_id: 'kopi', cost: 1700, price: 2500, stock: 320, min_stock: 80, base_unit: 'sachet', active: true },
];

const variation = [0, 5, 9, 5, 7, 12, 8, 14, 12, 19, 12, 7, 4, 11, 16, 12, 20, 25, 24, 14, 17, 21, 26, 24, 23, 27, 22, 30, 31, 34];

export function demoSnapshot(product, end, days) {
  const ranges = periods(end, days);
  const index = demoProducts.indexOf(product);
  const events = [];
  const moves = [];
  const store = [0, 0];
  const qtyOn = (serial, slot, i) => Math.max(20, 73 + Math.floor(serial * .44) + variation[(slot + 29) % 30] - i * 9);
  let stock = 190 + index * 40;
  let opening = stock;
  const totals = store.map(() => demoProducts.map(() => 0));
  const first = '2022-01-01';
  for (let date = first; date <= DEMO_END; date = shiftDay(date, 1)) {
    const serial = Math.round((Date.parse(date) - Date.parse(DEMO_END)) / 86400000);
    const slot = ((serial % 30) + 30) % 30;
    const qty = qtyOn(serial, slot, index);
    const delta = stock - qty < 100 ? 260 : 0;
    stock += delta - qty;
    if (date < ranges.previous.from) { opening = stock; continue; }
    if (date > end) continue;
    const price = product.price - (serial < -17 ? 100 : 0);
    const cost = product.cost - (serial < -12 ? 110 : 0);
    const at = date + 'T08:42:00Z';
    events.push({ id: date, receipt: date, date, at, qty, revenue: qty * price, cost: qty * cost, costKnown: true, kind: 'Penjualan', contact: slot % 4 ? 'demo-' + slot % 9 : null });
    moves.push(delta
      ? { id: 'beli-' + date, date, created_at: date + 'T09:00:00Z', kind: 'beli', delta, stock_after: stock }
      : { id: 'jual-' + date, date, created_at: at, kind: 'jual', delta: -qty, stock_after: stock });
    const window = Number(date < ranges.current.from);
    store[window] += 4280000 + (slot % 7) * 54000;
    for (const [i, other] of demoProducts.entries()) totals[window][i] += qtyOn(serial, slot, i) * (other.price - (serial < -17 ? 100 : 0));
  }
  return {
    product: { ...product, stock }, ranges, baseline: opening, events, moves,
    reports: store.map((omzet, window) => ({ omzet, produk: demoProducts.map((other, i) => ({ product_id: other.id, omzet: totals[window][i] })) })),
    prices: [{ id: 'harga-eceran', date: '2025-01-14', changed_at: '2025-01-14T03:10:00Z', kind: 'eceran', unit: product.base_unit, old_price: product.price - 100, new_price: product.price }]
      .filter((entry) => entry.date >= ranges.current.from && entry.date <= end),
    suppliers: [{ contact_id: 's1', supplier: 'Distribusi Pangan Nusantara', preferred: true, unit: 'dus', price: product.cost * 100, lead_days: 2, moq: 2 }],
  };
}
