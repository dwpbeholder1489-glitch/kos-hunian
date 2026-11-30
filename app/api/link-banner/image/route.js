import { isBannerContext, isBannerId } from '@/lib/linkBanner';
import { genericBanner, getLinkBanner, readPortalTicket, renderLinkBanner } from '@/lib/linkBannerServer';

export async function GET(req) {
  const query = new URL(req.url).searchParams;
  let context = query.get('context');
  const item = query.get('item');
  const portal = query.get('portal');
  const [source, key] = portal ? readPortalTicket(portal) : ['b', query.get('slug')];
  const headers = { 'Cache-Control': portal ? 'private, no-store' : 'public, max-age=300, s-maxage=300', 'X-Robots-Tag': 'noindex', 'Referrer-Policy': 'no-referrer' };
  if (query.get('generic') === '1' && isBannerContext(context)) return renderLinkBanner(genericBanner,context,headers);
  if (!isBannerContext(context) || (source === 'b' ? !/^[a-z0-9-]{1,64}$/.test(key || '') : !['c', 'p', 't', 'k'].includes(source)) ||
      (item && !isBannerId(item))) {
    return new Response(null, { status: 404, headers });
  }
  const data = await getLinkBanner(source, key, context, item);
  if (!data) return new Response(null, { status: 404, headers });
  context = data.context || context;
  return renderLinkBanner(data, context, headers);
}
