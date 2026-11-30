import { userDb } from '@/lib/serverAuth';
import { bannerContent, isBannerContext, isBannerId, isPrivateBanner, sanitizeBanner } from '@/lib/linkBanner';
import { cropCustomBanner, readCustomBanner, renderLinkBanner } from '@/lib/linkBannerServer';

const privateHeaders = { 'Cache-Control': 'private, no-store' };
const json = (data, status = 200) => Response.json(data, { status, headers: privateHeaders });

export async function GET(req) {
  const user = userDb(req);
  if (!user) return json({ error: 'Silakan masuk lagi.' }, 401);
  const params = new URL(req.url).searchParams;
  const kos = params.get('kos');
  const context = params.get('context') || 'beranda';
  if (!isBannerId(kos) || !isBannerContext(context)) return json({ error: 'Permintaan banner tidak valid.' }, 400);
  const { data, error } = await user.rpc('link_banner_preview', { p_kos: kos, p_context: context });
  if (error) return json({ error: 'Pengaturan banner gagal dimuat.' }, 502);
  if (!data) return json({ error: 'Akses pengaturan bisnis ditolak.' }, 403);
  if (params.get('asset') === '1') {
    return data.custom ? new Response(Buffer.from(data.custom, 'base64'), { headers: { ...privateHeaders, 'Content-Type': 'image/png' } })
      : json({ error: 'Banner custom belum tersedia.' }, 404);
  }
  const { custom, photos, ...settings } = data;
  if (!data.customized && isPrivateBanner(context)) {
    settings.mode = data.mode === 'photo' ? 'photo' : 'auto';
    settings.title = null;
    settings.description = null;
  }
  return json({ ...settings, hasCustom: Boolean(custom) });
}

export async function POST(req) {
  const user = userDb(req);
  if (!user) return json({ error: 'Silakan masuk lagi.' }, 401);
  if (Number(req.headers.get('content-length')) > 3_100_000) return json({ error: 'File banner maksimal 3 MB.' }, 413);
  let form, settings, crop;
  try {
    form = await req.formData();
    settings = sanitizeBanner(JSON.parse(form.get('settings')));
    if (form.has('crop')) {
      crop = JSON.parse(form.get('crop'));
      if (![crop.zoom, crop.x, crop.y].every(Number.isFinite) || crop.zoom < 1 || crop.zoom > 3 ||
          crop.x < 0 || crop.x > 1 || crop.y < 0 || crop.y > 1) throw new Error();
    }
  } catch { return json({ error: 'Pengaturan banner tidak valid.' }, 400); }
  const kos = form.get('kos');
  const action = form.get('action');
  const context = form.get('context');
  const remove = form.get('remove') === '1';
  if (!isBannerId(kos) || !['preview', 'save'].includes(action) || !isBannerContext(context)) {
    return json({ error: 'Permintaan banner tidak valid.' }, 400);
  }
  const { data, error } = await user.rpc('link_banner_preview', { p_kos: kos, p_context: context });
  if (error) return json({ error: 'Data banner gagal dimuat.' }, 502);
  if (!data) return json({ error: 'Akses pengaturan bisnis ditolak.' }, 403);
  let upload = null;
  let asset = remove ? null : data.custom;
  try {
    if (settings.mode === 'custom') {
      upload = await readCustomBanner(form.get('file'));
      asset = upload || asset;
      if (asset && crop?.zoom > 1) asset = upload = await cropCustomBanner(asset, crop);
    }
  } catch (err) { return json({ error: err.message || 'Gambar gagal diproses.' }, 400); }
  if (settings.mode === 'custom' && !asset) return json({ error: 'Unggah banner custom terlebih dahulu.' }, 400);
  const draft = { ...data, ...settings, customized: Boolean(data.customized || action === 'save' || form.get('editing') === '1' || form.get('all') === '1'), custom: asset };
  const image = await renderLinkBanner(draft, context, {
    ...privateHeaders, 'X-Banner-Preview': encodeURIComponent(JSON.stringify(bannerContent(draft, context))),
  });
  if (action === 'preview') return image;
  const rendered = await image.arrayBuffer();
  const { error: saveError } = await user.rpc('link_banner_save_context', { p_kos: kos, p_context: context,
    p_settings: settings, p_png: upload, p_all: form.get('all') === '1', p_remove: remove && !upload });
  if (saveError) return json({ error: saveError.message }, 400);
  const headers = new Headers(image.headers);
  headers.set('X-Banner-Has-Custom', asset ? '1' : '0');
  return new Response(rendered,{headers});
}
