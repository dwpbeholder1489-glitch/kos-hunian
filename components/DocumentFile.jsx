'use client';

import { useEffect, useState } from 'react';
import { errMsg } from '@/lib/format';
import { download } from '@/lib/zip';
import { toast } from '@/components/ui';

export default function DocumentFile({ document, filename, beforeDownload, disabled }) {
  // Prepare the actual file before the tap so the native share sheet retains user activation.
  const source = JSON.stringify(document);
  const [result, setResult] = useState(null);
  const [saved, setSaved] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    import('@/lib/pdfExport').then(({ makePdf }) => makePdf(JSON.parse(source))).then((blob) => {
      if (active) setResult({ source, filename, file: new File([blob], filename, { type: 'application/pdf' }) });
    }).catch((error) => {
      if (active) setResult({ source, filename, error: errMsg(error) });
    });
    return () => { active = false; };
  }, [source, filename]);

  const current = result?.source === source && result.filename === filename ? result : null;
  const file = current?.file;
  const shareable = file && navigator.share && navigator.canShare?.({ files: [file] });

  async function save() {
    setBusy(true);
    try {
      const saveFile = () => { download(file, file.name); setSaved(file); };
      if (beforeDownload) await beforeDownload(saveFile);
      else saveFile();
    } catch (error) { toast(errMsg(error)); }
    finally { setBusy(false); }
  }

  async function share() {
    try { await navigator.share({ files: [file], title: document.title }); }
    catch (error) {
      if (error.name !== 'AbortError') toast('PDF gagal dibagikan. Unduh PDF, lalu lampirkan ke pesan.');
    }
  }

  return <>
    <button type="button" disabled={disabled || busy || !file} onClick={save}>{!current ? 'Menyiapkan PDF…' : 'Unduh PDF'}</button>
    {shareable && (!beforeDownload || saved === file) && <button type="button" onClick={share}>Bagikan PDF</button>}
    {current?.error && <small role="alert">{current.error}</small>}
  </>;
}
