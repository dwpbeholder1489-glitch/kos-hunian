'use client';

import {useEffect,useState} from 'react';
import {supabase} from '@/lib/supabase';
import {CertificatePreview,CertificateActions} from '@/components/EducationCertificate';

export default function ParticipantCertificates({token}) {
  const [result,setResult]=useState(null);
  useEffect(()=>{
    let current=true;
    supabase.rpc('edu_graduation_portal',{p_token:token}).then((r)=>{if(current)setResult(r);});
    return ()=>{current=false;};
  },[token]);
  if(!result)return null;
  return <section className="panel stack">
    <h2>Sertifikat & Kelulusan</h2>
    {result.error?<p role="alert">Sertifikat belum dapat dimuat.</p>:!result.data.length?<p>Belum ada sertifikat yang dibagikan kepada Anda.</p>:
      result.data.map((item)=><details key={item.number}>
        <summary><b>{item.program}</b> · {item.kind}</summary><CertificatePreview item={item}/><CertificateActions item={item}/>
      </details>)}
  </section>;
}
