import Live from '@/components/product-intelligence/Live';

export const metadata = { title: 'Analisis Produk · PRASARA' };

export default async function Page({ params }) {
  const { id } = await params;
  return <Live id={id} />;
}
