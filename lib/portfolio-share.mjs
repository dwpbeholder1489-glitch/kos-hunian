export const PORTFOLIO = Object.freeze({
  url: 'https://dewo-prakoso.vercel.app',
  title: 'Dewo Prakoso Efendi — Portofolio',
  description: 'AI-Powered Systems Builder & Creative Technologist. Aplikasi bisnis, undangan digital, dan seri video.',
  image: '/portfolio/dewo-portfolio-og-3.jpg',
  filename: 'Dewo-Prakoso-Portofolio.jpg'
});

export const linkShareData = () => ({
  title: PORTFOLIO.title,
  text: PORTFOLIO.title + '\n' + PORTFOLIO.description,
  url: PORTFOLIO.url
});

export async function shareLink(nav) {
  if (typeof nav.share === 'function') {
    try { await nav.share(linkShareData()); return 'shared'; }
    catch (error) { if (error?.name === 'AbortError') return 'cancelled'; }
  }
  if (typeof nav.clipboard?.writeText === 'function') {
    try { await nav.clipboard.writeText(PORTFOLIO.url); return 'copied'; } catch { /* manual fallback */ }
  }
  return 'manual';
}

export async function shareImage(nav, file) {
  const data = { files: [file], text: PORTFOLIO.title + '\n' + PORTFOLIO.url };
  if (typeof nav.share !== 'function' || typeof nav.canShare !== 'function') return 'download';
  let canShare = false;
  try { canShare = nav.canShare({ files: [file] }); } catch { return 'download'; }
  if (!canShare) return 'download';
  try { await nav.share(data); return 'shared'; }
  catch (error) { return error?.name === 'AbortError' ? 'cancelled' : 'download'; }
}
