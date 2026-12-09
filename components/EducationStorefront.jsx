'use client';

import {useEffect,useRef,useState} from 'react';
import {useSearchParams} from 'next/navigation';
import BusinessPortalPublic from '@/components/BusinessPortalPublic';

const titles={
  katalog:'Katalog Program',jadwal:'Jadwal Kelas',biaya:'Paket & Biaya',hubungi:'Hubungi Kami',
  tentang:'Tentang Kami',program:'Detail Program',
};

export default function EducationStorefront({page,theme,catalog,view,programId,payments}) {
  const params=useSearchParams();
  const screen={view:params ? params.get('tampilan') || 'beranda' : view || 'beranda',id:params ? params.get('id') : programId};
  const [offers,setOffers]=useState(catalog);
  const lastRead=useRef(Date.now());

  useEffect(()=>{
    document.title=titles[screen.view]?titles[screen.view]+' · '+page.name:page.name;
  },[screen.view,page.name]);

  useEffect(()=>{
    if(!['beranda','jadwal','katalog','program','biaya'].includes(screen.view)||Date.now()-lastRead.current<30000)return;
    const controller=new AbortController();
    fetch('/api/publik/katalog-pendidikan?'+new URLSearchParams({slug:page.slug}),{signal:controller.signal})
      .then(async(response)=>{
        if(response.ok){setOffers(await response.json());lastRead.current=Date.now();}
        else if(response.status===404)setOffers(null);
      }).catch(()=>{});
    return ()=>controller.abort();
  },[page.slug,screen.view,screen.id]);

  const navigate=(next,id)=>{
    const url=new URL(window.location.href);
    if(next==='beranda')url.searchParams.delete('tampilan');
    else url.searchParams.set('tampilan',next);
    if(id)url.searchParams.set('id',id);
    else url.searchParams.delete('id');
    url.hash='';
    if(url.href!==window.location.href)window.history.pushState(null,'',url);
    window.scrollTo(0,0);
  };

  return <BusinessPortalPublic page={page} theme={theme} catalog={offers} view={screen.view}
    programId={screen.id} payments={payments} onNavigate={navigate}/>;
}
