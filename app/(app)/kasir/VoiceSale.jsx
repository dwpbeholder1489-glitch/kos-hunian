'use client';

import { useEffect, useRef, useState } from 'react';
import { Sheet } from '@/components/ui';
import { angka, rp } from '@/lib/format';
import { parseVoiceSale, voiceSaleChoices } from '@/lib/kasir-voice.mjs';
import styles from './kasir.module.css';

const errors = {
  'not-allowed': 'Mikrofon tidak diizinkan. Izinkan di pengaturan browser atau ketik perintah.',
  'service-not-allowed': 'Pengenalan suara tidak diizinkan di browser ini. Ketik perintah di bawah.',
  'audio-capture': 'Mikrofon tidak tersedia. Ketik perintah di bawah.',
  'no-speech': 'Ucapan belum terdengar. Coba lagi atau ketik perintah.',
  network: 'Pengenalan suara tidak dapat terhubung. Ketik perintah di bawah.',
};

export default function VoiceSale({ products, units, priceOf, onAdd, onManualSearch, disabled }) {
  const [open, setOpen] = useState(false);
  const [listening, setListening] = useState(false);
  const [phrase, setPhrase] = useState('');
  const [review, setReview] = useState(null);
  const [notice, setNotice] = useState('');
  const capture = useRef(null);
  const timer = useRef(null);
  const live = useRef(null);

  const cancel = () => {
    const previous = capture.current;
    capture.current = null;
    clearTimeout(timer.current);
    if (previous) try { previous.abort(); } catch {}
  };
  useEffect(() => cancel, []);
  useEffect(() => {
    if (disabled) {
      cancel();
      setOpen(false);
      setListening(false);
    }
  }, [disabled]);

  const close = () => {
    cancel();
    setOpen(false);
    setListening(false);
    setReview(null);
    setNotice('');
    setPhrase('');
  };

  const pick = (choice, qty) => {
    const product = products.find(p => p.id === choice.product.id);
    const unit = units.find(u => u.product_id === choice.product.id && u.name === choice.unit.name);
    if (disabled || !product || !unit || Number(unit.qty) !== Number(choice.unit.qty) || !(priceOf(unit, qty) > 0)) {
      setNotice('Barang, satuan, atau harga tidak tersedia. Periksa katalog atau pilih barang lain.');
      return;
    }
    onAdd(product, unit, qty);
    close();
  };

  live.current = (value) => {
    if (disabled) return;
    setPhrase(value);
    const command = parseVoiceSale(value);
    const result = voiceSaleChoices(command, products, units);
    setReview(result.choices.length ? {...result, qty:command.qty} : null);
    setNotice({
      invalid: 'Sebut satu barang, jumlah, dan satuan. Contoh: Kecap Sedaap merah tiga pcs.',
      unknown: 'Belum ada nama yang cocok. Sebut merek atau varian sesuai katalog.',
      unit: 'Satuan itu tidak terdaftar untuk barang yang cocok. Coba satuan lain.',
      choose: 'Ada beberapa barang atau satuan yang mungkin cocok. Pilih yang benar.',
    }[result.kind] || '');
    if (result.kind === 'unique') pick(result.choices[0], command.qty);
  };

  const start = () => {
    cancel();
    setOpen(true);
    setPhrase('');
    setReview(null);
    setNotice('');
    setListening(false);
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) {
      setNotice('Browser ini belum bisa mendengarkan langsung. Ketuk mikrofon keyboard untuk mendikte atau ketik perintah.');
      return;
    }
    let recognition;
    try {
      recognition = new Recognition();
      recognition.lang = 'id-ID';
      recognition.continuous = false;
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;
      capture.current = recognition;
      setListening(true);
      recognition.onresult = event => {
        if (capture.current !== recognition) return;
        const result = event.results[event.resultIndex];
        const text = result?.isFinal && result[0]?.transcript?.trim();
        if (!text) return;
        cancel();
        setListening(false);
        live.current?.(text);
      };
      recognition.onerror = event => {
        if (capture.current !== recognition) return;
        cancel();
        setListening(false);
        setNotice(errors[event.error] || 'Suara tidak dapat dibaca. Coba lagi atau ketik perintah.');
      };
      recognition.onend = () => {
        if (capture.current !== recognition) return;
        cancel();
        setListening(false);
        setNotice('Belum ada perintah yang terbaca. Coba lagi atau ketik perintah.');
      };
      recognition.start();
      timer.current = setTimeout(() => {
        cancel();
        setListening(false);
        setNotice('Waktu mendengarkan habis. Coba lagi atau ketik perintah.');
      }, 12000);
    } catch {
      cancel();
      setListening(false);
      setNotice('Mikrofon tidak dapat dibuka. Ketik perintah di bawah.');
    }
  };

  return <>
    <button type="button" className={styles.voiceMic} aria-label="Tambah barang dengan suara"
      title="Tambah dengan suara" disabled={disabled} onClick={start}>
      <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="12" rx="3" /><path d="M5 11v1a7 7 0 0 0 14 0v-1M12 19v3m-3 0h6" /></svg>
    </button>
    {open && !disabled && <Sheet title="Tambah dengan suara" onClose={close}>
      <p className="small muted">Sebut satu barang, jumlah, dan satuan. Contoh: “Kecap Sedaap merah tiga pcs”.</p>
      <p className="small muted">Browser atau perangkat menangani pengenalan suara dan mungkin memprosesnya secara online. PRASARA tidak menyimpan rekaman.</p>
      {listening
        ? <button type="button" onClick={() => { cancel(); setListening(false); }}>Berhenti mendengarkan</button>
        : <button type="button" onClick={start}>Dengarkan lagi</button>}
      {listening && <p role="status">Sedang mendengarkan…</p>}
      {notice && <p role="status">{notice}</p>}
      <form onSubmit={event => { event.preventDefault(); cancel(); setListening(false); live.current?.(phrase); }}>
        <label htmlFor="kasir-voice-command" className="small">Perintah</label>
        <input id="kasir-voice-command" value={phrase} maxLength={160} placeholder="Contoh: Kecap Sedaap merah 3 pcs"
          onChange={event => { cancel(); setListening(false); setPhrase(event.target.value); setReview(null); setNotice(''); }} />
        <div className={styles.voiceButtons}>
          <button type="submit" className="primary" disabled={!phrase.trim()}>Jalankan perintah</button>
          <button type="button" onClick={() => { onManualSearch(parseVoiceSale(phrase)?.name || phrase.trim()); close(); }}>Buka pencarian biasa</button>
        </div>
      </form>
      {review && <div className={styles.voiceOptions} aria-label="Pilihan barang">
        {review.choices.slice(0,12).map(choice => {
          const price = priceOf(choice.unit, review.qty);
          return <button key={choice.product.id + '|' + choice.unit.name} type="button" disabled={!(price > 0)}
            onClick={() => pick(choice, review.qty)}>
            <b>{choice.product.name}</b><small>{angka(review.qty)} {choice.unit.name} · {price > 0 ? rp(price) + '/' + choice.unit.name : 'Harga belum diisi'}</small>
          </button>;
        })}
        {review.choices.length > 12 && <small>Sebut nama atau varian yang lebih spesifik untuk mempersempit pilihan.</small>}
      </div>}
    </Sheet>}
  </>;
}
