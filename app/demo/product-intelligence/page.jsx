import Demo from '@/components/product-intelligence/Demo';

export const metadata = { title: 'Demo Product Intelligence · PRASARA', robots: { index: false, follow: false } };

export default async function Page({ searchParams }) {
  const { produk } = await searchParams;
  return <Demo initialId={produk} />;
}
