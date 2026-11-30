'use client';

import { useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { angka, errMsg } from '@/lib/format';
import { toast } from '@/components/ui';

export default function OnlineChecklist({ order, lines, progress, canEdit, onChanged, focus }) {
  const [checks, setChecks] = useState(order.online_checks || {});
  const [busy, setBusy] = useState(false);
  const section = useRef(null);
  const pending = lines.filter((line) => Number(line.qty) > Number(line.qty_sent));
  useEffect(() => { if (focus) section.current?.scrollIntoView({ block: 'nearest' }); }, [focus]);
  async function toggle(id, checked) {
    setBusy(true);
    const {data,error} = await supabase.rpc('so_online_check', { p_order:order.id,p_line:id,p_checked:checked });
    setBusy(false);
    if (error) return toast(errMsg(error));
    setChecks(data.checks);
    if (data.ready) toast('Pesanan siap diserahkan. Tracking pelanggan diperbarui.');
    onChanged();
  }
  return <section ref={section} className="panel stack" aria-label="Checklist persiapan">
    <b>Checklist Persiapan</b>
    <span className="small muted">Centang barang yang sudah dikemas. Setelah semua barang siap, status tracking pelanggan ikut diperbarui.</span>
    {pending.map((line) => {
      const row = progress?.lines?.find((item) => item.id === line.id);
      const remaining = Number(line.qty) - Number(line.qty_sent);
      const checked = Boolean(checks[line.id]) && checks[line.id].split(':').map(Number).every((v,i)=>v === [remaining,Number(line.unit_qty)][i]);
      const allowed = row && Number(row.ready) >= remaining;
      return <label key={line.id} className="row" style={{minHeight:44,flexWrap:'nowrap'}}>
        <input type="checkbox" style={{width:22,minHeight:22,flex:'none'}} checked={checked}
          disabled={!canEdit || busy || (!checked && !allowed)} onChange={(event) => toggle(line.id,event.target.checked)} />
        <span>{line.name} · {angka(remaining)} {line.unit}{row && !allowed && <small className="muted"> · stok siap belum cukup</small>}</span>
      </label>;
    })}
  </section>;
}
