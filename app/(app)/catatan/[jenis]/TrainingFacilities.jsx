'use client';
import { useEffect, useState } from 'react';
import { useKos } from '@/components/KosProvider';
import { supabase } from '@/lib/supabase';
import { EducationPanel, EducationStats } from '@/components/Education';
import { ModuleNote } from '@/components/ModulePage';
import { Empty, Field, Loading, Sheet, toast } from '@/components/ui';
import { errMsg, rp } from '@/lib/format';
import styles from './Schedule.module.css';

const blank = {name:'',address:'',capacity:10,rental_per_session:0,active:true};
const statusLabels = {free:'Tersedia',busy:'Ada sesi',off:'Tidak bertugas',outside:'Di luar shift',unknown:'Jam shift belum diatur'};
const statusClass = {free:'good',busy:'bad',off:'void',outside:'gold',unknown:'gold'};
export function useTrainingFacilities(enabled=true) {
  const {kosId,ver} = useKos();
  const [state,setState]=useState(null);
  useEffect(()=>{
    if(!kosId||!enabled)return;
    let current=true;
    supabase.rpc('edu_facility_list',{p_kos:kosId}).then(({data,error})=>{
      if(current)setState({kosId,ver,rows:data||[],error:error?errMsg(error):''});
    });
    return()=>{current=false;};
  },[kosId,ver,enabled]);
  return state&&state.kosId===kosId&&state.ver===ver ? state : {rows:[],loading:enabled,error:''};
}
export function TrainingFacilities({facilities,canEdit,onPick,swim}) {
  const {kosId,bump}=useKos();
  const [editing,setEditing]=useState(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const title=swim?'Data Kolam':'Fasilitas Latihan';
  const edit=(row)=>{setError('');setEditing({...row});};
  const submit=async(e)=>{
    e.preventDefault();if(busy)return;
    setBusy(true);setError('');
    const {id,name,address,capacity,rental_per_session,active}=editing;
    const {error}=await supabase.rpc('edu_facility_save',{p_kos:kosId,p_id:id||null,p:{name,address,capacity,rental_per_session,active}});
    setBusy(false);
    if(error){setError(errMsg(error));return;}
    setEditing(null);toast('Fasilitas tersimpan');bump();
  };
  const update=(key,value)=>setEditing(p=>({...p,[key]:value}));
  const rows=facilities.rows;
  return <EducationPanel title={title} icon="/kamar">
    {facilities.loading?<Loading/>:facilities.error?<p role="alert" className="notice bad">{facilities.error}</p>:<>
      <EducationStats items={[[swim?'Kolam aktif':'Fasilitas aktif',rows.filter(r=>r.active).length,'/kamar','green'],['Nonaktif',rows.filter(r=>!r.active).length,'/jadwal','gold']]}/>
      {canEdit&&<button type="button" className="primary sm" onClick={()=>edit(blank)}>+ Tambah {swim?'Kolam':'Fasilitas'}</button>}
      {!rows.length?<Empty title={'Belum ada '+(swim?'kolam':'fasilitas')} text="Tambahkan lokasi latihan untuk dipilih saat membuat jadwal."/>:
        <div className={styles.facilityList}>{rows.map(r=><div className={styles.facilityRow} key={r.id}>
          <div><b>{r.name}</b><small>{r.address||'Alamat belum diisi'}</small><small>Kapasitas {r.capacity} peserta · {rp(r.rental_per_session)}/sesi</small></div>
          <span className={'chip '+(r.active?'good':'void')}>{r.active?'Aktif':'Nonaktif'}</span>
          <div className={styles.facilityActions}>
            {canEdit&&r.active&&<button className="sm" type="button" onClick={()=>onPick(r.name)}>Buat jadwal</button>}
            {canEdit&&<button className="sm ghost" type="button" onClick={()=>edit(r)}>Ubah</button>}
          </div>
        </div>)}</div>}
      <ModuleNote>Tarif sewa adalah estimasi per sesi, bukan pembayaran. Catat biaya aktual sekali saja melalui Pengeluaran. Riwayat lokasi tetap tersedia ketika fasilitas dinonaktifkan.</ModuleNote>
    </>}
    {editing&&<Sheet screen title={(editing.id?'Ubah ':'Tambah ')+(swim?'Kolam':'Fasilitas')} onClose={()=>{if(!busy)setEditing(null);}}
      footer={<button className="primary" type="submit" form="edu-facility-form" disabled={busy}>{busy?'Menyimpan…':'Simpan'}</button>}>
      <form id="edu-facility-form" className={styles.stack} onSubmit={submit}>
        <EducationPanel title="Informasi lokasi" icon="/kamar">
          <Field label="Nama *"><input required minLength={2} maxLength={120} readOnly={!!editing.id} value={editing.name} onChange={e=>update('name',e.target.value)}/></Field>
          <Field label="Alamat"><textarea rows={2} maxLength={300} value={editing.address} onChange={e=>update('address',e.target.value)}/></Field>
          <div className={styles.pair}>
            <Field label="Kapasitas peserta *"><input required type="number" min={1} max={1000} value={editing.capacity} onChange={e=>update('capacity',e.target.value)}/></Field>
            <Field label="Sewa per sesi (Rp)"><input type="number" min={0} max={999999999999} step="0.01" value={editing.rental_per_session} onChange={e=>update('rental_per_session',e.target.value)}/></Field>
          </div>
          <Field label="Status"><select value={String(editing.active)} onChange={e=>update('active',e.target.value==='true')}><option value="true">Aktif</option><option value="false">Nonaktif</option></select></Field>
          {editing.id&&<small>Nama tetap untuk menjaga hubungan dengan riwayat jadwal.</small>}
        </EducationPanel>
        {error&&<p className="notice bad" role="alert">{error}</p>}
      </form>
    </Sheet>}
  </EducationPanel>;
}

export function TrainingAvailability({date,start,end,skip=null,onPickCoach,onPickFacility,swim}) {
  const {kosId,ver,kos}=useKos();
  const [result,setResult]=useState(null);
  const key=[kosId,ver,date,start,end,skip].join('|');
  const valid=Boolean(date&&start&&end&&start<end);
  useEffect(()=>{
    setResult(null);
    if(!valid||!kosId)return;
    let current=true;
    supabase.rpc('edu_training_availability',{p_kos:kosId,p_date:date,p_start:start,p_end:end,p_skip:skip}).then(({data,error})=>{
      if(current)setResult({key,data,error:error?errMsg(error):''});
    });
    return()=>{current=false;};
  },[key,valid,kosId,date,start,end,skip]);
  const ready=result?.key===key;
  const person=kos?.edu_settings?.instructor_label||'Pengajar';
  return <EducationPanel title={'Ketersediaan '+person+(swim?' & Kolam':' & Lokasi')} icon="/jadwal">
    {!valid?<p className="muted">Tentukan tanggal serta jam mulai dan selesai.</p>:!ready?<Loading/>:result.error?<p className="notice bad" role="alert">{result.error}</p>:<>
      <p className="small muted">{date} · {start}–{end} WIB</p>
      <EducationStats items={[[person+' tersedia',result.data.coaches.filter(c=>c.status==='free').length,'/karyawan','green'],[swim?'Kolam kosong':'Lokasi kosong',result.data.facilities.filter(f=>f.status==='free').length,'/kamar','blue']]}/>
      {[{title:person,rows:result.data.coaches,pick:onPickCoach,identity:'staff_id'},{title:swim?'Kolam':'Fasilitas',rows:result.data.facilities,pick:onPickFacility,identity:'id'}].map(group=><div key={group.title}>
        <b>{group.title}</b>
        {!group.rows.length?<p className="small muted">Belum ada data aktif.</p>:<div className={styles.facilityList}>{group.rows.map(r=><div className={styles.facilityRow} key={r[group.identity]}>
          <div><b>{r.name}</b>{r.capacity&&<small>{r.capacity} peserta</small>}</div>
          <span className={'chip '+statusClass[r.status]}>{statusLabels[r.status]}</span>
          {r.status==='free'&&group.pick&&<button className="sm" type="button" onClick={()=>group.pick(r.schedule_name||r.name)}>Pilih</button>}
        </div>)}</div>}
      </div>)}
      <ModuleNote>Slot tersedia berdasarkan shift dan sesi yang tercatat. Jam kerja tanpa shift belum dianggap pasti tersedia. Bentrok tetap diperiksa saat menyimpan jadwal.</ModuleNote>
    </>}
  </EducationPanel>;
}
