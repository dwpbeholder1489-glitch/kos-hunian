'use client';
import { useEffect, useId, useRef, useState } from 'react';
import { angka, rp, tgl } from '@/lib/format';
import styles from './terminal.module.css';

const chartLabels = { revenue: 'Omzet', profit: 'Laba kotor', qty: 'Volume', stock: 'Stok' };
export const metrics = Object.entries(chartLabels);
const compact = new Intl.NumberFormat('id-ID', { notation: 'compact', maximumFractionDigits: 1 });
const shortDate = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', timeZone: 'UTC' });

export function Chart({ rows, metric, unit, prices = false }) {
  const gradient = useId();
  const [index, setIndex] = useState(null);
  const [narrow, setNarrow] = useState(false);
  const chartRef = useRef(null);
  const primary = rows.map((day) => day[prices ? 'price' : metric]);
  const secondary = prices ? rows.map((day) => day.unitCost) : metric === 'revenue' ? rows.map((day) => day.average) : [];
  const values = [...primary, ...secondary].filter((value) => value != null);
  const hasValues = values.length > 0;
  useEffect(() => {
    const element = chartRef.current;
    if (!element) return;
    const resize = () => setNarrow(element.clientWidth < 480);
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    return () => observer.disconnect();
  }, [hasValues]);
  if (!hasValues) return <div className={styles.empty}>Belum ada data untuk grafik ini.</div>;
  const W = narrow ? 350 : 720, H = narrow ? 192 : prices ? 177 : 254;
  const left = narrow ? 49 : 57, right = W - 29, top = 13, bottom = H - 32;
  const high = Math.max(...values);
  const low = Math.min(...values);
  const spread = Math.max(high - low, Math.abs(high) * .08, 1);
  const min = low - spread * .12;
  const max = high + spread * .12;
  const x = (i) => left + (right - left) * i / Math.max(rows.length - 1, 1);
  const y = (value) => top + (bottom - top) * (max - value) / (max - min);
  const line = (series) => series.map((value, i) => value == null ? '' : `${series[i - 1] == null ? 'M' : 'L'}${x(i)},${y(value)}`).join(' ');
  const filled = primary.every((value) => value != null);
  const point = index == null ? null : rows[index];
  const format = (value) => value == null ? '—' : prices || metric === 'revenue' || metric === 'profit' ? rp(value) : `${angka(value)} ${unit}`;
  const tickCount = Math.min(narrow ? 4 : 6, rows.length);
  const ticks = Array.from({ length: tickCount }, (_, i) => Math.round(i * (rows.length - 1) / Math.max(tickCount - 1, 1)));
  const selectPoint = (event) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    setIndex(Math.max(0, Math.min(rows.length - 1, Math.round((event.clientX - bounds.left) / bounds.width * (rows.length - 1)))));
  };
  return <div ref={chartRef} className={styles.chart}>
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={prices ? 'Grafik harga transaksi dan HPP' : `Grafik harian ${chartLabels[metric]}`}>
      <defs><linearGradient id={gradient} x1="0%" y1="0%" x2="0%" y2="100%" gradientUnits="objectBoundingBox"><stop offset="0%" stopColor="#48ae79" stopOpacity=".28" /><stop offset="100%" stopColor="#48ae79" stopOpacity=".02" /></linearGradient></defs>
      {Array.from({ length: 5 }, (_, i) => {
        const value = max - (max - min) * i / 4;
        return <g key={i}><line x1={left} x2={right} y1={y(value)} y2={y(value)} className={styles.gridline} /><text x={left - 10} y={y(value) + 4} textAnchor="end">{compact.format(value)}</text></g>;
      })}
      {filled && <path d={`${line(primary)} L${right},${bottom} H${left} Z`} fill={`url(#${gradient})`} />}
      {secondary.length > 0 && <path d={line(secondary)} className={styles.secondaryLine} />}
      <path d={line(primary)} className={styles.primaryLine} />
      {prices && primary.map((value, i) => value != null && <circle key={i} cx={x(i)} cy={y(value)} r={rows.length > 40 ? 1.4 : 3} className={styles.point} />)}
      {ticks.map((i) => <text key={i} x={x(i)} y={H - 9} textAnchor="middle">{shortDate.format(new Date(rows[i].date))}</text>)}
      {point && <g><line x1={x(index)} x2={x(index)} y1={top} y2={bottom} className={styles.crosshair} />{primary[index] != null && <circle cx={x(index)} cy={y(primary[index])} r="5" className={styles.point} />}</g>}
      <rect x={left} y={top} width={right - left} height={bottom - top} fill="transparent" onPointerLeave={() => setIndex(null)}
        onPointerDown={selectPoint} onPointerMove={selectPoint} />
    </svg>
    {point && <div className={styles.tooltip} style={{ left: index >= rows.length / 2 ? 'auto' : '16%', right: index >= rows.length / 2 ? '6%' : 'auto' }}>
      <b>{tgl(point.date)}</b><span>{prices ? 'Harga transaksi' : chartLabels[metric]} <strong>{format(primary[index])}</strong></span>
      {secondary.length > 0 && <span>{prices ? 'HPP / satuan' : 'Rata-rata 7 hari'} <strong>{format(secondary[index])}</strong></span>}
    </div>}
    <div className={styles.legend}><span>{prices ? 'Harga jual efektif' : chartLabels[metric] + ' harian'}</span>{secondary.length > 0 && <span>{prices ? 'HPP per satuan' : 'Rata-rata bergerak 7 hari'}</span>}</div>
  </div>;
}
