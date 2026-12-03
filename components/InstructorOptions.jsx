'use client';

import { useEffect, useState } from 'react';
import { useKos } from '@/components/KosProvider';
import { supabase } from '@/lib/supabase';

export default function InstructorOptions({id}) {
  const {kosId,ver} = useKos();
  const [options,setOptions] = useState([]);
  useEffect(() => {
    let current = true;
    if (kosId) supabase.rpc('edu_instructor_options',{p_kos:kosId}).then(({data})=>{
      if (current) setOptions(data || []);
    });
    return ()=>{current=false;};
  },[kosId,ver]);
  return <datalist id={id}>{options.map((name)=><option key={name} value={name}/>)}</datalist>;
}
