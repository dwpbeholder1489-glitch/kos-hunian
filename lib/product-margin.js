export function productPrice(value) {
  const text = String(value ?? '').trim().toLowerCase();
  const multiplier = /(jt|juta)$/.test(text) ? 1e6 : /(rb|ribu|k)$/.test(text) ? 1e3 : 1;
  if (!text) return 0;
  const numeric = text.replace(/^rp\s*/, '').replace(/\s*(jt|juta|rb|ribu|k)$/, '');
  if (!/^-?(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(numeric)) return NaN;
  const amount = Number(numeric.replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(amount) ? Math.round(amount * multiplier * 100) / 100 : NaN;
}

export function marginTarget(value) {
  const text = String(value ?? '').trim().replace(',', '.');
  if (!/^\d+(?:\.\d{1,2})?$/.test(text)) return null;
  const number = Number(text);
  return number >= 0 && number < 100 ? number : null;
}

export function packageMargin(cost, price, target) {
  if (!(cost > 0)) return { status: 'unknown', gross: null, margin: null, suggested: null };
  const suggested = target == null ? null : Math.ceil(cost / (1 - target / 100) - 1e-9);
  if (!(price > 0)) return { status: 'unknown', gross: null, margin: null, suggested };
  const gross = price - cost;
  const margin = 100 * gross / price;
  const status = gross < -1e-9 ? 'loss' : target == null ? 'unknown' : margin + 1e-9 < target ? 'low' : 'target';
  return { status, gross, margin, suggested };
}
