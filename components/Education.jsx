'use client';
import { useEffect, useState } from 'react';
import { Field } from '@/components/ui';
import NavIcon from '@/components/NavIcon';
import { rp, tglTs } from '@/lib/format';
import styles from './Education.module.css';

export function EducationPanel({ title, icon = '/catatan', children }) {
  return <section className={styles.panel}><h3><NavIcon name={icon} size={18}/>{title}</h3>{children}</section>;
}
export function EducationSteps({ labels, step }) {
  return <ol className={styles.steps} aria-label="Langkah formulir">{labels.map((label, i) => <li key={label} aria-current={i === step ? 'step' : undefined}><b>{i < step ? '✓' : i + 1}</b>{label}</li>)}</ol>;
}
export function EducationTabs({ tabs, active, onChange }) {
  return <div className={styles.tabs}>{tabs.map(([key,label]) => <button type="button" key={key} aria-pressed={active === key} onClick={() => onChange(key)}>{label}</button>)}</div>;
}
export function EducationStats({ items }) {
  return <div className={styles.tiles}>{items.map(([title,value,icon,tone]) => <div key={title} data-tone={tone}><NavIcon name={icon} size={19}/><b>{value}</b><small>{title}</small></div>)}</div>;
}
export function EducationFacts({ items }) {
  return <dl className="kv">{items.map(([label,value]) => <div key={label} style={{ display:'contents' }}><dt>{label}</dt><dd>{value ?? '—'}</dd></div>)}</dl>;
}
export const initials = (name) => String(name || '').trim().split(/\s+/).slice(0,2).map((part) => part[0]).join('').toUpperCase();
export const registrationNumber = (number) => 'REG-' + String(number).padStart(5,'0');

