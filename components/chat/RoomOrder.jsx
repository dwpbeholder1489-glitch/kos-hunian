'use client';
import { useEffect,useState,useRef } from 'react';
import { Sheet,Field,toast } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { errMsg,rp } from '@/lib/format';
import { cartQuantity } from '@/lib/kasir-cart.mjs';
import { addChatDraftLine } from '@/lib/chat-draft.mjs';
import styles from './chat.module.css';

export default function RoomOrder({ conv,kosId,mode,draft,onLines,onClose,onSaved }) {
  const jasa = conv.channel === 'jasa';
  const [catalog,setCatalog] = useState([]);
  const [query,setQuery] = useState('');
  const { lines } = draft;
  const quote = mode === 'quote';
  const [busy,setBusy] = useState(false);
  const lock = useRef(false);
  useEffect(() => {
    let live = true;
    const req = jasa ? supabase.from('svc_services').select('id,name,unit,price').eq('kos_id',kosId).eq('active',true)
      .ilike('name', '%' + query.replace(/[%_]/g,'') + '%').order('name').limit(20)
      : supabase.rpc('cx_products',{ p_kos:kosId,p_search:query });
    req.then(({data,error}) => {
      if (!live) return;
      if (error) toast(errMsg(error));
      setCatalog(data || []);
    });
    return () => { live = false; };
  },[kosId,jasa,query]);
  const options = catalog.flatMap((p) => (jasa ? [{ name:p.unit,price:p.price }] : p.units || []).map((u) => ({
    id:p.id,name:p.name,unit:u.name,price:conv.channel === 'grosir' && u.wholesale > 0 ? u.wholesale : u.price,
  })));
  const add = (line) => onLines((old) => addChatDraftLine(old, line));
  async function save() {
    if (lock.current || !lines.length || lines.some((l) => !(cartQuantity(String(l.qty ?? '')) > 0))) return;
    lock.current = true; setBusy(true);
    try {
      const {error} = await supabase.rpc(quote ? 'cx_quote_from_room' : 'cx_order_from_room',{
        p_conv:conv.id,p_order:draft.id,p_message:draft.message,
        p_lines:lines.map((l) => ({ ...(jasa ? {service_id:l.id} : {product_id:l.id,unit:l.unit}), qty:cartQuantity(String(l.qty ?? '')) })),
      });
      if (error) return toast(errMsg(error));
      onSaved();
    } catch (error) { toast(errMsg(error)); }
    finally { lock.current = false; setBusy(false); }
  }
  return <Sheet title={quote ? "Ajukan penawaran" : "Buat pesanan"} subtitle={conv.customer} icon="cart" onClose={() => { if (!lock.current) onClose(); }} wide>
    <Field label={jasa ? 'Cari layanan' : 'Cari produk'}><input type="search" value={query} onChange={(e) => setQuery(e.target.value)} /></Field>
    <div className={styles.orderOptions}>{options.map((l) => <button key={l.id+l.unit} onClick={() => add(l)} disabled={busy}>
      <span>{l.name}</span><small>{rp(l.price)} / {l.unit}</small>
    </button>)}</div>
    {lines.map((l,i) => <div key={l.id+l.unit} className={styles.orderLine}>
      <b>{l.name} · {l.unit}</b>
      <Field label="Jumlah"><input inputMode="decimal" value={l.qty} disabled={busy} onChange={(e) => { const qty = e.target.value; onLines((rows) => rows.map((x,j) => j === i ? {...x,qty} : x)); }} /></Field>
      <button disabled={busy} onClick={() => onLines((rows) => rows.filter((_,j) => j !== i))}>Hapus</button>
    </div>)}
    <p className="small muted">Draf tersimpan di perangkat ini. Harga akhir mengikuti aturan harga pelanggan.</p>
    <p className="small muted">{quote ? 'Penawaran dikirim ke percakapan untuk ditinjau pelanggan.' : 'Pesanan dikonfirmasi dan kartunya dikirim ke percakapan. Pembayaran dicatat terpisah.'}</p>
    <button className="primary" disabled={busy || !lines.length || lines.some((l) => !(cartQuantity(String(l.qty ?? '')) > 0))} onClick={save}>{busy ? 'Menyimpan…' : quote ? 'Kirim penawaran' : 'Konfirmasi & kirim pesanan'}</button>
  </Sheet>;
}
