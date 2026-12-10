'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import Icon from '@/components/landing/Icon';
import { kasirPath, relatedByTopic, searchForTopic, topics } from './guide-data.mjs';
import styles from './guide.module.css';

function GuideIcon({ name, size = 22 }) {
  const icons = {
    search:'M21 21l-4.4-4.4M18 11a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z',
    store:'M3 10l2-5h14l2 5v2a2 2 0 0 1-4 0 2 2 0 0 1-5 0 2 2 0 0 1-5 0 2 2 0 0 1-4 0Zm2 4v5h14v-5M10 19v-4h4v4',
    food:'M4 3v5a3 3 0 0 0 6 0V3M7 3v18m12 0V3c-3 1-5 4-5 8v2h5',
    shirt:'M9 4 4 6l-2 5 4 2 2-2v9h8v-9l2 2 4-2-2-5-5-2a3 3 0 0 1-6 0Z',
    education:'m2 9 10-5 10 5-10 5Zm4 2v5c4 3 8 3 12 0v-5m4-2v6',
    grid:'M4 4h6v6H4Zm10 0h6v6h-6Zm-10 10h6v6H4Zm10 0h6v6h-6Z',
    register:'M5 15h14l2 5H3l2-5Zm2-9h10l1 9H6l1-9Zm2 3h6m-6 3h1m3 0h1',
    next:'m9 6 6 6-6 6',
  };
  return icons[name] ? <svg aria-hidden="true" focusable="false" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={icons[name]}/></svg> : <Icon name={name} size={size} />;
}

function openTarget(id) {
  const target = document.getElementById(id);
  if (!target) return null;
  for (let el = target; el; el = el.parentElement) {
    if (el.tagName === 'DETAILS' && !el.open) el.open = true;
  }
  return target;
}

export default function GuideHome({ index }) {
  const [topic, setTopic] = useState('ritel');
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState(false);
  const results = useMemo(() => searchForTopic(index, query, topic), [index, query, topic]);
  const active = topics[topic];
  const hasQuery = query.trim().length > 0;

  useEffect(() => {
    const reveal = () => {
      const id = window.location.hash.slice(1);
      if (!id) return;
      // Fragmen lama juga harus membuka bagian referensi pada browser yang tidak
      // membuka elemen details otomatis saat masuk lewat tautan eksternal.
      const target = openTarget(id);
      if (target) requestAnimationFrame(() => target.scrollIntoView({ block: 'start' }));
    };
    const frame = requestAnimationFrame(reveal);
    window.addEventListener('hashchange', reveal);
    const handleLink = (event) => {
      const link = event.target.closest?.('a[href^="#"]');
      if (link && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) openTarget(link.hash.slice(1));
    };
    document.addEventListener('click', handleLink);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('hashchange', reveal);
      document.removeEventListener('click', handleLink);
    };
  }, []);

  const renderLink = ([title, id, href]) => <li key={id}><a href={href || kasirPath(id) || ('#' + id)}><GuideIcon name="file" size={17}/><strong>{title}</strong><GuideIcon name="next" size={17}/></a></li>;
  return <>
    <section className={styles.hero} aria-labelledby="panduan-title">
      <div className={styles.wrap}>
        <p className={styles.eyebrow}>Pusat Bantuan</p>
        <h1 id="panduan-title">Panduan PRASARA</h1>
        <p className={styles.lead}>Temukan caranya, dari persiapan sampai transaksi pertama.</p>
        <div className={styles.search} role="search">
          <GuideIcon name="search"/>
          <input id="cari-panduan" type="search" maxLength={100} aria-label="Cari panduan PRASARA" placeholder="Cari panduan, mis. ubah harga di Kasir" value={query} onChange={(e) => {setQuery(e.target.value); setExpanded(false);}} />
          {hasQuery && <button type="button" aria-label="Hapus pencarian" onClick={() => {setQuery(''); document.getElementById('cari-panduan')?.focus();}}><GuideIcon name="x" size={17}/></button>}
        </div>
      </div>
    </section>
    <div className={styles.wrap}>
      {hasQuery && <section className={styles.results} aria-labelledby="hasil-panduan">
        <h2 id="hasil-panduan">Hasil pencarian</h2>
        <p>Kategori: <strong>{active.label}</strong> · termasuk panduan umum</p>
        <p role="status">{results.length ? `${results.length} panduan ditemukan` : 'Tidak ada panduan yang cocok di kategori ini. Ganti kategori atau coba kata lain.'}</p>
        {!!results.length && <ul className={styles.links}>{results.slice(0, expanded ? undefined : 8).map(({title,id,href}) => renderLink([title,id,href]))}</ul>}
        {results.length > 8 && !expanded && <button type="button" className={styles.secondary} onClick={() => setExpanded(true)}>Tampilkan semua hasil</button>}
      </section>}
      <section aria-labelledby="jenis-panduan" className={styles.discover}>
        <h2 id="jenis-panduan">Mulai sesuai jenis bisnis</h2>
        <div className={styles.topics}>
          {Object.entries(topics).map(([key, choice]) => <button key={key} type="button" aria-pressed={topic === key} aria-controls="jalur-panduan" onClick={() => {setTopic(key); setExpanded(false);}}>
            <GuideIcon name={choice.icon}/>{choice.label}
          </button>)}
          <a href="#semua-panduan"><GuideIcon name="grid"/>Lihat semua kategori</a>
        </div>
      </section>
      <div className={styles.columns}>
        <section id="jalur-panduan" className={styles.card} aria-labelledby="jalur-title">
          <h2 id="jalur-title">Mulai {active.label}</h2>
          <ol className={styles.steps}>{active.steps.map(([title, caption, id], i) => <li key={title}>
            <a href={kasirPath(id) || ('#'+id)}><span className={styles.number}>{i + 1}</span><span><strong>{title}</strong><small>{caption}</small></span><GuideIcon name="next" size={17}/></a>
          </li>)}</ol>
          <a className={styles.primary} href={'#' + active.href}>{topic === 'ritel' ? 'Buka panduan ritel' : 'Buka panduan ' + active.label}<GuideIcon name="arrow" size={17}/></a>
        </section>
        <aside className={styles.aside} aria-label="Pintasan panduan">
          <section className={styles.card} aria-labelledby="populer-title">
            <h2 id="populer-title">Panduan terkait {active.label}</h2>
            <ul className={styles.links}>{relatedByTopic[topic].map(renderLink)}</ul>
          </section>
          {topic === "ritel" && <Link className={styles.demo} href="/panduan/kasir"><GuideIcon name="register" size={28}/><span><strong>Buka Panduan Kasir</strong><small>Petunjuk, tangkapan layar, dan demo khusus Kasir.</small></span><GuideIcon name="next" size={17}/></Link>}
        </aside>
      </div>
    </div>
  </>;
}
