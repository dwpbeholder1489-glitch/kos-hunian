'use client';

import { useState } from 'react';
import { Field } from '@/components/ui';
import { today } from '@/lib/format';
import { INVOICE_PROMPT, parseInvoiceIntake } from '@/lib/invoiceIntake';

export default function InvoiceIntake({ type, onLoad }) {
  const [text, setText] = useState('');
  const [message, setMessage] = useState('');
  function load() {
    try {
      onLoad(parseInvoiceIntake(text, type, today()));
      setText('');
      setMessage('Pratinjau dimuat. Periksa isian sebelum menyimpan.');
    } catch (error) {
      setMessage(error.message);
    }
  }

  return <details>
    <summary>Isi dari foto nota di ChatGPT</summary>
    <div className="stack">
      <p className="small">Unggah foto ke ChatGPT dengan instruksi di bawah. Salin hasil JSON ke sini untuk membuka pratinjau.</p>
      <details><summary>Lihat instruksi untuk ChatGPT</summary>
        <textarea aria-label="Instruksi untuk ChatGPT" readOnly value={INVOICE_PROMPT} rows={5} onFocus={(event) => event.target.select()} />
      </details>
      <Field label="Hasil JSON dari ChatGPT"><textarea value={text} onChange={(event) => setText(event.target.value)} rows={4} maxLength={24000} /></Field>
      <div><button type="button" className="sm" onClick={load} disabled={!text.trim()}>Muat pratinjau nota</button></div>
      {message && <p className="small" role="status">{message}</p>}
    </div>
  </details>;
}
