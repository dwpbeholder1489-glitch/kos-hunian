// Explicitly opted in for direct-to-catalog receipt footers.
const catalogWorkspaces = new Set(['5bd4ae9c-7a49-48f8-a786-6336939a42b7']);
export function receiptStoreUrl(origin, workspaceId, page) {
  if (!page?.live || !page.slug) return '';
  const url = new URL('/b/' + encodeURIComponent(page.slug), origin);
  if (catalogWorkspaces.has(workspaceId)) url.searchParams.set('tampilan', 'katalog');
  return url.href;
}
export function receiptStoreCopy(url) {
  const catalog = new URLSearchParams(url?.split('?')[1]?.split('#')[0]).get('tampilan') === 'katalog';
  const destination = catalog ? 'katalog toko.' : 'portal bisnis toko.';
  return { title: catalog ? 'Belanja Lagi' : 'Portal Bisnis',
    hint: 'Pindai kode QR untuk membuka ' + destination,
    pdfHint: ['Pindai kode QR untuk membuka', destination] };
}
