// Pembaca angka isian bersama (jumlah 3 desimal, harga 2 desimal). Rumus Saran Belanja ada di lib/buyPlan.mjs.
export const stockRound = (value) => Math.round(value * 1000) / 1000;

export function readQuantity(value) {
  const text = String(value ?? '').trim().replace(',', '.');
  if (!/^\d+(\.\d{1,3})?$/.test(text)) return null;
  const number = Number(text);
  return number > 0 && number <= 9_999_999 ? number : null;
}

export function readPrice(value) {
  const text = String(value ?? '').trim().replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null;
  const number = Number(text);
  return number <= 999_999_999_999.99 ? number : null;
}
