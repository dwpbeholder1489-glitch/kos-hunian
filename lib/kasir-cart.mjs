// Catalog prices already include outlet overrides. Quantity and unit factors are stored to 3 decimals.
export function convertedWholesalePrice(units, unit, qty, regularPrice) {
  if (!(regularPrice > 0) || !(qty > 0)) return regularPrice;
  const factor = Number(unit.qty);
  const baseQty = Math.round(qty * factor * 1000) / 1000;
  let best = regularPrice;
  for (const pack of units) {
    const size = Number(pack.qty);
    const price = Number(pack.price_wholesale);
    if (pack.product_id === unit.product_id && size > 1 && size <= baseQty && price > 0) {
      best = Math.min(best, price * factor / size);
    }
  }
  if (best === regularPrice) return regularPrice;
  const wholeRupiah = Math.round(best * qty);
  return wholeRupiah > 0 ? Math.min(regularPrice, wholeRupiah / qty) : regularPrice;
}

export function cartQuantity(value) {
  const text = value.trim();
  if (!/^(?:\d+(?:[.,]\d{0,3})?|[.,]\d{1,3})$/.test(text)) return null;
  const qty = Number(text.replace(',', '.'));
  return Number.isFinite(qty) && qty > 0 ? qty : null;
}


const UNIT_ABBREVIATIONS = new Map(Object.entries({
  renteng: 'Rtg',
  bungkus: 'Bks',
  kilogram: 'kg',
  miligram: 'mg',
  mililiter: 'mL',
  sentimeter: 'cm',
  milimeter: 'mm',
}));

export function cartUnitLabels(units) {
  // Nama satuan seperti "1 dus = 40 pcs" ditampilkan "dus" (isinya sudah tampil di baris Isi)
  const shortNames = units.map(({ name }) => name.replace(/^\s*1\s+([^=]+?)\s*=.*$/, '$1').replace(/^([a-z]+)(?=$|[\s(-])/i,
    (word) => UNIT_ABBREVIATIONS.get(word.toLowerCase()) ?? word));
  const counts = new Map();
  for (const name of shortNames) {
    const key = name.toLowerCase();
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return shortNames.map((short, index) => counts.get(short.toLowerCase()) > 1 ? units[index].name : short);
}

// Keep entered quantities editable, and use these actual sell units for the quote and sale.
// Only whole multiples of the source unit may be converted; no stock is rounded up.
export function planCashierPackages(cart, units, priceOf, maxLines = 100) {
  const byProduct = new Map();
  for (const unit of units) {
    if (!byProduct.has(unit.product_id)) byProduct.set(unit.product_id, []);
    byProduct.get(unit.product_id).push(unit);
  }
  const normalizeFactor = (n) => {
    const factor = Number(n) * 1000;
    const rounded = Math.round(factor);
    return rounded > 0 && Number.isSafeInteger(rounded) && Math.abs(factor - rounded) < 0.000001 ? rounded : 0;
  };
  const byLine = new Map();
  let spare = maxLines - cart.length;
  const lines = cart.flatMap((line) => {
    const catalog = byProduct.get(line.product_id) || [];
    const original = catalog.find((u) => u.name === line.unit);
    const factor = normalizeFactor(original?.qty);
    const qty = Number(line.qty);
    if (spare < 0 || line.auto !== true || line.serials !== undefined || !factor || factor !== normalizeFactor(line.unit_qty)
      || !Number.isSafeInteger(qty) || qty < 2 || !Number.isSafeInteger(qty * factor)) return [line];

    const packs = catalog.map((u) => ({ u, ratio: normalizeFactor(u.qty) / factor }))
      .filter(({ ratio }) => Number.isSafeInteger(ratio) && ratio > 1 && ratio <= qty)
      .sort((a, b) => b.ratio - a.ratio);
    let remaining = qty;
    const parts = [];
    const part = (unit, n, price) =>
      ({ ...line, unit: unit.name, unit_qty: Number(unit.qty), qty: n, price, packageSplit: true });
    for (let i = 0; i < packs.length && remaining > 0;) {
      const ratio = packs[i].ratio;
      const n = Math.floor(remaining / ratio);
      let best;
      do {
        const { u } = packs[i++];
        const price = n > 0 ? priceOf(u, n, original) : null;
        if (Number.isFinite(price) && price > 0 && (!best || price < best.price)) best = { u, price };
      } while (packs[i]?.ratio === ratio);
      if (!best) continue;
      parts.push(part(best.u, n, best.price));
      remaining -= n * ratio;
    }
    if (!parts.length) return [line];
    if (remaining > 0) {
      const price = priceOf(original, remaining, original);
      if (!Number.isFinite(price) || price <= 0) return [line];
      parts.push(part(original, remaining, price));
    }
    if (parts.length - 1 > spare) return [line];
    spare -= parts.length - 1;
    byLine.set(line.key, parts);
    return parts;
  });
  return { lines, byLine };
}

export const cashierCartSubtotal = (lines) =>
  lines.reduce((total, line) => total + Math.round(Number(line.qty) * Number(line.price)), 0);
