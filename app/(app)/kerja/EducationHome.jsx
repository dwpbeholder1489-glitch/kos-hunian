'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { angka, errMsg, rp, tgl } from '@/lib/format';
import { canArea, educationModuleOff, tabsFor } from '@/lib/business';
import { educationFeatureEnabled } from '@/lib/education-settings.mjs';
import { useKos } from '@/components/KosProvider';
import Dashboard, { useDashPrefs } from '@/components/Dashboard';
import { lockedModuleForPath, moduleDetailsPath } from '@/components/ModuleAccess';
import NavIcon from '@/components/NavIcon';
import PageHelp from '@/components/PageHelp';
import Persiapan from '@/components/Persiapan';
import { Loading } from '@/components/ui';
import styles from './EducationHome.module.css';

const stats = [
  ['students','Siswa aktif','/penghuni','green'],
  ['classes','Kelas aktif','/kamar','blue'],
  ['revenue','Pendapatan bulan ini','/kas','green'],
  ['bill_count','Tagihan belum bayar','/tagihan','red'],
];
const trends = [
  ['students','Jumlah siswa tercatat','Jumlah siswa pada akhir bulan, termasuk bulan berjalan','green'],
  ['attendance','Kehadiran','Persentase hadir dari absensi yang tercatat','blue'],
  ['revenue','Pendapatan','Tagihan yang pembayarannya tercatat','gold'],
];
const monthName = (iso) => new Intl.DateTimeFormat('id-ID',{month:'short',timeZone:'UTC'}).format(new Date(iso));
const formatValue = (key,value) => value == null ? '—' : key === 'revenue' ? rp(value) : key === 'attendance' ? `${angka(value)}%` : angka(value);
const sessionPath = (row, path = 'sesi') => `/catatan/${path}?${new URLSearchParams(path === 'sesi'
  ? {buka:row.id,...(row.class_id ? {kelas:row.class_id} : {})}
  : {sesi:row.id,...(row.class_id ? {kelas:row.class_id} : {})})}`;

function ModuleGrid({ access, menu, studentPath, kos, participantLabel }) {
  const links = [
    ['/pendaftaran','Pendaftaran','/persetujuan'],['/program-paket','Program & Paket','/layanan'],
    ['/catatan/tagihan','Tagihan Les','/tagihan'],[studentPath,participantLabel,'/penghuni'],
    ['/catatan/kelas','Kelas','/kamar'],['/catatan/sesi','Jadwal','/jadwal'],
    ['/catatan/absensi','Absensi','/persetujuan'],['/catatan/evaluasi','Progres','/analisis'],
    ['/catatan/materi_tugas','Materi & Tugas','/buku-besar'],['/catatan/sertifikat','Sertifikat','/dokumen'],
    ['/laporan-analisis','Laporan','/laporan'],['/pengajar',kos.edu_settings?.instructor_label || 'Pengajar','/karyawan'],['/chat','Komunikasi','message'],['/operasional','Semua Modul','/operasional'],
  ];
  const swim=kos.edu_settings?.preset==='renang'||/\b(renang|swim|aquatic)\b/i.test(kos.name);
  if(swim) links.splice(6,0,['/catatan/sesi?tab=kosong','Slot Pelatih','/jadwal'],['/catatan/sesi?tab=fasilitas','Data Kolam','/kamar']);
  if(swim) links.push(['/kas','Kas','/kas'],['/catatan/tagihan?tab=payments','Pemasukan Les','/tagihan'],['/kas?baru=keluar','Catat Pengeluaran','/pengeluaran'],['/sdm?tab=gaji','Gaji & Honor','/sdm']);
  return <nav className={styles.modules} aria-label="Pintasan modul pendidikan">{links.filter(([href]) => !educationModuleOff(kos,href.split('?')[0])&&(href === '/operasional' || menu.has(href.split('?')[0]) || lockedModuleForPath(access,href.split('?')[0]))).map(([href,label,icon]) => {
    const locked = lockedModuleForPath(access,href.split('?')[0]);
    return <Link key={href} href={locked ? moduleDetailsPath(locked) : href} className={styles.module}>
      <NavIcon name={locked ? 'lock' : icon} size={23}/><span>{label}{locked && <small>Terkunci</small>}</span>
    </Link>;
  })}</nav>;
}

