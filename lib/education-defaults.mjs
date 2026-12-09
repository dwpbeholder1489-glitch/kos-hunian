// Translate education preferences to the values accepted by existing PRASARA forms.
const lessonMethods={Luring:'Tatap muka',Daring:'Online',Hybrid:'Hibrida'};
export function educationMethods(settings, current) {
  const methods=settings?.methods?.map((key)=>lessonMethods[key]).filter(Boolean) || [];
  if(!methods.length) return Object.values(lessonMethods);
  return [...new Set([...methods,...(current?[current]:[])])];
}
export function educationDuration(settings, fallback=60) {
  const minutes=Number(settings?.session_minutes);
  return Number.isInteger(minutes)&&minutes>=5&&minutes<=720?minutes:fallback;
}
export function educationQuota(settings, fallback=12) {
  const quota=Number(settings?.session_quota);
  return Number.isInteger(quota)&&quota>=1&&quota<=500?quota:fallback;
}
export function educationEndTime(start,minutes,fallback) {
  const [h,m]=String(start).split(':').map(Number);
  const total=h*60+m+minutes;
  if(!Number.isFinite(total)||total<0||total>=1440) return fallback;
  return [Math.floor(total/60),total%60].map((a)=>String(a).padStart(2,'0')).join(':');
}
export function educationPaymentMethods(settings) {
  const options=Array.isArray(settings?.payment_methods)?settings.payment_methods:[];
  return [...new Set(options.map((method)=>method==='Transfer bank'?'Transfer Bank':method)
    .filter((method)=>['Tunai','Transfer Bank','QRIS','E-wallet','Lainnya'].includes(method)))];
}
export function educationEvaluationDefaults(settings) {
  const kind=['Teori','Praktik','Kombinasi','Tugas','Proyek'].includes(settings?.assessment_mode)?settings.assessment_mode:'Kombinasi';
  let method=({'0–100':'Angka','0–10':'Angka',Huruf:'Huruf','Kompeten / Belum Kompeten':'Lulus/Tidak Lulus'})[settings?.grading_scale]||'Persentase';
  if(settings?.assessment_mode==='Rubrik'&&settings?.rubric_enabled!==false) method='Rubrik';
  const max=method==='Rubrik'?4:settings?.grading_scale==='0–10'?10:100;
  const basis=[['attendance','Kehadiran','Umum'],['assignments','Tugas','Umum'],['exams','Ujian','Teori'],['practice','Praktik','Praktik']];
  const weights=basis.map(([key,label,aspect])=>({label,aspect,weight:Number(settings?.weighting?.[key]||0)}));
  const indicators=weights.every((row)=>Number.isFinite(row.weight)&&row.weight>=0)&&weights.reduce((sum,row)=>sum+row.weight,0)===100
    ? weights.filter((row)=>row.weight>0).map((row)=>({...row,method,max})) : [{method,max}];
  return {kind,method,max,indicators};
}
