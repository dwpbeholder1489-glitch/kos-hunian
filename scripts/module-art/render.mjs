// Render out/*.svg → public/modul/*.webp (latar transparan) memakai Chromium bawaan.
// Sesudahnya: python3 -c "from PIL import Image..." memotong tepi transparan & menyimpan WEBP q88 ke public/modul/ (lihat riwayat commit).
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');   // NODE_PATH=$(npm root -g) bila tidak terpasang di proyek
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, 'out'); const dst = path.join(here, '..', '..', 'public', 'modul');
fs.mkdirSync(dst, { recursive: true });
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 640, height: 440 }, deviceScaleFactor: 1 });
for (const f of fs.readdirSync(out).filter((x) => x.endsWith('.svg'))) {
  await p.setContent(`<html><body style="margin:0;background:transparent">${fs.readFileSync(path.join(out, f), 'utf8')}</body></html>`);
  await p.screenshot({ path: path.join(out, f.replace('.svg', '.png')), omitBackground: true, clip: { x: 0, y: 0, width: 640, height: 440 } });
}
await b.close();
