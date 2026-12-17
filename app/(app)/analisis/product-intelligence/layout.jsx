import { CatalogProvider } from '@/components/product-intelligence/CatalogProvider';

export default function Layout({ children }) {
  return <CatalogProvider>{children}</CatalogProvider>;
}
