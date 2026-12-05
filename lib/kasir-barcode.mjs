export const normalizeBarcode = (value) => String(value ?? '').trim().toLowerCase();

// UPC-A and EAN-13 with a leading zero encode the same digits.
function upcEquivalent(code) {
  if (!/^0?\d{12}$/.test(code)) return '';
  const upc = code.slice(-12);
  const checksum = [...upc].reduce((sum, digit, i) => sum + Number(digit) * (i % 2 ? 1 : 3), 0);
  if (checksum % 10 !== 0) return '';
  return code.length === 12 ? '0' + upc : upc;
}

export function lookupKasirBarcode(catalog, value) {
  const code = normalizeBarcode(value);
  if (!code) return null;
  const products = new Map(catalog.products.map((product) => [product.id, product]));
  const units = catalog.units.filter((unit) => products.has(unit.product_id));
  const findUnits = (candidate) => units.filter((unit) =>
    normalizeBarcode(unit.barcode) === candidate || unit.codes?.some((alias) => normalizeBarcode(alias) === candidate));
  const equivalent = upcEquivalent(code);
  const matches = findUnits(code);
  if (equivalent) {
    for (const unit of findUnits(equivalent)) {
      if (!matches.includes(unit)) matches.push(unit);
    }
  }
  // Legacy duplicate codes must never silently add a product based on catalog order.
  if (matches.length > 1) return { reason: 'duplikat' };
  if (matches.length === 1) return { product: products.get(matches[0].product_id), unit: matches[0] };

  const sku = catalog.products.filter((product) => normalizeBarcode(product.sku) === code);
  if (sku.length > 1) return { reason: 'duplikat' };
  return sku.length ? { product: sku[0], unit: null } : null;
}

// A camera keeps reporting the same physical label while it sits in the frame.
// Allow it again after enough actually decoded empty frames, or immediately after a different code.
export function createCameraBarcodeGate({ clearMs = 1500, clearFrames = 5 } = {}) {
  let lastCode = '';
  let missingSince = 0;
  let misses = 0;
  return (value, time = performance.now()) => {
    const code = normalizeBarcode(value);
    if (!code) {
      if (misses++ === 0) missingSince = time;
      if (misses >= clearFrames && time - missingSince >= clearMs) lastCode = '';
      return false;
    }
    misses = 0;
    if (lastCode && (code === lastCode || upcEquivalent(code) === lastCode)) return false;
    lastCode = code;
    return true;
  };
}
