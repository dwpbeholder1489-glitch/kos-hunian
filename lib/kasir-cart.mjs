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
