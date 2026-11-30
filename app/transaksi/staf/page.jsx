'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useKos } from '@/components/KosProvider';
import { supabase } from '@/lib/supabase';
import { staffTransactionPath } from '@/lib/transactionLinks';

export default function StaffTransaction() {
  const router = useRouter();
  const {session,list,pickKos,kosId} = useKos();
  const [target,setTarget] = useState(undefined);
  const [failed,setFailed] = useState(false);
  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    const kind = query.get('jenis'), id = query.get('id');
    const path = staffTransactionPath(kind,id);
    if (!path) { setTarget(null); return; }
    if (session === undefined) return;
    if (!session) { router.replace('/masuk?lanjut=' + encodeURIComponent(path)); return; }
    const abort = new AbortController();
    supabase.rpc('transaction_staff_target',{p_kind:kind,p_id:id}).abortSignal(abort.signal).then(({data,error}) => {
      if (!abort.signal.aborted) { setTarget(data || null); setFailed(Boolean(error)); }
    });
    return () => abort.abort();
  },[router,session]);
  useEffect(() => {
    if (!target || !list || !list.some(k => k.id === target.kos_id)) return;
    if (kosId !== target.kos_id) { pickKos(target.kos_id); return; }
    router.replace(target.path);
  },[target,list,kosId,pickKos,router]);
  const denied = target === null || (target && list && !list.some(k => k.id === target.kos_id));
  return <main className="wrap stack" style={{maxWidth:560,paddingBlock:32}}>
    <h1>Detail transaksi</h1>
    <p role="status">{failed ? 'Detail belum bisa dimuat. Muat ulang untuk mencoba lagi.' : denied ? 'Transaksi tidak tersedia untuk akun ini.' : 'Membuka detail transaksi…'}</p>
    {denied && <a href="/buka">Buka PRASARA</a>}
  </main>;
}
