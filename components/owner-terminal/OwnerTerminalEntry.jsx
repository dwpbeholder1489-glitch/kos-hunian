'use client';
import { useEffect, useState } from 'react';
import { useKos } from '@/components/KosProvider';
import NavIcon from '@/components/NavIcon';
import Link from 'next/link';
import { TERMINAL } from '@/lib/owner-terminal.mjs';

export default function OwnerTerminalEntry({side=false,onClick}) {
  const {session} = useKos();
  const token = session?.access_token;
  const [verified,setVerified] = useState(null);
  useEffect(()=>{
    if (!token) return;
    const ctrl = new AbortController();
    let generation=0;
    const verify=()=>{
      if (document.hidden) return;
      const current=++generation;
      fetch('/api/owner-terminal?check=1',{headers:{Authorization:'Bearer '+token},cache:'no-store',signal:ctrl.signal})
        .then(r=>{if(!ctrl.signal.aborted&&generation===current)setVerified(r.ok?token:null);})
        .catch(()=>{if(!ctrl.signal.aborted&&generation===current)setVerified(null);});
    };
    verify();
    document.addEventListener('visibilitychange',verify);
    const interval=setInterval(verify,120000);
    return ()=>{ctrl.abort();clearInterval(interval);document.removeEventListener('visibilitychange',verify);};
  },[token]);
  if (!token || verified!==token) return null;
  return <Link href={TERMINAL} prefetch={false} className={side?'side-i':'drawer-i'} onClick={onClick} data-tip="Owner Terminal">
    <NavIcon name="lock" size={20}/>{side?<span className="side-t">Owner Terminal</span>:'Owner Terminal'}
  </Link>;
}