function EducationMetrics({ data, prefs, menu, targets, participantLabel }) {
  const visible = (prefs.pref.kpis?.length ? prefs.pref.kpis : prefs.kpiDefaults).map((id) => stats.find(([key]) => key === id))
    .filter((item) => item && data.metrics[item[0]] != null);
  const cells = visible.length ? visible : stats.filter(([key]) => data.metrics[key] != null);
  return <section className={styles.metrics} aria-label="Ringkasan utama">{cells.map(([key,label,icon,tone]) => {
    const value = formatValue(key,data.metrics[key]);
    const href = targets[key];
    const body = <><span className={styles.metricIcon}><NavIcon name={icon} size={21}/></span><span>
      <span className={styles.metricLabel}>{key==='students'?participantLabel+' aktif':label}</span><strong>{value}</strong>
      {key === 'bill_count' && data.metrics.bill_total != null && <small>{rp(data.metrics.bill_total)}</small>}
    </span></>;
    return menu.has(href) ? <Link key={key} href={href} className={styles.metric} data-tone={tone}>{body}</Link>
      : <div key={key} className={styles.metric} data-tone={tone}>{body}</div>;
  })}</section>;
}

function Panel({ title,icon,link,children }) {
  return <section className={styles.panel}>
    <header><span className={styles.panelTitle}><NavIcon name={icon} size={19}/><h3>{title}</h3></span>
      {link && <Link href={link}>Lihat Semua <NavIcon name="next" size={14}/></Link>}
    </header>{children}
  </section>;
}

function Agenda({ data, menu }) {
  const route = '/catatan/sesi';
  return <Panel title="Jadwal Hari Ini" icon="/jadwal" link={menu.has(route) ? route : null}>
    <p className={styles.sectionMeta}>{tgl(data.date)} · {angka(data.today_count)} sesi</p>
    {data.agenda.length ? <ul className={styles.rows}>{data.agenda.map((row) => {
      const body = <><time dateTime={`${data.date}T${row.time}:00+07:00`}>{row.time}</time><span className={styles.rowCopy}><b>{row.class_name || row.title}</b><small>{[row.class_name && row.title !== row.class_name ? row.title : null,row.trainer || 'Pengajar belum diisi'].filter(Boolean).join(' · ')}</small></span>
        <span className={styles.headcount} aria-label={row.students == null ? 'Jumlah siswa belum tercatat' : `${row.students} siswa`}><NavIcon name="/penghuni" size={14}/>{row.students == null ? '—' : angka(row.students)}</span></>;
      return <li key={row.id}>{menu.has(route) ? <Link className={styles.agendaRow} href={sessionPath(row)}>{body}</Link> : <div className={styles.agendaRow}>{body}</div>}</li>;
    })}</ul> : <p className={styles.empty}>Belum ada sesi terjadwal hari ini.</p>}
  </Panel>;
}

