'use client';
import { useEffect, useState } from 'react';
import { useKos } from '@/components/KosProvider';
import { toast } from '@/components/ui';
import { PORTFOLIO, linkShareData, shareLink, shareImage } from '@/lib/portfolio-share.mjs';

export default function PortfolioShare() {
  const { session } = useKos();
  const token = session?.access_token;
  const [verified, setVerified] = useState(null);
  useEffect(() => {
    if (!token) return;
    const ctrl = new AbortController();
    let generation = 0;
    const verify = () => {
      if (document.hidden) return;
      const current = ++generation;
      fetch('/api/owner-terminal?check=1', { headers: { Authorization: 'Bearer ' + token }, cache: 'no-store', signal: ctrl.signal })
        .then(res => { if (!ctrl.signal.aborted && generation === current) setVerified(res.ok ? token : null); })
        .catch(() => { if (!ctrl.signal.aborted && generation === current) setVerified(null); });
    };
    verify();
    document.addEventListener('visibilitychange', verify);
    const interval = setInterval(verify, 120000);
    return () => { ctrl.abort(); clearInterval(interval); document.removeEventListener('visibilitychange', verify); };
  }, [token]);
  return token && verified === token ? <SharePanel /> : null;
}

function SharePanel() {
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState(null);
  const [imageError, setImageError] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open || file) return;
    const controller = new AbortController();
    setImageError(false);
    fetch(PORTFOLIO.image, { signal: controller.signal })
      .then(res => {
        if (!res.ok) throw new Error('Gambar tidak tersedia');
        return res.blob();
      })
      .then(blob => {
        if (!controller.signal.aborted) setFile(new File([blob], PORTFOLIO.filename, { type: 'image/jpeg' }));
      })
      .catch(() => { if (!controller.signal.aborted) setImageError(true); });
    return () => controller.abort();
  }, [open, file]);

  async function bagikanLink() {
    if (busy) return;
    setBusy(true);
    try {
      const result = await shareLink(navigator);
      if (result === 'copied') toast('Tautan portofolio disalin');
      if (result === 'manual') toast('Salin tautan atau gunakan tombol WhatsApp.');
    } catch { toast('Belum dapat membagikan. Gunakan Salin tautan atau WhatsApp.'); }
    finally { setBusy(false); }
  }

  async function bagikanGambar() {
    if (busy || !file) return;
    setBusy(true);
    try {
      const outcome = await shareImage(navigator, file);
      if (outcome === 'download') toast('Pilih Unduh gambar, lalu lampirkan di WhatsApp.');
    } catch { toast('Gagal membuka menu bagikan. Gunakan Unduh gambar.'); }
    finally { setBusy(false); }
  }

  async function copy() {
    try { await navigator.clipboard.writeText(PORTFOLIO.url); toast('Tautan portofolio disalin'); }
    catch { toast('Tekan lama pada alamat portofolio untuk menyalin.'); }
  }

  return <section className="panel" style={{ gap: 12, minWidth: 0 }}>
    <button type="button" className="ghost" aria-expanded={open} aria-controls="portfolio-share-options" onClick={() => setOpen(v => !v)} style={{ display:'flex', alignItems:'center', justifyContent:'space-between', textAlign:'left', minHeight:44, gap:10 }}>
      <span><b>Bagikan Portofolio</b><br/><small className="muted">Portofolio pembuat PRASARA</small></span>
      <span aria-hidden="true">{open ? '−' : '＋'}</span>
    </button>
    {open && <div id="portfolio-share-options" className="stack" style={{ gap: 10, minWidth: 0 }}>
      <span className="label">Pratinjau tautan</span>
      <a href={PORTFOLIO.url} target="_blank" rel="noopener noreferrer" style={{ display:'block', borderRadius:12, overflow:'hidden', textDecoration:'none', border:'1px solid currentColor' }}>
        {/* Use the portfolio website's actual Open Graph cover, bundled locally for iOS sharing. */}
        <img src={PORTFOLIO.image} alt="Sampul portofolio Dewo Prakoso Efendi" width="1200" height="630" style={{ display:'block', width:'100%', height:'auto', aspectRatio:'1200 / 630', objectFit:'contain' }} />
        <div style={{ padding:12, display:'grid', gap:5, color:'var(--text, inherit)' }}>
          <b>{PORTFOLIO.title}</b>
          <small className="muted">{PORTFOLIO.description}</small>
          <small className="muted" style={{ overflowWrap:'anywhere' }}>{PORTFOLIO.url}</small>
        </div>
      </a>
      <span className="small muted">Tampilan kartu WhatsApp dapat berbeda sesuai pengaturan dan cache WhatsApp.</span>
      <button type="button" className="primary" disabled={busy} onClick={bagikanLink}>Bagikan tautan</button>
      <div style={{ display:'flex', flexWrap:'wrap', gap:8 }}>
        <button type="button" style={{ flex:'1 1 130px' }} onClick={copy}>Salin tautan</button>
        <a className="btn" style={{ flex:'1 1 130px', textAlign:'center', display:'flex', alignItems:'center', justifyContent:'center' }} href={'https://wa.me/?text='+encodeURIComponent(linkShareData().text+'\n'+PORTFOLIO.url)} target="_blank" rel="noopener noreferrer">WhatsApp</a>
      </div>
      <span className="label">Bagikan sebagai gambar</span>
      <button type="button" className="primary" disabled={busy || !file} onClick={bagikanGambar}>{file ? 'Bagikan gambar' : imageError ? 'Gambar belum tersedia' : 'Menyiapkan gambar…'}</button>
      <a href={PORTFOLIO.image} download={PORTFOLIO.filename} className="btn" style={{ textAlign:'center' }}>Unduh gambar JPG</a>
      <span className="small muted">Untuk Status WA atau chat, pilih gambar dari menu bagikan. Jika perangkat tidak mendukung, unduh dan lampirkan sendiri. Gambar tidak otomatis mengirim pesan.</span>
    </div>}
  </section>;
}
