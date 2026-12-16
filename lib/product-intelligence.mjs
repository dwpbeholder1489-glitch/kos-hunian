export const number = (value) => Number(value) || 0;
const round = (value) => Math.round(value * 100) / 100;
export const dateKey = (value) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jakarta', dateStyle: 'short' }).format(new Date(value));
export const shiftDay = (day, offset) => new Date(Date.parse(day) + offset * 86400000).toISOString().slice(0, 10);
export const pctChange = (value, previous) => value != null && previous > 0 ? (value - previous) / previous * 100 : null;
export const percentage = (value, total) => value != null && total > 0 ? value / total * 100 : null;

export function periods(end, days) {
  return {
    current: { from: shiftDay(end, 1 - days), to: end, days },
    previous: { from: shiftDay(end, 1 - days * 2), to: shiftDay(end, -days), days },
  };
}

export function saleEvent(row, returned = false) {
  const header = returned ? row.ret : row.sale;
  const qty = number(row.qty) * number(row.unit_qty);
  const allocation = number(header.subtotal) > 0 ? number(header.total) / number(header.subtotal) : 1;
  // Refunds are tax-inclusive. Reverse the original line's tax in proportion to quantity.
  const refundTax = returned && number(row.original?.qty) > 0
    ? Math.min(number(row.amount), number(row.qty) / number(row.original.qty) * number(row.original.tax_amount))
    : 0;
  const revenue = returned ? refundTax - number(row.amount) : number(row.line_total) * allocation - number(row.tax_amount);
  return {
    id: row.id, date: returned ? header.return_date : header.sale_date, at: returned ? header.created_at : header.sold_at,
    kind: returned ? 'Retur' : 'Penjualan', qty: returned ? -qty : qty, revenue,
    cost: qty * number(row.cost) * (returned ? -1 : 1), costKnown: number(row.cost) > 0,
    contact: returned ? null : header.contact_id, receipt: returned ? header.sale_id : header.id,
  };
}

export function summarize(data, range, storeRevenue) {
  const days = Array.from({ length: range.days }, (_, index) => ({
    date: shiftDay(range.from, index), revenue: 0, cost: 0, qty: 0, sold: 0, grossSales: 0,
    soldCost: 0, count: 0, missingCost: false, stock: null,
  }));
  const byDate = new Map(days.map((day) => [day.date, day]));
  const buyers = new Map();
  for (const event of data.events) {
    const day = byDate.get(event.date);
    if (!day) continue;
    day.revenue += event.revenue;
    day.cost += event.cost;
    day.qty += event.qty;
    day.count++;
    day.missingCost ||= !event.costKnown;
    if (event.qty <= 0) continue;
    day.sold += event.qty;
    day.grossSales += event.revenue;
    day.soldCost += event.cost;
    const buyer = buyers.get(event.contact ?? null) ?? { receipts: new Set(), qty: 0 };
    buyer.receipts.add(event.receipt);
    buyer.qty += event.qty;
    buyers.set(event.contact ?? null, buyer);
  }

  let stock = data.baseline == null ? null : number(data.baseline);
  const moves = new Map();
  for (const move of data.moves) moves.set(move.date, number(move.stock_after));
  let trailingRevenue = 0;
  for (const [index, day] of days.entries()) {
    if (moves.has(day.date)) stock = moves.get(day.date);
    day.stock = data.product.is_kit ? null : stock;
    day.profit = day.missingCost ? null : round(day.revenue - day.cost);
    day.price = day.sold > 0 ? round(day.grossSales / day.sold) : null;
    day.unitCost = day.sold > 0 && !day.missingCost ? round(day.soldCost / day.sold) : null;
    trailingRevenue += day.revenue - (days[index - 7]?.revenue ?? 0);
    day.average = trailingRevenue / Math.min(7, index + 1);
  }
  const sum = (field) => days.reduce((total, day) => total + day[field], 0);
  const revenue = round(sum('revenue'));
  const missingCost = days.some((day) => day.missingCost);
  const profit = missingCost ? null : round(revenue - sum('cost'));
  const avgStock = days.every((day) => day.stock != null && day.stock >= 0) ? sum('stock') / days.length : null;
  const qty = round(sum('qty'));
  return {
    days, revenue, profit, qty, missingCost, buyers, sold: sum('sold'), count: sum('count'),
    margin: percentage(profit, revenue), share: percentage(revenue, storeRevenue),
    turnover: qty >= 0 && avgStock > 0 ? qty / avgStock : null,
  };
}

export function healthOf(product, current, previous, duration, thresholds) {
  const stock = product.is_kit ? null : number(product.stock);
  const growth = pctChange(current.qty, previous.qty);
  const marginChange = current.margin != null && previous.margin != null ? current.margin - previous.margin : null;
  const coverage = stock != null && current.sold > 0 ? Math.max(0, stock) / (current.sold / duration) : null;
  const lowStock = stock != null && (stock <= 0 || stock <= thresholds.stock || (coverage != null && coverage <= 3));
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const score = !product.active || stock == null || current.margin == null || current.sold <= 0 ? null : Math.round(
    clamp(current.margin / Math.max(thresholds.margin, 1) * 40, 0, 40) +
    (stock <= 0 ? 0 : lowStock ? 15 : 40) +
    (growth == null ? 10 : clamp(10 + growth / 2, 0, 20))
  );
  return { score, growth, marginChange, coverage, lowStock, label: score == null ? 'Belum dinilai' : score >= 75 ? 'Sehat' : score >= 50 ? 'Perlu perhatian' : 'Berisiko' };
}
