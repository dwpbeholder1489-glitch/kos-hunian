'use client';
import { useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { toast } from '@/components/ui';
import { errMsg } from '@/lib/format';
import { download } from '@/lib/zip';

export function useKuotaEkspor(kosId) {
  const [quota, setQuota] = useState(null);
  const [sibuk, setSibuk] = useState(false);
  const inFlight = useRef(false);
  const q = quota?.kosId === kosId ? quota.data : null;
  const muat = () => supabase.rpc('export_quota', { p_kos: kosId }).then(({ data, error }) => {
    if (!error) setQuota({ kosId, data });
  });
  useEffect(() => { if (kosId) muat(); }, [kosId]);

  const habis = q?.allowed === false;
  const jalankan = async (jenis, fn) => {
    if (!kosId || inFlight.current) return;
    if (habis) { toast(q.message || 'Kuota ekspor bulan ini sudah habis.'); return; }
    inFlight.current = true;
    setSibuk(true);
    try {
      const { data, error } = await supabase.rpc('export_take', { p_kos: kosId, p_kind: jenis });
      if (error) { toast(errMsg(error)); await muat(); return; }
      if (data?.limit != null) {
        const allowed = data.used < data.limit;
        setQuota({ kosId, data: { ...data, allowed } });
        if (!allowed) toast(`Ini ekspor terakhir bulan ini (${data.used} dari ${data.limit}).`);
      }
      await fn();
    } catch (error) { toast(errMsg(error)); }
    finally { inFlight.current = false; setSibuk(false); }
  };
  const info = q?.limit > 0 ? `Ekspor bulan ini: ${q.used} dari ${q.limit}` : null;
  return { q, habis, sibuk, info, jalankan, muat };
}

export function downloadCsv(name, rows) {
  const cell = (value) => {
    let text = String(value ?? '');
    if (typeof value === 'string' && /^\s*[=+@-]|^[\t\r\n]/.test(text)) text = "'" + text;
    return /[;"\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
  };
  const csv = '\ufeff' + rows.map((row) => row.map(cell).join(';')).join('\r\n');
  download(new Blob([csv], { type: 'text/csv;charset=utf-8' }), name.replace(/[\\/:*?"<>|]+/g, '-'));
}
