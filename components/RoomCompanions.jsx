'use client';
import {useState} from 'react';
import {supabase} from '@/lib/supabase';
import {useKos} from '@/components/KosProvider';
import {Field,run} from '@/components/ui';
import {errMsg,tgl,today} from '@/lib/format';
import {uid} from '@/lib/retail';
export function LeaveCompanion({c,d,onDone}) {
  const {bump}=useKos();
  const [open,setOpen]=useState(false), [date,setDate]=useState(today()), [busy,setBusy]=useState(false);
  async function leave(){
    setBusy(true);
    const ok=await run(()=>supabase.rpc('lease_companion_leave',{p_id:c.id,p_left:date}), 'Penghuni pendamping keluar. Sewa kamar tetap aktif.',errMsg);
    setBusy(false);
    if(ok){setOpen(false);bump();onDone?.();}
  }
  return open?<div className="stack" style={{gap:8}}><Field label="Tanggal keluar"><input type="date" value={date} min={c.joined_on} max={today()} onChange={e=>setDate(e.target.value)}/></Field><div className="row"><button onClick={()=>setOpen(false)}>Batal</button><button className="danger" disabled={busy||!date||date<c.joined_on||date>today()} onClick={leave}>Catat keluar</button></div></div>:<button className="sm" onClick={()=>setOpen(true)}>Catat keluar</button>;
}
export default function RoomCompanions({d,lease}) {
  const {bump}=useKos();
  const [add,setAdd]=useState(false), [mode,setMode]=useState('baru'), [id,setId]=useState(''), [name,setName]=useState(''), [phone,setPhone]=useState(''), [date,setDate]=useState(lease.start_date>today()?lease.start_date:today()), [busy,setBusy]=useState(false), [newId,setNewId]=useState(uid);
  if(!d.multiReady)return null;
  const people=d.activeCompanions(lease.id), room=d.roomById.get(lease.room_id);
  const roomFull=room?.capacity!=null && 1+people.length>=room.capacity;
  const free=d.occupants.filter(o=>!d.isOccupying(o.id));
  async function save(){
    if(mode==='baru'&&!name.trim()||mode==='lama'&&!id)return;
    setBusy(true);
    const ok=await run(()=>supabase.rpc('lease_companion_add',{p_lease:lease.id,p_occupant:mode==='baru'?newId:id,p_name:mode==='baru'?name.trim():null,p_phone:mode==='baru'?phone.trim():null,p_joined:date}), 'Pendamping ditambahkan. Tagihan sewa tetap satu.',errMsg);
    setBusy(false);
    if(ok){setAdd(false);setName('');setPhone('');setId('');setNewId(uid());bump();}
  }
  return <section className="panel stack" style={{gap:10}}>
    <div className="row"><b>Penghuni kamar ({1+people.length}{room?.capacity?' / '+room.capacity:''})</b><span className="chip">Satu tagihan</span></div>
    <div><b>{d.occName(lease.occupant_id)}</b><div className="small muted">Penghuni utama · penanggung jawab tagihan</div></div>
    {people.map(c=><div key={c.id} className="unitbox stack" style={{gap:6}}><b>{d.occName(c.occupant_id)}</b><span className="small muted">Pendamping · sejak {tgl(c.joined_on)}</span>{d.occById.get(c.occupant_id)?.phone&&<span className="small">{d.occById.get(c.occupant_id).phone}</span>}<LeaveCompanion c={c} d={d}/></div>)}
    {!add ? <button className="primary" disabled={roomFull} onClick={()=>setAdd(true)}>+ Penghuni pendamping</button> : <div className="stack" style={{gap:8}}>
      <div className="seg"><button className={mode==='baru'?'on':''} onClick={()=>setMode('baru')}>Baru</button><button className={mode==='lama'?'on':''} disabled={!free.length} onClick={()=>{setMode('lama');setId(free[0]?.id||'')}}>Terdaftar</button></div>
      {mode==='baru'?<><Field label="Nama lengkap"><input maxLength={150} value={name} onChange={e=>setName(e.target.value)}/></Field><Field label="WhatsApp (opsional)"><input inputMode="tel" value={phone} onChange={e=>setPhone(e.target.value)}/></Field></>:<Field label="Pilih penghuni"><select value={id} onChange={e=>setId(e.target.value)}>{free.map(o=><option key={o.id} value={o.id}>{o.name}</option>)}</select></Field>}
      <Field label="Tanggal masuk"><input type="date" min={lease.start_date} max={lease.start_date>today()?lease.start_date:today()} value={date} onChange={e=>setDate(e.target.value)}/></Field>
      <div className="row"><button onClick={()=>setAdd(false)}>Batal</button><button className="cta" disabled={busy||roomFull||!date||(mode==='baru'?!name.trim():!id)} onClick={save}>{busy?'Menyimpan…':'Simpan pendamping'}</button></div>
    </div>}
    {roomFull&&<small className="muted">Kapasitas kamar sudah penuh. Ubah kapasitas bila diperlukan.</small>}
    <small className="muted">Penghuni pendamping tidak membuat kontrak atau tagihan baru. Pembayaran dapat dibagi di Tagihan.</small>
  </section>;
}
