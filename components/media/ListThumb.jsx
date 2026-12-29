'use client';
// Foto kecil di daftar (Barang, Kasir, Kamar, Layanan/Menu, Pesanan). Satu panggilan per daftar (media_thumbs).
// Tidak ada foto → tidak menampilkan apa-apa (daftar tetap ringkas); gagal muat → disembunyikan.
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { mediaEpoch, mediaUrl } from '@/lib/media';
import { sharedRequest } from '@/lib/shared-request.mjs';

// Peta foto dipakai bersama 5 menit per bisnis + jenis daftar: membuka ulang Barang/Kasir tidak mengunduh ulang peta
// (±68 KB untuk ±700 foto produk). `ver` berubah atau foto diunggah/dihapus di HP ini → langsung diambil ulang.
const thumbCache = new Map();

export function useThumbs(kosId, entity, ver) {
  const [map, setMap] = useState({});
  useEffect(() => {
    if (!kosId) return;
    let live = true;
    const group = kosId + ':' + entity;
    sharedRequest(thumbCache, { key: group + ':' + ver + ':' + mediaEpoch(), group, ttl: 5 * 60000 },
      () => supabase.rpc('media_thumbs', { p_kos: kosId, p_entity: entity }))
      .then((r) => { if (live) setMap(r.ok ? r.data || {} : {}); });
    return () => { live = false; };
  }, [kosId, entity, ver]);
  return map;
}

export default function ListThumb({ path, size = 44, radius = 8, style }) {
  const [bad, setBad] = useState(false);
  const url = mediaUrl(path);
  if (!url || bad) return null;
  return <img className="listthumb" src={url} alt="" loading="lazy" decoding="async" onError={() => setBad(true)}
    style={{ width: size, height: size, borderRadius: radius, ...style }} />;
}
