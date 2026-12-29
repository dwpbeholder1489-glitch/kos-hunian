// Satu permintaan baca dipakai bersama selama `ttl` milidetik (hemat kuota Supabase, audit 29 Des 2026).
// `key` = isi yang diminta (mis. bisnis + versi data); `group` = kelompok kunci — kunci lama satu kelompok
// dibuang saat kunci baru diminta, jadi data yang berubah (versi naik) langsung diambil ulang.
// Gagal/galat tidak disimpan: permintaan berikutnya mencoba lagi.
export function sharedRequest(cache, { key, group, ttl, now = Date.now() }, fetcher) {
  const hit = cache.get(key);
  if (hit && now - hit.at < ttl) return hit.promise;
  for (const k of [...cache.keys()]) if (cache.get(k).group === group) cache.delete(k);
  const promise = Promise.resolve().then(fetcher).then(({ data, error } = {}) => {
    if (error) { cache.delete(key); return { ok: false, data: null }; }
    return { ok: true, data };
  }, () => { cache.delete(key); return { ok: false, data: null }; });
  cache.set(key, { at: now, group, promise });
  return promise;
}
