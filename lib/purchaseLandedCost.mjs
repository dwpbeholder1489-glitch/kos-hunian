// Split values in rupiah cents using largest remainders; ties keep input order.
function split(total, weights, sum) {
  const ranked = weights.map((weight, i) => ({
    i, amount: total * weight / sum, remainder: total * weight % sum,
  })).sort((a, b) => a.remainder === b.remainder ? a.i - b.i : a.remainder > b.remainder ? -1 : 1);
  let left = total - ranked.reduce((a, row) => a + row.amount, 0n);
  const out = weights.map(() => 0n);
  for (const row of ranked) {
    out[row.i] = row.amount + (left > 0n ? 1n : 0n);
    if (left > 0n) left--;
  }
  return out;
}
const MAX = 99_999_999_999_999n; // numeric(14,2): amounts in cents
const SCALE = 10n ** 16n;
const decimal = (units) => `${units / SCALE}.${String(units % SCALE).padStart(16, '0')}`;

export function allocatePurchaseCosts(lines, discount, freight) {
  const error = (message) => ({ error: message });
  if (![discount, freight].every(x => Number.isSafeInteger(x) && x >= 0)) return error('Isi diskon dan ongkir dalam rupiah yang valid.');
  if (!discount && !freight) return null;
  const valid = lines.every(({ quantity, price }) =>
    Number.isSafeInteger(Math.round(quantity * 1000)) && quantity > 0 &&
    Math.abs(quantity * 1000 - Math.round(quantity * 1000)) < 0.0001 &&
    Number.isSafeInteger(price) && price >= 0);
  if (!valid) return error('Periksa harga dan jumlah barang. Alokasi mendukung maksimal tiga angka desimal untuk jumlah.');
  const quantities = lines.map(({ quantity }) => BigInt(Math.round(quantity * 1000)));
  if (quantities.some(q => q <= 0n || q > MAX)) return error('Jumlah barang di luar batas yang dapat dicatat.');
  const weights = lines.map(({ price }, i) => (BigInt(price) * quantities[i] + 5n) / 10n);
  const sum = weights.reduce((a, b) => a + b, 0n);
  const d = BigInt(discount) * 100n;
  const f = BigInt(freight) * 100n;
  const final = sum - d + f;
  if (sum === 0n) return error('Perlu subtotal barang di atas nol untuk membagi diskon dan ongkir.');
  if (d > sum) return error('Diskon nota tidak boleh melebihi subtotal barang.');
  if (final <= 0n) return error('Total belanja setelah diskon dan ongkir harus lebih dari nol.');
  if (sum > MAX || final > MAX) return error('Total belanja melebihi batas yang dapat dicatat.');
  const ds = split(d, weights, sum);
  const fs = split(f, weights, sum);
  const amounts = weights.map((gross, i) => {
    const cents = gross - ds[i] + fs[i];
    // cents / (qty mills) -> rupiah per purchase unit, sent as a decimal string.
    const scaled = (cents * 10n * SCALE + quantities[i] / 2n) / quantities[i];
    if (scaled >= (10n ** 12n) * SCALE) return null;
    return { discount: Number(ds[i]) / 100, freight: Number(fs[i]) / 100, total: Number(cents) / 100, price: decimal(scaled) };
  });
  if (amounts.some(x => x === null)) return error('Harga efektif per satuan melebihi batas yang dapat dicatat.');
  return { subtotal: Number(sum) / 100, total: Number(final) / 100, lines: amounts };
}

export function previewPurchaseCosts(lines) {
  const byProduct = new Map();
  for (const line of lines) {
    const { id, stock, cost, unit, factor, quantity, price } = line;
    const incoming = Math.round(quantity * factor * 1000) / 1000;
    if (!(incoming > 0 && factor > 0) || !Number.isFinite(Number(price)) || Number(price) < 0) continue;
    const previous = byProduct.get(id) || { id, unit, stock: Number(stock), firstCost: Number(cost), cost: Number(cost), incoming: 0 };
    const unitCost = Number(price) / factor;
    const blended = previous.stock > 0
      ? (previous.stock * previous.cost + incoming * unitCost) / (previous.stock + incoming)
      : unitCost;
    byProduct.set(id, { ...previous, stock: previous.stock + incoming, incoming: previous.incoming + incoming, cost: Math.round(blended * 100) / 100 });
  }
  return [...byProduct.values()];
}
