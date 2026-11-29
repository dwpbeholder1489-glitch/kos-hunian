'use client';
// Grafik SVG sendiri (tanpa pustaka) untuk Manajemen Dana: donut alokasi & garis perkembangan saldo. Warna pos dari lib/fundEngine.
import { useEffect, useRef, useState } from 'react';
import { rp } from '@/lib/format';
import { BLN } from '@/lib/format';

export function Donut({ segs, total, label = 'Total Dana', onSeg }) {
  const R = 52; const C = 2 * Math.PI * R; let acc = 0;
  return (
    <svg viewBox="0 0 140 140" role="img" aria-label={`${label} ${rp(total)}`} style={{ width: '100%', maxWidth: 190, height: 'auto', display: 'block' }}>
      <circle cx="70" cy="70" r={R} fill="none" stroke="var(--line)" strokeWidth="20" />
      {segs.map((s) => {
        const len = (s.pct / 100) * C; const el = (
          <circle key={s.key} cx="70" cy="70" r={R} fill="none" stroke={s.color} strokeWidth="20" strokeDasharray={`${Math.max(len - 1, 0)} ${C}`}
            strokeDashoffset={-acc} transform="rotate(-90 70 70)" style={{ cursor: onSeg ? 'pointer' : undefined }} onClick={onSeg ? () => onSeg(s) : undefined}>
            <title>{s.label}: {rp(s.value)} ({Math.round(s.pct)}%)</title>
          </circle>);
        acc += len; return el;
      })}
      <text x="70" y="66" textAnchor="middle" fontSize="12.5" fontWeight="800" fill="var(--text)">{short(total)}</text>
      <text x="70" y="82" textAnchor="middle" fontSize="9" fill="var(--muted)">{label}</text>
    </svg>
  );
}

export function short(v) {
  const a = Math.abs(Number(v) || 0); const s = v < 0 ? '−' : '';
  if (a >= 1e9) return s + 'Rp' + (a / 1e9).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + ' M';
  if (a >= 1e6) return s + 'Rp' + (a / 1e6).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + ' jt';
  if (a >= 1e3) return s + 'Rp' + Math.round(a / 1e3).toLocaleString('id-ID') + ' rb';
  return s + 'Rp' + Math.round(a);
}

// points: [{ key, label, value }] — garis + area, titik bisa diketuk (onPoint)
export function LineChart({ points, onPoint, height = 170, color = '#15803D' }) {
  const box = useRef(null); const [w, setW] = useState(320);
  useEffect(() => {
    if (!box.current || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(([e]) => setW(Math.max(220, Math.round(e.contentRect.width))));
    ro.observe(box.current); return () => ro.disconnect();
  }, []);
  if (!points.length) return null;
  const pad = { l: 46, r: 14, t: 16, b: 26 };
  const vals = points.map((p) => p.value);
  let lo = Math.min(0, ...vals); let hi = Math.max(...vals, 1);
  if (hi === lo) hi = lo + 1;
  const x = (i) => pad.l + (points.length === 1 ? (w - pad.l - pad.r) / 2 : (i * (w - pad.l - pad.r)) / (points.length - 1));
  const y = (v) => pad.t + ((hi - v) * (height - pad.t - pad.b)) / (hi - lo);
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
  const area = `${line} L${x(points.length - 1).toFixed(1)},${y(lo).toFixed(1)} L${x(0).toFixed(1)},${y(lo).toFixed(1)} Z`;
  const ticks = [lo, lo + (hi - lo) / 2, hi];
  const every = Math.ceil(points.length / 6);
  return (
    <div ref={box} style={{ width: '100%' }}>
      <svg width={w} height={height} role="img" aria-label="Perkembangan saldo dana">
        {ticks.map((t) => <g key={t}><line x1={pad.l} x2={w - pad.r} y1={y(t)} y2={y(t)} stroke="var(--line)" strokeDasharray="3 3" />
          <text x={pad.l - 6} y={y(t) + 3} textAnchor="end" fontSize="10" fill="var(--muted)">{short(t).replace('Rp', '')}</text></g>)}
        <path d={area} fill={color} opacity=".12" />
        <path d={line} fill="none" stroke={color} strokeWidth="2.4" strokeLinejoin="round" />
        {points.map((p, i) => <g key={p.key} style={{ cursor: onPoint ? 'pointer' : undefined }} onClick={onPoint ? () => onPoint(p) : undefined}>
          <circle cx={x(i)} cy={y(p.value)} r="9" fill="transparent" />
          <circle cx={x(i)} cy={y(p.value)} r={i === points.length - 1 ? 5 : 3.6} fill={color} stroke="var(--surface)" strokeWidth="1.5"><title>{p.label}: {rp(p.value)}</title></circle>
          {(i % every === 0 || i === points.length - 1) &&  <text x={x(i)} y={height - 8} textAnchor={points.length > 1 && i === points.length - 1 ? 'end' : i === 0 && points.length > 1 ? 'start' : 'middle'} fontSize="10" fill="var(--muted)">{p.label}</text>}
        </g>)}
      </svg>
    </div>
  );
}

export const monLabel = (iso) => { const [y, m] = String(iso).split('-'); return BLN[+m - 1] + ' ' + String(y).slice(2); };
