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
