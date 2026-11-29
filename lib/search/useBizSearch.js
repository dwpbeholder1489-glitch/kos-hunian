'use client';
// Hook pencarian terpadu: analisis lokal seketika + data bisnis dari server (biz_search) dengan jeda 300 md.
// Dipakai topbar, halaman /pencarian, dan Modul Bisnis — SATU mesin (lib/search/engine.js).
import { useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { today, errMsg } from '@/lib/format';
import { analyze, searchFeatures, searchHelp, searchActions, relatedFor, intentLinks, alternativesFor } from './engine';

// ---------- riwayat pencarian (per akun × bisnis, di perangkat ini) ----------
const HKEY = (uid, kos) => `prasara-cari-${uid || 'anon'}-${kos || '-'}`;
export function readHistory(uid, kos) {
  try { const v = JSON.parse(localStorage.getItem(HKEY(uid, kos)) || '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, 8) : []; } catch { return []; }
}
export function pushHistory(uid, kos, text) {
  const t = String(text || '').trim().replace(/\s+/g, ' ').slice(0, 80);
  if (t.length < 2) return readHistory(uid, kos);
  const next = [t, ...readHistory(uid, kos).filter((x) => x.toLowerCase() !== t.toLowerCase())].slice(0, 8);
  try { localStorage.setItem(HKEY(uid, kos), JSON.stringify(next)); } catch { /* mode privat: abaikan */ }
  return next;
}
export function clearHistory(uid, kos) { try { localStorage.removeItem(HKEY(uid, kos)); } catch { /* abaikan */ } return []; }

const cache = new Map();   // kunci kueri → hasil server (berumur 60 detik, per sesi halaman)

export function useBizSearch(text, kos, kosId, { limit = 6, wait = 300, server = true } = {}) {
  const td = today();
  const a = useMemo(() => (kos && text.trim() ? analyze(text, kos, { today: td }) : null), [text, kos, td]);
  const local = useMemo(() => {
    if (!a || !kos) return null;
    const pages = [];
    const seen = new Set();
    for (const it of a.intents) for (const [href, title, sub, icon] of intentLinks(it, a, kos).pages) if (!seen.has(href)) { seen.add(href); pages.push({ href, title, sub, icon, kind: 'fitur', fromIntent: true }); }
    for (const f of searchFeatures(a, kos)) if (!seen.has(f.href)) { seen.add(f.href); pages.push(f); }
    return { pages, help: searchHelp(a, kos), actions: searchActions(a, kos), related: relatedFor(a, kos), alt: alternativesFor(a, kos) };
  }, [a, kos]);
  const codes = useMemo(() => [...new Set((a?.intents || []).map((i) => i.server).filter(Boolean))], [a]);
  const key = a && kosId ? JSON.stringify([kosId, a.terms, codes, a.period?.from, a.period?.to, limit]) : null;
  const [res, setRes] = useState({ key: null, data: null, error: null });
  const seq = useRef(0);
  useEffect(() => {
    if (!server || !key) return;
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < 60000) { setRes({ key, data: hit.data, error: null }); return; }
    if (!(a.terms.length >= 2 || codes.length)) { setRes({ key, data: { entities: [], summaries: {}, locked: [] }, error: null }); return; }
    const my = ++seq.current;
    const t = setTimeout(async () => {
      const { data, error } = await supabase.rpc('biz_search', {
        p_kos: kosId, p_q: a.terms, p_intents: codes, p_from: a.period?.from || null, p_to: a.period?.to || null,
        p_cmp_from: a.period?.cmp_from || null, p_cmp_to: a.period?.cmp_to || null, p_limit: limit,
      });
      if (my !== seq.current) return;
      if (error) { setRes({ key, data: null, error: errMsg(error) }); return; }
      cache.set(key, { at: Date.now(), data });
      setRes({ key, data, error: null });
    }, wait);
    return () => clearTimeout(t);
  }, [key, server]);   // eslint-disable-line react-hooks/exhaustive-deps
  const fresh = res.key === key;
  return { a, local, data: fresh ? res.data : null, error: fresh ? res.error : null, loading: !!key && server && !fresh };
}
