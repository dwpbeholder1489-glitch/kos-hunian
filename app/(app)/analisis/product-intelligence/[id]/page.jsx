import Live from '@/components/product-intelligence/Live';
import { reportPeriod } from '@/components/product-intelligence/report.mjs';
import { today } from '@/lib/format';

export const metadata = { title: 'Analisis Produk · PRASARA' };

export default async function Page({ params, searchParams }) {
  const { id } = await params;
  const period = reportPeriod(await searchParams, today());
  return <Live key={id + ':' + period.end + ':' + period.days} id={id} initialPeriod={period} />;
}