function Attention({ data, menu }) {
  const notes = [];
  const x = data.attention;
  if (x.due_count > 0) {
    const first = x.dues[0];
    notes.push(['due','/tagihan',`${angka(x.due_count)} tagihan jatuh tempo`,
      first ? `Terdekat: ${tgl(first.due)} · ${rp(first.amount)}. Termasuk yang lewat atau jatuh tempo dalam 7 hari.` : '',
      '/catatan/tagihan',first ? `/catatan/tagihan?buka=${first.id}` : '/catatan/tagihan','red']);
  }
  if (x.attendance_total > 0) notes.push(['attendance','/jadwal',`${angka(x.attendance_total)} absensi perlu dicek`,
    'Siswa tercatat alpa atau belum memiliki catatan hadir pada sesi yang sudah dimulai.',
    '/catatan/absensi',x.attendance_target ? sessionPath(x.attendance_target,'absensi') : '/catatan/absensi','gold']);
  if (x.task_total > 0) notes.push(['tasks','/buku-besar',`${angka(x.task_total)} tugas belum diperiksa`,
    'Buka tugas untuk meninjau jawaban atau menandainya sudah diperiksa.',
    '/catatan/materi_tugas',x.task_id ? `/catatan/materi_tugas?${x.task_legacy===false?'tab=tugas&progres=1&':'lama=1&'}buka=${x.task_id}` : '/catatan/materi_tugas','blue']);
  return <Panel title="Perhatian Khusus" icon="/pengingat">
    {notes.length ? <ul className={styles.rows}>{notes.map(([id,icon,title,sub,base,href,tone]) => {
      const body = <><NavIcon name={icon} size={18}/><span className={styles.rowCopy}><b>{title}</b><small>{sub}</small></span><NavIcon name="next" size={13}/></>;
      return <li key={id} data-tone={tone}>{menu.has(base) ? <Link className={styles.attentionRow} href={href}>{body}</Link> : <div className={styles.attentionRow}>{body}</div>}</li>;
    })}</ul> : <p className={styles.empty}>Belum ada catatan yang perlu ditindaklanjuti.</p>}
  </Panel>;
}

function Trends({ data, featureOn, participantLabel }) {
  const [period,setPeriod] = useState(6);
  const points = data.trend.slice(-period);
  const available = trends.filter(([key]) => key==='students'?featureOn('participants'):key==='attendance'?featureOn('attendance'):data.finance&&featureOn('billing'));
  return <section className={styles.panel} aria-labelledby="edu-trends">
    <header><span className={styles.panelTitle}><NavIcon name="/analisis" size={19}/><h3 id="edu-trends">Tren Pendidikan</h3></span>
      <select aria-label="Periode grafik" value={period} onChange={(e) => setPeriod(Number(e.target.value))}>
        <option value={6}>6 bulan</option><option value={3}>3 bulan</option>
      </select></header>
    <div className={styles.charts}>{available.map(([key,label,description,tone]) => {
      const max = key === 'attendance' ? 100 : Math.max(1,...points.map((p) => Number(p[key] || 0)));
      return <section className={styles.chart} key={key} data-tone={tone}>
        <h4>{key==='students'?'Jumlah '+participantLabel.toLowerCase()+' tercatat':label}</h4><p>{key==='students'?'Jumlah pada akhir bulan, termasuk bulan berjalan.':description}</p>
        <div className={styles.chartLast}>{formatValue(key,points.at(-1)?.[key])}</div>
        <div className={styles.bars} aria-hidden="true">{points.map((p) => <div key={p.month} title={`${monthName(p.month)} · ${formatValue(key,p[key])}`}>
          <span className={styles.barTrack}>{p[key] == null ? <i className={styles.missing}/> : <i style={{height:`${Math.max(3,100 * Number(p[key]) / max)}%`}}/>}</span>
          <span>{monthName(p.month)}</span>
        </div>)}</div>
        <details className={styles.chartData}><summary>Lihat data</summary>
          <dl>{points.map((p) => <div key={p.month}><dt>{monthName(p.month)} {p.month.slice(0,4)}</dt><dd>{formatValue(key,p[key])}</dd></div>)}</dl>
        </details>
      </section>;
    })}</div>
  </section>;
}

