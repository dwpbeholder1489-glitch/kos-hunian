'use client';
// Kotak cari Pencarian Bisnis dengan autocomplete (riwayat, contoh, nama fitur). Huruf input 16px agar iOS tidak auto-zoom.
// ↑/↓ memilih saran, Enter mencari, Esc menutup. Dipakai halaman /pencarian & Modul Bisnis.
import { useEffect, useRef, useState } from 'react';
import NavIcon from '@/components/NavIcon';
import { autocomplete } from '@/lib/search/engine';
import css from './search.module.css';

const KIND = { riwayat: 'Riwayat', contoh: 'Contoh', saran: 'Saran', fitur: 'Fitur' };

export default function SearchBox({ value, onChange, onSubmit, kos, history = [], autoFocus, placeholder = 'Cari data, fitur, laporan, atau tindakan…', inputRef }) {
  const [open, setOpen] = useState(false);
  const [sel, setSel] = useState(-1);
  const wrap = useRef(null);
  const own = useRef(null);
  const ref = inputRef || own;
  const list = open ? autocomplete(value, kos, history) : [];
  useEffect(() => {
    if (!open) return;
    const p = (e) => { if (wrap.current && !wrap.current.contains(e.target)) setOpen(false); };
    document.addEventListener('pointerdown', p);
    return () => document.removeEventListener('pointerdown', p);
  }, [open]);
  useEffect(() => { if (autoFocus) ref.current?.focus({ preventScroll: true }); }, [autoFocus]);   // eslint-disable-line react-hooks/exhaustive-deps
  const pick = (t) => { onChange(t); onSubmit?.(t); setOpen(false); setSel(-1); };
  return (
    <div className={css.boxWrap} ref={wrap} role="search">
      <label className={css.box}>
        <NavIcon name="search" size={20} />
        <input ref={ref} type="search" inputMode="search" enterKeyHint="search" autoComplete="off" autoCorrect="off" spellCheck={false}
          value={value} placeholder={placeholder} aria-label="Cari di bisnis ini" role="combobox" aria-expanded={list.length > 0} aria-controls="cari-saran" aria-autocomplete="list"
          onFocus={() => setOpen(true)} onChange={(e) => { onChange(e.target.value); setOpen(true); setSel(-1); }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(s + 1, list.length - 1)); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(s - 1, -1)); }
            else if (e.key === 'Enter') { e.preventDefault(); if (sel >= 0 && list[sel]) pick(list[sel].text); else { onSubmit?.(value); setOpen(false); e.currentTarget.blur(); } }
            else if (e.key === 'Escape') { setOpen(false); }
          }} />
        {value && <button type="button" className={css.clear} aria-label="Hapus kata cari" onClick={() => { onChange(''); ref.current?.focus(); setOpen(true); }}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg></button>}
      </label>
      {list.length > 0 && (
        <div className={css.suggest} id="cari-saran" role="listbox">
          {list.map((x, i) => (
            <button key={x.kind + x.text} type="button" role="option" aria-selected={i === sel} onMouseEnter={() => setSel(i)} onClick={() => pick(x.text)}>
              <NavIcon name={x.kind === 'riwayat' ? 'clock' : x.kind === 'fitur' ? '/layers' : 'search'} size={17} /><span>{x.text}</span><small>{KIND[x.kind]}</small>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
