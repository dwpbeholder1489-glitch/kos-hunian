import CustomerTransaction from './CustomerTransaction';
import { linkBannerMetadata } from '@/lib/linkBannerServer';

export function generateMetadata() {
  return linkBannerMetadata('t',null,'lacak',{fallbackTitle:'Detail transaksi',path:'/transaksi/pelanggan'});
}

export default function Page() {
  return <CustomerTransaction />;
}
