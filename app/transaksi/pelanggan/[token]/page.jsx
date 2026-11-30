import CustomerTransaction from '../CustomerTransaction';
import { linkBannerMetadata } from '@/lib/linkBannerServer';
import { CUSTOMER_LINK_PATH, validTransactionToken } from '@/lib/transactionLinks';

export async function generateMetadata({ params }) {
  const {token} = await params;
  return linkBannerMetadata('t',validTransactionToken(token) ? token : null,'lacak',{
    fallbackTitle:'Detail transaksi', path:validTransactionToken(token) ? `${CUSTOMER_LINK_PATH}/${token}` : CUSTOMER_LINK_PATH,
  });
}

export default async function Page({ params }) {
  const {token} = await params;
  return <CustomerTransaction accessToken={token} />;
}
