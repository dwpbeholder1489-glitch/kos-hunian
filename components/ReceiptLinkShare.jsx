'use client';

import { useState } from 'react';
import NavIcon from '@/components/NavIcon';
import { Sheet, toast } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { customerTransactionUrl, validTransactionToken } from '@/lib/transactionLinks';

export default function ReceiptLinkShare({ id, number }) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function prepare() {
    setOpen(true);
    if (url || busy) return;
    setBusy(true);
    setFailed(false);
    try {
      const {data,error} = await supabase.rpc('transaction_link_issue',{p_kind:'sale',p_id:id});
      if (error || !validTransactionToken(data)) throw new Error('Tautan belum tersedia');
      setUrl(customerTransactionUrl(window.location.origin,data));
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      toast('Tautan struk disalin');
    } catch {
      toast('Pilih dan salin tautan dari kolom di atas.');
    }
  }

  async function share() {
    try {
      await navigator.share({title:'Struk ' + number,url});
    } catch (error) {
      if (error.name !== 'AbortError') toast('Tautan belum dibagikan. Anda bisa menyalinnya.');
    }
  }

  return <>
    <button type="button" className="primary" onClick={prepare}><NavIcon name="copy" size={20}/>Bagikan Link Struk</button>
    {open && <Sheet title="Bagikan Link Struk" icon="copy" onClose={() => setOpen(false)}>
      <p className="small muted">Pembeli bisa membuka struk ini tanpa login. Bagikan hanya kepada pembeli yang dituju. Tautan berlaku 30 hari.</p>
      {busy && <p role="status">Menyiapkan tautan…</p>}
      {failed && <><p role="alert">Tautan belum bisa dibuat.</p><button onClick={prepare}>Coba lagi</button></>}
      {url && <>
        <input aria-label="Tautan struk pribadi" value={url} readOnly onFocus={event => event.target.select()} style={{fontSize:16,width:'100%'}} />
        <button type="button" className="primary" onClick={copy}>Salin tautan</button>
        {typeof navigator.share === 'function' && <button type="button" onClick={share}>Bagikan ke aplikasi lain</button>}
      </>}
    </Sheet>}
  </>;
}
