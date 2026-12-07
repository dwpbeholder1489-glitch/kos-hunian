const dayMs = 24 * 60 * 60 * 1000;

export const recentProductPeriods = [
  { days: 1, label: 'Hari Ini' },
  { days: 3, label: '3 Hari' },
  { days: 7, label: '1 Minggu' },
];

export function recentProducts(products, businessDate) {
  const todayStart = Date.parse(businessDate + 'T00:00:00+07:00');
  const tomorrowStart = todayStart + dayMs;
  const oldestStart = tomorrowStart - recentProductPeriods.at(-1).days * dayMs;

  return products.flatMap((product) => {
    const created = Date.parse(product.created_at);
    if (!(created >= oldestStart && created < tomorrowStart)) return [];
    const age = Math.ceil((tomorrowStart - created) / dayMs);
    return [{ product, created, age }];
  }).sort((a, b) => b.created - a.created);
}
