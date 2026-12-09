'use client';
import { BackLink, useNavigationBack } from '@/components/NavigationBack';
import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useKos } from '@/components/KosProvider';
import { Empty, Loading, toast } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { pathAllowed } from '@/lib/business';
import { errMsg, rp } from '@/lib/format';
import { clearPurchasePrefill, loadPurchaseCatalog, readPurchasePrefill, storePurchasePrefill } from '../purchase-data';
import PurchaseForm from './PurchaseForm';

export default function NewPurchase() {
  const { kosId, ver, kos } = useKos();
  const params = useSearchParams();
  const draft = params.get('draf');
  const saved = params.get('idDraf');
  const previous = params.get('bulan');
  const order = params.get('pesan') === '1';
  const newlyAdded = params.get('barang');
  return kosId ? <Workspace key={`${kosId}:${draft || ''}:${saved || ''}:${order}`} kosId={kosId} ver={ver} kos={kos} newlyAdded={newlyAdded} order={order} draft={draft} saved={saved} previous={previous} /> : <Loading />;
}

function Workspace({ kosId, ver, kos, newlyAdded, order, draft, saved, previous }) {
  const router = useRouter();
  const [state, setState] = useState(null);
  const [init, setInit] = useState(undefined);
  useEffect(() => {
    const temporary = draft ? readPurchasePrefill(kosId, draft) : null;
    const persisted = saved || temporary?.saved;
    if (!persisted) { setInit(temporary); return; }
    const controller = new AbortController();
    supabase.from('purchase_drafts').select('id,number,revision,snapshot').eq('kos_id',kosId).eq('id',persisted)
      .abortSignal(controller.signal).maybeSingle().then(({data,error}) => {
        if (controller.signal.aborted) return;
        if (error || !data) setInit({ missing:true, error });
        else setInit({ ...data.snapshot, ...(temporary?.resume?.selection && { resume:{ ...data.snapshot.resume, selection:temporary.resume.selection } }),
          saved:data.id, number:data.number, revision:data.revision });
      });
    return () => controller.abort();
  }, [kosId, draft, saved]);
  useEffect(() => {
    let active = true;
    loadPurchaseCatalog(kosId, { picker:true }).then((data) => { if (active) setState({ data }); }, (error) => { if (active) setState({ error }); });
    return () => { active = false; };
  }, [kosId, ver]);
  const back = new URLSearchParams();
  if (/^\d{4}-(0[1-9]|1[0-2])$/.test(previous || '')) back.set('bulan', previous);
  if (init?.request) back.set('tab', 'permintaan');
  const query = back.toString();
  const backHref = '/belanja' + (query ? '?' + query : '');
  const goBack = useNavigationBack(backHref);
  if (!state || init === undefined) return <Loading />;
  if (state.error) return <div className="notice bad" role="alert">{errMsg(state.error)} <BackLink href={backHref}>Kembali ke Belanja</BackLink></div>;
  if (init?.missing || (draft && !init)) return <Empty title="Draf belanja tidak ditemukan" text={init?.error ? errMsg(init.error) : 'Draf mungkin sudah dihapus atau diproses.'}><BackLink href={backHref}>Kembali ke Belanja</BackLink></Empty>;

  return <PurchaseForm kosId={kosId} kos={kos} version={ver} d={state.data} init={init}
    order={order} initialSearch={state.data.products.find((p) => p.id === newlyAdded)?.name}
    onNewProduct={pathAllowed(kos,'/barang') ? (snapshot) => {
      try {
        const key = storePurchasePrefill(kosId,snapshot);
        router.push('/barang?' + new URLSearchParams({ baru:'1', belanja:key, ...(back.has('bulan') ? { bulan:back.get('bulan') } : {}) }));
      } catch { toast('Tidak bisa menyimpan draf pembelian di sesi ini.'); }
    } : null}
    onClose={goBack}
    onDraftSaved={() => { clearPurchasePrefill(kosId,draft); router.push('/belanja?status=draf'); }}
    onSaved={(result, date, order) => {
      clearPurchasePrefill(kosId, draft);
      toast(order ? `Pesanan ${result.number} tersimpan · stok bertambah saat diterima` : `${result.number} tersimpan · ${rp(result.total)}`);
      router.replace(`/belanja?bulan=${date.slice(0, 7)}`);
    }} />;
}
