'use client';
import { useState } from 'react';
import { supabase } from '@/lib/supabase';
import { waLink } from '@/lib/format';
import { appendTransactionLinks, customerTransactionUrl, validTransactionId } from '@/lib/transactionLinks';
import { toast } from '@/components/ui';

export default function TransactionWhatsApp({ kind, id, ids, receivables, phone, text, children, className, onOpen }) {
  const [busy,setBusy] = useState(false);
  async function open() {
    const tab = window.open('about:blank','_blank');
    if (tab) tab.opener = null;
    setBusy(true);
    try {
      let refs = ids || [id];
      if (receivables) {
        if (!validTransactionId(receivables.contact)) throw new Error('Pelanggan tidak ditemukan.');
        const {data,error} = await supabase.rpc('receivable_open',{p_kos:receivables.kosId,p_contact:receivables.contact});
        if (error) throw new Error('Tagihan kasbon belum bisa dimuat.');
        refs = (data || []).filter(row => row.contact_id === receivables.contact).map(row => row.sale_id);
      }
      const urls = [];
      for (const ref of new Set(refs)) {
        const {data,error} = await supabase.rpc('transaction_link_issue',{p_kind:kind,p_id:ref});
        if (error || !data) throw new Error('Tautan transaksi belum bisa dibuat.');
        urls.push(customerTransactionUrl(window.location.origin,data));
      }
      if (!urls.length) throw new Error('Transaksi tidak ditemukan.');
      const url = waLink(phone,appendTransactionLinks(text,urls));
      if (tab && !tab.closed) tab.location.replace(url);
      else window.location.assign(url);
      onOpen?.();
    } catch (error) {
      tab?.close();
      toast(error.message || 'Tidak bisa membuka WhatsApp. Coba lagi.');
    } finally {
      setBusy(false);
    }
  }
  return <button type="button" className={className} disabled={busy} onClick={open}>{busy ? 'Menyiapkan tautan…' : children}</button>;
}
