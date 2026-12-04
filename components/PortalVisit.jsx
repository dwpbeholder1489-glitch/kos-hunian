'use client';
import {useEffect} from 'react';

export default function PortalVisit({slug,section='portal'}) {
  useEffect(()=>{
    fetch('/api/publik/kunjungan',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({slug,section}),keepalive:true}).catch(()=>{});
  },[slug,section]);
  return null;
}
