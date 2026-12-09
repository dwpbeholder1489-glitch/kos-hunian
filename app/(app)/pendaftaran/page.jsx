'use client';
import { useNavigationState } from '@/components/NavigationBack';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useKos } from '@/components/KosProvider';
import { canArea } from '@/lib/business';
import { errMsg, rp, tgl, tglTs } from '@/lib/format';
import { DataTable, FilterToolbar } from '@/components/Page';
import { ModulePage, ModuleHero, ModuleActions, ModuleNote } from '@/components/ModulePage';
import NavIcon from '@/components/NavIcon';
import Lampiran from '@/components/Lampiran';
import { Empty, Loading, Sheet, toast } from '@/components/ui';
import { AdmissionForm, AdmissionActions, useAdmissionForm, EducationPanel, EducationTabs, EducationStats, EducationFacts, registrationNumber } from '@/components/Education';
import styles from '@/components/Education.module.css';
import { ParticipantAvatar, saveParticipantPhoto } from '../catatan/ParticipantViews';

const statuses = ['Menunggu','Diterima','Ditolak','Daftar tunggu'];
const tone = {Menunggu:'gold',Diterima:'good',Ditolak:'bad','Daftar tunggu':'info'};
const statusChip = (status) => <span className={`chip ${tone[status]}`}>{status}</span>;