export default function EducationHome() {
  const { kos, kosId, ver, moduleAccess } = useKos();
  const [result,setResult] = useState(null);
  const [retry,setRetry] = useState(0);
  const prefs = useDashPrefs('pendidikan');
  useEffect(() => {
    if (!kosId) return;
    let active = true;
    const refresh = () => supabase.rpc('edu_dashboard',{p_kos:kosId}).then(({data,error}) => {
      if (active) setResult({kosId,data,error});
    });
    refresh();
    const timer = setInterval(() => {if (document.visibilityState === 'visible') refresh();},300000);
    return () => {active=false;clearInterval(timer);};
  },[kosId,ver,retry]);
  const current = result?.kosId === kosId ? result : null;
  const menu = new Set(tabsFor(kos).map(([href]) => href));
  const studentPath = menu.has('/catatan/siswa') ? '/catatan/siswa' : '/catatan/peserta';
  const targets = {students:studentPath,classes:'/catatan/kelas',revenue:'/laporan-kustom',bill_count:'/catatan/tagihan'};
  const featureOn=(key)=>educationFeatureEnabled(kos?.edu_settings,key);
  const participantLabel=kos?.edu_settings?.participant_label || 'Peserta';
  const original=current?.data;
  const data=original?{...original,metrics:{...original.metrics,
    ...(!featureOn('participants')?{students:null}:{}),...(!featureOn('classes')?{classes:null}:{}),
    ...(!featureOn('billing')?{revenue:null,bill_count:null,bill_total:null}:{}),
  },attention:{...original.attention,...(!featureOn('billing')?{due_count:0}:{}),
    ...(!featureOn('attendance')?{attendance_total:0}:{}),...(!featureOn('assignments')?{task_total:0}:{}),
  }}:null;
  const kpis = stats.filter(([key]) => data?.metrics[key] != null).map(([id,label]) => ({id,label:id==='students'?participantLabel+' aktif':label}));
  prefs.kpiDefaults = kpis.map(({id}) => id);
  const widgets = [
    {id:'ringkasan',title:'Ringkasan utama',size:'full',node:data && <EducationMetrics data={data} prefs={prefs} menu={menu} targets={targets} participantLabel={participantLabel}/>},
    {id:'agenda',title:'Jadwal hari ini',size:'normal',node:data && featureOn('schedule') && <Agenda data={data} menu={menu}/>},
    {id:'perhatian',title:'Perhatian khusus',size:'normal',node:data && <Attention data={data} menu={menu}/>},
    {id:'modul',title:'Pintasan modul',size:'full',node:<ModuleGrid access={moduleAccess} menu={menu} studentPath={studentPath} kos={kos} participantLabel={participantLabel}/>},
    {id:'tren',title:'Tren pendidikan',size:'full',node:data && <Trends data={data} featureOn={featureOn} participantLabel={participantLabel}/>},
    {id:'persiapan',title:'Persiapan bisnis',size:'full',node:canArea(kos,'settings') && <Persiapan kos={kos}/>},
  ];
  const swim = kos.edu_settings?.preset==='renang'||/\b(renang|swim|aquatic)\b/i.test(kos.name);
  return <div className={styles.home}><Dashboard id="pendidikan" kosId={kosId} prefs={prefs} kpis={kpis} widgets={widgets} header={(configure) => <>
    <section className={styles.banner} aria-label="Pendidikan & Pelatihan" data-swim={swim || undefined}>
      <div><span>Pendidikan &amp; Pelatihan</span><h1>{kos.name}</h1><p>Pantau {participantLabel.toLowerCase()}, kelas, dan kegiatan belajar.</p></div>
      <img alt="" src={swim ? '/peserta-renang.webp' : '/beranda-pendidikan.webp'} fetchPriority="high"/>
    </section>
    <header className={styles.pageHead}>
      <div><h2>Beranda Pendidikan</h2><PageHelp page="beranda-pendidikan"/></div>
      <div>{configure}{menu.has('/halaman')&&<Link className={styles.addStudent} href="/halaman"><NavIcon name="/halaman" size={17}/> Portal Bisnis</Link>}{menu.has(studentPath) && <Link className={styles.addStudent} href={`${studentPath}?baru=1`}><NavIcon name="plus" size={17}/> Tambah {participantLabel}</Link>}</div>
    </header>
    {!current && <Loading rows={3}/>}
    {current?.error && <div role="alert" className="notice bad">{errMsg(current.error)} <button type="button" className="sm" onClick={() => setRetry((n) => n+1)}>Coba lagi</button></div>}
  </>}/></div>;
}
