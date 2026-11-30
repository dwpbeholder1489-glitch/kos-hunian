import { linkBannerMetadata } from '@/lib/linkBannerServer';

export async function generateMetadata({ params }) {
  const {token} = await params;
  return linkBannerMetadata('k',token,'kontrak',{fallbackTitle:'Kontrak sewa',path:`/k/${encodeURIComponent(token)}`});
}

export default function KontrakLayout({ children }) { return children; }