export default function Pendaftaran() {
  const { kos, kosId, ver, bump } = useKos();
  const search = useSearchParams();
  const portalOnly=search.get('asal')==='portal';
  const initialNew = search.get('baru');
  const [creating,setCreating] = useState(Boolean(initialNew));
  const requested = search.get('buka');
  const [open,setOpen] = useState(requested);
  useEffect(() => setOpen(requested),[requested]);
  const [data,setData] = useState(null);
  const [catalog,setCatalog] = useState(null);
  const [error,setError] = useState('');
  const [status,setStatus] = useNavigationState('pendaftaran.status', 'Semua');
  const [program,setProgram] = useState('');
  const [query,setQuery] = useNavigationState('pendaftaran.query', '');
  useEffect(() => { setCreating(Boolean(initialNew)); },[initialNew]);
  useEffect(() => {
    if (!kosId) return;
    let active = true;
    Promise.all([supabase.rpc('edu_admission_list',{p_kos:kosId}),supabase.rpc('edu_catalog',{p_kos:kosId})]).then(([registrations,options]) => {
      if (!active) return;
      const failure = registrations.error || options.error;
      setError(failure ? errMsg(failure) : '');
      if (!failure) { setData(registrations.data); setCatalog(options.data); }
    });
    return () => { active = false; };
  },[kosId,ver]);
  if (error) return <div className="notice bad">{error}</div>;
  if (!data || !catalog) return <Loading/>;
  const sourceRows=portalOnly?data.rows.filter((r)=>r.source==='Portal online'):data.rows;
  const count = (s) => sourceRows.filter((r) => r.status === s).length;
  const programName = (id) => catalog.programs.find((p) => p.id === id)?.name;
  const rows = sourceRows.filter((r) => (status === 'Semua' || r.status === status) && (!program || r.program_id === program) &&
    [r.identity_data.name,r.identity_data.phone,programName(r.program_id),registrationNumber(r.number)].some((v) => v?.toLowerCase().includes(query.trim().toLowerCase())));
  const current = data.rows.find((row) => row.id === open);
  return <ModulePage>
    <ModuleHero title={portalOnly?"Pendaftaran Online":"Pendaftaran"} desc="Kelola calon peserta dari pendaftaran hingga persetujuan."
      art="persetujuan" help="pendaftaran"/>
    <ModuleActions items={[
      portalOnly&&{key:'hub',label:'Portal Bisnis',icon:'/halaman',href:'/halaman'},
      { key:'baru', label:'Pendaftaran Baru', icon:'plus', primary:true, onClick:() => setCreating(true) },
      data.slug && { key:'portal', label:'Portal Online', icon:'/halaman', href:`/b/${data.slug}/pendaftaran` },
    ]}/>
    {!data.slug && canArea(kos,'settings') && <ModuleNote>Portal online tersedia setelah Halaman Bisnis diterbitkan dan tarif ditampilkan.</ModuleNote>}
    <EducationStats items={[
      ['Pendaftar',data.rows.length,'/penghuni','blue'],['Menunggu',count('Menunggu'),'/jadwal','gold'],
      ['Diterima',count('Diterima'),'/persetujuan','green'],['Ditolak',count('Ditolak'),'/aktivitas','red'],
    ]}/>
    <EducationTabs tabs={['Semua',...statuses].map((s) => [s,`${s} (${s === 'Semua' ? sourceRows.length : count(s)})`])} active={status} onChange={setStatus}/>
    <FilterToolbar q={query} onQ={setQuery} placeholder="Cari nama, no. HP, atau program…"/>
    <select aria-label="Saring program pilihan" value={program} onChange={(e) => setProgram(e.target.value)}><option value="">Semua program</option>{catalog.programs.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
    {rows.length ? <DataTable rows={rows} caption="Pendaftaran peserta" rowLabel={(r) => r.identity_data.name} onRow={(r) => setOpen(r.id)} pageSize={10}
      columns={[
        {key:'name',label:'Calon peserta',render:(r) => <b>{r.identity_data.name}</b>},
        {key:'no',label:'Nomor',render:(r) => registrationNumber(r.number)},
        {key:'program',label:'Program',render:(r) => programName(r.program_id) || r.package_name},
        {key:'date',label:'Tanggal daftar',sort:(r)=>r.created_at,render:(r)=>tglTs(r.created_at)},
        {key:'status',label:'Status',render:(r)=>statusChip(r.status)},
        {key:'payment',label:'Pembayaran',render:(r)=>r.payment_status||'—'},
      ]}
      card={(r) => <div className={styles.row}><ParticipantAvatar entity="edu_admission" id={r.id} name={r.identity_data.name}/><span className="main"><b>{r.identity_data.name}</b><small>{programName(r.program_id) || r.package_name}</small><small className="muted">Daftar: {tglTs(r.created_at)} · {r.source}</small>{r.payment_status&&<small>Pembayaran · {r.payment_status}</small>}</span>{statusChip(r.status)}</div>}/>
      : <Empty title="Belum ada pendaftaran yang cocok" text={data.rows.length ? 'Ubah pencarian atau filter status.' : 'Tekan Pendaftaran Baru untuk menambah calon peserta.'}/>}
    {creating && <NewAdmission kosId={kosId} catalog={catalog} onClose={() => setCreating(false)} onSaved={(id) => {setCreating(false); setOpen(id); bump();}}/>}
    {current && <AdmissionDetail key={current.id} row={current} catalog={catalog} kos={kos} onClose={() => setOpen(null)} onChanged={bump}/>}
  </ModulePage>;
}

function NewAdmission({ kosId,catalog,onClose,onSaved }) {
  const {kos}=useKos();
  const [photo,setPhoto] = useState(null);
  const form = useAdmissionForm(catalog,async (input) => {
    const {data,error} = await supabase.rpc('edu_admission_save',{p_kos:kosId,p:input});
    if (error) throw new Error(errMsg(error));
    let warning;
    if (photo) {
      try { await saveParticipantPhoto(photo,data.id,'edu_admission'); }
      catch { warning = 'Pendaftaran tersimpan. Unggah ulang foto dari tab Dokumen.'; }
    }
    onSaved(data.id);
    if (warning) toast(warning);
  },'',null,undefined,kos?.edu_settings);
  return <Sheet screen title={['Tambah Pendaftaran','Pilih Program & Jadwal','Konfirmasi Pendaftaran'][form.step]} onClose={onClose}
    footer={<AdmissionActions id="new-admission" form={form}/>}>
    <AdmissionForm id="new-admission" catalog={catalog} form={form} photoInput={<label className={styles.photoPick}><NavIcon name="/media" size={20}/>{photo?.name || 'Tambah foto'}
      <input type="file" accept="image/jpeg,image/png,image/webp,image/heic" aria-label="Tambah foto pendaftaran" onChange={(e) => setPhoto(e.target.files?.[0] || null)}/>
    </label>}/>
  </Sheet>;
}

function AdmissionDetail({ row,catalog,kos,onClose,onChanged }) {
  const [tab,setTab] = useState('info');
  const [note,setNote] = useState(row.note || '');
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const [finalized,setFinalized] = useState(null);
  const [placement,setPlacement] = useState({classId:row.class_id || '',sessionId:row.session_id || ''});
  const x = row.identity_data;
  const program = catalog.programs.find((p) => p.id === row.program_id);
  const cls = catalog.classes.find((p) => p.id === row.class_id);
  const session = catalog.sessions.find((p) => p.id === row.session_id);
  const participant = kos.bb?.menu.find(([key]) => key === 'siswa')?.[0] || 'peserta';
  const place = async () => {
    if (busy) return;
    setError('');setBusy(true);
    const {error:failure} = await supabase.rpc('edu_admission_place',{p_kos:kos.id,p_id:row.id,p_class:placement.classId || null,p_session:placement.sessionId || null});
    setBusy(false);
    if (failure) { setError(errMsg(failure)); return; }
    onChanged();
    toast('Pilihan kelas dan jadwal disimpan');
  };
  const decide = async (next) => {
    if (busy) return;
    if (next === 'Diterima' && (placement.classId !== (row.class_id || '') || placement.sessionId !== (row.session_id || ''))) {
      setTab('program');setError('Simpan pilihan kelas dan jadwal sebelum menerima pendaftaran.');return;
    }
    if (next === 'Ditolak' && !note.trim()) {setTab('catatan');setError('Isi catatan alasan penolakan terlebih dahulu.');return;}
    setBusy(true);
    setError('');
    const {data,error:failure} = await supabase.rpc('edu_admission_decide',{p_kos:kos.id,p_id:row.id,p_status:next,p_note:note});
    setBusy(false);
    if (failure) { setError(errMsg(failure)); return; }
    setFinalized(data);
    onChanged();
  };
  const decision = finalized || row;
  const canDecide = canArea(kos,'settings') && ['Menunggu','Daftar tunggu'].includes(decision.status);
  return <Sheet screen title="Detail Pendaftaran" onClose={onClose} footer={canDecide && <div className={styles.actions}>
    <button type="button" disabled={busy} onClick={() => decide('Ditolak')}>Tolak</button>
    <button type="button" disabled={busy} onClick={() => decide(decision.status === 'Daftar tunggu' ? 'Menunggu' : 'Daftar tunggu')}>{decision.status === 'Daftar tunggu' ? 'Tinjau ulang' : 'Daftar tunggu'}</button>
    <button type="button" className="primary" disabled={busy} onClick={() => decide('Diterima')}>{busy ? 'Memproses…' : '✓ Terima & Buat Peserta'}</button>
  </div>}>
    <div className={styles.hero} data-swim={/renang|swim/i.test(program?.name || '') || undefined}><ParticipantAvatar entity="edu_admission" id={row.id} name={x.name}/>
      <div><h3>{x.name}</h3><span className="chip info">{registrationNumber(row.number)}</span> {statusChip(decision.status)}<small className="muted" style={{display:'block'}}>Daftar: {tglTs(row.created_at)} · {row.source}</small></div>
    </div>
    <EducationTabs tabs={ [['info','Informasi'],['program','Program'],['dokumen','Dokumen'],['catatan','Catatan']] } active={tab} onChange={setTab}/>
    {error && <div role="alert" className="notice bad">{error}</div>}
    {tab === 'info' && <>
      <EducationPanel title="Data Calon Peserta" icon="/penghuni"><EducationFacts items={[['Nama lengkap',x.name],['Jenis kelamin',x.gender],['Tanggal lahir',x.birth?tgl(x.birth):null],['Alamat',x.address || null]]}/></EducationPanel>
      <EducationPanel title={x.guardian?'Kontak & Wali':'Kontak Pendaftar'} icon="/karyawan"><EducationFacts items={[
        ...(x.guardian?[['Nama wali',x.guardian],['Hubungan',x.relation || null]]:[]),
        ['No. HP / WhatsApp',x.phone],['Email',x.email || null],
      ]}/></EducationPanel>
      {!!Object.keys(x.extra||{}).length&&<EducationPanel title="Informasi Tambahan" icon="/catatan"><EducationFacts items={Object.entries(x.extra).map(([key,value])=>[
        kos?.edu_settings?.extra_fields?.find((f)=>f.key===key)?.label || key,
        typeof value==='boolean' ? (value?'Ya':'Tidak') : String(value??''),
      ])}/></EducationPanel>}
    </>}
    {tab === 'program' && <EducationPanel title="Program, Paket & Biaya" icon="/layanan"><EducationFacts items={[
      ['Program',program?.name],['Paket',row.package_name],['Kelas',cls?.name],['Jadwal',session?.name],['Masa berlaku',`${row.valid_days} hari`],['Biaya saat mendaftar',rp(row.quoted_price)],['Pembayaran',row.payment_status],
    ]}/>
      {canDecide && <>
        <label className="stack">Pilih kelas<select value={placement.classId} onChange={(e) => setPlacement({classId:e.target.value,sessionId:''})}>
          <option value="">Tentukan nanti</option>{catalog.classes.filter((item) => item.program_id === row.program_id).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>
        <label className="stack">Pilih sesi<select disabled={!placement.classId} value={placement.sessionId} onChange={(e) => setPlacement({...placement,sessionId:e.target.value})}>
          <option value="">Tentukan nanti</option>{catalog.sessions.filter((item) => item.class_id === placement.classId).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>
        <button type="button" disabled={busy} onClick={place}>Simpan Kelas & Jadwal</button>
      </>}
    </EducationPanel>}
    {tab === 'dokumen' && <Lampiran entity="edu_admission" id={row.id} title="Dokumen Pendaftaran" hint="Simpan foto dan berkas persyaratan calon peserta."/>}
    {tab === 'catatan' && <EducationPanel title="Catatan & Persetujuan" icon="/aktivitas">
      {canDecide ? <label className="stack">Catatan keputusan<textarea maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)}/></label> : <p>{row.note || 'Belum ada catatan.'}</p>}
      <EducationFacts items={[['Status',decision.status],['Diputuskan oleh',row.decided_by],['Tanggal keputusan',row.decided_at ? tglTs(row.decided_at) : null]]}/>
    </EducationPanel>}
    {decision.participant_id && <EducationPanel title="Hasil Pendaftaran" icon="/persetujuan">
      <Link href={`/catatan/${participant}?buka=${decision.participant_id}`}>Lihat peserta yang dibuat →</Link>
      {decision.bill_id && canArea(kos,'finance') && <Link href={`/catatan/tagihan?buka=${decision.bill_id}`}>Lihat tagihan yang diterbitkan →</Link>}
    </EducationPanel>}
  </Sheet>;
}