const labels = ['Data Calon Peserta','Program & Jadwal','Konfirmasi'];
export function useAdmissionForm(catalog, submit, initialPackage='', initialSession=null, validatePhoto, preferences) {
  const requireGuardian=preferences?.require_guardian!==false;
  const participantLabel=preferences?.participant_label || 'Peserta';
  const extraFields=Array.isArray(preferences?.extra_fields)?preferences.extra_fields:[];
  const [step,setStep] = useState(0);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [requestKey,setRequestKey] = useState('');
  const [data,setData] = useState({name:'',gender:'',birth:'',guardian:'',phone:'',email:'',relation:'',address:'',note:'',package_id:initialPackage,class_id:initialSession?.class_id||'',session_id:initialSession?.id||'',consent:false,website:'',extra:{}});
  useEffect(() => setRequestKey(crypto.randomUUID()),[]);
  const pack = catalog.packages.find((p) => p.id === data.package_id);
  const program = catalog.programs.find((p) => p.id === pack?.program_id);
  const cls = catalog.classes.find((p) => p.id === data.class_id);
  const session = catalog.sessions.find((p) => p.id === data.session_id);
  const change = (key,value) => {
    setError('');
    setData((previous) => ({...previous,[key]:value,...(key === 'package_id' ? {class_id:'',session_id:''} : key === 'class_id' ? {session_id:''} : {})}));
  };
  const changeExtra=(key,value)=>{
    setError('');
    setData((previous)=>({...previous,extra:{...previous.extra,[key]:value}}));
  };
  const next = async (event) => {
    event.preventDefault();
    if (busy) return;
    const photoError=step===0&&validatePhoto?.();
    if(photoError)return setError(photoError);
    if (step===0) {
      if(!data.name.trim()||!data.phone.trim()) return setError('Lengkapi nama dan nomor kontak.');
      if(requireGuardian&&(!data.gender||!data.birth||!data.guardian.trim())) return setError('Lengkapi tanggal lahir, jenis kelamin, dan kontak wali.');
      const missing=extraFields.find((field)=>field.required&&(data.extra[field.key]==null||String(data.extra[field.key]).trim()===''));
      if(missing)return setError('Lengkapi '+missing.label+'.');
    }
    if (step === 1 && !pack) return setError('Pilih paket untuk melanjutkan.');
    if (step < 2) { setError(''); setStep(step+1); return; }
    if (!requestKey) return;
    setError('');
    setBusy(true);
    try { await submit({...data,extra:Object.fromEntries(Object.entries(data.extra).filter(([,v])=>v!==''&&v!=null)),request_key:requestKey,expected_price:pack.effective_price}); }
    catch (failure) { setError(failure.message); } finally { setBusy(false); }
  };
  return {step,busy,error,data,change,changeExtra,extraFields,requireGuardian,participantLabel,next,back:() => { setError(''); setStep(step-1); },pack,program,cls,session};
}
export function AdmissionForm({ id, form, catalog, portal = false, photoInput }) {
  const {step,error,data,change,changeExtra,extraFields,requireGuardian,participantLabel,next,pack,program,cls,session} = form;
  const input = (name,label,opts = {}) => <Field label={label}><input {...opts} value={data[name]} onChange={(event) => change(name,event.target.value)}/></Field>;
  return <form id={id} className={styles.screen} onSubmit={next}>
    <EducationSteps labels={['Data Calon '+participantLabel,...labels.slice(1)]} step={step}/>
    {step === 0 && <>
      <EducationPanel title={'Data Calon '+participantLabel} icon="/penghuni">
        {portal&&photoInput}
        {!portal&&photoInput ? <div className={styles.photoRow}>{photoInput}{input('name','Nama lengkap *',{required:true,maxLength:120,autoComplete:'off'})}</div> : input('name','Nama lengkap *',{required:true,maxLength:120,autoComplete:'off'})}
        <div className={styles.pair}><Field label={'Jenis kelamin'+(requireGuardian?' *':' (opsional)')}><select required={requireGuardian} value={data.gender} onChange={(e) => change('gender',e.target.value)}><option value="">Pilih</option><option>Perempuan</option><option>Laki-laki</option></select></Field>
          {input('birth','Tanggal lahir'+(requireGuardian?' *':' (opsional)'),{required:requireGuardian,type:'date',max:new Date().toISOString().slice(0,10)})}</div>
      </EducationPanel>
      <EducationPanel title={requireGuardian?"Kontak & Wali":"Kontak Pendaftar"} icon="/karyawan">
        {requireGuardian&&input('guardian','Nama orang tua / wali *',{required:true,maxLength:120})}{input('phone','No. HP / WhatsApp *',{required:true,type:'tel',maxLength:24})}
        {requireGuardian&&<Field label={"Hubungan dengan "+participantLabel.toLowerCase()}><select value={data.relation} onChange={(e) => change('relation',e.target.value)}><option value="">Pilih</option><option>Ibu</option><option>Ayah</option><option>Wali</option><option>Lainnya</option></select></Field>}
        {input('email','Email (opsional)',{type:'email',maxLength:160})}
      </EducationPanel>
      <EducationPanel title="Alamat"><Field label="Alamat calon peserta"><textarea maxLength={500} rows={2} value={data.address} onChange={(e) => change('address',e.target.value)}/></Field></EducationPanel>
      {!!extraFields.length&&<EducationPanel title="Informasi Tambahan" icon="/catatan">
        {extraFields.map((f)=><Field key={f.key} label={f.label+(f.required?' *':'')}>
          {f.kind==='boolean'?<select required={f.required} value={String(data.extra[f.key]??'')} onChange={(e)=>changeExtra(f.key,e.target.value===''?'':e.target.value==='true')}>
            <option value="">Pilih jawaban</option><option value="true">Ya</option><option value="false">Tidak</option>
          </select>:<input type={['number','date'].includes(f.kind)?f.kind:'text'} step={f.kind==='number'?'any':undefined} required={f.required}
            maxLength={250} value={data.extra[f.key]??''} onChange={(e)=>changeExtra(f.key,f.kind==='number'&&e.target.value!==''?Number(e.target.value):e.target.value)}/>}
        </Field>)}
      </EducationPanel>}
    </>}
    {step === 1 && <>
      <EducationPanel title="Pilih Program / Paket" icon="/layanan">
        {catalog.packages.filter((p) => p.active && catalog.programs.some((program) => program.id === p.program_id && program.active)).map((p) => <label key={p.id} className={styles.choice}>
          <input type="radio" name="paket" required checked={data.package_id === p.id} onChange={() => change('package_id',p.id)}/>
          <span><b>{p.name}</b><small>{catalog.programs.find((x) => x.id === p.program_id)?.name} · {p.sessions} sesi</small></span><b>{rp(p.effective_price)}</b>
        </label>)}
        {!catalog.packages.some((p) => p.active && catalog.programs.some((program) => program.id === p.program_id && program.active)) && <p>Belum ada paket aktif.</p>}
      </EducationPanel>
      <EducationPanel title="Pilih Kelas & Jadwal (opsional)" icon="/jadwal">
        <Field label="Kelas"><select disabled={!program} value={data.class_id} onChange={(e) => change('class_id',e.target.value)}><option value="">Tentukan nanti</option>{catalog.classes.filter((c) => c.program_id === program?.id).map((c) => <option value={c.id} key={c.id}>{c.name}</option>)}</select></Field>
        <Field label="Mulai sesi"><select disabled={!cls} value={data.session_id} onChange={(e) => change('session_id',e.target.value)}><option value="">Tentukan nanti</option>{catalog.sessions.filter((s) => s.class_id === cls?.id && (!portal||s.available!==0)).map((s) => <option value={s.id} key={s.id}>{s.name} · {s.start_at ? new Date(s.start_at).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'}) : '—'}</option>)}</select></Field>
      </EducationPanel>
    </>}
    {step > 0 && <EducationPanel title="Ringkasan Pendaftaran" icon="/jadwal"><EducationFacts items={[
      ['Calon '+participantLabel.toLowerCase(),data.name],['Program',program?.name],['Paket',pack?.name],['Kelas',cls?.name],['Mulai sesi',session?.start_at ? tglTs(session.start_at) : null],['Biaya paket',pack ? rp(pack.effective_price) : null],
    ]}/></EducationPanel>}
    {step === 2 && <>
      <Field label="Catatan (opsional)"><textarea maxLength={1000} value={data.note} onChange={(e) => change('note',e.target.value)}/></Field>
      {portal && <><label className="row"><input type="checkbox" required checked={data.consent} onChange={(e) => change('consent',e.target.checked)}/> Saya setuju data ini digunakan untuk memproses pendaftaran.</label>
        <label className={styles.honeypot} aria-hidden="true">Situs web<input tabIndex={-1} autoComplete="off" value={data.website} onChange={(e) => change('website',e.target.value)}/></label></>}
    </>}
    {error && <div role="alert" className="notice bad">{error}</div>}
  </form>;
}
export function AdmissionActions({ id, form, portal, disabled }) {
  return <div className={styles.actions}>{form.step > 0 && <button type="button" disabled={form.busy} onClick={form.back}>Kembali</button>}
    <button form={id} type="submit" className="primary" disabled={form.busy||disabled}>{form.busy ? 'Menyimpan…' : form.step < 2 ? 'Lanjutkan →' : portal ? 'Kirim pendaftaran' : 'Simpan pendaftaran'}</button></div>;
}
